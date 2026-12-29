import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { audioUrl, isAllowedAudioUrl, readAnswer } from "../src/merriam-webster.js";

const answer = name => readFile(new URL(`testdata/${name}`, import.meta.url), "utf8");

test("an inflected form shows only the entries it belongs to", async () => {
  const result = readAnswer(await answer("test.json"), "Tested");
  assert.equal(result.kind, "entries");
  assert.deepEqual(result.entries.map(entry => entry.partOfSpeech), ["verb"]);
});

test("phrases that merely contain the word are left out", async () => {
  const result = readAnswer(await answer("test.json"), "test");
  assert.deepEqual(result.entries.map(entry => entry.headword), ["test", "test"]);
});

test("a less common spelling says which word it points to", async () => {
  const { entries } = readAnswer(await answer("baloney.json"), "baloney");
  assert.equal(entries[0].headword, "ba·lo·ney");
  assert.deepEqual(entries[0].definitions, ["less common spelling of bologna"]);
});

test("homograph suffixes on cross-reference targets are stripped for display", () => {
  const raw = JSON.stringify([{
    meta: { stems: ["colour"] },
    hwi: { hw: "colour" },
    fl: "noun",
    shortdef: [],
    cxs: [{ cxl: "chiefly British spelling of", cxtis: [{ cxt: "color:1" }] }],
  }]);
  const { entries } = readAnswer(raw, "colour");
  assert.deepEqual(entries[0].definitions, ["chiefly British spelling of color"]);
});

test("a misspelled word offers similar spellings", async () => {
  const result = readAnswer(await answer("misspelled.json"), "serendipty");
  assert.equal(result.kind, "suggestions");
  assert.equal(result.suggestions[0], "serendipity");
});

test("a plain-text key rejection reports bad-key", async () => {
  assert.equal(readAnswer(await answer("rejected-key.txt"), "test").kind, "bad-key");
});

test("non-JSON gateway errors report unavailable", () => {
  assert.equal(readAnswer("<html>Bad gateway</html>", "test").kind, "unavailable");
});

test("a word with no similar spellings is not found", () => {
  assert.equal(readAnswer("[]", "asdfqwer").kind, "not-found");
});

test("incomplete entry objects are skipped instead of throwing", () => {
  const raw = JSON.stringify([null, { meta: {}, hwi: { prs: [{ sound: {} }] } }]);
  assert.equal(readAnswer(raw, "broken").kind, "not-found");
});

test("sound file: a letter picks its lowercase folder", () => {
  assert.equal(audioUrl("Pajama02"), "https://media.merriam-webster.com/audio/prons/en/us/mp3/p/Pajama02.mp3");
});

test("sound file: a digit goes under number", () => {
  assert.equal(audioUrl("3d000001"), "https://media.merriam-webster.com/audio/prons/en/us/mp3/number/3d000001.mp3");
});

test("sound file: bix has its own folder", () => {
  assert.equal(audioUrl("bix00001"), "https://media.merriam-webster.com/audio/prons/en/us/mp3/bix/bix00001.mp3");
});

test("sound file: gg has its own folder", () => {
  assert.equal(audioUrl("gg000001"), "https://media.merriam-webster.com/audio/prons/en/us/mp3/gg/gg000001.mp3");
});

test("sound file: an empty sound name produces an empty address", () => {
  assert.equal(audioUrl(""), "");
});

test("audio allowlist accepts valid Merriam-Webster MP3 URLs", () => {
  assert.equal(isAllowedAudioUrl("https://media.merriam-webster.com/audio/prons/en/us/mp3/t/test0001.mp3"), true);
});

test("audio allowlist rejects path traversal outside the MP3 folder", () => {
  assert.equal(isAllowedAudioUrl("https://media.merriam-webster.com/audio/prons/en/us/mp3/../../secret.mp3"), false);
});

test("audio allowlist rejects other hosts and query strings", () => {
  assert.equal(isAllowedAudioUrl("https://example.com/audio/prons/en/us/mp3/t/test0001.mp3"), false);
  assert.equal(isAllowedAudioUrl("https://media.merriam-webster.com/audio/prons/en/us/mp3/t/test0001.mp3?x=1"), false);
});
