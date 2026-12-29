import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../src/content/card.js", import.meta.url), "utf8");
const sandbox = {};
vm.runInNewContext(source, sandbox);

const { buildSpeechText } = sandbox;

test("buildSpeechText reads the word, part of speech, and each definition as sentences", () => {
  const text = buildSpeechText("taxi", [
    { headword: "taxi", partOfSpeech: "noun", definitions: ["A vehicle for hire", "A share taxi."] },
    { headword: "taxi", partOfSpeech: "verb", definitions: ["To move an aircraft on the ground."] },
  ]);
  assert.equal(
    text,
    "taxi. noun: A vehicle for hire. A share taxi. verb: To move an aircraft on the ground.",
  );
});

test("buildSpeechText strips Merriam-Webster middle dots and includes alternate headwords", () => {
  const text = buildSpeechText("baloney", [
    { headword: "ba·lo·ney", partOfSpeech: "noun", definitions: ["less common spelling of bologna"] },
  ]);
  assert.equal(text, "baloney. noun: less common spelling of bologna.");
});

test("buildSpeechText announces a different inflected base headword when present", () => {
  const text = buildSpeechText("ran", [
    { headword: "run", partOfSpeech: "verb", definitions: ["To move swiftly."] },
  ]);
  assert.equal(text, "ran. run, verb: To move swiftly.");
});
