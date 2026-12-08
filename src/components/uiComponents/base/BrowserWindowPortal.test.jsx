import { describe, it, expect, vi, afterEach } from "vitest";
import { render, waitFor, cleanup, fireEvent } from "@testing-library/react";
import { CacheProvider, ClassNames } from "@emotion/react";
import createCache from "@emotion/cache";
import { ChakraProvider, defaultSystem, Menu, Portal } from "@chakra-ui/react";
import { BrowserWindowPortal } from "./BrowserWindowPortal";
import { toaster } from "../../ui/toaster";

// A popped-out panel is rendered into a blank window, which gets the page's styles. In a
// production build emotion (Chakra) writes its rules with insertRule, so its <style> tags
// have no text: copying their text gave a popped-out window without Chakra's styles.

const cssOf = (doc) =>
  Array.from(doc.styleSheets)
    .flatMap((sheet) => Array.from(sheet.cssRules))
    .map((rule) => rule.cssText)
    .join("\n");

let frame;
const popupWindow = () => {
  frame = document.createElement("iframe");
  document.body.appendChild(frame);
  vi.spyOn(window, "open").mockReturnValue(frame.contentWindow);
  return frame.contentWindow;
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  frame?.remove();
  document.head.querySelectorAll("style[data-test]").forEach((s) => s.remove());
});

describe("BrowserWindowPortal", () => {
  it("copies rules written with insertRule (no text in the <style> tag)", async () => {
    const style = document.createElement("style");
    style.setAttribute("data-test", "");
    document.head.appendChild(style);
    style.sheet.insertRule(".from-insert-rule { color: red; }", 0);
    expect(style.textContent).toBe("");

    const win = popupWindow();
    render(<ChakraProvider value={defaultSystem}><BrowserWindowPortal title="Dice">content</BrowserWindowPortal></ChakraProvider>);
    await waitFor(() => expect(win.document.body.textContent).toContain("content"));
    expect(cssOf(win.document)).toContain(".from-insert-rule");
  });

  it("styles of the panel's own components land in the popped-out window", async () => {
    // The app's cache as in a production build: rules go in with insertRule.
    const appCache = createCache({ key: "app", speedy: true });
    const win = popupWindow();
    render(
      <ChakraProvider value={defaultSystem}><CacheProvider value={appCache}>
        <BrowserWindowPortal title="Dice">
          <ClassNames>{({ css }) => <div className={css({ outlineWidth: "7px" })}>styled</div>}</ClassNames>
        </BrowserWindowPortal>
      </CacheProvider></ChakraProvider>,
    );
    await waitFor(() => expect(win.document.body.textContent).toContain("styled"));
    expect(cssOf(win.document)).toContain("outline-width: 7px");
  });

  // Chakra mounts menus and dialogs on the page it's told about, the main one by default.
  it("opens a right-click menu in the popped-out window", async () => {
    const win = popupWindow();
    render(
      <ChakraProvider value={defaultSystem}>
        <BrowserWindowPortal title="Map">
          <Menu.Root>
            <Menu.ContextTrigger>trigger</Menu.ContextTrigger>
            <Portal>
              <Menu.Positioner>
                <Menu.Content>
                  <Menu.Item value="delete">Delete element</Menu.Item>
                </Menu.Content>
              </Menu.Positioner>
            </Portal>
          </Menu.Root>
        </BrowserWindowPortal>
      </ChakraProvider>,
    );
    await waitFor(() => expect(win.document.body.textContent).toContain("trigger"));

    const trigger = Array.from(win.document.querySelectorAll("button, [data-part='context-trigger']"))
      .find((el) => el.textContent === "trigger");
    fireEvent.contextMenu(trigger, { clientX: 40, clientY: 30 });

    await waitFor(() => expect(win.document.body.textContent).toContain("Delete element"));
    expect(document.body.textContent).not.toContain("Delete element");
  });

  // A notice raised while the popped-out window is in front (e.g. a card was blocked) shows
  // there too: the main window's Toaster is out of sight.
  it("shows toasts in the popped-out window", async () => {
    const win = popupWindow();
    render(
      <ChakraProvider value={defaultSystem}>
        <BrowserWindowPortal title="Card">card</BrowserWindowPortal>
      </ChakraProvider>,
    );
    await waitFor(() => expect(win.document.body.textContent).toContain("card"));

    toaster.create({ title: "Blocked by the sandbox", type: "warning" });

    await waitFor(() => expect(win.document.body.textContent).toContain("Blocked by the sandbox"));
    toaster.dismiss();
  });
});
