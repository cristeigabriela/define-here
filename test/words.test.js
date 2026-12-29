import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../src/content/words.js", import.meta.url), "utf8");
const sandbox = { Intl, Node: { TEXT_NODE: 3 }, document: {} };
vm.runInNewContext(source, sandbox);

const { cleanWord, isTooLong } = sandbox;

test("underscore runs clean down to empty so blank lookups are skipped", () => {
  assert.equal(cleanWord("___"), "");
});

test("surrounding smart quotes, punctuation, and soft hyphens are stripped", () => {
  assert.equal(cleanWord("\u201Cser\u00ADen\u00ADdip\u00ADi\u00ADty,\u201D"), "serendipity");
});

test("curly apostrophes inside contractions become straight apostrophes", () => {
  assert.equal(cleanWord("don\u2019t"), "don't");
});

test("five-word phrases within sixty characters are allowed", () => {
  assert.equal(isTooLong("kick the old wooden bucket"), false);
});

test("phrases over five words or sixty characters are rejected", () => {
  assert.equal(isTooLong("one two three four five six"), true);
  assert.equal(isTooLong("a".repeat(61)), true);
});
