// While a Draw tool is on (SimpleCreate mode), a drawing you could already select on the
// layer you draw on stays grabbable: pressing it moves it instead of starting a new shape.
// The map image, tokens and what's on other layers never are, so you can draw over them.
const DRAWN_TYPES = new Set(["rect", "circle", "ellipse", "polygon", "polyline", "path", "line", "triangle", "i-text", "text", "textbox"]);

export const isGrabbableDrawing = (object, canvas) =>
  Boolean(object)
  && object.beforeSimpleCreateSelectable === true
  && !object.isToken
  && DRAWN_TYPES.has(object.type)
  && (canvas.selectedLayer === undefined || object.layer === canvas.selectedLayer);
