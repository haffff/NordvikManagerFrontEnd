import { vi, describe, it, expect, beforeEach } from "vitest";
import { fabric } from "fabric";

const sendMock = vi.fn();
vi.mock("../../../../../helpers/transport", () => ({
  ActiveTransportManager: { Send: (...args) => sendMock(...args) },
}));

import { eraseAt, isErasable, strokeHit } from "./paintEraser";
import { PERM } from "../../../Helpers/permissionBits";

// A horizontal stroke from (100,100) to (300,100), 4 wide, as Paint saves it.
const stroke = (extra = {}) =>
  Object.assign(new fabric.Path("M 100 100 L 200 100 L 300 100", { strokeWidth: 4, fill: null, stroke: "red" }), {
    id: "s1",
    layer: 1,
    permission: PERM.ALL,
    ...extra,
  });

const canvasWith = (...objects) => ({ selectedLayer: 1, getZoom: () => 1, getObjects: () => objects });

describe("paint eraser: which strokes the pointer is on", () => {
  it("is on the stroke along its whole line, its width and the eraser's reach included", () => {
    const s = stroke();
    expect(strokeHit(s, { x: 150, y: 100 }, 0)).toBe(true);
    expect(strokeHit(s, { x: 290, y: 109 }, 8)).toBe(true);
    expect(strokeHit(s, { x: 200, y: 120 }, 8)).toBe(false);
    // Inside its bounding box isn't enough for a diagonal one.
    const diagonal = new fabric.Path("M 0 0 L 100 100", { strokeWidth: 2 });
    expect(strokeHit(diagonal, { x: 90, y: 10 }, 8)).toBe(false);
    expect(strokeHit(diagonal, { x: 50, y: 52 }, 8)).toBe(true);
  });

  it("follows the stroke once it was moved and scaled", () => {
    const s = stroke();
    s.set({ left: s.left + 50, top: s.top + 200, scaleX: 2, scaleY: 2 });
    s.setCoords();
    expect(strokeHit(s, { x: 150, y: 100 }, 4)).toBe(false);
    expect(strokeHit(s, { x: s.getCenterPoint().x, y: s.getCenterPoint().y }, 4)).toBe(true);
  });
});

describe("paint eraser: what it may remove", () => {
  it("only saved paint strokes on the layer being painted on, that you may remove", () => {
    const canvas = canvasWith();
    expect(isErasable(stroke(), canvas)).toBe(true);
    expect(isErasable(stroke({ layer: 2 }), canvas)).toBe(false);
    expect(isErasable(stroke({ permission: PERM.SEE | PERM.EDIT }), canvas)).toBe(false);
    expect(isErasable(stroke({ previewId: "sketch" }), canvas)).toBe(false);
    expect(isErasable(stroke({ id: undefined }), canvas)).toBe(false);
    expect(isErasable(stroke({ isToken: true }), canvas)).toBe(false);
    expect(isErasable(new fabric.Rect({ width: 10, height: 10 }), canvas)).toBe(false);
  });
});

describe("paint eraser: erasing", () => {
  beforeEach(() => sendMock.mockClear());

  it("asks the server to remove each stroke it passes over, once", () => {
    const a = stroke({ id: "a" });
    const b = stroke({ id: "b", layer: 2 });
    const canvas = canvasWith(a, b);

    expect(eraseAt(canvas, { x: 150, y: 101 })).toBe(1);
    eraseAt(canvas, { x: 160, y: 101 });

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledWith({ command: "element_remove", data: { id: "a" } });
  });

  it("reaches as far on screen whatever the zoom", () => {
    const canvas = { ...canvasWith(stroke()), getZoom: () => 4 };
    // 6 map px off the line is 24 screen px at 4x: too far.
    expect(eraseAt(canvas, { x: 150, y: 108 })).toBe(0);
  });
});
