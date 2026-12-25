/**
 * `npm run eval`: the numbers the app shows on /how, written to eval/results.json.
 *
 * 1. Spoken answers: set B, written without sight of the grader (eval/README.md), graded by the same
 *    code the app uses with no model to help. A wrong answer accepted as right is the dangerous number.
 * 2. Misreadings: the real built-in reader reads both sample photos, one plausible misreading is
 *    planted in each line in turn, and the second reader has to flag it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { grade } from '../shared/teachback/index.ts';
import type { EvalSummary, Lang, PlanItem, QuestionKind, Verdict } from '../shared/types.ts';
import { cleanPicture } from '../server/media/clean.ts';
import { crossCheck } from '../server/reader/check.ts';
import { closeOcr, readPage } from '../server/reader/ocr.ts';
import { parsePaper } from '../server/reader/paper.ts';
import { scenarios, type ScenarioName } from './scenarios.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

interface Row {
  scenario: ScenarioName;
  lang: Lang;
  kind: QuestionKind;
  about: string;
  heard: string;
  truth: Verdict;
  also: Verdict[];
}

/** `about` names the line the way the paper prints it. */
function itemFor(items: PlanItem[], about: string): string {
  const item = items.find(
    (it) => ('name' in it && it.name === about) || (it.kind === 'warning' && it.sign.en === about) || (it.kind === 'followup' && it.who.startsWith(about)) || it.id === about,
  );
  if (!item) throw new Error(`No line on the ${about} paper`);
  return item.id;
}

function answers(): EvalSummary['answers'] {
  const rows: Row[] = JSON.parse(readFileSync(here('set-b.json'), 'utf8'));
  const tally = { total: rows.length, correct: 0, falseAccepts: 0, falseRejects: 0, askedAgain: 0 };
  for (const row of rows) {
    const items = scenarios[row.scenario];
    const { verdict } = grade({ kind: row.kind, itemId: itemFor(items, row.about) }, row.heard, items, row.lang);
    const accepted = [row.truth, ...row.also];
    if (accepted.includes(verdict)) tally.correct++;
    if (verdict === 'right' && !accepted.includes('right')) tally.falseAccepts++;
    if (row.truth === 'right' && verdict !== 'right') tally.falseRejects++;
    if (verdict === 'unclear') tally.askedAgain++;
  }
  return tally;
}

/** One misreading a reader could plausibly make on each kind of line: a digit, a word, a swapped choice. */
function misread(item: PlanItem): PlanItem | null {
  switch (item.kind) {
    case 'medicine':
      if (item.amount !== null) return { ...item, amount: item.amount + 1 };
      return item.times[0] ? { ...item, times: [`${String((Number(item.times[0].slice(0, 2)) + 1) % 24).padStart(2, '0')}${item.times[0].slice(2)}`] } : null;
    case 'stop':
      return { ...item, name: item.name.replace(/.$/, (letter) => (letter === 'n' ? 'm' : 'n')) };
    case 'warning':
      return { ...item, action: item.action === 'call_911' ? 'call_clinic' : 'call_911' };
    case 'followup':
      return item.time ? { ...item, time: item.time.replace(/^\d\d/, (hour) => String((Number(hour) + 1) % 24).padStart(2, '0')) } : null;
    case 'care':
      return /\d/.test(item.text.en) ? { ...item, text: { ...item.text, en: item.text.en.replace(/\d/, (d) => String((Number(d) + 1) % 10)) } } : null;
  }
}

async function misreads(): Promise<EvalSummary['misreads']> {
  const tally = { planted: 0, caught: 0, falseAlarms: 0, cleanItems: 0 };
  for (const name of ['heart', 'stained']) {
    const lines = await readPage(await cleanPicture(readFileSync(here(`../demo/photos/${name}.jpg`))));
    const clean = parsePaper(lines).items;
    const checked = crossCheck(clean, lines);
    tally.cleanItems += clean.length;
    tally.falseAlarms += checked.filter((item, i) => item.flag === 'readers_disagree' && clean[i]!.flag !== 'readers_disagree').length;
    for (const [i, item] of clean.entries()) {
      // A line already flagged as unreadable cannot be confirmed as it is, so there is nothing left to catch.
      const wrong = item.flag === 'unreadable' ? null : misread(item);
      if (!wrong) continue;
      tally.planted++;
      const planted = clean.map((it, j) => (j === i ? wrong : it));
      if (crossCheck(planted, lines)[i]!.flag === 'readers_disagree') tally.caught++;
    }
  }
  return tally;
}

const summary: EvalSummary = { ranAt: new Date().toISOString(), answers: answers(), misreads: await misreads() };
await closeOcr();
writeFileSync(here('results.json'), `${JSON.stringify(summary, null, 2)}\n`);

const { answers: a, misreads: m } = summary;
console.log(`Spoken answers (set B): ${a.correct} of ${a.total} graded as a nurse would. Wrong answers accepted as right: ${a.falseAccepts}. Right answers not accepted: ${a.falseRejects}. Asked again: ${a.askedAgain}.`);
console.log(`Misreadings: ${m.caught} of ${m.planted} caught by the second reader. False alarms: ${m.falseAlarms} of ${m.cleanItems} clean lines.`);
if (a.falseAccepts > 0) process.exitCode = 1;
