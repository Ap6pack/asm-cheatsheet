import type { Quiz } from "./types";

/**
 * Answer-key "tells": patterns that let someone pass a quiz without knowing
 * the material. Question writers drift into these without noticing — the
 * correct answer ends up in the same slot, or is the most carefully worded
 * (and so longest) option.
 *
 * Each rate is the share of questions a naive strategy would get right.
 * Random guessing on four options scores 25%.
 */
export interface QuizTells {
  questionCount: number;
  /** Share of correct answers in the most common option position */
  topPositionRate: number;
  topPosition: number;
  /** Share of questions where the correct option is strictly the longest */
  longestRate: number;
  /** Share of questions where the correct option is strictly the shortest */
  shortestRate: number;
}

/** Above this, a single naive strategy gives a real head start. */
export const MAX_TELL_RATE = 0.4;

export function measureQuizTells(quizzes: Quiz[]): QuizTells {
  const positions: number[] = [];
  let questionCount = 0;
  let longest = 0;
  let shortest = 0;

  for (const quiz of quizzes) {
    for (const q of quiz.questions) {
      questionCount++;
      positions[q.correctIndex] = (positions[q.correctIndex] ?? 0) + 1;
      const lengths = q.options.map((o) => o.length);
      const correct = lengths[q.correctIndex];
      const others = lengths.filter((_, i) => i !== q.correctIndex);
      if (others.every((l) => l < correct)) longest++;
      if (others.every((l) => l > correct)) shortest++;
    }
  }

  let topPosition = 0;
  positions.forEach((count, i) => {
    if ((count ?? 0) > (positions[topPosition] ?? 0)) topPosition = i;
  });
  const rate = (n: number) => (questionCount ? n / questionCount : 0);

  return {
    questionCount,
    topPosition,
    topPositionRate: rate(positions[topPosition] ?? 0),
    longestRate: rate(longest),
    shortestRate: rate(shortest),
  };
}

/** Human-readable problems, empty when the answer key is balanced. */
export function describeQuizTells(tells: QuizTells): string[] {
  const pct = (r: number) => `${Math.round(r * 100)}%`;
  const letter = String.fromCharCode(65 + tells.topPosition);
  const problems: string[] = [];
  if (tells.topPositionRate > MAX_TELL_RATE) {
    problems.push(
      `${pct(tells.topPositionRate)} of quiz answers are option ${letter} — "always pick ${letter}" beats guessing. Vary correctIndex.`
    );
  }
  if (tells.longestRate > MAX_TELL_RATE) {
    problems.push(
      `The correct option is the longest in ${pct(tells.longestRate)} of questions — "pick the longest" beats guessing. Tighten correct answers or give distractors similar detail.`
    );
  }
  if (tells.shortestRate > MAX_TELL_RATE) {
    problems.push(
      `The correct option is the shortest in ${pct(tells.shortestRate)} of questions — "pick the shortest" beats guessing.`
    );
  }
  return problems;
}
