/**
 * When ordinary code cannot follow an answer, Claude may turn the words into plain facts. It sees the
 * kind of question and the person's words, and nothing else: never the paper, never the right answer.
 * shared/teachback/grade.ts then decides on those facts exactly as it decides on its own.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import * as z from 'zod';
import { actions, moments, type HeardFacts } from '../shared/teachback/facts.ts';
import type { Lang, QuestionKind } from '../shared/types.ts';
import type { Config } from './config.ts';

const time = z.object({
  hour: z.number().int().min(0).max(23).nullable(),
  minute: z.number().int().min(0).max(59),
  moment: z.enum(moments).nullable(),
  loose: z.boolean(),
  or: z.boolean(),
});

const Facts = z.object({
  lost: z.boolean(),
  unsure: z.boolean(),
  times: z.array(time),
  notTimes: z.array(time),
  timesPerDay: z.number().nullable(),
  hoursApart: z.number().nullable(),
  amounts: z.array(z.number()),
  totalPerDay: z.number().nullable(),
  milligrams: z.array(z.number()),
  forDays: z.number().nullable(),
  food: z.enum(['with', 'without']).nullable(),
  routine: z.enum(['as_needed', 'not_daily', 'not_taking', 'any_time', 'until_better']).nullable(),
  medicines: z.array(z.object({ said: z.string(), stance: z.enum(['answer', 'stop', 'keep', 'not', 'aside']) })),
  everyMedicine: z.enum(['all', 'none']).nullable(),
  actions: z.array(z.object({ do: z.enum(actions), not: z.boolean(), later: z.boolean(), or: z.boolean() })),
  dates: z.array(
    z.object({
      weekday: z.number().int().min(0).max(6).nullable(),
      day: z.number().int().min(1).max(31).nullable(),
      month: z.number().int().min(1).max(12).nullable(),
      year: z.number().int().nullable(),
      relative: z.boolean(),
      or: z.boolean(),
    }),
  ),
}) satisfies z.ZodType<HeardFacts>;

const QUESTION: Record<QuestionKind, string> = {
  medicine_when: 'When do you take this medicine?',
  medicine_amount: 'How much of this medicine do you take each time?',
  stop_which: 'Which medicine should you stop taking?',
  warning_action: 'If this warning sign happens, what should you do?',
  followup_when: 'When is your next visit?',
};

const SYSTEM = `You turn one spoken answer from a patient into plain facts. You do not know the right answer and must not guess it.
Record only what the person actually said, after any self-correction ("no wait", "digo", "perdón"): the corrected version replaces what came before.
Hours are 0 to 23 exactly as said; when they did not say morning or evening, keep the hour as said and set the moment to null.
Set "lost" when they say they do not know, do not remember, or ask to hear it again.
Set "unsure" whenever anything could be taken two ways, or the answer contains a condition, an exception, a story or anything you cannot express in these fields. When in doubt, set "unsure".
Medicines: copy the words used in "said" and give the stance: answer (just named), stop, keep (still takes it), not (says it is not this one), aside (only mentioned).
The words come from speech-to-text and may be in English or Spanish, with misheard words.`;

/** Long enough for one short answer, short enough that the person is not left waiting. */
const LIMIT_MS = 9_000;

export type Interpreter = (kind: QuestionKind, heard: string, lang: Lang) => Promise<HeardFacts | null>;

export function createInterpreter(config: Pick<Config, 'anthropic'>, connection: { baseURL?: string } = {}): Interpreter | null {
  const settings = config.anthropic;
  if (!settings) return null;
  const client = new Anthropic({ apiKey: settings.apiKey, baseURL: connection.baseURL, maxRetries: 0 });

  return async (kind, heard, lang) => {
    const response = await client.messages.parse(
      {
        model: settings.model,
        max_tokens: 4_000,
        system: SYSTEM,
        output_config: { effort: 'low', format: zodOutputFormat(Facts) },
        messages: [
          {
            role: 'user',
            content: `Question asked (${lang === 'es' ? 'in Spanish' : 'in English'}): ${QUESTION[kind]}\nThe person said:\n<answer>${heard}</answer>`,
          },
        ],
      },
      { timeout: LIMIT_MS },
    );
    return response.stop_reason === 'end_turn' ? (response.parsed_output ?? null) : null;
  };
}
