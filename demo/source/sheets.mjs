// The words on the two discharge sheets, and how they are laid out on US Letter paper.
// docs/CONTRACT.md holds the agreed text. If a word changes here it must change there too.

import { STAIN } from './stain.mjs';

export const PAGE = { width: 816, height: 1056 }; // US Letter in CSS pixels, 96 to the inch

const DAY_MS = 24 * 60 * 60 * 1000;

export const addDays = (iso, days) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** "2027-01-08" becomes "Friday, January 8, 2027". The weekday is worked out, never typed. */
export const longDate = (iso) =>
  new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));

export function sheetText({ left, visit }) {
  return {
    heart: {
      patient: 'Rosa Delgado',
      left: longDate(left),
      why: 'Heart failure (extra fluid)',
      questions: 'Call the Heart Clinic at 555-0142.',
      medicines: [
        {
          name: 'Furosemide 40 mg (water pill)',
          mark: 'CHANGED',
          lines: [
            'Take 1 tablet by mouth 2 times a day, at 8:00 AM and 2:00 PM.',
            'Do not take it at bedtime.',
          ],
        },
        {
          name: 'Metoprolol succinate 25 mg (heart pill)',
          mark: 'NEW',
          lines: ['Take 1 tablet by mouth once a day at 8:00 AM. Take with food.'],
        },
        {
          name: 'Atorvastatin 20 mg (cholesterol pill)',
          mark: 'SAME',
          lines: ['Take 1 tablet by mouth once a day at 9:00 PM.'],
        },
      ],
      sections: [
        ['STOP TAKING', ['Ibuprofen (Advil, Motrin). It can make your body hold fluid.']],
        ['EVERY DAY', ['Weigh yourself every morning before breakfast. Write it down.']],
        [
          'CALL THE HEART CLINIC IF',
          [
            'You gain 3 pounds or more in 1 day, or 5 pounds in 1 week.',
            'Your feet or legs swell more than usual.',
          ],
        ],
        ['CALL 911 IF', ['You have chest pain.', 'You cannot catch your breath while resting.']],
        ['NEXT VISIT', [`Dr. Okafor, Heart Clinic. ${longDate(visit)} at 10:30 AM.`]],
      ],
    },
    stained: {
      patient: 'Walter Finch',
      left: longDate(left),
      why: 'COPD flare-up (lung infection)',
      questions: 'Call the Lung Clinic at 555-0167.',
      medicines: [
        {
          name: 'Doxycycline 100 mg (antibiotic)',
          mark: 'NEW',
          lines: [
            'Take 1 capsule by mouth 2 times a day, at 9:00 AM and 9:00 PM, for 5 days.',
            'Take with food. Drink a full glass of water with it.',
            'Do not lie down for 30 minutes after.',
          ],
        },
        {
          name: 'Lisinopril 10 mg (blood pressure pill)',
          mark: 'SAME',
          lines: ['Take 1 tablet by mouth every morning.'],
        },
        {
          name: 'Prednisone 20 mg (steroid for your lungs)',
          mark: 'NEW',
          lines: ['Take 2 tablets by mouth once a day at 8:00 AM, for 5 days. Take with food.'],
          hidden: '2 tablets',
        },
      ],
      sections: [
        ['STOP TAKING', ['Naproxen (Aleve). It can hurt your stomach with prednisone.']],
        ['EVERY DAY', ['Drink 6 glasses of water.']],
        [
          'CALL THE LUNG CLINIC IF',
          ['You have a fever above 101 F.', 'You cough up more mucus than before.'],
        ],
        [
          'CALL 911 IF',
          ['Your lips turn blue.', 'You cannot catch your breath while resting.'],
        ],
        ['NEXT VISIT', [`Dr. Lindqvist, Lung Clinic. ${longDate(addDays(visit, 1))} at 2:15 PM.`]],
      ],
    },
  };
}

const escape = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/**
 * The words under the stain are left out of the page itself, so no copy, search or zoom can find them.
 * The stain hangs from the gap they leave.
 */
