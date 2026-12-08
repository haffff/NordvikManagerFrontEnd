import { describe, it, expect } from "vitest";
import { fabric } from "fabric";
import { installMapObjectFields } from "./mapObjectFields";

installMapObjectFields(fabric);
installMapObjectFields(fabric); // a second map loaded: not wrapped twice

// A text as saved, without measuring it (jsdom has no canvas to measure with).
const savedText = (props) => {
  const text = Object.create(fabric.IText.prototype);
  Object.assign(text, { text: "Here be dragons", styles: {}, ...props });
  return JSON.parse(JSON.stringify(text));
};

describe("map object fields", () => {
  it("a text keeps its font, and the rest of what fabric saves for a text", () => {
    const saved = savedText({ fontFamily: "'Courier New', Courier, monospace", fontWeight: "bold", textAlign: "center", fontSize: 30, id: "t1" });

    expect(saved).toMatchObject({
      type: "i-text", text: "Here be dragons", fontFamily: "'Courier New', Courier, monospace",
      fontWeight: "bold", textAlign: "center", fontSize: 30, id: "t1",
    });
  });

  it("other types keep their own fields and get the map's", () => {
    const rect = new fabric.Rect({ width: 10, height: 10, rx: 4 });
    Object.assign(rect, { id: "r1", gmOnly: true, layer: 3 });

    expect(JSON.parse(JSON.stringify(rect))).toMatchObject({ type: "rect", rx: 4, id: "r1", gmOnly: true, name: "rect" });
  });
});
