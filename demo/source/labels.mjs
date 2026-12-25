// Labels for empty pill bottles. One photo only sees the front third of a round bottle, so the name,
// the strength and the directions all sit in the middle panel. The sides hold the small print.

import { addDays } from './sheets.mjs';

const slashDate = (iso) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;

/** Sizes are in inches. A pharmacy label goes round a 1.5 inch vial, a shop label round a 1.9 inch bottle. */
export function labels({ left }) {
  const pharmacy = { kind: 'pharmacy', width: 4.25, height: 1.85, front: 2.02 };
  const shop = { kind: 'shop', width: 5.75, height: 2, front: 2.5 };
  return {
    'furosemide-40': {
      ...pharmacy,
      shows: 'Matches the paper',
      name: ['FUROSEMIDE'],
      strength: '40 MG TABLETS',
      directions: 'Take 1 tablet by mouth 2 times a day, at 8:00 AM and 2:00 PM.',
      caution: 'Do not take it at bedtime.',
      facts: ['Rx 000-0140', `Filled ${slashDate(left)}`, 'Qty 60', 'Refills 2', 'Dr. Okafor'],
    },
    'furosemide-20': {
      ...pharmacy,
      shows: 'Old bottle: right medicine, wrong strength',
      name: ['FUROSEMIDE'],
      strength: '20 MG TABLETS',
      directions: 'Take 1 tablet by mouth once a day at 8:00 AM.',
      caution: 'Do not take it at bedtime.',
      facts: ['Rx 000-0120', `Filled ${slashDate(addDays(left, -67))}`, 'Qty 90', 'Refills 0', 'Dr. Okafor'],
    },
    'metoprolol-25': {
      ...pharmacy,
      shows: 'Matches the paper',
      name: ['METOPROLOL', 'SUCCINATE'],
      strength: '25 MG TABLETS',
      directions: 'Take 1 tablet by mouth once a day at 8:00 AM.',
      caution: 'Take with food.',
      facts: ['Rx 000-0125', `Filled ${slashDate(left)}`, 'Qty 30', 'Refills 2', 'Dr. Okafor'],
    },
    'ibuprofen-200': {
      ...shop,
      shows: 'On the STOP TAKING list',
      colour: '#6b2f5c',
      name: 'IBUPROFEN',
      strength: '200 mg TABLETS',
      lines: ['Pain reliever / fever reducer (NSAID)', '100 tablets'],
      panel: ['Drug Facts', 'Active ingredient (in each tablet)', 'Ibuprofen 200 mg', 'Purpose', 'Pain reliever / fever reducer'],
    },
    'vitamin-d3': {
      ...shop,
      shows: 'Not on the paper, so the app says to ask first',
      colour: '#1f5a4a',
      name: 'VITAMIN D3',
      strength: '1000 IU',
      lines: ['(25 mcg) softgels', 'Dietary supplement', '120 softgels'],
      panel: ['Supplement Facts', 'Serving size', '1 softgel', 'Amount per serving', 'Vitamin D3 25 mcg (1000 IU)'],
    },
  };
}

const SAMPLE = 'SAMPLE - NOT REAL MEDICINE';
const PROP = 'Printed prop for a demonstration. Not for use.';

export const LABEL_CSS = `
* { margin: 0; padding: 0; box-sizing: border-box }
.label { display: flex; background: #fff; color: #000; overflow: hidden;
  font: 7.6pt/1.3 Arial, Helvetica, 'Liberation Sans', sans-serif }
.front { flex: none; display: flex; flex-direction: column; justify-content: space-between; text-align: center }
.side { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 0.05in; padding: 0.08in 0.1in }
.sample { background: #000; color: #fff; font-weight: 700; font-size: 7.8pt; line-height: 1.7; letter-spacing: 0.02em; white-space: nowrap }
.name, .strength { font-weight: 700; white-space: nowrap }

.pharmacy .front { padding: 0.06in 0 0.08in }
.pharmacy .place { font-weight: 700; font-size: 7.8pt; white-space: nowrap }
.pharmacy .patient { font-size: 9.4pt; font-weight: 700; border-top: 1px solid #000; padding-top: 0.025in }
.pharmacy .name { font-size: 19pt; line-height: 1.06 }
.pharmacy .two .name { font-size: 15pt; line-height: 1.06 }
.pharmacy .strength { font-size: 14.5pt; line-height: 1.12 }
.pharmacy .directions { font-size: 9.6pt; line-height: 1.2 }
.pharmacy .caution { font-weight: 700; font-size: 9pt; line-height: 1.2; border: 1.5px solid #000; padding: 0.05in 0.06in; text-align: center }

.shop .brand { background: var(--colour); color: #fff; font-weight: 700; font-size: 9pt; line-height: 1; padding: 0.085in 0; letter-spacing: 0.08em }
.shop .name { font-size: 25pt; line-height: 1.02 }
.shop .strength { font-size: 18pt; line-height: 1.05 }
.shop .lines { font-size: 9.2pt; line-height: 1.28 }
.shop .side { color: #fff; background: var(--colour) }
.shop .facts { background: #fff; color: #000; border: 1px solid #000; padding: 0.05in 0.07in; font-size: 6.6pt; line-height: 1.28 }
.shop .facts b { display: block }
.shop .facts b:first-child { font-size: 9.6pt; border-bottom: 2px solid #000; margin-bottom: 0.03in; white-space: nowrap }
`;

