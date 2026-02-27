// @ts-check

const test = require("node:test");
const assert = require("node:assert/strict");
const transform = require("../src/transform.js");
const ALT_MODE = transform.getAlternateModeId();

function altStem() {
  return ALT_MODE;
}

test("replaces both tokens with whole word boundaries", () => {
  const input = "vibecoding and vibecode are both here";
  const result = transform.replaceText(input, "slop");

  assert.equal(result.text, "slopcoding and slopcode are both here");
  assert.equal(result.count, 2);
});

test("does not replace partial words", () => {
  const input = "myvibecodeapp vibecode2 vibecodingish";
  const result = transform.replaceText(input, "slop");

  assert.equal(result.text, input);
  assert.equal(result.count, 0);
});

test("preserves lower, upper, and title case", () => {
  assert.equal(transform.replaceText("vibecode", "slop").text, "slopcode");
  assert.equal(transform.replaceText("VIBECODE", "slop").text, "SLOPCODE");
  assert.equal(transform.replaceText("Vibecode", "slop").text, "Slopcode");
});

test("preserves mixed case with best-effort mapping", () => {
  const result = transform.replaceText("vibeCode VibeCoding", "slop");

  assert.equal(result.text, "slopCode SlopCoding");
  assert.equal(result.count, 2);
});

test("prefers vibecoding before vibecode", () => {
  const result = transform.replaceText("vibecoding vibecode vibecoding", "slop");

  assert.equal(result.text, "slopcoding slopcode slopcoding");
  assert.equal(result.count, 3);
});

test("prefilter catches vibecoding-only content", () => {
  assert.equal(transform.shouldCheckText("vibecoding only"), true);
  assert.equal(transform.shouldCheckText("VIBECODING ONLY"), true);
});

test("replaces hyphenated forms and preserves hyphenation", () => {
  const result = transform.replaceText("vibe-coding and vibe-code are here", "slop");

  assert.equal(result.text, "slop-coding and slop-code are here");
  assert.equal(result.count, 2);
});

test("replaces spaced forms and preserves spacing", () => {
  const result = transform.replaceText("vibe coding and vibe code are here", "slop");

  assert.equal(result.text, "slop coding and slop code are here");
  assert.equal(result.count, 2);
});

test("preserves case for hyphenated forms", () => {
  assert.equal(transform.replaceText("VIBE-CODING", "slop").text, "SLOP-CODING");
  assert.equal(transform.replaceText("Vibe-Code", "slop").text, "Slop-Code");
});

test("preserves case for spaced forms", () => {
  assert.equal(transform.replaceText("VIBE CODING", "slop").text, "SLOP CODING");
  assert.equal(transform.replaceText("Vibe Code", "slop").text, "Slop Code");
});

test("does not replace hyphenated partial words", () => {
  const input = "vibe-codingish vibe-code2";
  const result = transform.replaceText(input, "slop");

  assert.equal(result.text, input);
  assert.equal(result.count, 0);
});

test("does not replace spaced partial words", () => {
  const input = "vibe codingish vibe code2";
  const result = transform.replaceText(input, "slop");

  assert.equal(result.text, input);
  assert.equal(result.count, 0);
});

test("supports alternate replacement mode", () => {
  const result = transform.replaceText(
    "vibecoding vibe-coding vibe coding vibecode vibe-code vibe code",
    ALT_MODE
  );
  const expected = [
    altStem() + "coding",
    altStem() + "-coding",
    altStem() + " coding",
    altStem() + "code",
    altStem() + "-code",
    altStem() + " code"
  ].join(" ");

  assert.equal(result.text, expected);
  assert.equal(result.count, 6);
});

test("defaults unknown mode to slop", () => {
  const result = transform.replaceText("vibecode", "unknown-mode");

  assert.equal(result.text, "slopcode");
  assert.equal(transform.normalizeMode("unknown-mode"), "slop");
});

test("can switch already transformed text between modes", () => {
  const source = "vibecode vibe-coding vibe coding";
  const first = transform.replaceText(source, "slop");
  const second = transform.replaceText(first.text, ALT_MODE);
  const third = transform.replaceText(second.text, "slop");

  assert.equal(first.text, "slopcode slop-coding slop coding");
  assert.equal(second.text, altStem() + "code " + altStem() + "-coding " + altStem() + " coding");
  assert.equal(third.text, "slopcode slop-coding slop coding");
});

test("prefilter catches spaced forms", () => {
  assert.equal(transform.shouldCheckText("vibe coding only"), true);
  assert.equal(transform.shouldCheckText("VIBE CODE ONLY"), true);
});
