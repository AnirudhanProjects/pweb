/** The reader that needs no account: Tesseract on this machine, and ordinary code to make sense of the lines. */
import type { Reader } from '../ports.ts';
import { parseLabel } from './label.ts';
import { readPage } from './ocr.ts';
import { parsePaper } from './paper.ts';

export function offlineReader(): Reader {
  return {
    name: 'offline',
    async readPaper(image, onStage) {
      onStage?.('words');
      const lines = await readPage(image);
      onStage?.('matching');
      return parsePaper(lines);
    },
    async readLabel(image) {
      return parseLabel(await readPage(image));
    },
  };
}
