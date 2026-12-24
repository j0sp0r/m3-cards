// Checks dist/split after `npm run build:split`: what would only show up in
// somebody's Home Assistant otherwise. See src/split-entry.ts.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

const ROOT = "dist/split";
const ENTRY = resolve(ROOT, "m3-cards.js");
const files = readdirSync(ROOT, { recursive: true })
  .map((f) => resolve(ROOT, f))
  .filter((f) => f.endsWith(".js"));

const problems = [];
const statics = new Map();
let dynamics = 0;
for (const file of files) {
  const code = readFileSync(file, "utf8");
  const own = [...code.matchAll(/(?:\bfrom|\bimport)\s*"(\.{1,2}\/[^"]+\.js)"/g)].map((m) => resolve(dirname(file), m[1]));
  const later = [...code.matchAll(/\bimport\("(\.{1,2}\/[^"]+\.js)"\)/g)].map((m) => resolve(dirname(file), m[1]));
  statics.set(file, own);
  dynamics += later.length;
  for (const target of [...own, ...later]) {
    if (target === ENTRY) problems.push(`${basename(file)} imports the entry: every card would be defined twice`);
    if (!existsSync(target)) problems.push(`${basename(file)} imports ${relative(ROOT, target)}, which is not there`);
  }
  if (code.includes("__M3_CARDS_CHUNK__")) problems.push(`${basename(file)} still holds the placeholder`);
}

const cards = files.find((f) => basename(f).startsWith("cards-"));
if (!existsSync(ENTRY) || !cards) problems.push("the entry or the cards' chunk is missing");

// What every page load costs: the entry, the cards, and all they import.
const loaded = new Set();
const walk = (file) => {
  if (!file || loaded.has(file)) return;
  loaded.add(file);
  (statics.get(file) ?? []).forEach(walk);
};
walk(ENTRY);
walk(cards);
for (const file of loaded) {
  if (/^lang-|editor/.test(basename(file))) problems.push(`${basename(file)} is loaded with every dashboard`);
}
if (dynamics < 80) problems.push(`only ${dynamics} files are loaded on demand, expected every editor and language`);

if (problems.length) {
  console.error(`dist/split is broken:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`dist/split: ${files.length} files, ${loaded.size} of them loaded with a dashboard.`);
