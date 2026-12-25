/** The spoken lines of teach-back: what is said, about which spot on the paper, and when a question ends. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scenarios, type ScenarioName } from '../eval/scenarios.ts';
import { buildClosing, buildIntro, pickQuestions, reply } from '../shared/teachback/lines.ts';
import type { Clash, Graded } from '../shared/teachback/facts.ts';
import type { Lang, Line, Outcome, PlanItem, QuestionKind, Verdict } from '../shared/types.ts';

const langs: Lang[] = ['en', 'fr'];
const papers: ScenarioName[] = ['heart', 'stained'];

const graded = (verdict: Verdict, more: Partial<Graded> = {}): Graded => ({ verdict, got: [], missing: [], clashes: [], halfOpen: false, ...more });

const marked = (items: PlanItem[], ids: string[], status: PlanItem['status']): PlanItem[] =>
  items.map((item) => (ids.includes(item.id) ? { ...item, status } : item));

const texts = (lines: Line[]) => lines.map((line) => line.text);

const allClashes: Clash[] = ['time', 'hour', 'count', 'amount', 'course', 'food', 'routine', 'takes_stopped', 'keep_medicine', 'ask_medicine', 'other_medicine', 'all_medicines', 'no_medicine', 'emergency', 'clinic', 'family', 'waiting', 'self_care', 'date', 'visit_time'];

/** Every line the voice could say for a paper: intro, prompts, every kind of reply on every attempt, the closing. */
function everything(items: PlanItem[], lang: Lang): Line[] {
  const questions = pickQuestions(items, lang);
  const lines = [...buildIntro(items, { firstName: 'Rosa' }, lang), ...questions.map((q) => q.prompt)];
  const answers: Graded[] = [
    graded('right'),
    graded('wrong', { clashes: allClashes }),
    graded('wrong'),
    graded('partly', { got: ['08:00'], missing: ['14:00'] }),
    graded('partly', { got: ['date'], missing: ['time'] }),
    graded('partly', { got: ['time'], missing: ['date'] }),
    graded('partly', { halfOpen: true }),
    graded('unclear'),
    graded('help', { got: ['help'] }),
  ];
  for (const q of questions) for (const answer of answers) for (const attempt of [1, 2, 3]) lines.push(...reply(q, answer, attempt, items, lang).lines);
  for (const outcome of ['first_try', 'needs_help'] as const) lines.push(...buildClosing(questions.map((q) => ({ ...q, outcome })), items, lang));
  return lines;
}

/* ------------------------------------------------------------------ questions */

const expectedOrder: Record<ScenarioName, string[]> = {
  heart: ['medicine_when:furosemide', 'stop_which:ibuprofen', 'warning_action:chest'],
  stained: ['medicine_when:doxycycline', 'stop_which:naproxen', 'warning_action:lips'],
};

for (const paper of papers) {
  for (const lang of langs) {
    test(`${paper} paper (${lang}): the tricky medicine, then the one to stop, then a 911 sign`, () => {
      const questions = pickQuestions(scenarios[paper], lang);
      assert.deepEqual(
        questions.map((q) => q.id),
        expectedOrder[paper],
      );
      for (const q of questions) {
        assert.equal(q.id, `${q.kind}:${q.itemId}`);
        assert.equal(q.prompt.itemId, q.itemId);
        assert.match(q.prompt.text, /\?$/);
      }
    });
  }
}

test('the same questions in both languages, so a language switch keeps them', () => {
  for (const paper of papers) {
    assert.deepEqual(
      pickQuestions(scenarios[paper], 'en').map((q) => q.id),
      pickQuestions(scenarios[paper], 'fr').map((q) => q.id),
    );
  }
});

test('falls back to the amount and the next visit when a kind of question is missing', () => {
  const onlyMedicines = scenarios.stained.filter((item) => item.kind === 'medicine' || item.kind === 'followup');
  assert.deepEqual(
    pickQuestions(onlyMedicines, 'en').map((q) => q.id),
    ['medicine_when:doxycycline', 'medicine_amount:prednisone', 'followup_when:visit'],
  );
  const noWarning = scenarios.heart.filter((item) => item.kind !== 'warning');
  const kinds = pickQuestions(noWarning, 'en').map((q) => q.kind);
  assert.deepEqual(kinds, ['medicine_when', 'stop_which', 'medicine_amount']);
});

