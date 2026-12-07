import { describe, it, expect } from "vitest";
import {
  measureQuizTells,
  describeQuizTells,
} from "@/lib/content/quiz-quality";
import { getAllQuizzes } from "@/lib/content/loader";
import type { Quiz, QuizQuestion } from "@/lib/content/types";

function q(options: string[], correctIndex: number): QuizQuestion {
  return { id: "x", question: "?", options, correctIndex, explanation: "." };
}
const quiz = (...questions: QuizQuestion[]): Quiz => ({
  moduleId: 1,
  passingScore: 70,
  questions,
});

describe("measureQuizTells", () => {
  it("flags an answer key that always uses the same position", () => {
    const tells = measureQuizTells([
      quiz(
        q(["aa", "bb", "cc", "dd"], 1),
        q(["aa", "bb", "cc", "dd"], 1),
        q(["aa", "bb", "cc", "dd"], 1),
        q(["aa", "bb", "cc", "dd"], 0)
      ),
    ]);
    expect(tells.topPosition).toBe(1);
    expect(tells.topPositionRate).toBe(0.75);
    expect(describeQuizTells(tells).join(" ")).toMatch(/always pick B/);
  });

  it("flags correct answers that are consistently the longest", () => {
    const tells = measureQuizTells([
      quiz(
        q(["a", "the long right one", "b", "c"], 1),
        q(["the long right one", "a", "b", "c"], 0),
        q(["a", "b", "the long right one", "c"], 2),
        q(["a", "b", "c", "the long right one"], 3)
      ),
    ]);
    expect(tells.longestRate).toBe(1);
    expect(describeQuizTells(tells).join(" ")).toMatch(/pick the longest/);
  });

  it("does not count ties as the longest or shortest", () => {
    const tells = measureQuizTells([quiz(q(["same", "same", "four", "four"], 0))]);
    expect(tells.longestRate).toBe(0);
    expect(tells.shortestRate).toBe(0);
  });

  it("reports nothing for a balanced answer key", () => {
    const tells = measureQuizTells([
      quiz(
        q(["right", "wrong one", "nope", "no"], 0),
        q(["wrong one", "right", "nope", "no"], 1),
        q(["wrong one", "nope", "right", "no"], 2),
        q(["wrong one", "nope", "no", "right"], 3)
      ),
    ]);
    expect(describeQuizTells(tells)).toEqual([]);
  });
});

describe("the shipped quizzes", () => {
  it("have no answer-key tells", async () => {
    const quizzes = await getAllQuizzes();
    const tells = measureQuizTells(quizzes);
    expect(tells.questionCount).toBeGreaterThanOrEqual(96);
    expect(describeQuizTells(tells)).toEqual([]);
  });
});
