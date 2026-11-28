"use client";

import { useEffect, useRef } from "react";

import { getLenis } from "@/lib/motion/lenis-store";

const MIN_THUMB = 40;
const IDLE_MS = 1200;

/** Move the page to `y`: through Lenis when it runs (so it doesn't fight its own target). */
function scrollPage(y: number, smooth: boolean) {
  const lenis = getLenis();
  if (lenis) lenis.scrollTo(y, smooth ? { duration: 1.1 } : { immediate: true, force: true });
  else window.scrollTo({ top: y, behavior: smooth ? "smooth" : "auto" });
}

/**
 * The page's scrollbar: a thin rail floating at the right edge, 60% of the viewport tall and
 * centred, with a lilac thumb sized to the visible share of the page. It brightens while the
 * page moves or the pointer is near, and fades back when idle. Drag the thumb, or click the
 * rail to glide there. The native root scrollbar is hidden in site.css; keyboard, wheel and
 * touch scrolling are untouched, so the rail is decorative for assistive tech.
 */
export function FloatScrollbar() {
  const railRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const rail = railRef.current;
    const thumb = thumbRef.current;
    if (!rail || !thumb) return;
    const root = document.documentElement;

    let raf = 0;
    let idle = 0;
    let thumbH = MIN_THUMB;
    let travel = 0;
    let max = 0;

    const measure = () => {
      const track = rail.clientHeight;
      max = Math.max(0, root.scrollHeight - window.innerHeight);
      thumbH = Math.max(MIN_THUMB, Math.round(track * Math.min(1, window.innerHeight / root.scrollHeight)));
      travel = track - thumbH;
      thumb.style.height = `${thumbH}px`;
      rail.dataset.hidden = max < 8 ? "true" : "";
    };
    const paint = () => {
      raf = 0;
      measure();
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      thumb.style.transform = `translate3d(0, ${(p * travel).toFixed(1)}px, 0)`;
    };
    const wake = () => {
      rail.dataset.active = "true";
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        if (rail.dataset.dragging !== "true") rail.dataset.active = "";
      }, IDLE_MS);
    };
    const onScroll = () => {
      raf ||= requestAnimationFrame(paint);
      wake();
    };

    // Drag the thumb.
    let startY = 0;
    let startScroll = 0;
    const onThumbDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      thumb.setPointerCapture(e.pointerId);
      startY = e.clientY;
      startScroll = window.scrollY;
      rail.dataset.dragging = "true";
      wake();
    };
    const onThumbMove = (e: PointerEvent) => {
      if (rail.dataset.dragging !== "true" || travel <= 0) return;
      scrollPage(startScroll + ((e.clientY - startY) / travel) * max, false);
    };
    const onThumbUp = (e: PointerEvent) => {
      if (thumb.hasPointerCapture(e.pointerId)) thumb.releasePointerCapture(e.pointerId);
      rail.dataset.dragging = "";
      wake();
    };
    // Click the rail: centre the thumb on that point.
    const onRailDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.target === thumb || travel <= 0) return;
      const r = rail.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (e.clientY - r.top - thumbH / 2) / travel));
      scrollPage(p * max, true);
      wake();
    };

    paint();
    // Content height changes (images, sections mounting) without a scroll.
    const ro = new ResizeObserver(() => (raf ||= requestAnimationFrame(paint)));
    ro.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    thumb.addEventListener("pointerdown", onThumbDown);
    thumb.addEventListener("pointermove", onThumbMove);
    thumb.addEventListener("pointerup", onThumbUp);
    thumb.addEventListener("pointercancel", onThumbUp);
    rail.addEventListener("pointerdown", onRailDown);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(idle);
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      thumb.removeEventListener("pointerdown", onThumbDown);
      thumb.removeEventListener("pointermove", onThumbMove);
      thumb.removeEventListener("pointerup", onThumbUp);
      thumb.removeEventListener("pointercancel", onThumbUp);
      rail.removeEventListener("pointerdown", onRailDown);
    };
  }, []);

  return (
    <div
      ref={railRef}
      aria-hidden="true"
      className="group/rail fixed top-[20svh] right-1 z-70 h-[60svh] w-4 cursor-pointer touch-none opacity-45 transition-opacity duration-500 select-none hover:opacity-100 data-[active=true]:opacity-100 data-[hidden=true]:hidden pointer-coarse:pointer-events-none pointer-coarse:right-0.5 [html[data-scroll-locked]_&]:opacity-0"
    >
      {/* The rail line. */}
      <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 rounded-full bg-bone-100/12" />
      {/* The thumb: a lilac pill that widens while held or hovered. */}
      <div
        ref={thumbRef}
        className="absolute top-0 left-1/2 w-1 -translate-x-1/2 cursor-grab rounded-full bg-lilac-500 shadow-[0_0_12px_rgb(169_155_255/0.45)] transition-[width] duration-300 ease-fluid will-change-transform group-hover/rail:w-1.5 group-data-[dragging=true]/rail:w-1.5 group-data-[dragging=true]/rail:cursor-grabbing"
      />
    </div>
  );
}
