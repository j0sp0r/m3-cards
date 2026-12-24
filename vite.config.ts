import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { minifyBuild } from "./scripts/minify-build.mjs";
import { splitBuild } from "./scripts/split-build.mjs";

// Two builds of the same cards:
//
// `npm run build`        dist/m3-cards.js, everything in one file.
// `npm run build:split`  dist/split/, the cards with their editors and
//                        languages as files of their own, loaded when needed.
//                        A release ships it as m3-cards.zip.
export default defineConfig(({ mode }) => {
  const split = mode === "split" ? splitBuild(fileURLToPath(new URL(".", import.meta.url))) : undefined;
  return {
    // `npm run dev` stays readable in the browser.
    plugins: [split?.plugin, mode !== "development" && minifyBuild()],
    build: {
      lib: {
        entry: split ? "src/split-entry.ts" : "src/index.ts",
        formats: ["es"],
        fileName: () => "m3-cards.js",
      },
      outDir: split ? "dist/split" : "dist",
      emptyOutDir: true,
      // minifyBuild does it, and brings the code to the browsers we support.
      minify: false,
      target: mode === "development" ? "modules" : "esnext",
      sourcemap: !split,
      rollupOptions: {
        output: split
          ? { chunkFileNames: "chunks/[name]-[hash].js", manualChunks: split.manualChunks }
          : // bundle everything (incl. lit) into one file, no externals
            { inlineDynamicImports: true },
      },
    },
  };
});
