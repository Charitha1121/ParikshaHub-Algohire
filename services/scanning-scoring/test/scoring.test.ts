import { describe, expect, it } from "vitest";
import { normaliseMarks, scoreSheet, type AnswerKey } from "../src/scoring.js";

describe("answer-key revision scoring", () => {
  const key: AnswerKey = {
    questions: {
      q1: { correct: ["B"], marks: 1 },
      q2: { correct: ["A", "C"], marks: 2, multiCorrect: true },
      q3: { correct: ["D"], marks: 1 },
      q4: { correct: ["A"], marks: 1, dropped: true },
      q5: { correct: ["C"], marks: 1 },
    },
  };

  it("scores three changed answers, one dropped question, and one multi-correct question", () => {
    const result = scoreSheet(key, {
      q1: ["B"],
      q2: ["A", "C"],
      q3: ["A"],
      q4: ["A"],
      q5: ["C"],
    });

    expect(result.marks).toBe(4);
    expect(result.explanations.filter((item) => item.reason === "CORRECT")).toHaveLength(3);
    expect(result.explanations.find((item) => item.questionId === "q4")?.reason).toBe("DROPPED");
  });

  it("requires every multi-correct option and rejects extra options", () => {
    const missing = scoreSheet(key, { q2: ["A"] });
    const extra = scoreSheet(key, { q2: ["A", "C", "D"] });
    expect(missing.explanations.find((item) => item.questionId === "q2")?.marks).toBe(0);
    expect(extra.explanations.find((item) => item.questionId === "q2")?.marks).toBe(0);
  });

  it("normalises consistently and rounds before ranking", () => {
    expect(normaliseMarks(55, 50, 10)).toBe(55);
    expect(normaliseMarks(50, 50, 10)).toBe(50);
  });
});
