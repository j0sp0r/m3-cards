// The two halves of a language file, cut by the plugin in vite.config.ts.
declare module "*?card" {
  const table: Record<string, string>;
  export default table;
}
declare module "*?editor" {
  const table: Record<string, string>;
  export default table;
}
