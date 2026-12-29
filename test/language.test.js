import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../src/content/language.js", import.meta.url), "utf8");
const samples = JSON.parse(await readFile(new URL("testdata/language-detection.json", import.meta.url), "utf8"));
const sandbox = {};
vm.runInNewContext(source, sandbox);

test("a confident Portuguese comment overrides the English page language", () => {
  assert.equal(sandbox.languageFromDetection(samples.portuguese, "en"), "pt", "the comment's language wins");
});

test("an unreliable guess keeps the page language", () => {
  assert.equal(sandbox.languageFromDetection(samples.short, "en"), "en", "a high score alone isn't enough");
});

test("mixed text without a clear winner keeps the page language", () => {
  assert.equal(sandbox.languageFromDetection(samples.mixed, "en"), "en", "a small Portuguese majority isn't enough");
});
