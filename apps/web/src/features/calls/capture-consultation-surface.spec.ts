import { afterEach, describe, expect, it, vi } from "vitest";
import { captureConsultationSurface } from "./capture-consultation-surface";

function domRect(left: number, top: number, width: number, height: number) {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect;
}

function setRect(
  element: Element,
  left: number,
  top: number,
  width: number,
  height: number,
) {
  element.getBoundingClientRect = () => domRect(left, top, width, height);
}

function setVideoSize(video: HTMLVideoElement, width: number, height: number) {
  Object.defineProperties(video, {
    videoWidth: { configurable: true, value: width },
    videoHeight: { configurable: true, value: height },
  });
}

function canvasHarness() {
  const context = {
    scale: vi.fn(),
    fillRect: vi.fn(),
    save: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    restore: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    fillStyle: "",
    font: "",
    textBaseline: "alphabetic",
    textAlign: "start",
    imageSmoothingEnabled: false,
    imageSmoothingQuality: "low",
  };
  const blob = new Blob(["call-screen"], { type: "image/jpeg" });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
    (callback) => callback(blob),
  );
  return { context, blob };
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("captureConsultationSurface", () => {
  it("composes the shared screen and participant tiles without capturing outside media", async () => {
    const surface = document.createElement("section");
    surface.style.backgroundColor = "rgb(17, 47, 67)";
    setRect(surface, 100, 80, 1_000, 600);

    const sharedTile = document.createElement("div");
    sharedTile.dataset.mediaTile = "screen";
    sharedTile.style.backgroundColor = "black";
    setRect(sharedTile, 120, 130, 700, 500);
    const sharedVideo = document.createElement("video");
    sharedVideo.style.objectFit = "contain";
    setVideoSize(sharedVideo, 1_600, 900);
    setRect(sharedVideo, 120, 130, 700, 500);
    sharedTile.append(sharedVideo);

    const participantTile = document.createElement("div");
    participantTile.dataset.mediaTile = "participant";
    setRect(participantTile, 850, 130, 200, 200);
    const participantVideo = document.createElement("video");
    participantVideo.style.objectFit = "cover";
    setVideoSize(participantVideo, 1_920, 1_080);
    setRect(participantVideo, 850, 130, 200, 200);
    participantTile.append(participantVideo);

    const label = document.createElement("span");
    label.dataset.consultationCaptureText = "true";
    label.textContent = "Presenter · Screen";
    label.style.color = "white";
    setRect(label, 135, 585, 160, 28);

    surface.append(sharedTile, participantTile, label);
    document.body.append(surface);

    const outsideVideo = document.createElement("video");
    setVideoSize(outsideVideo, 640, 480);
    setRect(outsideVideo, 0, 0, 640, 480);
    document.body.append(outsideVideo);
    const { context, blob } = canvasHarness();

    await expect(captureConsultationSurface(surface)).resolves.toBe(blob);

    expect(context.drawImage).toHaveBeenCalledTimes(2);
    expect(context.drawImage.mock.calls[0]?.[0]).toBe(sharedVideo);
    expect(context.drawImage.mock.calls[1]?.[0]).toBe(participantVideo);
    expect(context.drawImage).not.toHaveBeenCalledWith(
      outsideVideo,
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
    expect(context.fillText).toHaveBeenCalledWith(
      "Presenter · Screen",
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("rejects capture when the call surface is not rendered", async () => {
    const surface = document.createElement("section");
    setRect(surface, 0, 0, 0, 0);

    await expect(captureConsultationSurface(surface)).rejects.toThrow(
      "call screen is not available",
    );
  });
});