test('never more than 3 questions, and none for a paper with nothing to ask about', () => {
  const doubled = [...scenarios.heart, ...scenarios.stained.map((item) => ({ ...item, id: `second-${item.id}` }))];
  assert.equal(pickQuestions(doubled, 'en').length, 3);
  const care = scenarios.heart.filter((item) => item.kind === 'care');
  assert.deepEqual(pickQuestions(care, 'en'), []);
  assert.match(buildIntro(care, { firstName: null }, 'en').at(-1)!.text, /everything on your paper/);
});

test('question ids are unique within a plan', () => {
  const items = scenarios.heart.filter((item) => item.kind === 'medicine');
  const ids = pickQuestions(items, 'en').map((q) => q.id);
  assert.equal(new Set(ids).size, ids.length);
});

/* ------------------------------------------------------------------ lines that are not clear */

for (const lang of langs) {
  test(`an 'ask' item is never asked about or given as an instruction (${lang})`, () => {
    const items = marked(scenarios.heart, ['furosemide', 'ibuprofen'], 'ask');
    const questions = pickQuestions(items, lang);
    assert.ok(questions.every((q) => q.itemId !== 'furosemide' && q.itemId !== 'ibuprofen'));
    assert.deepEqual(
      questions.map((q) => q.id),
      ['medicine_when:metoprolol', 'warning_action:chest', 'medicine_amount:atorvastatin'],
    );

    const all = everything(items, lang);
    for (const line of all) {
      assert.doesNotMatch(line.text, /Furosemide|Ibuprofen|Advil|Motrin/, line.text);
      if (line.itemId === 'furosemide' || line.itemId === 'ibuprofen') assert.match(line.text, lang === 'en' ? /not clear/ : /pas claire/);
    }

    const intro = buildIntro(items, { firstName: 'Rosa' }, lang);
    assert.equal(intro.filter((line) => line.itemId === 'furosemide').length, 1);
    assert.equal(intro.filter((line) => line.itemId === 'ibuprofen').length, 1);
    assert.match(intro.find((line) => line.itemId === 'furosemide')!.text, lang === 'en' ? /ask your nurse/ : /votre infirmière ou infirmier/);

    const closing = buildClosing(questions.map((q) => ({ ...q, outcome: 'first_try' as Outcome })), items, lang);
    assert.ok(closing.some((line) => line.itemId === 'furosemide'));
    assert.ok(closing.some((line) => line.itemId === 'ibuprofen'));
  });
}

test('a reply about an item that is no longer confirmed gives no instruction and ends the question', () => {
  const items = marked(scenarios.heart, ['furosemide'], 'ask');
  const said = reply({ kind: 'medicine_when', itemId: 'furosemide' }, graded('wrong'), 1, items, 'en');
  assert.equal(said.outcome, 'needs_help');
  assert.equal(said.next, true);
  assert.doesNotMatch(texts(said.lines).join(' '), /8 in the morning|Furosemide/);
});

/* ------------------------------------------------------------------ outcomes */

const water = { kind: 'medicine_when', itemId: 'furosemide' } as const;
const heart = scenarios.heart;

test('right on the first try, and right after a review', () => {
  assert.deepEqual(ending(reply(water, graded('right'), 1, heart, 'en')), { outcome: 'first_try', next: true });
  assert.deepEqual(ending(reply(water, graded('right'), 2, heart, 'en')), { outcome: 'after_review', next: true });
  assert.deepEqual(ending(reply(water, graded('right'), 3, heart, 'en')), { outcome: 'after_review', next: true });
});

function ending(said: { outcome: Outcome; next: boolean }) {
  return { outcome: said.outcome, next: said.next };
}

test('two misses make it needs_help', () => {
  assert.deepEqual(ending(reply(water, graded('wrong'), 1, heart, 'en')), { outcome: 'pending', next: false });
  assert.deepEqual(ending(reply(water, graded('wrong'), 2, heart, 'en')), { outcome: 'needs_help', next: true });
  assert.deepEqual(ending(reply(water, graded('partly'), 2, heart, 'en')), { outcome: 'needs_help', next: true });
  assert.deepEqual(ending(reply(water, graded('help'), 2, heart, 'en')), { outcome: 'needs_help', next: true });
});