function line(text, hidden, stainUrl) {
  if (!hidden) return `<p>${escape(text)}</p>`;
  const [before, after] = text.split(hidden);
  const style = `left:calc(50% + ${STAIN.left}in);top:calc(50% + ${STAIN.top}in);width:${STAIN.width}in;height:${STAIN.height}in`;
  return `<p>${escape(before.trimEnd())}<span class="gone"><img src="${stainUrl}" style="${style}" alt=""></span>${escape(after.trimStart())}</p>`;
}

// Code 39, wide elements marked 1. The bars on the sheet really do scan, as the word SAMPLE.
const CODE39 = {
  '*': '010010100',
  S: '001000110',
  A: '100001001',
  M: '101000010',
  P: '001010010',
  L: '001000011',
  E: '100011000',
};

function barcode(word) {
  let x = 0;
  let bars = '';
  for (const letter of `*${word}*`) {
    [...CODE39[letter]].forEach((wide, i) => {
      const width = wide === '1' ? 5 : 2;
      if (i % 2 === 0) bars += `<rect x="${x}" width="${width}" height="38"/>`;
      x += width;
    });
    x += 2;
  }
  return `<svg class="bars" width="${x - 2}" height="38" aria-hidden="true">${bars}</svg>`;
}

// Lines sit above each heading, clear of the words. A rule tight under a heading makes text readers
// drop the line below it as soon as the photo is a little tilted.
const CSS = `
@page { size: 8.5in 11in; margin: 0 }
* { margin: 0; padding: 0; box-sizing: border-box }
html, body { background: #fff }
.page {
  position: relative; width: 816px; height: 1056px; padding: 46px 56px 0; overflow: hidden;
  font: 13.2pt/1.44 Arial, Helvetica, 'Liberation Sans', sans-serif; color: #000;
}
header { display: flex; justify-content: space-between; align-items: baseline; font-weight: 700; font-size: 13.5pt }
.sample { font-size: 12pt; font-weight: 700; padding-bottom: 10px; border-bottom: 3.5px solid #000 }
.who { padding: 12px 0 13px }
.who div { display: flex; justify-content: space-between }
section { border-top: 1px solid #555; padding: 11px 0 15px }
h2 { font-size: 13.5pt; line-height: 1.4 }
.med { padding: 8px 0 10px }
.med + .med { border-top: 1px solid #aaa }
.med:first-of-type { padding-top: 2px }
.med:last-child { padding-bottom: 0 }
.med h3 { display: flex; justify-content: space-between; font-size: 13.5pt; line-height: 1.4 }
.gone { position: relative; display: inline-block; width: 98px; height: 0.72em; vertical-align: baseline }
.gone img { position: absolute; display: block; max-width: none }
.bars { position: absolute; right: 56px; bottom: 38px }
`;

/** `stainUrl` is only needed by the sheet that has hidden words. */
export function sheetHtml(sheet, stainUrl) {
  const medicines = sheet.medicines
    .map(
      ({ name, mark, lines, hidden }) =>
        `<div class="med"><h3><span>${escape(name)}</span><span>${mark}</span></h3>${lines
          .map((text) => line(text, hidden, stainUrl))
          .join('')}</div>`,
    )
    .join('');
  const sections = sheet.sections
    .map(([title, lines]) => `<section><h2>${title}</h2>${lines.map((text) => line(text)).join('')}</section>`)
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Going-home instructions (sample)</title>
  <style>${CSS}</style></head><body><div class="page">
    <header><span>MAPLEWOOD DEMO HOSPITAL</span><span>GOING-HOME INSTRUCTIONS</span></header>
    <p class="sample">Sample for demonstration. Not a real patient.</p>
    <div class="who">
      <div><p>Patient: <b>${sheet.patient}</b></p><p>Left hospital: ${sheet.left}</p></div>
      <p>Why you were here: ${escape(sheet.why)}</p>
      <p>Questions? ${escape(sheet.questions)}</p>
    </div>
    <section><h2>MEDICINES TO TAKE</h2>${medicines}</section>
    ${sections}
    ${barcode('SAMPLE')}
  </div></body></html>`;
}
