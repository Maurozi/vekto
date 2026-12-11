import assert from "node:assert/strict";
import test from "node:test";
import {
  BRAND_FONT,
  DEFAULT_BRAND_PALETTE,
  buildIllustrationPrompt,
  sanitizeAndEnforceSvg,
} from "../svg-pipeline";

test("buildIllustrationPrompt enforces default and custom colors with flat vector illustration rules", () => {
  const defaultPrompt = buildIllustrationPrompt("een gele raket");
  assert.match(defaultPrompt, /een gele raket/);
  assert.match(defaultPrompt, /flat vector illustration/i);
  assert.match(defaultPrompt, /Inter/);
  for (const hex of DEFAULT_BRAND_PALETTE) {
    assert.ok(defaultPrompt.includes(hex), `Missing default color ${hex}`);
  }

  const customColors = ["#00FF88", "#112233"];
  const customPrompt = buildIllustrationPrompt("een blad", customColors);
  assert.ok(customPrompt.includes("#00FF88"));
  assert.ok(customPrompt.includes("#112233"));

  const outlineIconPrompt = buildIllustrationPrompt(
    "winkelwagen",
    DEFAULT_BRAND_PALETTE,
    "icon",
    false,
  );
  assert.match(outlineIconPrompt, /viewBox="0 0 256 256"/);
  assert.match(outlineIconPrompt, /stroke-width="18"/);
  assert.match(outlineIconPrompt, /OUTLINE icon/i);
  assert.ok(outlineIconPrompt.includes("#FFD600"));
  assert.ok(!outlineIconPrompt.includes("#DC226B"));

  const filledIconPrompt = buildIllustrationPrompt(
    "winkelwagen",
    DEFAULT_BRAND_PALETTE,
    "icon",
    true,
  );
  assert.match(filledIconPrompt, /SOLID FILLED icon/i);
});

test("sanitizeAndEnforceSvg strips scripts/gradients/images and snaps colors to selected palette", () => {
  const dirtySvg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" onload="alert(1)">
      <script>alert("xss")</script>
      <defs><linearGradient id="g"><stop offset="0%" /></linearGradient></defs>
      <image href="data:image/png;base64,AAAA" width="10" height="10" />
      <rect x="0" y="0" width="256" height="256" fill="#222222" />
      <circle cx="128" cy="128" r="64" fill="#FFE000" stroke="#E01E68" />
      <text x="128" y="200" font-family="Comic Sans MS" fill="#FFFFFF">Vekto</text>
      <text x="128" y="230" fill="#FFFFFF">Studio</text>
    </svg>
  `;

  const clean = sanitizeAndEnforceSvg(dirtySvg);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /onload/i);
  assert.doesNotMatch(clean, /linearGradient/i);
  assert.doesNotMatch(clean, /<image/i);
  assert.doesNotMatch(clean, /Comic Sans/i);
  assert.match(clean, /Inter/);
  assert.match(clean, /viewBox="0 0 256 256"/);
  assert.ok(BRAND_FONT.includes("Inter"));

  const hexes = clean.match(/#[0-9a-fA-F]{6}/g) ?? [];
  assert.ok(hexes.length > 0);
  for (const hex of hexes) {
    assert.ok(
      (DEFAULT_BRAND_PALETTE as readonly string[]).includes(hex.toUpperCase()),
      `Unexpected color ${hex} in output`,
    );
  }

  // Verify custom palette snapping
  const customPalette = ["#00FF88", "#000000"];
  const customClean = sanitizeAndEnforceSvg(dirtySvg, customPalette);
  const customHexes = customClean.match(/#[0-9a-fA-F]{6}/g) ?? [];
  for (const hex of customHexes) {
    assert.ok(
      customPalette.includes(hex.toUpperCase()),
      `Unexpected custom color ${hex}`,
    );
  }
});
