/** Teach-back: pure functions that build every spoken line and decide every answer. No input or output. */
export { grade, gradeFacts } from './grade.ts';
export { buildClosing, buildIntro, pickQuestions, reply } from './lines.ts';
export type { Clash, Graded, HeardFacts } from './facts.ts';
