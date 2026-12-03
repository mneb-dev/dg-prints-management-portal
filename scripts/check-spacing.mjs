#!/usr/bin/env node
// Enforces the portal spacing scale for padding and gaps: 4, 8, 16, 24, 32, 48 px
// (Tailwind steps 1, 2, 4, 6, 8, 12 — plus 0). See docs/design-system.md → "Spacing".
//
// Allowed exceptions:
//   - arbitrary values that use env()/max() (safe-area insets) or a CSS var like (--card-spacing)
//   - gap-px (1px hairline dividers drawn by a border-colored background)
//   - a line ending in `// spacing-ok` (or containing `spacing-ok` in a JSX comment)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const SRC = join(ROOT, "src");
const ALLOWED = new Set(["0", "1", "2", "4", "6", "8", "12"]);

// p, px, py, pt, pb, pl, pr, ps, pe, gap, gap-x, gap-y — any variant prefix (md:, data-[x]:, …).
const UTILITY =
  /(?<![\w-])-?(p[xytblrse]?|gap(?:-[xy])?)-(\d+(?:\.\d+)?|px|\[[^\]\s]+\]|\([^)\s]+\))(?![\w.-])/g;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(p);
  }
  return out;
}

const violations = [];
for (const file of walk(SRC)) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, i) => {
    if (line.includes("spacing-ok")) return;
    for (const m of line.matchAll(UTILITY)) {
      const value = m[2];
      if (ALLOWED.has(value)) continue;
      if (value === "px" && m[1].startsWith("gap")) continue; // 1px hairline-divider grid trick
      if (value.startsWith("(")) continue; // CSS variable, e.g. p-(--card-spacing)
      if (value.startsWith("[") && /env\(|max\(|min\(|calc\(|var\(|--/.test(value)) continue;
      violations.push(`${relative(ROOT, file).replaceAll("\\", "/")}:${i + 1}  ${m[0]}`);
    }
    // Spacing tokens set through CSS, e.g. [--card-spacing:--spacing(3)].
    for (const m of line.matchAll(/--spacing\((\d+(?:\.\d+)?)\)/g)) {
      if (!ALLOWED.has(m[1])) violations.push(`${relative(ROOT, file).replaceAll("\\", "/")}:${i + 1}  ${m[0]}`);
    }
  });
}

if (violations.length) {
  console.error(`Off-scale spacing (use 1, 2, 4, 6, 8, 12 → 4/8/16/24/32/48px):\n`);
  for (const v of violations) console.error("  " + v);
  console.error(`\n${violations.length} violation(s).`);
  process.exit(1);
}
console.log("check:spacing — all padding/gap utilities are on the 4/8/16/24/32/48 scale.");
