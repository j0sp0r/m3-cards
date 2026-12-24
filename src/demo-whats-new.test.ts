import { describe, it, expect } from "vitest";
import pkg from "../package.json";
import { WHATS_NEW } from "../demo/whats-new.js";

// The demo's "New" view shows the latest release. When a release bumps the
// version, this fails until demo/whats-new.js shows that release.
describe("live demo: What's new", () => {
  it("shows the version in package.json", () => {
    expect(WHATS_NEW.version).toBe(pkg.version);
  });
  it("has cards to show", () => {
    const sections = WHATS_NEW.sections((en) => en, (key) => `/demo/${key}`);
    expect(sections.flatMap(([, cards]) => cards).length).toBeGreaterThan(0);
  });
});

describe("live demo: earlier releases", () => {
  it("lists releases before the current one, newest first, with both languages", async () => {
    const { HISTORY } = await import("../demo/whats-new.js");
    expect(HISTORY.length).toBeGreaterThan(0);
    const num = (v: string) => v.replace(/-.*$/, "").split(".").map(Number).reduce((a, n) => a * 1000 + n, 0);
    expect(HISTORY.every((r) => num(r.version) < num(WHATS_NEW.version))).toBe(true);
    for (let i = 1; i < HISTORY.length; i++) expect(num(HISTORY[i].version)).toBeLessThan(num(HISTORY[i - 1].version));
    expect(HISTORY.every((r) => r.summary.en && r.summary.de)).toBe(true);
  });
});