function pharmacyLabel(label) {
  return `
    <div class="side">${label.facts.map((fact) => `<p>${fact}</p>`).join('')}</div>
    <div class="front${label.name.length > 1 ? ' two' : ''}" style="flex-basis:${label.front}in">
      <p class="place">MAPLEWOOD DEMO PHARMACY</p>
      <p class="patient">ROSA DELGADO</p>
      <div>${label.name.map((part) => `<p class="name">${part}</p>`).join('')}<p class="strength">${label.strength}</p></div>
      <p class="directions">${label.directions}</p>
      <p class="sample">${SAMPLE}</p>
    </div>
    <div class="side"><p class="caution">${label.caution}</p><p>100 Sample Street<br>555-0118</p><p>${PROP}</p></div>`;
}

function shopLabel(label) {
  const [title, ...facts] = label.panel;
  const rows = facts.map((fact, i) => (i % 2 === 0 ? `<b>${fact}</b>` : `<span>${fact}</span>`)).join('');
  return `
    <div class="side"><div class="facts"><b>${title}</b>${rows}</div></div>
    <div class="front" style="flex-basis:${label.front}in">
      <p class="brand">DEMO BASICS</p>
      <div><p class="name">${label.name}</p><p class="strength">${label.strength}</p></div>
      <p class="lines">${label.lines.join('<br>')}</p>
      <p class="sample">${SAMPLE}</p>
    </div>
    <div class="side"><p>${PROP}</p><p>Demo Basics is not a real brand.</p></div>`;
}

export const labelHtml = (label) =>
  `<div class="label ${label.kind}" style="width:${label.width}in;height:${label.height}in;--colour:${label.colour ?? '#000'}">
    ${label.kind === 'pharmacy' ? pharmacyLabel(label) : shopLabel(label)}
  </div>`;

/** Two pages to print: pharmacy labels, then shop labels, each inside a cutting line. */
export function labelSheetHtml(all) {
  const page = (kind, title, bottle) => `<section>
    <h1>${title}</h1>
    <p>Print at 100%, not "fit to page". Cut just inside the dashed lines. Wrap each label round ${bottle}, with the medicine name facing you, and tape the ends at the back.</p>
    <div class="ruler"><i></i><span>This bar is 2 inches long when the size is right.</span></div>
    ${Object.values(all)
      .filter((label) => label.kind === kind)
      .map((label) => `<figure><div class="cut">${labelHtml(label)}</div><figcaption>${label.shows}</figcaption></figure>`)
      .join('')}
  </section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sample bottle labels (not real medicine)</title><style>
    @page { size: 8.5in 11in; margin: 0 }
    ${LABEL_CSS}
    body { font: 11pt/1.4 Arial, Helvetica, 'Liberation Sans', sans-serif; color: #000 }
    section { width: 8.5in; height: 11in; padding: 0.6in 0.75in 0; break-after: page; overflow: hidden }
    section:last-child { break-after: auto }
    h1 { font-size: 16pt; margin-bottom: 0.04in }
    .ruler { display: flex; align-items: center; gap: 0.15in; font-size: 10pt; margin-top: 0.14in }
    .ruler i { width: 2in; height: 0.1in; border: solid #000; border-width: 0 1.5px 1.5px }
    figure { margin-top: 0.4in }
    .cut { width: fit-content; outline: 1px dashed #000; outline-offset: 0.04in; print-color-adjust: exact }
    figcaption { font-size: 10.5pt; margin-top: 0.1in }
  </style></head><body>
    ${page('pharmacy', 'Pharmacy labels', 'an empty pill bottle')}
    ${page('shop', 'Shop labels', 'an empty vitamin or pain reliever bottle')}
  </body></html>`;
}
