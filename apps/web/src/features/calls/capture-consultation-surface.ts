const MAX_CAPTURE_PIXELS = 8_294_400;

function numericStyle(value: string) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function relativeRect(element: Element, surfaceRect: DOMRect) {
  const rect = element.getBoundingClientRect();
  return {
    x: rect.left - surfaceRect.left,
    y: rect.top - surfaceRect.top,
    width: rect.width,
    height: rect.height,
  };
}

function paintBackground(
  context: CanvasRenderingContext2D,
  element: Element,
  rect: { x: number; y: number; width: number; height: number },
) {
  const background = window.getComputedStyle(element).backgroundColor;
  if (!background || background === "rgba(0, 0, 0, 0)") return;
  context.fillStyle = background;
  context.fillRect(rect.x, rect.y, rect.width, rect.height);
}

function drawVideoFrame(
  context: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  rect: { x: number; y: number; width: number; height: number },
) {
  if (!video.videoWidth || !video.videoHeight || !rect.width || !rect.height) {
    return;
  }

  const fit = window.getComputedStyle(video).objectFit;
  const scale =
    fit === "contain"
      ? Math.min(rect.width / video.videoWidth, rect.height / video.videoHeight)
      : Math.max(
          rect.width / video.videoWidth,
          rect.height / video.videoHeight,
        );
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;

  context.drawImage(
    video,
    rect.x + (rect.width - width) / 2,
    rect.y + (rect.height - height) / 2,
    width,
    height,
  );
}

function paintText(
  context: CanvasRenderingContext2D,
  element: HTMLElement,
  surfaceRect: DOMRect,
) {
  const text = element.textContent?.replace(/\s+/g, " ").trim();
  if (!text) return;
  const rect = relativeRect(element, surfaceRect);
  if (!rect.width || !rect.height) return;
  const style = window.getComputedStyle(element);

  paintBackground(context, element, rect);
  context.fillStyle = style.color || "#ffffff";
  context.font = `${style.fontWeight || "400"} ${style.fontSize || "12px"} ${style.fontFamily || "sans-serif"}`;
  context.textBaseline = "middle";
  context.textAlign = style.textAlign === "right" ? "right" : "left";
  const paddingLeft = numericStyle(style.paddingLeft);
  const paddingRight = numericStyle(style.paddingRight);
  const x =
    context.textAlign === "right"
      ? rect.x + rect.width - paddingRight
      : rect.x + paddingLeft;
  context.fillText(
    text,
    x,
    rect.y + rect.height / 2,
    Math.max(0, rect.width - paddingLeft - paddingRight),
  );
}

function canvasBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob(
        (result) =>
          result
            ? resolve(result)
            : reject(new Error("Call screen capture failed")),
        "image/jpeg",
        0.9,
      );
    } catch {
      reject(new Error("Call screen capture failed"));
    }
  });
}

/**
 * Captures the media surface using its rendered tile geometry. Drawing the
 * WebRTC video frames directly avoids browser DOM-screenshot limitations and
 * keeps controls, chat, evidence, and the surrounding route out of the image.
 */
export async function captureConsultationSurface(surface: HTMLElement) {
  const surfaceRect = surface.getBoundingClientRect();
  if (!surfaceRect.width || !surfaceRect.height) {
    throw new Error("The call screen is not available to capture");
  }

  const preferredScale = Math.min(window.devicePixelRatio || 1, 2);
  const pixelLimitedScale = Math.sqrt(
    MAX_CAPTURE_PIXELS / (surfaceRect.width * surfaceRect.height),
  );
  const scale = Math.min(preferredScale, pixelLimitedScale);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(surfaceRect.width * scale));
  canvas.height = Math.max(1, Math.round(surfaceRect.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Call screen capture is unavailable");

  context.scale(scale, scale);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  const surfaceStyle = window.getComputedStyle(surface);
  context.fillStyle =
    surfaceStyle.backgroundColor === "rgba(0, 0, 0, 0)"
      ? "#112f43"
      : surfaceStyle.backgroundColor;
  context.fillRect(0, 0, surfaceRect.width, surfaceRect.height);

  for (const tile of surface.querySelectorAll<HTMLElement>(
    "[data-media-tile]",
  )) {
    const tileRect = relativeRect(tile, surfaceRect);
    context.save();
    context.beginPath();
    context.rect(tileRect.x, tileRect.y, tileRect.width, tileRect.height);
    context.clip();
    paintBackground(context, tile, tileRect);
    const video = tile.querySelector<HTMLVideoElement>("video");
    if (video) {
      drawVideoFrame(context, video, relativeRect(video, surfaceRect));
    }
    context.restore();
  }

  for (const text of surface.querySelectorAll<HTMLElement>(
    "[data-consultation-capture-text]",
  )) {
    paintText(context, text, surfaceRect);
  }

  return canvasBlob(canvas);
}
