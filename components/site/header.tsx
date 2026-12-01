"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";

import { gsap } from "@/lib/motion/gsap";
import { lockScroll, scrollToTarget, unlockScroll } from "@/lib/motion/lenis-store";

import { LocalTime } from "./local-time";
import { LogoMark } from "./logo-mark";
import { TransitionLink } from "./transition-link";

/** Home sections in page order. Everywhere they point at home; the full index is /work. */
const SECTIONS = [
  { id: "intro", label: "Intro" },
  { id: "work", label: "Work" },
  { id: "clients", label: "Clients" },
  { id: "about", label: "About" },
  { id: "experience", label: "Experience" },
  { id: "achievements", label: "Awards" },
  { id: "stack", label: "Stack" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"] | "contact";

/** "intro" is the hero: the top of home, no element id (it is what is read before #work). */

const hrefOf = (id: SectionId) => (id === "intro" ? "/" : `/#${id}`);
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Which home section is under the reading line (40% down the viewport): the last one whose
 * top has passed it; "intro" (the hero) above the first.
 */
function useActiveSection(enabled: boolean): SectionId | null {
  const [active, setActive] = useState<SectionId | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const ids: SectionId[] = [...SECTIONS.map((s) => s.id).filter((id) => id !== "intro"), "contact"];
    const els = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
    // A 1px reading line 40% down the viewport: the section it crosses is the one being read.
    // The observer reports crossings without forcing a layout on every scroll frame.
    const crossing = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) crossing.add(e.target.id);
          else crossing.delete(e.target.id);
        }
        const at = [...ids].reverse().find((id) => crossing.has(id));
        setActive((at as SectionId | undefined) ?? "intro");
      },
      { rootMargin: "-40% 0px -60% 0px", threshold: 0 },
    );
    for (const el of els) io.observe(el);
    return () => io.disconnect();
  }, [enabled]);
  return enabled ? active : null;
}

