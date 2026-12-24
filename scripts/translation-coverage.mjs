// How complete each built-in language is, as a table: in the console, and on
// the CI run's page. A missing text is no error — the card shows it in English
// — but a lost {placeholder} is, because then a number or a name disappears.
// Usage: node scripts/translation-coverage.mjs [--missing <language>]
import { build } from "esbuild";
import { appendFileSync, readdirSync } from "node:fs";

const DIR = "src/translations";
const load = async (lang) => {
  const result = await build({
    entryPoints: [`${DIR}/${lang}.ts`],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    logLevel: "error",
  });
  const url = `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`;
  return (await import(url)).default;
};
const placeholders = (text) => [...new Set(String(text).match(/\{\w+\}/g) ?? [])].sort().join(" ");

const en = await load("en");
const keys = Object.keys(en);
const langs = readdirSync(DIR)
  .map((f) => /^([a-z]{2}(?:-[a-z]{2})?)\.ts$/.exec(f)?.[1])
  .filter((l) => l && l !== "en");
const tables = Object.fromEntries(await Promise.all(langs.map(async (l) => [l, await load(l)])));

const only = process.argv.indexOf("--missing");
if (only > 0) {
  const lang = process.argv[only + 1];
  if (!tables[lang]) throw new Error(`No such language: ${lang}. One of ${langs.join(", ")}`);
  for (const k of keys) if (tables[lang][k] === undefined) console.log(`${k}: ${JSON.stringify(en[k])}`);
  process.exit(0);
}

const broken = [];
const rows = langs.map((lang) => {
  const table = tables[lang];
  const missing = keys.filter((k) => table[k] === undefined).length;
  // A singular may write its number out ("1 day"), so only the general text is held to its placeholders.
  for (const k of keys) {
    if (table[k] === undefined || /_(one|1)$/.test(k)) continue;
    if (placeholders(table[k]) !== placeholders(en[k])) broken.push(`${lang} ${k}: "${en[k]}" → "${table[k]}"`);
  }
  // Rounded down: 100 % is said only when nothing is missing.
  const share = Math.floor(((keys.length - missing) / keys.length) * 1000) / 10;
  return `| ${lang} | ${share} % | ${missing} |`;
});

const report = [`Translations: ${keys.length} texts`, "", "| Language | Complete | Missing |", "| --- | ---: | ---: |", ...rows].join("\n");
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${report}\n`);
if (broken.length) {
  console.error(`\nPlaceholders that do not match the English text:\n${broken.join("\n")}`);
  process.exit(1);
}
