import { toaster } from "../components/ui/toaster";
import UtilityHelper from "./UtilityHelper";

// "Copy id" in right-click menus: an entity's id for an action's field (MapId, CardId, ...),
// a RunScript or an AI chat. Without the clipboard API (an http page), a prompt to copy from.
export function copyId(id) {
  if (!id) return;
  const text = String(id);
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => toaster.create(UtilityHelper.GenerateCopiedToast()),
      () => window.prompt("Copy to clipboard: Ctrl+C, Enter", text));
  } else {
    window.prompt("Copy to clipboard: Ctrl+C, Enter", text);
  }
}

export default copyId;
