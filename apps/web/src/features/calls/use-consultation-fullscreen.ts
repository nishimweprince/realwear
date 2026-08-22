import { useEffect, useRef, useState } from "react";

export function useConsultationFullscreen<T extends HTMLElement>() {
  const targetRef = useRef<T>(null);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setNativeFullscreen(document.fullscreenElement === targetRef.current);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useEffect(() => {
    if (!fallbackFullscreen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFallbackFullscreen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [fallbackFullscreen]);

  const toggleFullscreen = async () => {
    const target = targetRef.current;
    if (!target) return;
    if (document.fullscreenElement === target) {
      await document.exitFullscreen();
      return;
    }
    if (fallbackFullscreen) {
      setFallbackFullscreen(false);
      return;
    }
    if (target.requestFullscreen) {
      try {
        await target.requestFullscreen();
        return;
      } catch {
        // Some browsers expose the API but reject arbitrary element
        // fullscreen; the fixed-viewport mode is the accessible fallback.
      }
    }
    setFallbackFullscreen(true);
  };

  return {
    targetRef,
    fullscreen: nativeFullscreen || fallbackFullscreen,
    fallbackFullscreen,
    toggleFullscreen,
  };
}