/** Scrolling down past the hero folds the island; scrolling up (or the top of the page) opens it. */
function useFolded(): boolean {
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let raf = 0;
    const read = () => {
      raf = 0;
      const y = window.scrollY;
      const dy = y - last;
      if (Math.abs(dy) < 6) return;
      last = y;
      setFolded(dy > 0 && y > window.innerHeight * 0.6);
    };
    const onScroll = () => {
      raf ||= requestAnimationFrame(read);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return folded;
}

export type NavWork = { slug: string; name: string };

type Props = { shortName: string; timezone: string; location: string; works: NavWork[] };

/** Where the reader is: the one-page home, the work index, a case page, or anything else (404). */
type Route = "home" | "index" | "case" | "other";

function routeOf(pathname: string): Route {
  if (pathname === "/") return "home";
  if (pathname === "/work") return "index";
  if (pathname.startsWith("/work/")) return "case";
  return "other";
}

/**
 * Site header: wordmark left, a floating "island" centred, local time and the Contact call to
 * action right. The island follows the route:
 *
 * - home: a scroll-spy of the sections; a soft lilac marker slides under the one being read.
 *   Scrolling down folds it to that section ("04 Experience"); scrolling up, hovering or
 *   focusing opens it again.
 * - /work: a crumb back home and where you are (All works, with the project count).
 * - /work/[slug]: back to All works, previous / next project and "03/14 Name"; it folds to the
 *   position while scrolling down, like home.
 *
 * Below xl: a Menu button and a full-screen index (sections, All works, and on a case page its
 * previous / next).
 */
export function Header({ shortName, timezone, location, works }: Props) {
  const pathname = usePathname();
  const route = routeOf(pathname);
  const home = route === "home";
  const sectionsIsland = route === "home" || route === "other";

  // On a case page: its place in the index and its neighbours (the index wraps around).
  const slug = route === "case" ? decodeURIComponent(pathname.slice("/work/".length).split("/")[0] ?? "") : null;
  const caseIndex = slug ? works.findIndex((w) => w.slug === slug) : -1;
  const caseWork = caseIndex >= 0 ? works[caseIndex] : null;
  const total = works.length;
  const prev = caseWork && total > 1 ? works[(caseIndex - 1 + total) % total] : null;
  const next = caseWork && total > 1 ? works[(caseIndex + 1) % total] : null;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const fullRef = useRef<HTMLDivElement>(null);
  const compactRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(false);
  const [marker, setMarker] = useState<{ x: number; w: number } | null>(null);
  const [widths, setWidths] = useState<{ full: number; compact: number } | null>(null);

  const active = useActiveSection(home);
  const folded = useFolded();
  const current: SectionId | null = home ? active : null;
  const index = SECTIONS.findIndex((s) => s.id === current);
  const currentItem = index >= 0 ? SECTIONS[index] : null;
  const collapsed = folded && !hover && ((home && currentItem !== null) || caseWork !== null);

  // Close the menu when Activity hides this tree or the route changes.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, [pathname]);

  // Marker under the current link; island widths for the fold (measured, so it animates).
  useLayoutEffect(() => {
    const item = currentItem ? listRef.current?.querySelector<HTMLElement>(`[data-nav="${currentItem.id}"]`)?.closest("li") : null;
    setMarker(item ? { x: item.offsetLeft, w: item.offsetWidth } : null);
    const measure = () => {
      const full = fullRef.current?.scrollWidth ?? 0;
      const compact = compactRef.current?.scrollWidth ?? 0;
      if (full && compact) setWidths({ full, compact });
    };
    measure();
    document.fonts?.ready.then(measure);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [currentItem, route, caseWork]);

  const openMenu = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    setOpen(true);
    lockScroll("menu");
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo(
        dialog.querySelectorAll("[data-menu-item]"),
        { yPercent: 110 },
        { yPercent: 0, duration: 1, ease: "expo", stagger: 0.05, delay: 0.1 },
      );
    }
  };

  const onClose = () => {
    setOpen(false);
    unlockScroll("menu");
  };

  const closeMenu = () => {
    const dialog = dialogRef.current;
    if (!dialog?.open) return;
    dialog.close();
    // The dialog's close event fires a task later; Lenis ignores scrollTo while stopped, so
    // release the lock now or the jump below never happens.
    onClose();
  };

  const onSectionClick = (e: MouseEvent<HTMLAnchorElement>, id: SectionId) => {
    closeMenu();
    if (!home) return;
    e.preventDefault();
    if (id === "intro") {
      history.replaceState(null, "", "/");
      scrollToTarget("#main");
      return;
    }
    history.replaceState(null, "", `#${id}`);
    scrollToTarget(`#${id}`);
  };

  return (
    <header
      className="pointer-events-none fixed inset-x-0 top-0 z-60 flex items-center justify-between gap-4 px-gutter py-3.5 *:pointer-events-auto before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:-z-10 before:h-28 before:bg-linear-to-b before:from-ink-950/75 before:via-ink-950/30 before:to-transparent"
      style={{ viewTransitionName: "site-header" }}
    >
      <TransitionLink
        href="/"
        transition="nav-back"
        className="group/home inline-flex h-11 items-center gap-2.5 text-bone-100"
        aria-label={`${shortName}, home`}
      >
        <LogoMark className="size-7 text-bone-100" />
        <span className="slate transition-colors duration-(--dur-fast) group-hover/home:text-lilac-300">{shortName}</span>
      </TransitionLink>

      {/* The island. */}
      <nav
        aria-label="Sections"
        className="glass absolute top-3.5 left-1/2 hidden h-11 -translate-x-1/2 overflow-hidden rounded-full transition-[width] duration-500 ease-fluid xl:block"
        style={widths ? { width: collapsed ? widths.compact : widths.full } : undefined}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHover(false);
        }}
      >
        <div
          ref={fullRef}
          className="absolute top-0 left-0 flex h-full w-max items-center px-1.5 transition-[opacity,filter] duration-300 data-collapsed:pointer-events-none data-collapsed:opacity-0 data-collapsed:blur-[3px]"
          data-collapsed={collapsed || undefined}
        >
          {sectionsIsland ? (
            <ul ref={listRef} className="relative flex">
              {marker ? (
                <li
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 h-9 rounded-full bg-lilac-500/14 shadow-[inset_0_0_0_1px_rgb(169_155_255/0.32)] transition-[translate,width] duration-500 ease-fluid"
                  style={{ translate: `${marker.x}px 0`, width: marker.w }}
                />
              ) : null}
              {SECTIONS.map((s, i) => (
                <li key={s.id} className="relative">
                  <TransitionLink
                    href={hrefOf(s.id)}
                    transition="nav-back"
                    data-nav={s.id}
                    className="slate inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-bone-400 transition-colors duration-(--dur-fast) hover:text-bone-100 aria-[current=true]:text-bone-100"
                    aria-current={current === s.id ? "true" : undefined}
                    onClick={(e) => onSectionClick(e, s.id)}
                  >
                    <span className="text-[0.85em] text-lilac-500/80 tabular-nums">{pad(i + 1)}</span>
                    {s.label}
                  </TransitionLink>
                </li>
              ))}
            </ul>
          ) : (
            <RouteIsland route={route} total={total} index={caseIndex} work={caseWork} prev={prev} next={next} />
          )}
        </div>
        <div
          ref={compactRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 flex h-full w-max items-center gap-2.5 px-5 opacity-0 transition-opacity duration-300 data-collapsed:opacity-100 data-collapsed:delay-150"
          data-collapsed={collapsed || undefined}
        >
          {caseWork ? (
            <>
              <span className="slate text-lilac-500 tabular-nums">
                {pad(caseIndex + 1)}/{pad(total)}
              </span>
              <span className="slate max-w-[16rem] truncate text-bone-100">{caseWork.name}</span>
            </>
          ) : (
            <>
              <span className="slate text-lilac-500 tabular-nums">{pad(index + 1)}</span>
              <span className="slate text-bone-100">{currentItem?.label ?? ""}</span>
            </>
          )}
        </div>
      </nav>

      <div className="flex items-center gap-6">
        <span className="slate hidden items-center gap-2 text-bone-400 tabular-nums xl:inline-flex" aria-hidden="true">
          YK <LocalTime timeZone={timezone} />
        </span>
        <TransitionLink
          href="/#contact"
          transition="nav-back"
          className="group/cta slate relative hidden h-11 items-center gap-2 text-bone-100 transition-colors duration-(--dur-fast) hover:text-lilac-300 aria-[current=true]:text-lilac-300 lg:inline-flex"
          aria-current={current === "contact" || active === "contact" ? "true" : undefined}
          onClick={(e) => onSectionClick(e, "contact")}
        >
          Contact
          <svg
            viewBox="0 0 12 12"
            aria-hidden="true"
            className="size-3 text-lilac-500 transition-transform duration-(--dur-base) ease-fluid group-hover/cta:translate-x-0.5"
          >
            <path d="M2 6h8M6.5 2.5 10 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          </svg>
          {/* A lilac hairline that draws out on hover (and stays while Contact is in view). */}
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-2.5 h-px origin-left scale-x-25 bg-lilac-500 transition-transform duration-(--dur-base) ease-fluid group-hover/cta:scale-x-100 group-aria-[current=true]/cta:scale-x-100"
          />
        </TransitionLink>
        <button
          type="button"
          className="-mr-2.5 grid size-11 place-items-center text-bone-100 xl:hidden"
          aria-label="Open menu"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={openMenu}
        >
          <Burger open={false} />
        </button>
      </div>

      <dialog
        ref={dialogRef}
        aria-label="Menu"
        onClose={onClose}
        className="fixed inset-0 m-0 size-full max-h-none max-w-none bg-ink-950 p-0 text-bone-100 backdrop:bg-transparent open:animate-wipe-in"
      >
        <div className="grid min-h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] px-gutter pt-[22px] pb-[calc(var(--spacing-gutter)+env(safe-area-inset-bottom))]">
          <div className="flex h-11 items-center justify-between">
            <LogoMark className="size-7 text-bone-100" />
            <button type="button" className="-mr-2.5 grid size-11 place-items-center text-bone-100" aria-label="Close menu" onClick={closeMenu}>
              <Burger open={open} />
            </button>
          </div>
          <ul className="grid self-center">
            {[...SECTIONS, { id: "contact" as const, label: "Contact" }].map((s, i) => (
              <li key={s.id} className="overflow-hidden">
                <TransitionLink
                  href={hrefOf(s.id)}
                  transition="nav-back"
                  className="block py-2"
                  aria-current={current === s.id ? "true" : undefined}
                  onClick={(e) => onSectionClick(e, s.id)}
                >
                  <span
                    data-menu-item
                    className="flex items-baseline gap-4 text-[clamp(3rem,13.5vw,6rem)] leading-[1] font-light tracking-[-0.04em] lowercase"
                  >
                    <span className="slate text-[13px] text-lilac-500">{pad(i + 1)}</span>
                    {s.label}
                  </span>
                </TransitionLink>
              </li>
            ))}
          </ul>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
            <MenuWorks route={route} total={total} index={caseIndex} work={caseWork} prev={prev} next={next} onPick={closeMenu} />
            <p className="slate text-bone-400">
              {location} · <LocalTime timeZone={timezone} />
            </p>
          </div>
        </div>
      </dialog>
    </header>
  );
}

