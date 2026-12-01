import { describe, expect, it } from "vitest";
import { activeAction, codeFits, lockCodeFormat, lockMoving, lockPhase, supportsOpen, worstPhase } from "./lock";
import type { HassEntity } from "../types";

const lock = (attributes: Record<string, unknown> = {}, state = "locked") =>
  ({ entity_id: "lock.x", state, attributes, last_changed: "", last_updated: "" }) as unknown as HassEntity;

describe("lock", () => {
  it("reads the states Home Assistant has, and nothing else", () => {
    expect(lockPhase("locked")).toBe("locked");
    expect(lockPhase("open")).toBe("open");
    expect(lockPhase("jammed")).toBe("jammed");
    expect(lockPhase("unknown")).toBe("unavailable");
    expect(lockPhase(undefined)).toBe("unavailable");
    expect(lockMoving("unlocking")).toBe(true);
    expect(lockMoving("unlocked")).toBe(false);
  });

  it("offers open only to a lock with the OPEN feature", () => {
    expect(supportsOpen(lock({ supported_features: 1 }))).toBe(true);
    expect(supportsOpen(lock({ supported_features: 0 }))).toBe(false);
    expect(supportsOpen(lock())).toBe(false);
  });

  it("turns the code pattern into a keypad or a text field", () => {
    expect(lockCodeFormat(lock())).toBeUndefined();
    expect(lockCodeFormat(lock({ code_format: "^\\d{4}$" }))).toBe("number");
    expect(lockCodeFormat(lock({ code_format: "^\\d{4,6}$" }))).toBe("number");
    expect(lockCodeFormat(lock({ code_format: "^[0-9]+$" }))).toBe("number");
    expect(lockCodeFormat(lock({ code_format: "^\\w{4}$" }))).toBe("text");
    expect(lockCodeFormat(lock({ code_format: ".+" }))).toBe("text");
  });

  it("checks a code against the pattern, and lets a broken pattern through", () => {
    expect(codeFits(lock({ code_format: "^\\d{4}$" }), "1234")).toBe(true);
    expect(codeFits(lock({ code_format: "^\\d{4}$" }), "123")).toBe(false);
    expect(codeFits(lock({ code_format: "([" }), "x")).toBe(true);
    expect(codeFits(lock(), "")).toBe(true);
  });

  it("marks the button of the state a lock is in or heading for", () => {
    expect(activeAction("locked")).toBe("lock");
    expect(activeAction("unlocking")).toBe("unlock");
    expect(activeAction("opening")).toBe("open");
    expect(activeAction("jammed")).toBeUndefined();
  });

  it("sums several locks up by the worst of them", () => {
    expect(worstPhase(["locked", "locked"])).toBe("locked");
    expect(worstPhase(["locked", "unlocked"])).toBe("unlocked");
    expect(worstPhase(["open", "jammed", "unlocked"])).toBe("jammed");
    expect(worstPhase(["locked", "unavailable"])).toBe("unavailable");
  });
});
