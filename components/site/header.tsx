"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";

import { gsap } from "@/lib/motion/gsap";
import { lockScroll, scrollToTarget, unlockScroll } from "@/lib/motion/lenis-store";

import { LocalTime } from "./local-time";
import { LogoMark } from "./logo-mark";
import { TransitionLink } from "./transition-link";

/** Home sections in page order. `Work` is the featured grid on home and its own route elsewhere. */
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

const hrefOf = (id: SectionId, home: boolean) => (id === "intro" ? "/" : id === "work" && !home ? "/work" : `/#${id}`);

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

type Props = { shortName: string; timezone: string; location: string };

/**
 * Site header: wordmark left, a floating "island" of the home sections centred, local time
 * and the Contact call to action right.
 *
 * The island is a scroll-spy: a soft lilac marker slides under the section being read. While
 * scrolling down it folds to just that section ("04 Experience"); scrolling up, hovering or
 * focusing it opens the full index again. Below xl: a Menu button and a full-screen index.
 */
export function Header({ shortName, timezone, location }: Props) {
  const pathname = usePathname();
  const home = pathname === "/";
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
  const current: SectionId | null = home ? active : pathname.startsWith("/work") ? "work" : null;
  const index = SECTIONS.findIndex((s) => s.id === current);
  const currentItem = index >= 0 ? SECTIONS[index] : null;
  const collapsed = home && folded && !hover && currentItem !== null;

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
  }, [currentItem]);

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

  const transitionOf = (id: SectionId) => (id === "work" && !home ? "nav-forward" : "nav-back");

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
                  href={hrefOf(s.id, home)}
                  transition={transitionOf(s.id)}
                  data-nav={s.id}
                  className="slate inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-bone-400 transition-colors duration-(--dur-fast) hover:text-bone-100 aria-[current=true]:text-bone-100"
                  aria-current={current === s.id ? "true" : undefined}
                  onClick={(e) => onSectionClick(e, s.id)}
                >
                  <span className="text-[0.85em] text-lilac-500/80 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                  {s.label}
                </TransitionLink>
              </li>
            ))}
          </ul>
        </div>
        <div
          ref={compactRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 flex h-full w-max items-center gap-2.5 px-5 opacity-0 transition-opacity duration-300 data-collapsed:opacity-100 data-collapsed:delay-150"
          data-collapsed={collapsed || undefined}
        >
          <span className="slate text-lilac-500 tabular-nums">{String(index + 1).padStart(2, "0")}</span>
          <span className="slate text-bone-100">{currentItem?.label ?? ""}</span>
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
        <div className="grid min-h-full grid-rows-[auto_1fr_auto] px-gutter pt-[22px] pb-[calc(var(--spacing-gutter)+env(safe-area-inset-bottom))]">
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
                  href={hrefOf(s.id, home)}
                  transition={transitionOf(s.id)}
                  className="block py-2"
                  aria-current={current === s.id ? "true" : undefined}
                  onClick={(e) => onSectionClick(e, s.id)}
                >
                  <span
                    data-menu-item
                    className="flex items-baseline gap-4 text-[clamp(3rem,13.5vw,6rem)] leading-[1] font-light tracking-[-0.04em] lowercase"
                  >
                    <span className="slate text-[13px] text-lilac-500">{String(i + 1).padStart(2, "0")}</span>
                    {s.label}
                  </span>
                </TransitionLink>
              </li>
            ))}
          </ul>
          <p className="slate text-bone-400">
            {location} · <LocalTime timeZone={timezone} />
          </p>
        </div>
      </dialog>
    </header>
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
