import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("../../helpers/transport", () => ({
  ActiveWebHelper: { getResourceBlobAsync: vi.fn() },
}));

import { ActiveWebHelper } from "../../helpers/transport";
import ResourceImage from "./ResourceImage";

const renderImage = (props) =>
  render(
    <ChakraProvider value={defaultSystem}>
      <ResourceImage id="r1" alt="thumb" {...props} />
    </ChakraProvider>
  );

describe("ResourceImage", () => {
  beforeEach(() => {
    globalThis.URL.createObjectURL = vi.fn(() => "blob:thumb");
    globalThis.URL.revokeObjectURL = vi.fn();
    ActiveWebHelper.getResourceBlobAsync.mockResolvedValue(new Blob(["x"], { type: "image/png" }));
  });

  // Dragging a Materials thumbnail onto the map used to drop the picture there as a new file.
  it("isn't draggable, so the picture can't be dropped elsewhere", async () => {
    renderImage({ thumbnail: true });

    const img = await screen.findByAltText("thumb");
    expect(img.getAttribute("src")).toBe("blob:thumb");
    expect(img.getAttribute("draggable")).toBe("false");
  });

  it("is draggable when the caller says so", async () => {
    renderImage({ draggable: true });

    await waitFor(() => expect(screen.getByAltText("thumb").getAttribute("draggable")).toBe("true"));
  });
});
