/**
 * `node demo/make-print.mjs`: writes the two sample papers and the bottle labels to demo/print as
 * pages to open in a browser and print at full size. The same words as the photos in demo/photos.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { labels, labelSheetHtml } from './source/labels.mjs';
import { sheetHtml, sheetText } from './source/sheets.mjs';
import { coffeeStain } from './source/stain.mjs';

const out = new URL('./print/', import.meta.url);
mkdirSync(out, { recursive: true });

// The dates printed on the photos, so a printed sheet and a sample photo say the same.
const dates = { left: '2027-01-08', visit: '2027-01-14' };
const sheets = sheetText(dates);

const stain = coffeeStain();
const stainPng = await sharp(stain.pixels, { raw: { width: stain.width, height: stain.height, channels: 4 } }).png().toBuffer();
const stainUrl = `data:image/png;base64,${stainPng.toString('base64')}`;

writeFileSync(new URL('heart.html', out), sheetHtml(sheets.heart));
writeFileSync(new URL('stained.html', out), sheetHtml(sheets.stained, stainUrl));
writeFileSync(new URL('labels.html', out), labelSheetHtml(labels(dates)));
console.log('Wrote demo/print/heart.html, stained.html and labels.html. Open each in a browser and print at 100%.');
