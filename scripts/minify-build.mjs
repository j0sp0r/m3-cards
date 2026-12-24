// Minifies the bundle, in place of Vite's own minifier.
//
// Vite keeps the whitespace in a library's ES build, whatever it is told,
// because a bundler that takes the library in later may want its
// /* @__PURE__ */ comments. Nothing takes this bundle in, a browser loads it:
// the whitespace is a sixth of the transfer. And the comments and indentation
// in the cards' CSS are text to every JavaScript minifier.
import { transform } from "esbuild";

/** The browsers Vite 5 builds for unless told otherwise. */
const BROWSERS = ["es2020", "edge88", "firefox78", "chrome87", "safari14"];

/** Comments out, runs of whitespace to one space. Quoted text stays as it is. */
export const minifyCss = (css) =>
  css.replace(/("(?:[^"\\\n]|\\[^])*"|'(?:[^'\\\n]|\\[^])*')|(?:\s|\/\*[^]*?\*\/)+/g, (_all, quoted) => quoted ?? " ");

export function minifyBuild() {
  return {
    name: "m3-minify-build",

    transform(code, id) {
      if (!id.includes("/src/") || !code.includes("css`")) return null;
      const edits = [];
      const walk = (node) => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) return node.forEach(walk);
        if (node.type === "TaggedTemplateExpression" && node.tag.type === "Identifier" && node.tag.name === "css") {
          for (const quasi of node.quasi.quasis) edits.push(quasi);
        }
        for (const key in node) if (key !== "type" && key !== "start" && key !== "end") walk(node[key]);
      };
      walk(this.parse(code));
      let out = code;
      for (const { start, end } of edits.sort((a, b) => b.start - a.start)) {
        out = out.slice(0, start) + minifyCss(out.slice(start, end)) + out.slice(end);
      }
      return { code: out, map: null };
    },

    async renderChunk(code) {
      const result = await transform(code, {
        minify: true,
        format: "esm",
        target: BROWSERS,
        charset: "utf8",
        legalComments: "none",
        sourcemap: "external",
      });
      return { code: result.code, map: result.map };
    },
  };
}
