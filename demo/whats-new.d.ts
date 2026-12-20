// Types for the unit test that keeps the "New" view on the current release.
export declare const WHATS_NEW: {
  version: string;
  date: string;
  summary: { en: string; de: string };
  counts: { cards: number; features: number };
  sections: (t: (en: string, de: string) => string, nav: (key: string) => string) => [string, Record<string, unknown>[]][];
};
export declare const HISTORY: {
  version: string;
  date: string;
  counts: { cards: number; features: number };
  summary: { en: string; de: string };
}[];
