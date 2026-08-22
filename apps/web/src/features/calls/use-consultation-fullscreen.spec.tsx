import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useConsultationFullscreen } from "./use-consultation-fullscreen";

let fullscreenElement: Element | null = null;
const originalRequestFullscreen = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "requestFullscreen",
);
const originalExitFullscreen = Object.getOwnPropertyDescriptor(
  document,
  "exitFullscreen",
);
const originalFullscreenElement = Object.getOwnPropertyDescriptor(
  document,
  "fullscreenElement",
);

function Harness() {
  const { targetRef, fullscreen, fallbackFullscreen, toggleFullscreen } =
    useConsultationFullscreen<HTMLDivElement>();
  return (
    <div
      ref={targetRef}
      data-testid="workspace"
      data-fallback={String(fallbackFullscreen)}
    >
      <span>{fullscreen ? "Fullscreen active" : "Fullscreen inactive"}</span>
      <button type="button" onClick={() => void toggleFullscreen()}>
        Toggle fullscreen
      </button>
    </div>
  );
}

beforeEach(() => {
  fullscreenElement = null;
  document.body.style.overflow = "";
  document.documentElement.style.overflow = "";
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => fullscreenElement,
  });
});

afterEach(() => {
  if (originalRequestFullscreen) {
    Object.defineProperty(
      HTMLElement.prototype,
      "requestFullscreen",
      originalRequestFullscreen,
    );
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, "requestFullscreen");
  }
  if (originalExitFullscreen) {
    Object.defineProperty(document, "exitFullscreen", originalExitFullscreen);
  } else {
    Reflect.deleteProperty(document, "exitFullscreen");
  }
  if (originalFullscreenElement) {
    Object.defineProperty(
      document,
      "fullscreenElement",
      originalFullscreenElement,
    );
  } else {
    Reflect.deleteProperty(document, "fullscreenElement");
  }
});

describe("useConsultationFullscreen", () => {
  it("tracks native fullscreen entry and exit", async () => {
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      configurable: true,
      value: vi.fn(() => {
        fullscreenElement = screen.getByTestId("workspace");
        document.dispatchEvent(new Event("fullscreenchange"));
        return Promise.resolve();
      }),
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: vi.fn(() => {
        fullscreenElement = null;
        document.dispatchEvent(new Event("fullscreenchange"));
        return Promise.resolve();
      }),
    });
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Toggle fullscreen" }));
    await screen.findByText("Fullscreen active");

    fireEvent.click(screen.getByRole("button", { name: "Toggle fullscreen" }));
    await screen.findByText("Fullscreen inactive");
    expect(document.exitFullscreen).toHaveBeenCalledOnce();
  });

  it("uses a scroll-locked viewport fallback and exits it with Escape", async () => {
    Reflect.deleteProperty(HTMLElement.prototype, "requestFullscreen");
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Toggle fullscreen" }));
    await screen.findByText("Fullscreen active");
    expect(screen.getByTestId("workspace")).toHaveAttribute(
      "data-fallback",
      "true",
    );
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overflow).toBe("hidden");

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.getByText("Fullscreen inactive")).toBeVisible(),
    );
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
  });
});
