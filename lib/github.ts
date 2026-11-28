import { cacheLife, cacheTag } from "next/cache";

export type ContributionDay = { date: string; count: number; level: 0 | 1 | 2 | 3 | 4 };

export type Contributions = {
  username: string;
  total: number;
  /** Week columns (Sunday first), oldest to newest; a missing day is null (first/last week). */
  weeks: (ContributionDay | null)[][];
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  best: ContributionDay | null;
  /** Mean contributions per active day, one decimal. */
  perActiveDay: number;
};

/** "github.com/<name>" from a profile social link. */
export function githubUsername(socials: { label: string; href: string }[]): string | null {
  for (const s of socials) {
    const m = s.href.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/?$/);
    if (m) return m[1];
  }
  return null;
}

/**
 * The public contribution calendar (the same HTML fragment github.com renders on a profile;
 * no token needed), parsed into days and summarised. Cached for a few hours; null when GitHub
 * is unreachable or changes the markup, and the section simply leaves the block out.
 */
export async function getContributions(username: string): Promise<Contributions | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("github");

  let html: string;
  try {
    const res = await fetch(`https://github.com/users/${encodeURIComponent(username)}/contributions`, {
      headers: { "User-Agent": "portfolio-contributions", Accept: "text/html" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    html = await res.text();
  } catch {
    return null;
  }

  // Each day cell: id="contribution-day-component-<weekday>-<week>" data-date data-level.
  const cells = new Map<string, { date: string; level: number; weekday: number; week: number }>();
  for (const m of html.matchAll(/<td\b[^>]*class="ContributionCalendar-day"[^>]*>/g)) {
    const tag = m[0];
    const id = tag.match(/id="(contribution-day-component-(\d+)-(\d+))"/);
    const date = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/);
    const level = tag.match(/data-level="(\d)"/);
    if (!id || !date || !level) continue;
    cells.set(id[1], { date: date[1], level: Number(level[1]), weekday: Number(id[2]), week: Number(id[3]) });
  }
  if (cells.size < 7) return null;

  // Counts live in the tooltips: "<n> contributions on …" / "No contributions on …".
  const counts = new Map<string, number>();
  for (const m of html.matchAll(/<tool-tip\b[^>]*for="(contribution-day-component-\d+-\d+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const n = m[2].match(/^([\d,]+) contributions?/);
    counts.set(m[1], n ? Number(n[1].replace(/,/g, "")) : 0);
  }

  const totalMatch = html.replace(/\s+/g, " ").match(/([\d,]+) contributions? in the last year/);

  const weekCount = Math.max(...[...cells.values()].map((c) => c.week)) + 1;
  const weeks: (ContributionDay | null)[][] = Array.from({ length: weekCount }, () => Array<ContributionDay | null>(7).fill(null));
  for (const [id, c] of cells) {
    weeks[c.week][c.weekday] = { date: c.date, count: counts.get(id) ?? 0, level: Math.min(4, c.level) as ContributionDay["level"] };
  }

  const days = weeks.flat().filter((d): d is ContributionDay => d !== null).sort((a, b) => a.date.localeCompare(b.date));
  const total = totalMatch ? Number(totalMatch[1].replace(/,/g, "")) : days.reduce((s, d) => s + d.count, 0);

  let longest = 0;
  let run = 0;
  for (const d of days) {
    run = d.count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  // Current streak: today may still be empty, so it counts back from yesterday in that case.
  let current = 0;
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  for (; i >= 0 && days[i].count > 0; i--) current++;

  const active = days.filter((d) => d.count > 0);
  const best = days.reduce<ContributionDay | null>((b, d) => (!b || d.count > b.count ? d : b), null);

  return {
    username,
    total,
    weeks,
    activeDays: active.length,
    currentStreak: current,
    longestStreak: longest,
    best: best && best.count > 0 ? best : null,
    perActiveDay: active.length ? Math.round((active.reduce((s, d) => s + d.count, 0) / active.length) * 10) / 10 : 0,
  };
}
