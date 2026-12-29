import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { readFreeAnswer } from "../src/free-dictionary.js";

const battled = JSON.parse(await readFile(new URL("testdata/battled.free.json", import.meta.url), "utf8"));

/** The recorded answer has no pronunciation, so the test about it puts one in. */
const withPhonetics = phonetics => [{ ...battled[0], phonetics }];

test("each part of speech becomes its own entry", () => {
  const { entries } = readFreeAnswer(battled);
  assert.deepEqual(entries.map(entry => entry.partOfSpeech), ["verb", "verb", "adjective"]);
  assert.equal(entries[0].definitions[0], "To join in battle; to contend in fight");
});

test("the credit links to the word's own page, not its base word's", () => {
  const { source } = readFreeAnswer(battled);
  assert.equal(source.page, "https://en.wiktionary.org/wiki/battled");
  assert.equal(source.license, "CC BY-SA 3.0");
});

test("only the first entry carries the pronunciation", () => {
  const { entries } = readFreeAnswer(withPhonetics([{ audio: "" }, { text: "/ˈbætəld/" }]));
  assert.deepEqual(entries.map(entry => entry.pronunciation), ["/ˈbætəld/", "", ""]);
});

test("a word with no meanings is not found", () => {
  assert.equal(readFreeAnswer([{ ...battled[0], meanings: [] }]).kind, "not-found");
});

test("non-array responses report unavailable instead of throwing", () => {
  assert.equal(readFreeAnswer({ title: "Unexpected" }).kind, "unavailable");
});

test("unsafe or non-Wiktionary sourceUrls fall back to Wiktionary home", () => {
  const { source } = readFreeAnswer([{
    ...battled[0],
    sourceUrls: ["https://evil.example/phish", "javascript:alert(1)"],
  }]);
  assert.equal(source.page, "https://en.wiktionary.org/");
});

test("missing phonetics and malformed meanings do not throw", () => {
  const result = readFreeAnswer([{
    word: "plain",
    meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "Flat land." }] }],
  }]);
  assert.equal(result.kind, "entries");
  assert.equal(result.entries[0].pronunciation, "");
});
