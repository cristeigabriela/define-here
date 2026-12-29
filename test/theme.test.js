import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../src/content/theme.js", import.meta.url), "utf8");
const sandbox = {};
vm.runInNewContext(source, sandbox);

const { parseColor, compositeLayers, invertSrgb, relativeLuminance, classifySurface } = sandbox;

test("parses rgb, rgba, and CSS Color 4 srgb/oklab colors", () => {
  const rgb = parseColor("rgb(27, 25, 32)");
  assert.ok(Math.abs(rgb.r - 27 / 255) < 1e-6 && rgb.a === 1);

  const rgba = parseColor("rgba(0, 0, 0, 0.5)");
  assert.equal(rgba.a, 0.5);

  const srgb = parseColor("color(srgb 0.1 0.2 0.3 / 0.8)");
  assert.ok(Math.abs(srgb.r - 0.1) < 1e-6 && Math.abs(srgb.a - 0.8) < 1e-6);

  const oklabWhite = parseColor("oklab(1 0 0)");
  assert.ok(oklabWhite.r > 0.99 && oklabWhite.g > 0.99 && oklabWhite.b > 0.99);
});

test("compositing a translucent dark sheet over white produces mid-dark gray", () => {
  const layers = [{ r: 0, g: 0, b: 0, a: 0.8 }];
  const white = { r: 1, g: 1, b: 1, a: 1 };
  const result = compositeLayers(layers, white);
  assert.ok(Math.abs(result.r - 0.2) < 1e-6);
  assert.ok(relativeLuminance(result) < 0.05);
});

test("inverting light gray in sRGB yields dark luminance for Dark Reader Filter mode", () => {
  const lightGray = parseColor("rgb(220, 220, 220)");
  const inverted = invertSrgb(lightGray);
  assert.ok(relativeLuminance(inverted) < 0.12, "inverted #dcdcdc must classify as dark");
});

test("background images fall back to foreground text brightness", () => {
  const darkResult = classifySurface({
    backgroundLuminance: 0.9,
    textLuminance: 0.85,
    hasBackgroundImage: true,
    nearestColorScheme: "",
    fallback: "light",
  });
  assert.equal(darkResult, "dark");

  const lightResult = classifySurface({
    backgroundLuminance: 0.05,
    textLuminance: 0.04,
    hasBackgroundImage: true,
    nearestColorScheme: "",
    fallback: "dark",
  });
  assert.equal(lightResult, "light");
});

test("mid-tone backgrounds break ties using text contrast before fallback", () => {
  const result = classifySurface({
    backgroundLuminance: 0.18,
    textLuminance: 0.92,
    hasBackgroundImage: false,
    nearestColorScheme: "",
    fallback: "light",
  });
  assert.equal(result, "dark");
});
