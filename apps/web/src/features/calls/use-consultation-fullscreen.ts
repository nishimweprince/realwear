import { useEffect, useRef, useState } from "react";

export function useConsultationFullscreen<T extends HTMLElement>() {
  const targetRef = useRef<T>(null);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = document.fullscreenElement === targetRef.current;
      setNativeFullscreen(active);
      if (active) setFallbackFullscreen(false);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useEffect(() => {
    if (!fallbackFullscreen) return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFallbackFullscreen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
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
        // fullscreenchange is authoritative, but updating here prevents one
        // content-sized frame after the browser has already entered fullscreen.
        setNativeFullscreen(true);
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