test('an answer we could not make out gets another try, but never past the third', () => {
  assert.deepEqual(ending(reply(water, graded('unclear'), 1, heart, 'en')), { outcome: 'pending', next: false });
  assert.deepEqual(ending(reply(water, graded('unclear'), 2, heart, 'en')), { outcome: 'pending', next: false });
  assert.deepEqual(ending(reply(water, graded('unclear'), 3, heart, 'en')), { outcome: 'needs_help', next: true });
});

test('the loop always ends by the third attempt, whatever is heard', () => {
  const verdicts: Verdict[] = ['right', 'partly', 'wrong', 'unclear', 'help'];
  for (const paper of papers) {
    const items = scenarios[paper];
    for (const q of pickQuestions(items, 'en')) {
      for (const a of verdicts) for (const b of verdicts) for (const c of verdicts) {
        const heard = [a, b, c];
        let end: { outcome: Outcome; attempt: number } | null = null;
        for (let attempt = 1; attempt <= 3 && !end; attempt++) {
          const said = reply(q, graded(heard[attempt - 1]!), attempt, items, 'en');
          if (said.next) end = { outcome: said.outcome, attempt };
          else assert.equal(said.outcome, 'pending');
        }
        assert.ok(end, `${q.id} ${heard.join(',')} did not end`);
        const last = heard[end.attempt - 1];
        const expected = last === 'right' ? (end.attempt === 1 ? 'first_try' : 'after_review') : 'needs_help';
        assert.equal(end.outcome, expected, `${q.id} ${heard.join(',')}`);
      }
    }
  }
});

/* ------------------------------------------------------------------ what the replies say */

test('a wrong time gets the paper\'s times and its own note about bedtime, then the same question', () => {
  const [q] = pickQuestions(heart, 'en');
  const en = texts(reply(q!, graded('wrong', { clashes: ['time'] }), 1, heart, 'en').lines);
  assert.ok(en.includes('Your paper says to take it at 8 in the morning and at 2 in the afternoon.'));
  assert.ok(en.includes('Your paper also says: Do not take it at bedtime.'));
  assert.equal(en.at(-1), `Now you tell me. ${q!.prompt.text}`);

  const [qs] = pickQuestions(heart, 'fr');
  const es = texts(reply(qs!, graded('wrong', { clashes: ['time'] }), 1, heart, 'fr').lines);
  assert.ok(es.includes('Votre feuille dit de le prendre à 8 heures du matin et à 2 heures de l’après-midi.'));
  assert.ok(es.includes('Votre feuille dit aussi\u00a0: Ne le prenez pas au coucher.'));
  assert.equal(es.at(-1), `Maintenant, à vous de me le dire. ${qs!.prompt.text}`);
});

test('no reason is given that the paper does not print', () => {
  const said = texts(reply({ kind: 'medicine_when', itemId: 'atorvastatin' }, graded('wrong', { clashes: ['time', 'hour'] }), 1, heart, 'en').lines).join(' ');
  assert.doesNotMatch(said, /bedtime|because|keeps you up/);
  assert.match(said, /9 at night/);
});

test('partly: what they got, the part the paper adds, and the question again', () => {
  const en = texts(reply(water, graded('partly', { got: ['08:00'], missing: ['14:00'] }), 1, heart, 'en').lines);
  assert.deepEqual(en.slice(0, 2), ['You said 8 in the morning, and that is on your paper.', 'Your paper also says 2 in the afternoon.']);
  assert.match(en.at(-1)!, /When do you take Furosemide/);
  const es = texts(reply(water, graded('partly', { got: ['08:00'], missing: ['14:00'] }), 1, heart, 'fr').lines);
  assert.deepEqual(es.slice(0, 2), ['Vous avez dit 8 heures du matin, et c’est sur votre feuille.', 'Votre feuille dit aussi à 2 heures de l’après-midi.']);
});

test('"I don\'t know" gets the answer from the paper and the question again', () => {
  const said = texts(reply({ kind: 'stop_which', itemId: 'ibuprofen' }, graded('help'), 1, heart, 'en').lines);
  assert.ok(said.includes('Your paper says to stop taking Ibuprofen. It is also called Advil or Motrin.'));
  assert.match(said.at(-1)!, /Which medicine does your paper say to stop taking\?$/);
});