type WorkNavProps = {
  route: Route;
  total: number;
  /** Position of the open case in the index, -1 off a case page. */
  index: number;
  work: NavWork | null;
  prev: NavWork | null;
  next: NavWork | null;
};

const ISLAND_LINK =
  "slate inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-bone-400 transition-colors duration-(--dur-fast) hover:text-bone-100";
const ISLAND_HERE =
  "slate inline-flex h-9 items-center gap-2 rounded-full bg-lilac-500/14 px-3.5 text-bone-100 shadow-[inset_0_0_0_1px_rgb(169_155_255/0.32)]";

/** The island off home: a crumb back up, where you are, and on a case page its neighbours. */
function RouteIsland({ route, total, index, work, prev, next }: WorkNavProps) {
  if (route === "case" && work) {
    return (
      <ul className="flex items-center">
        <li>
          <TransitionLink href="/work" transition="nav-back" className={ISLAND_LINK}>
            <Arrow dir="left" />
            All works
          </TransitionLink>
        </li>
        <li aria-hidden="true" className="mx-1 h-4 w-px bg-line-strong" />
        {prev ? (
          <li>
            <TransitionLink
              href={`/work/${prev.slug}`}
              transition="to-case"
              className={`${ISLAND_LINK} px-2.5`}
              aria-label={`Previous project: ${prev.name}`}
              title={prev.name}
            >
              <Chevron dir="left" />
            </TransitionLink>
          </li>
        ) : null}
        <li>
          <span className={ISLAND_HERE} aria-current="page">
            <span className="text-[0.85em] text-lilac-500 tabular-nums">
              {pad(index + 1)}/{pad(total)}
            </span>
            <span className="max-w-[16rem] truncate">{work.name}</span>
          </span>
        </li>
        {next ? (
          <li>
            <TransitionLink
              href={`/work/${next.slug}`}
              transition="to-case"
              className={`${ISLAND_LINK} px-2.5`}
              aria-label={`Next project: ${next.name}`}
              title={next.name}
            >
              <Chevron dir="right" />
            </TransitionLink>
          </li>
        ) : null}
      </ul>
    );
  }
  return (
    <ul className="flex items-center">
      <li>
        <TransitionLink href="/" transition="nav-back" className={ISLAND_LINK}>
          <Arrow dir="left" />
          Home
        </TransitionLink>
      </li>
      <li aria-hidden="true" className="mx-1 h-4 w-px bg-line-strong" />
      <li>
        <TransitionLink href="/work" transition="nav-back" className={ISLAND_HERE} aria-current={route === "index" ? "page" : undefined}>
          All works
          <span className="text-[0.85em] text-lilac-500 tabular-nums">{pad(total)}</span>
        </TransitionLink>
      </li>
    </ul>
  );
}

