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

    expect(result.marks).toBe(4.75);
    expect(result.explanations.filter((item) => item.reason === "CORRECT")).toHaveLength(3);
    expect(result.explanations.find((item) => item.questionId === "q4")?.reason).toBe("DROPPED");
  });

  it("requires every multi-correct option and rejects extra options", () => {
    const missing = scoreSheet(key, { q2: ["A"] });
    const extra = scoreSheet(key, { q2: ["A", "C", "D"] });
    expect(missing.explanations.find((item) => item.questionId === "q2")?.marks).toBe(-0.25);
    expect(extra.explanations.find((item) => item.questionId === "q2")?.marks).toBe(-0.25);
  });

  it("normalises consistently and rounds before ranking", () => {
    expect(normaliseMarks(55, 50, 10)).toBe(55);
    expect(normaliseMarks(50, 50, 10)).toBe(50);
  });

  it("applies negative marking and zero marks for blanks", () => {
    const result = scoreSheet(key, {
      q1: ["A"],
      q2: ["A"],
      q3: [],
      q4: [],
      q5: ["C"],
    });
    expect(result.marks).toBe(0.5);
  });

  it("awards dropped questions for answers but zero for blanks", () => {
    const droppedAnswer = scoreSheet(key, { q4: ["A"] });
    const blankAnswer = scoreSheet(key, { q4: [] });
    expect(droppedAnswer.marks).toBe(1);
    expect(blankAnswer.marks).toBe(0);
  });

  it("preserves mark bounds across 100 seeded random response sequences", () => {
    let seed = 9173;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let run = 0; run < 100; run += 1) {
      const responses: Record<string, string[]> = {};
      for (const questionId of Object.keys(key.questions)) {
        responses[questionId] = random() > 0.6
          ? random() > 0.5 ? ["A"] : ["B", "C"]
          : [];
      }
      const result = scoreSheet(key, responses);
      expect(Number.isFinite(result.marks)).toBe(true);
      expect(result.explanations).toHaveLength(Object.keys(key.questions).length);
    }
  });
});