test('unclear asks them to say it again in other words', () => {
  const said = texts(reply(water, graded('unclear'), 1, heart, 'fr').lines);
  assert.match(said.join(' '), /avec d’autres mots/);
  assert.doesNotMatch(said.join(' '), /8 heures du matin/);
});

test('needs_help gives the answer and puts it on the nurse list', () => {
  const said = texts(reply({ kind: 'warning_action', itemId: 'chest' }, graded('wrong', { clashes: ['clinic'] }), 2, heart, 'en').lines);
  assert.ok(said.includes('Your paper says: if you have chest pain, call 911.'));
  assert.match(said.at(-1)!, /ask your nurse/);
});

/* ------------------------------------------------------------------ the intro and the closing */

for (const paper of papers) {
  for (const lang of langs) {
    test(`${paper} paper (${lang}): every line points at the item it is about`, () => {
      const items = scenarios[paper];
      const intro = buildIntro(items, { firstName: 'Rosa' }, lang);
      const ids = new Set(items.map((item) => item.id));
      for (const line of intro) if (line.itemId !== null) assert.ok(ids.has(line.itemId), line.text);
      for (const item of items) assert.ok(intro.some((line) => line.itemId === item.id), `nothing said about ${item.id}`);
      for (const item of items) {
        if (item.kind !== 'medicine' && item.kind !== 'stop') continue;
        for (const line of intro) if (line.text.includes(item.name)) assert.equal(line.itemId, item.id, line.text);
      }
      assert.equal(new Set(intro.map((line) => line.id)).size, intro.length);

      for (const q of pickQuestions(items, lang)) {
        for (const verdict of ['right', 'partly', 'wrong', 'unclear', 'help'] as const) {
          for (const line of reply(q, graded(verdict), 1, items, lang).lines) assert.equal(line.itemId, q.itemId);
        }
      }
    });
  }
}

test('the heart paper, read out in English', () => {
  const intro = texts(buildIntro(heart, { firstName: 'Rosa' }, 'en'));
  assert.equal(intro[0], "Hello, Rosa. Let's go over your paper, one thing at a time.");
  assert.ok(intro.includes('Take 1 tablet 2 times a day: at 8 in the morning and at 2 in the afternoon.'));
  assert.ok(intro.includes('Call 911 if you have chest pain.'));
  assert.ok(intro.includes('It is on Thursday, January 14, at 10:30 in the morning.'));
});

test('the heart paper, read out in French', () => {
  const intro = texts(buildIntro(heart, { firstName: 'Rosa' }, 'fr'));
  assert.equal(intro[0], 'Bonjour, Rosa. Revoyons votre feuille, une chose à la fois.');
  assert.ok(intro.includes('Prenez 1 comprimé 2 fois par jour\u00a0: à 8 heures du matin et à 2 heures de l’après-midi.'));
  assert.ok(intro.includes('Appelez le 911 si vous avez une douleur à la poitrine.'));
  assert.ok(intro.includes('C’est le jeudi 14 janvier, à 10 heures 30 du matin.'));
});

test('the closing lists what to ask the nurse and points to the card', () => {
  const items = marked(heart, ['weigh'], 'ask');
  const questions = pickQuestions(items, 'en');
  const outcomes: Outcome[] = ['after_review', 'needs_help', 'first_try'];
  const closing = buildClosing(questions.map((q, i) => ({ ...q, outcome: outcomes[i]! })), items, 'en');
  const listed = closing.filter((line) => line.itemId !== null).map((line) => line.itemId);
  assert.deepEqual(listed, ['ibuprofen', 'weigh']);
  assert.match(closing.at(-1)!.text, /card on your phone/);

  const clean = buildClosing(
    pickQuestions(heart, 'fr').map((q) => ({ ...q, outcome: 'first_try' as Outcome })),
    heart,
    'fr',
  );
  assert.ok(texts(clean).includes('Vous avez répondu à toutes les questions.'));
  assert.ok(clean.every((line) => line.itemId === null));
  assert.match(clean.at(-1)!.text, /carte dans votre téléphone/);
});

/* ------------------------------------------------------------------ words */

