// The parts of the split build (`npm run build:split`) that Vite does not do
// by itself. See src/split-entry.ts for what the build is for.
import { transform } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

const LANGUAGE_FILE = /\/src\/translations\/([a-z]{2}(?:-[a-z]{2})?)\.ts(\?card|\?editor)?$/;
const DESCRIPTIONS_FILE = /\/src\/translations\/([a-z]{2}(?:-[a-z]{2})?)-card-descriptions\.ts$/;

const slashes = (p) => p.replace(/\\/g, "/");

/** Every module of src/ the cards import without `import()`: what a dashboard always loads. */
function modulesOfTheCards(entry) {
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    for (const m of source.matchAll(/^(?:import|export)\s(?!type\b)(?:[^"';]*?\sfrom\s+)?"(\.[^"]+)";/gm)) {
      const base = resolve(dirname(file), m[1]);
      const target = [`${base}.ts`, `${base}/index.ts`, base].find((p) => existsSync(p) && p.endsWith(".ts"));
      if (!target) throw new Error(`split build: ${file} imports ${m[1]}, which is not there`);
      walk(target);
    }
  };
  walk(entry);
  return seen;
}

/**
 * Which `editor_…` texts the cards themselves show. Most belong to editors
 * alone, a few do not, and reading the sources keeps that true without a
 * list: a key named in a card's module stays with the cards' texts.
 */
function editorKeysOfTheCards(files) {
  const keys = new Set();
  const prefixes = new Set();
  for (const file of files) {
    if (slashes(file).includes("/src/translations/")) continue;
    for (const m of readFileSync(file, "utf8").matchAll(/\b(editor_[a-z0-9_]*)(\$\{)?/g)) {
      // `editor_x_${y}`, and the bare "editor_" of a startsWith().
      if (m[2]) prefixes.add(m[1]);
      else if (m[1] !== "editor_") keys.add(m[1]);
    }
  }
  if (prefixes.has("editor_")) throw new Error("split build: a card builds an editor_ key from nothing but the prefix");
  return (key) => keys.has(key) || [...prefixes].some((p) => key.startsWith(p));
}

export function splitBuild(root) {
  const index = resolve(root, "src/index.ts");
  let cards;
  let ofTheCards;

  return {
    plugin: {
      name: "m3-split-build",
      enforce: "pre",

      buildStart() {
        cards = modulesOfTheCards(index);
        ofTheCards = editorKeysOfTheCards(cards);
      },

      // tables.ts holds every language, tables-split.ts fetches them.
      resolveId(source) {
        return /\/translations\/tables$|^\.\/tables$/.test(source) ? resolve(root, "src/translations/tables-split.ts") : null;
      },

      async load(id) {
        const m = LANGUAGE_FILE.exec(slashes(id));
        if (!m) return null;
        const half = m[2] ?? (m[1] === "en" ? "?card" : undefined);
        if (!half) this.error(`${id} is imported whole: that puts the language into every page load`);
        const { code } = await transform(readFileSync(id.replace(/\?.*$/, ""), "utf8"), { loader: "ts", format: "esm" });
        const { default: table } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
        const forCards = (key) => !key.startsWith("editor_") || ofTheCards(key);
        const own = Object.entries(table).filter(([key]) => forCards(key) === (half === "?card"));
        return `export default ${JSON.stringify(Object.fromEntries(own))};`;
      },

      generateBundle(_options, bundle) {
        const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
        const entry = chunks.find((c) => c.isEntry);
        const core = chunks.find((c) => c.name === "cards");
        if (!entry || !core) this.error("the split build has no entry or no cards chunk");
        if (!entry.code.includes("__M3_CARDS_CHUNK__")) this.error("the entry has lost its placeholder");
        entry.code = entry.code.replaceAll("__M3_CARDS_CHUNK__", `./${core.fileName}`);
      },
    },

    /** Which chunk a module goes to; undefined leaves it to Rollup. */
    manualChunks(id, { getModuleInfo }) {
      const file = slashes(id);
      const language = LANGUAGE_FILE.exec(file);
      if (language && !(language[1] === "en" && !language[2])) {
        return `lang-${language[1]}${language[2] === "?editor" ? "-editor" : ""}`;
      }
      const descriptions = DESCRIPTIONS_FILE.exec(file);
      if (descriptions) return `lang-${descriptions[1]}`;
      if (/\/(tables-split|resolve-lang|page-language)\.ts$/.test(file)) return "languages";
      if (cards.has(id) || file.includes("/node_modules/")) return "cards";
      if (basename(file) === "split-entry.ts" || !file.includes("/src/")) return undefined;
      // An editor on its own, and what several of them share in one file.
      const info = getModuleInfo(id);
      if (info && info.importers.length === 0) return undefined;
      return "editor-shared";
    },
  };
}
