import { differenceCiede2000, formatHex, parse } from "culori";
import { optimize } from "svgo";

export const DEFAULT_BRAND_PALETTE = [
  "#FFD600",
  "#DC226B",
  "#1E1E1E",
  "#FFFFFF",
] as const;

export const BRAND_FONT = "Inter, sans-serif";

export type IllustrationStyle = "flat" | "icon";

const ciede2000 = differenceCiede2000();

const NON_COLOR_VALUES = new Set([
  "none",
  "transparent",
  "currentcolor",
  "inherit",
  "initial",
  "unset",
]);

function normalizeHex(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || NON_COLOR_VALUES.has(trimmed.toLowerCase())) {
    return null;
  }
  if (trimmed.startsWith("url(")) {
    return null;
  }
  const parsed = parse(trimmed);
  if (!parsed) {
    return null;
  }
  return formatHex(parsed).toUpperCase();
}

export function normalizePalette(colors?: readonly string[]): string[] {
  if (!colors || colors.length === 0) {
    return [...DEFAULT_BRAND_PALETTE];
  }
  const valid = colors
    .map((c) => normalizeHex(c))
    .filter((c): c is string => c !== null);
  return valid.length > 0 ? valid : [...DEFAULT_BRAND_PALETTE];
}

/**
 * Wraps the user's input in a balanced instruction for a clean, modern
 * flat vector illustration or web icon using only the selected palette colors.
 */
export function buildIllustrationPrompt(
  userInput: string,
  colors: readonly string[] = DEFAULT_BRAND_PALETTE,
  style: IllustrationStyle = "flat",
  filled = false,
): string {
  const palette = normalizePalette(colors);
  const effectivePalette = style === "icon" ? palette.slice(0, 1) : palette;
  const colorList = effectivePalette.join(", ");

  const styleRules =
    style === "icon"
      ? [
          `Design a crisp, production-ready web UI vector icon representing: "${userInput.trim()}".`,
          "",
          "Visual style & web-icon rules:",
          '- Optimize for a clean, scalable UI icon grid (centered in viewBox="0 0 256 256") so curves and proportions stay razor-sharp at every size.',
          filled
            ? `- Style: SOLID FILLED icon. Use solid filled shapes (fill="${colorList}", stroke="none") with clean negative-space cutouts instead of outlines.`
            : `- Style: OUTLINE icon. Use uniform bold strokes (stroke="${colorList}", fill="none", stroke-width="18", stroke-linecap="round", stroke-linejoin="round").`,
          "- Keep the silhouette minimal and unmistakable—roughly 2 to 6 clean paths with balanced negative space.",
          "- Draw ONLY the icon itself. Do NOT add floating speed lines, motion dashes, light rays, sparkles, or background scenery.",
        ]
      : [
          `Create a clean, balanced flat vector illustration representing: "${userInput.trim()}".`,
          "",
          "Visual style & complexity (strictly balanced):",
          "- Aim for a refined, modern spot graphic—more expressive than a bare 2-shape icon, but simpler than a busy scene.",
          "- Build the subject out of roughly 6 to 12 clean, well-proportioned geometric or smooth vector shapes: one clear primary silhouette plus 2–4 distinct supporting accent details.",
          "- Draw ONLY the subject itself as a self-contained object. Do NOT add floating speed lines, motion dashes, light rays, sparkles, bursts, or detached decorative bars around the subject.",
          "- Avoid tiny micro-details, cluttered patterns, hatching, or full background scenery.",
        ];

  return [
    ...styleRules,
    "",
    "Strict technical & brand rules:",
    `- Use ONLY these exact HEX colors: ${colorList} (plus 'none' for transparent fills/strokes).`,
    `- If any text is included, use ONLY the font "${BRAND_FONT}" on all <text> elements.`,
    "- NO gradients, NO drop shadows, NO textures, NO embedded raster images, and NO additional colors.",
    '- Output valid, standalone SVG markup (<svg ...>...</svg>) centered in viewBox="0 0 256 256".',
  ].join("\n");
}

