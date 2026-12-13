export const QUIZ_PASS_THRESHOLD = 70;

/** A displayed whole percentage and the pass decision must agree. */
export function gradeQuiz(score: number, total: number, threshold = QUIZ_PASS_THRESHOLD) {
  const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
  return { percentage, passed: total > 0 && percentage >= threshold };
}
