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
