"use client";

import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { Magnetic } from "@/components/motion/magnetic";
import { Grain } from "@/components/site/grain";
import { TransitionLink } from "@/components/site/transition-link";
import { stageBridge } from "@/gl/bridge";
import { useHeroSource, useHeroWindow } from "@/gl/hooks";
import { accentOrDefault } from "@/lib/content/format";
import { gsap, useGSAP } from "@/lib/motion/gsap";
import { useSequenceState } from "@/lib/motion/home-sequence";
import { scrollToTarget } from "@/lib/motion/lenis-store";
import { useMotionAllowed } from "@/lib/motion/motion-prefs";
import { onSiteReady } from "@/lib/motion/site-ready";

import { DevReelProbe } from "./dev-reel-probe";
import { OperatorPrints } from "./operator-prints";
import { HERO_PILL, PlayReelButton } from "./play-reel-button";

export type HeroSlide = {
  slug: string;
  name: string;
  kind: string;
  year: string;
  accent: string | null;
  image: { src: string; width: number; height: number; alt: string; lqip: string | null } | null;
};

export type HeroPhoto = {
  src: string;
  width: number;
  height: number;
  alt: string;
  lqip: string | null;
  focalX: number | null;
  focalY: number | null;
};

export type HeroReel = {
  /** Modal source (with sound). */
  src: string;
  poster: string | null;
  title: string;
  /** Muted loops for the hero window (video mode); null = stills only. */
  hero: { large: string; small: string } | null;
  /** `number` follows the site's project numbering; `slug` links the chapter to its slide/case. */
  chapters: { label: string; startS: number; slug: string | null; number: string }[];
};

type Props = {
  slides: HeroSlide[];
  reel: HeroReel | null;
  /** h1 text, e.g. "Aditya Zulkarnaen" (set lowercase by CSS). */
  name: string;
  descriptor: [string, string];
  /** Rotating roles, lowercase ("full-stack developer"). Set on two lines: first word / the rest. */
  roles: string[];
  /** The operator's prints, shuffled left of the reel; empty = none. */
  photos: HeroPhoto[];
  /** Status line over the call to action ("Available for work"); admin-editable. */
  availability: string;
  devProbe: boolean;
};

const SLIDE_MS = 6000;
/** When no other cover is ready yet, look again this often. */
const RETRY_MS = 400;
/** How long each role holds before the next turns over. */
const ROLE_MS = 3200;
const pad = (n: number) => String(n).padStart(2, "0");
const timecode = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
};

/**
 * The next slide after `from` that can be shown right now: its cover has loaded in the
 * DOM (a failed or still-loading cover is skipped this round) and, with GL drawing, its
 * texture is uploaded. Caption, index, verb and timecode only ever change together with
 * a picture that is actually there.
 */
function nextReadySlide(root: HTMLElement | null, from: number, count: number): number | null {
  if (!root) return null;
  for (let k = 1; k < count; k++) {
    const i = (from + k) % count;
    const img = root.querySelector<HTMLImageElement>(`[data-slide="${i}"] img`);
    if (!img || !img.complete || !img.naturalWidth) continue;
    if (!stageBridge.slideReady(i)) continue;
    return i;
  }
  return null;
}

const noop = () => () => {};

/**
 * Which hero loop this page view may play: none with Save-Data (or before hydration) and none
 * on phones / coarse pointers (a 3.7 MB loop is most of a phone's page weight; the stills
 * cycle instead), else the 720p loop. Fixed for the page view.
 */
function useHeroVideoSize(enabled: boolean): "large" | "small" | null {
  return useSyncExternalStore(
    noop,
    () => {
      if (!enabled) return null;
      const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      if (conn?.saveData) return null;
      return window.matchMedia("(pointer: coarse), (max-width: 767px)").matches ? null : "large";
    },
    () => null,
  );
}

/** Index of the chapter playing at `t` (chapters sorted by start), or -1 before the first. */
function chapterAt(chapters: { startS: number }[], t: number): number {
  let at = -1;
  for (let i = 0; i < chapters.length; i++) if (chapters[i].startS <= t + 0.05) at = i;
  return at;
}

