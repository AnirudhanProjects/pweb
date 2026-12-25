/** Small decisions about words: how long to show them, how to cut them up, how to join what was heard. */

/** How long a caption stays up when there is no sound: about the pace of an unhurried voice. */
export function readingTime(text: string): number {
  return Math.max(1_800, 700 + text.length * 68);
}

/** Where one sentence ends and the next begins. The "a." in "8 a. m." is not an ending, because no capital follows. */
const SENTENCE_END = /[.!?…]["”')]*\s+(?=["“(¿¡]*[\p{Lu}\d])/gu;

/**
 * Cuts a line into pieces short enough for a browser to say. Chrome goes quiet after about 15 seconds of one
 * piece and never says it has finished, so no piece is that long. Sentences stay whole when they fit.
 */
export function breaths(text: string, longest = 150): string[] {
  const sentences: string[] = [];
  let from = 0;
  for (const end of text.matchAll(SENTENCE_END)) {
    const to = end.index + end[0].length;
    sentences.push(text.slice(from, to).trim());
    from = to;
  }
  sentences.push(text.slice(from).trim());

  const pieces: string[] = [];
  for (let sentence of sentences) {
    const last = pieces.at(-1);
    if (last !== undefined && last.length + 1 + sentence.length <= longest) {
      pieces[pieces.length - 1] = `${last} ${sentence}`;
      continue;
    }
    while (sentence.length > longest) {
      const comma = sentence.lastIndexOf(', ', longest - 1);
      const space = sentence.lastIndexOf(' ', longest);
      const cut = comma > longest / 3 ? comma + 1 : space > 0 ? space : longest;
      pieces.push(sentence.slice(0, cut).trim());
      sentence = sentence.slice(cut).trim();
    }
    if (sentence) pieces.push(sentence);
  }
  return pieces.filter(Boolean);
}

/**
 * Joins the pieces a browser reports while it listens. Android sends one sentence as a growing list
 * ("at", "at eight", "at eight and two"), so a piece the next one repeats is dropped.
 */
export function joinHeard(pieces: string[]): string {
  const kept: string[] = [];
  for (const piece of pieces.map((p) => p.trim()).filter(Boolean)) {
    const last = kept.at(-1);
    if (last !== undefined && piece.toLowerCase().startsWith(last.toLowerCase())) kept.pop();
    kept.push(piece);
  }
  return kept.join(' ');
}
