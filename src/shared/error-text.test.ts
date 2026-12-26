import { describe, expect, it } from "vitest";
import { errorNotice, errorReason, isConnectionLost } from "./error-text";
import { localize } from "../localize";

const LOST = { type: "result", success: false, error: { code: 3, message: "Connection lost" } };

describe("errorReason", () => {
  it("names a lost connection in every shape Home Assistant gives it", () => {
    for (const e of [LOST, 3, { code: 3, message: "Connection lost" }]) {
      expect(isConnectionLost(e)).toBe(true);
      expect(errorReason(e, "de")).toBe(localize("common_err_connection", "de"));
    }
  });

  it("passes on what an action answered", () => {
    expect(errorReason({ code: "home_assistant_error", message: "Camera is\n busy." }, "en")).toBe("Camera is busy");
    expect(errorReason(new Error("No sensors"), "en")).toBe("No sensors");
    expect(errorReason("plain", "en")).toBe("plain");
    expect(errorReason({ error: "Response error: 400", status_code: 400, body: { message: "Bad trigger" } }, "en")).toBe("Bad trigger");
  });

  it("says so when no reason is given, and never shows an object", () => {
    for (const e of [undefined, null, {}, { message: {} }, { message: "" }, new Error(""), { error: {} }, { message: "[object Object]" }]) {
      expect(errorReason(e, "en")).toBe(localize("common_err_unknown", "en"));
    }
  });

  it("knows a missing permission", () => {
    expect(errorReason({ code: "unauthorized", message: "Unauthorized" }, "en")).toBe(localize("common_err_unauthorized", "en"));
  });

  it("cuts a wall of text short", () => {
    expect(errorReason({ message: "x".repeat(900) }, "en")).toHaveLength(160);
  });

  it("puts what failed in the title and why below", () => {
    expect(errorNotice("Kameras", new Error("Busy $&"), "de")).toEqual({ title: "Kameras", message: "Hat nicht geklappt: Busy $&" });
  });

  it("does not claim a failure when only the answer was lost", () => {
    expect(errorNotice("Haustür", LOST, "de").message).toBe(localize("common_failed_unsure", "de"));
  });
});

describe("errors in the sources", () => {
  const SOURCES = import.meta.glob(["../**/*.ts", "!../**/*.test.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  it("go through errorReason instead of String(e)", () => {
    const bad = Object.entries(SOURCES)
      .filter(([f, s]) => !f.endsWith("error-text.ts") && /\bString\((e|err|error)\)|\b(e|err) instanceof Error \?/.test(s))
      .map(([f]) => f);
    expect(bad).toEqual([]);
  });
});