function Plus({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 11 11" aria-hidden="true" data-hud-fade className={`pointer-events-none absolute size-[11px] text-bone-400/70 ${className}`}>
      <path d="M5.5 0v11M0 5.5h11" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

/**
 * The hero, "projection booth".
 *
 * Featured covers cycle inside a small reel window at the centre of the room (stills
 * mode, 6s per slide). With the GL stage on, the stage draws the room (generative smoke)
 * and the window content itself (`useHeroSource` + the window rect); the DOM <img>s and
 * the CSS room stay underneath as the T0 / no-GL experience and fade out once GL draws.
 *
 * Reel video (P7) drops in through the same path: a reel with an encoded source turns the
 * pill into Play reel and the left HUD label into PLAY REEL. With hero loops encoded (and no
 * Save-Data / reduced motion) the window switches to video mode: the muted reel loop plays in
 * the window (and is the GL source), the slide follows the chapter on screen, and a
 * "Now playing: 0X / Project" chip under the window scrolls to that project's card.
 */
export function HeroProjector({ slides, reel, name, descriptor, roles, photos, availability, devProbe }: Props) {
  const [cycled, setIndex] = useState(0);
  const [roleIndex, setRoleIndex] = useState(0);
  const [visible, setVisible] = useState(true);
  const [chapter, setChapter] = useState(0);
  const [reelOpen, setReelOpen] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const motion = useMotionAllowed();
  const seq = useSequenceState();
  const videoSize = useHeroVideoSize(!!reel?.hero);
  const videoMode = videoSize !== null && motion;
  // Zooming out into the featured works, the reel parks on the lead project (slide 0),
  // so the frame lands on the card that shows the same cover.
  const parked = seq.active && seq.phase === "out";
  const videoLive = videoMode && !parked;
  const current = videoMode ? reel?.chapters[chapter] : undefined;
  const chapterSlide = current?.slug ? slides.findIndex((s) => s.slug === current.slug) : -1;
  const index = parked ? 0 : videoLive && chapterSlide >= 0 ? chapterSlide : cycled;
  const running = motion && visible && slides.length > 1 && !parked && !videoMode;

  useHeroSource(rootRef, {
    index,
    count: slides.length,
    accents: slides.map((s) => accentOrDefault(s.accent)),
    key: slides.map((s) => s.slug).join("|"),
    manualProgress: seq.active,
    video: videoLive,
  });

  // Video mode: the loop plays only while the hero is on screen, the tab is visible and the
  // reel dialog is closed.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const sync = () => {
      if (videoLive && visible && !reelOpen && document.visibilityState === "visible") v.play().catch(() => {});
      else v.pause();
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [videoLive, visible, reelOpen]);

  // Chapter chip + timecode follow the loop's playhead.
  const onReelTime = useCallback(
    (t: number) => {
      if (!reel) return;
      setChapter(Math.max(0, chapterAt(reel.chapters, t)));
      const text = timecode(t * 1000);
      rootRef.current?.querySelectorAll<HTMLElement>("[data-timecode]").forEach((n) => (n.textContent = text));
    },
    [reel],
  );
  useHeroWindow(windowRef);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Advance only to a slide whose cover is ready (see nextReadySlide). The timer lives in
  // a layout effect so Activity-hiding the page clears it synchronously.
  useLayoutEffect(() => {
    if (!running) return;
    let timer = 0;
    const advance = () => {
      if (document.visibilityState === "visible") {
        const next = nextReadySlide(rootRef.current, index, slides.length);
        if (next !== null) {
          setIndex(next);
          return;
        }
      }
      timer = window.setTimeout(advance, RETRY_MS);
    };
    timer = window.setTimeout(advance, SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [running, slides.length, index]);

  // Roles turn over on their own clock while the hero is on screen (not tied to the reel).
  const rolesRunning = motion && visible && !parked && roles.length > 1;
  useLayoutEffect(() => {
    if (!rolesRunning) return;
    const id = window.setInterval(() => setRoleIndex((i) => (i + 1) % roles.length), ROLE_MS);
    return () => window.clearInterval(id);
  }, [rolesRunning, roles.length]);

  // Reel playhead: slide start + time into the slide, written straight to the nodes
  // (HUD label and the fullscreen slate).
  useEffect(() => {
    const nodes = rootRef.current?.querySelectorAll<HTMLElement>("[data-timecode]");
    if (!nodes?.length || !running || videoMode) return;
    const base = index * SLIDE_MS;
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const text = timecode(base + Math.min(SLIDE_MS - 1, performance.now() - t0));
      for (const n of nodes) n.textContent = text;
    }, 250);
    return () => window.clearInterval(id);
  }, [index, running, videoMode]);

  // Entrance, once the curtain lifts: line draws out from the centre, the window opens
  // from it, the ring settles, words rise through their masks.
  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      if (document.documentElement.dataset.motion === "off") return;
      const q = gsap.utils.selector(root);
      const rise = q("[data-rise]");
      const fade = q("[data-hud-fade]");
      const win = windowRef.current;
      const print = printRef.current;
      // The print develops through the GL wave (and the DOM mask without GL) as the room opens.
      if (print) gsap.set(print, { "--dev": 0 });
      gsap.set(rise, { yPercent: 112 });
      gsap.set(fade, { autoAlpha: 0 });
      if (win) gsap.set(win, { "--reveal": 0 });
      return onSiteReady(() => {
        const tl = gsap.timeline({ delay: 0.1 });
        if (win) tl.to(win, { "--reveal": 1, duration: 1.25, ease: "expo" }, 0.4);
        if (print) tl.to(print, { "--dev": 1, duration: 2.2, ease: "power2.inOut" }, 0.6);
        tl.to(rise, { yPercent: 0, duration: 1.3, ease: "expo", stagger: 0.07 }, 0.5);
        tl.to(fade, { autoAlpha: 1, duration: 0.9, ease: "fluid", stagger: 0.035 }, 0.8);
      });
    },
    { scope: rootRef },
  );

  const slide = slides[index];
  const accent = slide?.accent ?? "var(--color-lilac-500)";
  const prevRole = (roleIndex - 1 + roles.length) % roles.length;
  // The button inside the window already says "Play reel"; the HUD names what the window is.
  const hudLabel = reel ? "Showreel" : "Now showing";

  const caseLink = slide ? (
    <TransitionLink
      href={`/work/${slide.slug}`}
      transition="to-case"
      className={HERO_PILL}
      data-cursor="view"
      data-cursor-label="Case"
      aria-label={`View case: ${slide.name}`}
    >
      View case
      <svg viewBox="0 0 12 12" aria-hidden="true" className="size-3">
        <path d="M2 6h8M6.5 2.5 10 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    </TransitionLink>
  ) : null;

  return (
    <section
      ref={rootRef}
      aria-labelledby="hero-title"
      className="group/hero relative isolate z-10 flex min-h-[max(100svh,640px)] flex-col overflow-clip px-gutter pt-[calc(var(--spacing-header)+1rem)] pb-[clamp(1.25rem,3svh,2.5rem)] md:block md:p-0"
      data-gl-hero
      data-hero-mode={videoMode ? "video" : "stills"}
      data-running={running || (videoLive && visible) || undefined}
      style={{ "--accent": accent } as React.CSSProperties}
    >
      {/* The room without GL (T0): deep teal pools + film grain. GL draws its own. */}
      <div
        aria-hidden="true"
        data-gl-media
        data-seq-room
        className="absolute inset-0 -z-10 bg-ink-950 bg-[radial-gradient(60%_55%_at_26%_36%,rgb(14_44_49/0.85),transparent_72%),radial-gradient(52%_48%_at_78%_64%,rgb(11_34_40/0.8),transparent_74%),radial-gradient(38%_30%_at_62%_16%,rgb(20_56_58/0.45),transparent_70%)]"
      >
        <Grain className="opacity-45" />
      </div>

      <div data-seq-out>
        <Plus className="top-[calc(var(--spacing-header)+0.75rem)] right-gutter max-md:hidden" />
      </div>

      {/* Top left: where and who. The name is the h1, set lowercase. */}
      <div data-seq-out className="order-1 pr-[calc(19vw+1rem)] md:absolute md:top-[calc(var(--spacing-header)+2rem)] md:left-gutter md:max-w-[46vw] md:pr-0">
        <p className="slate flex flex-wrap gap-x-4 text-bone-400">
          {descriptor.map((line) => (
            <span key={line} className="block overflow-clip">
              <span data-rise className="block">
                {line}
              </span>
            </span>
          ))}
        </p>
        <h1
          id="hero-title"
          className="mt-3 overflow-clip pb-[0.08em] text-[clamp(2rem,3.6vw,4rem)] leading-[0.95] font-light tracking-[-0.035em] text-bone-100 lowercase"
        >
          <span data-rise className="block">
            {name}
          </span>
        </h1>
      </div>

      {/* The operator's prints: a shuffling stack, left of the reel (top right on phones). */}
      {photos.length ? (
        <div
          data-seq-out
          className="absolute top-[calc(var(--spacing-header)+1.25rem)] right-gutter z-20 w-[19vw] [--pw:clamp(110px,min(11vw,22svh),210px)] md:top-[calc(50%-var(--pw)*0.625)] md:right-auto md:left-[calc(var(--spacing-gutter)+1rem)] md:w-(--pw)"
        >
          <div data-hud-fade>
            <div ref={printRef} style={{ "--dev": 1 } as React.CSSProperties}>
              <OperatorPrints photos={photos} name={name} running={motion && visible && !parked} />
            </div>
          </div>
        </div>
      ) : null}

      {/* The instrument: HUD line, reel window. */}
      <div data-seq-row className="pointer-events-none relative z-10 order-2 my-auto pt-16 pb-16 [--win:86vw] md:absolute md:inset-x-gutter md:top-1/2 md:my-0 md:-translate-y-1/2 md:p-0 [--cx:50%] md:[--win:clamp(300px,30vw,660px)] lg:[--cx:66%]">
        <div className="relative">
          <div data-seq-out className="pointer-events-none absolute inset-0">
          {/* HUD labels: along the line on desktop, above the window on phones. */}
          <div
            data-hud-fade
            className="slate pointer-events-none absolute bottom-[calc(50%+var(--win)*0.28125+0.75rem)] left-0 flex w-1/2 gap-3 tracking-[0.12em] text-bone-400 tabular-nums xl:right-[calc(100%-var(--cx)+var(--win)/2+2.75rem)] xl:bottom-[calc(50%+0.625rem)] xl:left-auto xl:w-auto xl:justify-between xl:tracking-[0.16em]"
          >
            <span className="text-bone-100">{hudLabel}</span>
          </div>
          <div
            data-hud-fade
            className="slate pointer-events-none absolute right-0 bottom-[calc(50%+var(--win)*0.28125+0.75rem)] flex w-1/2 justify-end gap-3 tracking-[0.12em] text-bone-400 tabular-nums xl:right-auto xl:bottom-[calc(50%+0.625rem)] xl:left-[calc(var(--cx)+var(--win)/2+2.75rem)] xl:w-auto xl:justify-between xl:tracking-[0.16em]"
          >
            <span className="text-bone-100">
              <span data-timecode>{timecode(index * SLIDE_MS)}</span> sec
            </span>
          </div>
          </div>

          <div data-seq-slot className="relative ml-[calc(var(--cx)-var(--win)/2)] aspect-video w-(--win)">
            {/* Absolute in a slot of the same size, so the home sequence can drive its box
                (left/top/width/height, --win-r) without moving anything around it. */}
            <div
              ref={windowRef}
              data-hero-window
              className="pointer-events-auto absolute inset-0 overflow-hidden rounded-[var(--win-r,14px)] [clip-path:inset(calc((1-var(--reveal,1))*50%)_0_round_var(--win-r,14px))]"
            >
              <div data-gl-media className="absolute inset-0 bg-ink-900" />
              {slides.map((s, i) =>
                s.image ? (
                  <div
                    key={s.slug}
                    className="group/slide absolute inset-0 opacity-0 transition-opacity duration-[1.8s] ease-io data-active:opacity-100"
                    data-active={i === index || undefined}
                    data-hero-still={i === 0 ? "" : undefined}
                    data-slide={i}
                    data-gl-media
                  >
                    <Image
                      src={s.image.src}
                      alt=""
                      fill
                      // The same <img> is the GL texture, and the home sequence zooms the
                      // window to fullscreen: request a full-width source, never a thumbnail.
                      sizes="100vw"
                      quality={75}
                      preload={i === 0}
                      fetchPriority={i === 0 ? "high" : "low"}
                      loading="eager"
                      placeholder={s.image.lqip ? "blur" : "empty"}
                      blurDataURL={s.image.lqip ?? undefined}
                      className="origin-[55%_30%] scale-[1.04] object-cover object-top brightness-[0.82] saturate-[0.8] motion-on:group-data-running/hero:group-data-active/slide:animate-ken-burns"
                    />
                  </div>
                ) : null,
              )}
              {videoMode && reel?.hero ? (
                <video
                  ref={videoRef}
                  data-hero-video
                  data-gl-media
                  data-active={videoLive || undefined}
                  className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-700 ease-io data-active:opacity-100"
                  src={videoSize === "small" ? reel.hero.small : reel.hero.large}
                  poster={reel.poster ?? undefined}
                  muted
                  loop
                  playsInline
                  preload="auto"
                  aria-hidden="true"
                  tabIndex={-1}
                  onTimeUpdate={(e) => onReelTime(e.currentTarget.currentTime)}
                />
              ) : null}
              <div data-gl-media className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_0_40px_rgb(0_0_0/0.45)]" />
            </div>

            <div data-seq-out className="pointer-events-none absolute inset-0">
            {(["-top-2.5 -left-2.5", "-top-2.5 -right-2.5", "-bottom-2.5 -left-2.5", "-bottom-2.5 -right-2.5"] as const).map((pos) => (
              <span key={pos} aria-hidden="true" data-hud-fade className={`absolute size-[3px] rounded-full bg-bone-100/80 ${pos}`} />
            ))}

            <div data-hud-fade className="pointer-events-none absolute inset-0 grid place-items-center">
              {reel ? (
                <PlayReelButton
                  src={reel.src}
                  poster={reel.poster}
                  title={reel.title}
                  chapters={reel.chapters.map((c) => ({ label: `${c.number} · ${c.label}`, startS: c.startS }))}
                  onOpenChange={setReelOpen}
                />
              ) : devProbe ? (
                <DevReelProbe fallback={caseLink} />
              ) : (
                caseLink
              )}
            </div>

            {slide ? (
              <div className="absolute inset-x-0 top-full mt-3.5 flex items-start justify-between gap-4" aria-live="off">
                {current ? (
                  <button
                    type="button"
                    data-hud-fade
                    data-cursor="view"
                    className="pointer-events-auto grid min-w-0 gap-1 text-left"
                    onClick={() => {
                      if (current.slug) scrollToTarget(`#work a[href="/work/${current.slug}"]`, { offset: -120 });
                    }}
                    aria-label={`Now playing ${current.number} / ${current.label}, show the project`}
                  >
                    <span className="slate text-bone-400">Now playing</span>
                    <span key={current.number} className="animate-fade-up truncate text-sm leading-tight font-medium text-bone-100">
                      <span className="tabular-nums">{current.number}</span> / {current.label}
                    </span>
                  </button>
                ) : (
                  <p className="min-w-0">
                    <span key={slide.slug} data-hud-fade className="grid animate-fade-up gap-1">
                      <span className="truncate text-sm leading-tight font-medium text-bone-100">{slide.name}</span>
                      <span className="slate truncate text-bone-400">
                        {slide.kind} · {slide.year}
                      </span>
                    </span>
                  </p>
                )}
                <p data-hud-fade className="slate shrink-0 text-bone-400 tabular-nums">
                  <span className="text-bone-100">{pad(index + 1)}</span> / {pad(slides.length)}
                </p>
              </div>
            ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom left: the role, large, turning over on its own clock. */}
      <div data-seq-out className="order-3 md:absolute md:bottom-[clamp(1.25rem,3.2svh,2.75rem)] md:left-gutter">
        <div>
          <p data-hud-fade className="slate text-bone-400">
            Working as
          </p>
          <p className="sr-only">{roles.join(", ")}</p>
          <p
            aria-hidden="true"
            className="mt-2 overflow-clip pb-[0.12em] text-[13vw] leading-[0.9] font-light tracking-[-0.045em] text-bone-100 md:-ml-[0.04em] md:text-[min(7vw,14svh)]"
          >
            <span data-rise className="grid">
              {roles.map((role, i) => {
                const state = i === roleIndex ? "active" : i === prevRole && roles.length > 1 ? "past" : "next";
                const [first, ...rest] = role.split(/\s+/);
                return (
                  <span
                    key={role}
                    data-state={state}
                    className="col-start-1 row-start-1 translate-y-[35%] opacity-0 transition-[translate,opacity] duration-500 ease-io data-[state=active]:translate-y-0 data-[state=active]:opacity-100 data-[state=active]:delay-[350ms] data-[state=active]:duration-[900ms] data-[state=active]:ease-fluid data-[state=next]:transition-none data-[state=past]:-translate-y-[25%]"
                  >
                    <span className="block">{first}</span>
                    <span className="block text-bone-400">{rest.join(" ")}</span>
                  </span>
                );
              })}
            </span>
          </p>
        </div>
      </div>

      {/* Bottom right, where a Z-read ends and level with the role: the one primary action
          (solid), its quieter alternative (a text link) and the status that makes it timely. */}
      <div
        data-seq-out
        className="order-4 mt-8 grid justify-items-start gap-4 md:absolute md:right-gutter md:bottom-[clamp(1.25rem,3.2svh,2.75rem)] md:mt-0 md:justify-items-end"
      >
        <p data-hud-fade className="slate flex items-center gap-2.5 text-bone-400">
          <span aria-hidden="true" className="relative grid size-2 place-items-center">
            <span className="absolute inset-0 rounded-full bg-lilac-500 motion-safe:animate-ping motion-safe:[animation-duration:2.4s]" />
            <span className="relative size-2 rounded-full bg-lilac-300" />
          </span>
          {availability}
        </p>
        <div data-hud-fade className="flex flex-wrap items-center gap-x-7 gap-y-4 md:flex-row-reverse">
          <Magnetic strength={0.25}>
            <a
              href="#contact"
              onClick={(e) => {
                e.preventDefault();
                history.replaceState(null, "", "#contact");
                scrollToTarget("#contact");
              }}
              className="group/cta relative isolate inline-flex h-14 items-center gap-4 overflow-hidden rounded-full bg-bone-100 pr-2 pl-7 text-[0.95rem] font-semibold tracking-[-0.01em] text-ink-950 shadow-[0_18px_40px_-18px_rgb(169_155_255/0.55)] transition-shadow duration-(--dur-base) ease-fluid before:absolute before:inset-0 before:-z-10 before:origin-left before:scale-x-0 before:rounded-full before:bg-lilac-300 before:transition-transform before:duration-(--dur-slow) before:ease-out-expo hover:shadow-[0_22px_50px_-16px_rgb(169_155_255/0.75)] hover:before:scale-x-100 focus-visible:before:scale-x-100"
            >
              Start a project
              <span
                aria-hidden="true"
                className="grid size-10 place-items-center rounded-full bg-ink-950 text-bone-100 transition-transform duration-(--dur-base) ease-fluid group-hover/cta:rotate-[-45deg]"
              >
                <svg viewBox="0 0 12 12" className="size-3.5">
                  <path d="M2 6h8M6.5 2.5 10 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
                </svg>
              </span>
            </a>
          </Magnetic>
          <TransitionLink href="/work" transition="nav-forward" className="slate link-underline text-bone-100">
            See all works
          </TransitionLink>
        </div>
      </div>

      {/* Fullscreen hold (home sequence): the reel's slate, bottom left. Hidden otherwise. */}
      {slide ? (
        <div
          data-seq-slate
          aria-hidden="true"
          className="pointer-events-none invisible absolute bottom-[clamp(1.25rem,3.2svh,2.75rem)] left-gutter z-20 flex max-w-[calc(100vw-2rem)] items-baseline gap-x-4 opacity-0"
        >
          <span className="truncate text-base leading-tight font-light tracking-[-0.01em] text-bone-100">{slide.name}</span>
          <span className="slate flex shrink-0 gap-3 text-bone-400 tabular-nums">
            <span className="text-bone-100">
              <span data-timecode>{timecode(index * SLIDE_MS)}</span> sec
            </span>
            <span>
              {pad(index + 1)} / {pad(slides.length)}
            </span>
          </span>
        </div>
      ) : null}
    </section>
  );
}
