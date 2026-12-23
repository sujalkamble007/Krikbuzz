import {
  DeterministicAskAnswerGenerator,
  GroqAskAnswerGenerator,
  validateGeneratedAskAnswer,
} from "../src/modules/ai/ask-answer-generator";

describe("Ask answer generator", () => {
  it("accepts AI wording when verified numbers are preserved", () => {
    expect(
      validateGeneratedAskAnswer(
        "India are currently 119/3 after 13.2 overs.",
        "India are 119/3 in 13.2 overs.",
      ),
    ).toBe("India are currently 119/3 after 13.2 overs.");
  });

  it("rejects invented or changed numbers", () => {
    expect(() =>
      validateGeneratedAskAnswer(
        "India are 120/3 after 13.2 overs.",
        "India are 119/3 in 13.2 overs.",
      ),
    ).toThrow("changed verified numbers");
  });

  it("fails when no provider key is configured", async () => {
    await expect(
      new GroqAskAnswerGenerator([], "qwen/qwen3.8-27b").generate({
        question: "What is the score?",
        intent: "CURRENT_SCORE",
        verifiedFacts: "India are 0/0 in 0.0 overs.",
      }),
    ).rejects.toThrow("not configured");
  });

  it("returns provider-written wording grounded in the supplied facts", async () => {
    const fetchFn = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  answer: "India are currently 119/3 after 13.2 overs.",
                }),
              },
            },
          ],
        }),
        { status: 200 },
      );

    await expect(
      new GroqAskAnswerGenerator(
        ["gsk_test_synthetic_key"],
        "qwen/qwen3.8-27b",
        1000,
        fetchFn,
      ).generate({
        question: "What is the current score?",
        intent: "CURRENT_SCORE",
        verifiedFacts: "India are 119/3 in 13.2 overs.",
      }),
    ).resolves.toBe("India are currently 119/3 after 13.2 overs.");
  });

  it("keeps the deterministic generator available for test fixtures", async () => {
    await expect(
      new DeterministicAskAnswerGenerator().generate({
        question: "What is the score?",
        intent: "CURRENT_SCORE",
        verifiedFacts: "India are 0/0 in 0.0 overs.",
      }),
    ).resolves.toBe("India are 0/0 in 0.0 overs.");
  });
});