export function snapToPalette(
  rawColor: string,
  palette: readonly string[] = DEFAULT_BRAND_PALETTE,
): string | null {
  const normalized = normalizeHex(rawColor);
  if (!normalized) {
    return null;
  }

  const validPalette = normalizePalette(palette);
  if (validPalette.includes(normalized)) {
    return normalized;
  }

  const source = parse(normalized);
  if (!source) {
    return null;
  }

  let best: string = validPalette[0];
  let bestDistance = Infinity;

  for (const hex of validPalette) {
    const target = parse(hex);
    if (!target) continue;
    const dist = ciede2000(source, target);
    if (dist < bestDistance) {
      bestDistance = dist;
      best = hex;
    }
  }

  return best;
}

function snapColorsInSvg(svg: string, palette: readonly string[]): string {
  const replaceColor = (value: string): string => {
    return snapToPalette(value, palette) ?? value;
  };

  let updated = svg.replace(
    /\b(fill|stroke)\s*=\s*("([^"]*)"|'([^']*)')/gi,
    (_match, attr: string, _quoted: string, dVal?: string, sVal?: string) => {
      const val = dVal ?? sVal ?? "";
      return `${attr}="${replaceColor(val)}"`;
    },
  );

  updated = updated.replace(
    /\bstyle\s*=\s*"([^"]*)"/gi,
    (_match, styleContent: string) => {
      const nextStyle = styleContent.replace(
        /\b(fill|stroke)\s*:\s*([^;]+)/gi,
        (_sMatch, prop: string, val: string) => `${prop}: ${replaceColor(val)}`,
      );
      return `style="${nextStyle}"`;
    },
  );

  return updated;
}

function enforceBrandFontInSvg(svg: string): string {
  let updated = svg.replace(
    /\bfont-family\s*=\s*("[^"]*"|'[^']*')/gi,
    `font-family="${BRAND_FONT}"`,
  );

  updated = updated.replace(
    /\bstyle\s*=\s*"([^"]*)"/gi,
    (_match, styleContent: string) => {
      const nextStyle = styleContent.replace(
        /\bfont-family\s*:\s*[^;]+/gi,
        `font-family: ${BRAND_FONT}`,
      );
      return `style="${nextStyle}"`;
    },
  );

  updated = updated.replace(/<text\b([^>]*)>/gi, (match, attrs: string) => {
    if (/\bfont-family\b/i.test(attrs)) {
      return match;
    }
    return `<text${attrs} font-family="${BRAND_FONT}">`;
  });

  return updated;
}

/**
 * Pure-TS SVG sanitizer (avoids jsdom runtime issues in serverless environments).
 * Strips unsafe tags, event handler attributes, javascript:/data: URIs,
 * gradients, filters, and embedded raster images.
 */
function sanitizeSvgMarkup(rawSvg: string): string {
  const svgMatch = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  const extracted = svgMatch ? svgMatch[0] : rawSvg;

  return extracted
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed\b[^>]*\/?>/gi, "")
    .replace(/<linearGradient[\s\S]*?<\/linearGradient>/gi, "")
    .replace(/<radialGradient[\s\S]*?<\/radialGradient>/gi, "")
    .replace(/<filter[\s\S]*?<\/filter>/gi, "")
    .replace(/<image\b[^>]*\/?>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(?:href|xlink:href)\s*=\s*["']\s*(?:javascript:|data:)[^"']*["']/gi, "")
    .replace(/\s+filter\s*=\s*("[^"]*"|'[^']*')/gi, "");
}

/**
 * Sanitizes SVG markup, strips gradients/filters/rasters, snaps all colors
 * strictly to the selected palette, enforces the brand font, and optimizes with SVGO.
 */
export function sanitizeAndEnforceSvg(
  rawSvg: string,
  colors: readonly string[] = DEFAULT_BRAND_PALETTE,
): string {
  const palette = normalizePalette(colors);
  const sanitized = sanitizeSvgMarkup(rawSvg);
  const snapped = snapColorsInSvg(sanitized, palette);
  const withBrandFont = enforceBrandFontInSvg(snapped);

  const optimized = optimize(withBrandFont, {
    multipass: true,
    plugins: [
      {
        name: "preset-default",
        params: {
          overrides: {
            removeViewBox: false,
          },
        },
      },
    ],
  });

  if (!/<svg\b[\s\S]*<\/svg>/i.test(optimized.data)) {
    throw new Error("Invalid SVG output.");
  }

  return optimized.data;
}
