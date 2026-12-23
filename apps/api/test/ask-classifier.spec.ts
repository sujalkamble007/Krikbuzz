import { DeterministicIntentClassifier } from "../src/modules/ai/ask.classifier";

describe("Deterministic Ask intent coverage", () => {
  it("recognizes questions asking which teams are playing", async () => {
    const classifier = new DeterministicIntentClassifier();

    await expect(
      classifier.classify("Which teams are playing the current match?"),
    ).resolves.toBe("MATCH_TEAMS");
  });

  it("continues refusing winner predictions", async () => {
    const classifier = new DeterministicIntentClassifier();

    await expect(classifier.classify("Who will win?")).resolves.toBe(
      "UNSUPPORTED",
    );
  });
});
