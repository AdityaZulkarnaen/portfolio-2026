import { getContributions, type ContributionDay } from "@/lib/github";

import { DEV_MASK } from "./plane-classes";

const LEVEL = [
  "bg-bone-100/[0.05]",
  "bg-lilac-500/25",
  "bg-lilac-500/50",
  "bg-lilac-500/75",
  "bg-lilac-300 shadow-[0_0_10px_rgb(169_155_255/0.45)]",
] as const;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Weeks shown on phones (the newest ones); the full year from md up. */
const PHONE_WEEKS = 18;

const nf = new Intl.NumberFormat("en-US");
const plural = (n: number, one: string, many = `${one}s`) => `${nf.format(n)} ${n === 1 ? one : many}`;

function longDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/**
 * The last twelve months of GitHub contributions under the works: the year total, streaks and
 * best day, and the day-by-day calendar in lilac. The calendar develops in with the same
 * wave as the prints (`data-dev-scroll` + the DOM wave mask).
 */
export async function GithubActivity({ username }: { username: string }) {
  const data = await getContributions(username);
  if (!data) return null;
  const { weeks } = data;

  // A month label over the first week that starts in it.
  const months = weeks.map((w, i) => {
    const first = w.find((d): d is ContributionDay => d !== null);
    if (!first) return null;
    const [, m, d] = first.date.split("-").map(Number);
    return d <= 7 && i > 0 ? MONTHS[m - 1] : null;
  });

  const stats = [
    { label: "Current streak", value: plural(data.currentStreak, "day") },
    { label: "Longest streak", value: plural(data.longestStreak, "day") },
    { label: "Active days", value: nf.format(data.activeDays) },
    { label: "Best day", value: data.best ? `${nf.format(data.best.count)}` : "—", note: data.best ? longDate(data.best.date) : undefined },
  ];

  return (
    <section aria-labelledby="gh-title" className="mt-[clamp(4rem,8vw,7rem)]">
      <div className="grid gap-x-[4vw] gap-y-8 md:grid-cols-12 md:items-end">
        <div className="md:col-span-5">
          <p className="slate text-bone-400">
            Code, day by day <span className="text-lilac-500">·</span> last 12 months
          </p>
          <h3 id="gh-title" className="mt-3 flex items-baseline gap-3 leading-none font-light tracking-[-0.04em]">
            <span className="text-[clamp(3rem,6vw,5.5rem)] text-lilac-300 tabular-nums">{nf.format(data.total)}</span>
            <span className="text-[clamp(1.25rem,2vw,1.75rem)] text-bone-100">contributions</span>
          </h3>
          <a
            href={`https://github.com/${data.username}`}
            target="_blank"
            rel="noreferrer"
            className="slate mt-5 inline-flex items-center gap-2 text-bone-400 transition-colors hover:text-lilac-300"
            data-cursor="open"
          >
            @{data.username} on GitHub ↗
          </a>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 md:col-span-7">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col-reverse gap-2 border-t border-line pt-4">
              <dt className="slate text-bone-400">{s.note ? `${s.label} · ${s.note}` : s.label}</dt>
              <dd className="text-[clamp(1.5rem,2.2vw,2.25rem)] leading-none font-light tracking-[-0.03em] text-bone-100 tabular-nums">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <figure className="mt-[clamp(2rem,4vw,3rem)]">
        <div
          data-dev-scroll
          suppressHydrationWarning
          className={DEV_MASK}
          role="img"
          aria-label={`Contribution calendar: ${plural(data.total, "contribution")} over the last year, ${plural(data.activeDays, "active day")}.`}
        >
          <div aria-hidden="true" className="flex gap-[clamp(2px,0.28vw,4px)]">
            {weeks.map((week, i) => (
              <div key={i} className={`grid min-w-0 flex-1 grid-cols-1 gap-[clamp(2px,0.28vw,4px)] ${i < weeks.length - PHONE_WEEKS ? "max-md:hidden" : ""}`}>
                <span className="slate h-4 w-0 overflow-visible text-[10px] whitespace-nowrap text-bone-400">{months[i] ?? ""}</span>
                {week.map((d, j) => (
                  <span
                    key={j}
                    title={d ? `${d.count === 0 ? "No" : nf.format(d.count)} contribution${d.count === 1 ? "" : "s"} on ${longDate(d.date)}` : undefined}
                    className={`aspect-square rounded-[3px] transition-transform duration-200 hover:scale-125 ${d ? LEVEL[d.level] : "invisible"}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        <figcaption className="slate mt-4 flex flex-wrap items-center justify-between gap-4 text-bone-400">
          <span>
            {nf.format(data.perActiveDay)} contributions per active day
          </span>
          <span className="flex items-center gap-2">
            Less
            {LEVEL.map((c, i) => (
              <span key={i} aria-hidden="true" className={`size-2.5 rounded-[2px] ${c}`} />
            ))}
            More
          </span>
        </figcaption>
      </figure>
    </section>
  );
}
