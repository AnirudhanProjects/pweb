/** Everything the voice has to say so far, in order, worked out from the plan alone. */
import type { Line, TeachbackView } from '../../../../../shared/types.ts';

export interface Cue {
  /** Unique even when the same question is asked a second time. */
  key: string;
  line: Line;
  /** A question gives no hint on the paper: showing its line would show the answer. */
  prompt: boolean;
  questionId: string | null;
}

/** The reply asks the question again in its own words, so it is not repeated after it. */
const asksAgain = (lines: Line[]) => /[?¿]\s*$/.test(lines.at(-1)?.text ?? '');

export function cuesOf(talk: TeachbackView): Cue[] {
  const cues: Cue[] = talk.intro.map((line) => ({ key: line.id, line, prompt: false, questionId: null }));
  for (const question of talk.questions) {
    // A question left unasked when the talk ended early was never said.
    if (question.attempts.length === 0 && question.id !== talk.current) continue;
    const ask = (key: string): Cue => ({ key, line: question.prompt, prompt: true, questionId: question.id });
    cues.push(ask(question.prompt.id));
    question.attempts.forEach((attempt, i) => {
      for (const line of attempt.reply) cues.push({ key: line.id, line, prompt: false, questionId: question.id });
      const last = i === question.attempts.length - 1;
      if (last && question.id === talk.current && question.outcome === 'pending' && !asksAgain(attempt.reply)) {
        cues.push(ask(`${question.prompt.id}#${i + 1}`));
      }
    });
  }
  for (const line of talk.closing ?? []) cues.push({ key: line.id, line, prompt: false, questionId: null });
  // Ids are unique on the server. This keeps a slip there from making the voice say a line twice.
  const seen = new Set<string>();
  return cues.filter((cue) => !seen.has(cue.key) && seen.add(cue.key));
}

/**
 * What counts as already heard when the screen opens. A fresh talk starts from the top. A talk that was
 * under way before a reload starts again at the question being asked, not at the beginning.
 */
export function heardAtOpening(talk: TeachbackView): Set<string> {
  const begun = talk.questions.some((q) => q.attempts.length > 0 || q.outcome !== 'pending');
  if (!begun) return new Set();
  const cues = cuesOf(talk);
  const again = cues.findLast((cue) => cue.prompt && cue.questionId === talk.current);
  return new Set(cues.filter((cue) => cue !== again).map((cue) => cue.key));
}