/** Phone menu, under the sections: All works, and on a case page where you are plus its neighbours. */
function MenuWorks({ route, total, index, work, prev, next, onPick }: WorkNavProps & { onPick: () => void }) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 border-t border-line pt-5">
      <TransitionLink
        href="/work"
        transition={route === "case" ? "nav-back" : "nav-forward"}
        onClick={onPick}
        className="group/idx flex items-baseline justify-between gap-4 text-bone-100 aria-[current=page]:text-lilac-300"
        aria-current={route === "index" ? "page" : undefined}
      >
        <span className="text-2xl font-light tracking-[-0.03em]">All works</span>
        <span className="slate text-lilac-500 tabular-nums">{pad(total)} projects</span>
      </TransitionLink>
      {work ? (
        <div className="flex items-center justify-between gap-3">
          {prev ? (
            <TransitionLink href={`/work/${prev.slug}`} transition="to-case" onClick={onPick} className="slate inline-flex min-h-11 min-w-0 flex-1 basis-0 items-center gap-2 text-bone-400">
              <Chevron dir="left" />
              <span className="min-w-0 truncate">{prev.name}</span>
            </TransitionLink>
          ) : (
            <span className="flex-1" />
          )}
          <span className="slate shrink-0 text-lilac-500 tabular-nums">
            {pad(index + 1)}/{pad(total)}
          </span>
          {next ? (
            <TransitionLink href={`/work/${next.slug}`} transition="to-case" onClick={onPick} className="slate inline-flex min-h-11 min-w-0 flex-1 basis-0 items-center justify-end gap-2 text-bone-400">
              <span className="min-w-0 truncate">{next.name}</span>
              <Chevron dir="right" />
            </TransitionLink>
          ) : (
            <span className="flex-1" />
          )}
        </div>
      ) : null}
    </div>
  );
}

function Arrow({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className={`size-3 text-lilac-500 ${dir === "left" ? "-scale-x-100" : ""}`}>
      <path d="M2 6h8M6.5 2.5 10 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className={`size-3 shrink-0 ${dir === "left" ? "-scale-x-100" : ""}`}>
      <path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

/** Two lines that cross into an X when open. */
function Burger({ open }: { open: boolean }) {
  const line = "absolute left-0 h-[1.5px] w-full rounded-full bg-current transition-transform duration-500 ease-fluid";
  return (
    <span aria-hidden="true" className="relative block h-3 w-6">
      <span className={`${line} top-0 ${open ? "translate-y-[5.25px] rotate-45" : ""}`} />
      <span className={`${line} bottom-0 ${open ? "-translate-y-[5.25px] -rotate-45" : ""}`} />
    </span>
  );
}
