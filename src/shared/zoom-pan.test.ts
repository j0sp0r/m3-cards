import { describe, expect, it } from "vitest";
import { clampZoom, panBy, toggleZoomAt, zoomAt, ZOOM_DOUBLE_TAP, ZOOM_MAX, ZOOM_NONE } from "./zoom-pan";

const W = 400;
const H = 200;

describe("zoomAt", () => {
  it("keeps the point under the fingers where it is", () => {
    const z = zoomAt(ZOOM_NONE, 2, 100, 50, W, H);
    expect(z.s).toBe(2);
    // The picture point at (100, 50) before is still drawn at (100, 50).
    expect(100 * z.s + z.x).toBe(100);
    expect(50 * z.s + z.y).toBe(50);
    expect(z.x).toBe(-100);
    expect(z.y).toBe(-50);
  });

  it("never goes below the whole picture or past the most", () => {
    expect(zoomAt(ZOOM_NONE, 0.5, 10, 10, W, H)).toEqual(ZOOM_NONE);
    expect(zoomAt(ZOOM_NONE, 50, 0, 0, W, H).s).toBe(ZOOM_MAX);
  });
});

describe("panBy and clampZoom", () => {
  it("drags only as far as the picture's edges", () => {
    const z = zoomAt(ZOOM_NONE, 2, 0, 0, W, H);
    expect(panBy(z, 50, 50, W, H)).toEqual({ s: 2, x: 0, y: 0 });
    expect(panBy(z, -1000, -1000, W, H)).toEqual({ s: 2, x: -W, y: -H });
  });

  it("does not move a picture that is not zoomed", () => {
    expect(panBy(ZOOM_NONE, 30, -30, W, H)).toEqual(ZOOM_NONE);
    expect(clampZoom({ s: 0.2, x: 5, y: 5 }, W, H)).toEqual(ZOOM_NONE);
  });
});

describe("toggleZoomAt", () => {
  it("goes in at the tap, and back out on the next", () => {
    const zin = toggleZoomAt(ZOOM_NONE, 200, 100, W, H);
    expect(zin.s).toBe(ZOOM_DOUBLE_TAP);
    expect(toggleZoomAt(zin, 10, 10, W, H)).toEqual(ZOOM_NONE);
  });
});
