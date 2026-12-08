import { describe, it, expect } from "vitest";
import { sizeLabelAt, sizeLabelFontSize, sizeLabelStyle } from "./sizeLabel";

describe("size label (Measure and Area alike)", () => {
  it("is sized to the grid, never tiny, and to a default grid without one", () => {
    expect(sizeLabelFontSize(50)).toBe(20);
    expect(sizeLabelFontSize(100)).toBe(40);
    expect(sizeLabelFontSize(10)).toBe(12);
    expect(sizeLabelFontSize(undefined)).toBe(20);
  });

  it("is bold white outlined in dark, the outline under the letters", () => {
    expect(sizeLabelStyle(50)).toMatchObject({ fill: "white", fontWeight: "bold", paintFirst: "stroke", selectable: false, evented: false });
  });

  it("sits just below and right of the pointer", () => {
    expect(sizeLabelAt({ x: 100, y: 200 }, 50)).toEqual({ left: 110, top: 210 });
  });
});

describe("measure label template", () => {
  // A stand-in 2D context: jsdom has none, and fabric measures text with it.
  const ctx = new Proxy({ measureText: (t) => ({ width: String(t).length * 10 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });

  it("is copied into a working label for each measurement (a fabric.Text template broke measuring)", async () => {
    const { fabric } = await import("fabric");
    const { sizeLabelTemplate } = await import("./sizeLabel");
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = () => ctx;
    try {
      const label = await new Promise((done, fail) => {
        try { fabric.util.enlivenObjects([sizeLabelTemplate()], ([made]) => done(made)); } catch (e) { fail(e); }
      });
      label.set({ ...sizeLabelStyle(50), text: "35 × 20 ft" });
      expect(label.type).toBe("text");
      expect(JSON.parse(JSON.stringify(label))).toMatchObject({ type: "text", text: "35 × 20 ft", fill: "white" });
    } finally {
      HTMLCanvasElement.prototype.getContext = getContext;
    }
  });
});