const englishWords = /\b(the|your|you|take|and|with|paper|call|clinic|if|is|of|at|in|not|it|to|this|that|what|when|which|please|nurse|morning|afternoon|night|day|times?|tablets?)\b/i;

/** Names printed on the paper stay as printed in either language. */
function withoutNames(text: string, items: PlanItem[]): string {
  const names = items.flatMap((item) =>
    item.kind === 'medicine' ? [item.name] : item.kind === 'stop' ? [item.name, ...item.aliases] : item.kind === 'followup' ? [item.who] : [],
  );
  return names.reduce((rest, name) => rest.split(name).join(' '), text);
}

for (const paper of papers) {
  test(`${paper} paper: no English left in the French lines, except names`, () => {
    const items = scenarios[paper];
    for (const line of everything(items, 'fr')) assert.doesNotMatch(withoutNames(line.text, items), englishWords, line.text);
  });

  test(`${paper} paper: never "wrong", "safe" or "oops", in either language`, () => {
    for (const line of everything(scenarios[paper], 'en')) assert.doesNotMatch(line.text, /\b(wrong|safe|safely|oops|incorrect)\b/i, line.text);
    for (const line of everything(scenarios[paper], 'fr')) assert.doesNotMatch(line.text, /(?<!\p{L})(sûre?s? de prendre|sans danger|faux|fausse|erreur|incorrecte?|oups)(?!\p{L})/iu, line.text);
  });

  test(`${paper} paper: no line is empty or left unfinished`, () => {
    for (const lang of langs) for (const line of everything(scenarios[paper], lang)) assert.match(line.text, /^[«\p{Lu}].*[.?:]$/u, line.text);
  });
}

test('a line nobody translated is not read out in English to a French speaker', () => {
  const items = scenarios.heart.map((item) =>
    item.kind === 'medicine' && item.id === 'furosemide'
      ? { ...item, purpose: { en: 'water pill', fr: null }, notes: [{ en: 'Do not take it at bedtime.', fr: null }] }
      : item.kind === 'warning' && item.id === 'swelling'
        ? { ...item, sign: { en: 'Your feet or legs swell more than usual.', fr: null } }
        : item,
  );
  const intro = texts(buildIntro(items, { firstName: null }, 'fr')).join(' ');
  assert.doesNotMatch(intro, /water pill|bedtime|swell/);
  assert.match(intro, /n’est pas traduite/);
  const [q] = pickQuestions(items, 'fr');
  assert.equal(q!.prompt.text, 'Quand prenez-vous Furosemide\u00a0?');
});

const kinds: QuestionKind[] = ['medicine_when', 'medicine_amount', 'stop_which', 'warning_action', 'followup_when'];
test('every kind of question can be asked and answered in both languages', () => {
  const items = scenarios.stained;
  const target: Record<QuestionKind, string> = {
    medicine_when: 'doxycycline',
    medicine_amount: 'prednisone',
    stop_which: 'naproxen',
    warning_action: 'fever',
    followup_when: 'visit',
  };
  const answers = {
    en: {
      medicine_when: 'Your paper says to take it at 9 in the morning and at 9 at night.',
      medicine_amount: 'Your paper says 2 tablets each time.',
      stop_which: 'Your paper says to stop taking Naproxen. It is also called Aleve.',
      warning_action: 'Your paper says: if you have a fever above 101 F, call your clinic.',
      followup_when: 'Your paper says Friday, January 15, at 2:15 in the afternoon.',
    },
    fr: {
      medicine_when: 'Votre feuille dit de le prendre à 9 heures du matin et à 9 heures du soir.',
      medicine_amount: 'Votre feuille dit 2 comprimés chaque fois.',
      stop_which: 'Votre feuille dit d’arrêter de prendre Naproxen. On l’appelle aussi Aleve.',
      warning_action: 'Votre feuille dit\u00a0: si vous avez une fièvre de plus de 101 F, appelez votre clinique.',
      followup_when: 'Votre feuille dit\u00a0: le vendredi 15 janvier, à 2 heures 15 de l’après-midi.',
    },
  };
  for (const lang of langs) {
    for (const kind of kinds) {
      const said = texts(reply({ kind, itemId: target[kind] }, graded('help'), 1, items, lang).lines);
      assert.equal(said[1], answers[lang][kind], `${kind} ${lang}`);
    }
  }
});
