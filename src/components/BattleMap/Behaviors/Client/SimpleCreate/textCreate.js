import { ActiveTransportManager as WebSocketManagerInstance } from "../../../../../helpers/transport";
import DTOConverter from "../../../DTOConverter";

// The Text tool's typing (withSizing "fontSize"): a click, or a drag that sizes the letters,
// places the text and you type it right there. It's saved (element_add) when you're done:
// a click elsewhere on the map, Esc, or leaving the tool. Nothing typed, nothing saved.

export const textInProgress = (canvas) => Boolean(canvas?.textEditing);

/** Starts typing into a text placed on the canvas (not yet saved). */
export function startTextEditing(canvas, text) {
  finishTextEditing(canvas);
  canvas.textEditing = text;
  // Starts empty, the cursor where it was placed (no cache: an empty text has no size).
  text.set({ text: "", editable: true, selectable: false, evented: false, objectCaching: false });
  // Done typing: saved, and the stand-in taken off. Removed here, before fabric's own
  // "modified" event, which would otherwise send an update for an element with no id.
  text.on("editing:exited", () => {
    if (canvas.textEditing !== text) return;
    canvas.textEditing = null;
    const typed = typeof text.text === "string" && text.text.trim() !== "";
    canvas.remove(text);
    if (typed) {
      WebSocketManagerInstance.Send({ command: "element_add", data: DTOConverter.ConvertToDTO(text) });
    }
    canvas.requestRenderAll?.();
  });
  text.enterEditing();
  canvas.requestRenderAll?.();
}

/** Ends typing, saving what was typed. */
export function finishTextEditing(canvas) {
  const text = canvas?.textEditing;
  if (text?.isEditing) text.exitEditing();
  else if (text) canvas.textEditing = null;
}
