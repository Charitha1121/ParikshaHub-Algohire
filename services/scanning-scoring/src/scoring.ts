export type Response = string[];

export interface AnswerKeyQuestion {
  correct: string[];
  marks: number;
  dropped?: boolean;
  multiCorrect?: boolean;
}

export interface AnswerKey {
  questions: Record<string, AnswerKeyQuestion>;
}

export interface ScoreExplanation {
  questionId: string;
  selected: string[];
  correct: string[];
  marks: number;
  dropped: boolean;
  multiCorrect: boolean;
  reason: "CORRECT" | "INCORRECT" | "DROPPED";
}

export function scoreSheet(key: AnswerKey, responses: Record<string, Response>): {
  marks: number;
  explanations: ScoreExplanation[];
} {
  const explanations: ScoreExplanation[] = [];
  let marks = 0;

  for (const [questionId, question] of Object.entries(key.questions)) {
    const selected = responses[questionId] ?? [];
    if (question.dropped) {
      explanations.push({
        questionId,
        selected,
        correct: question.correct,
        marks: 0,
        dropped: true,
        multiCorrect: Boolean(question.multiCorrect),
        reason: "DROPPED",
      });
      continue;
    }

    const correct = question.correct;
    const isCorrect = question.multiCorrect
      ? selected.length === correct.length && selected.every((option) => correct.includes(option))
      : selected.length === 1 && correct.includes(selected[0]);
    const awarded = isCorrect ? question.marks : 0;
    marks += awarded;
    explanations.push({
      questionId,
      selected,
      correct,
      marks: awarded,
      dropped: false,
      multiCorrect: Boolean(question.multiCorrect),
      reason: isCorrect ? "CORRECT" : "INCORRECT",
    });
  }

  return { marks, explanations };
}

export function normaliseMarks(rawMarks: number, mean: number, standardDeviation: number): number {
  if (standardDeviation <= 0) return rawMarks;
  const normalised = 50 + ((rawMarks - mean) / standardDeviation) * 10;
  return Math.round(normalised * 100) / 100;
}
