import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getCollection } from "@/lib/admin/collections";
import { MEDIA_COLUMNS, toAdminMedia } from "@/lib/admin/media";
import { requireAdmin } from "@/lib/auth/dal";

import { ItemRowControls } from "./row-controls";

export async function generateMetadata({ params }: PageProps<"/admin/[collection]">): Promise<Metadata> {
  const { collection } = await params;
  return { title: getCollection(collection)?.label ?? "Admin" };
}

export default async function CollectionPage({ params }: PageProps<"/admin/[collection]">) {
  const { collection } = await params;
  const c = getCollection(collection);
  if (!c) notFound();
  const { supabase } = await requireAdmin();

  const [{ data, error }, mediaRes] = await Promise.all([
    supabase.from(c.table as "skills").select("*").order("position").order("created_at"),
    c.thumb ? supabase.from("media").select(MEDIA_COLUMNS) : Promise.resolve({ data: [] }),
  ]);
  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  const media = new Map((mediaRes.data ?? []).map((m) => [m.id, toAdminMedia(m)]));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">{c.label}</h1>
          <p className="mt-2 max-w-[70ch] text-bone-400">{c.intro}</p>
        </div>
        <Link href={`/admin/${c.key}/new`} className="pill-btn">
          New {c.singular}
        </Link>
      </div>
      {error ? <p className="mt-6 text-[#ff9b8a]">{error.message}</p> : null}
      <ol className="mt-8 grid gap-2">
        {rows.map((r, i) => {
          const id = String(r.id);
          const thumb = c.thumb ? media.get(String(r[c.thumb] ?? "")) : undefined;
          const sub = (c.subtitle ?? []).map((k) => r[k]).filter((v) => v !== null && v !== "" && v !== undefined);
          return (
            <li key={id} className="flex items-center gap-4 rounded-xl p-3 pr-4 shadow-[inset_0_0_0_1px_var(--color-line)]">
              <span className="w-6 text-right text-sm text-bone-400 tabular-nums">{i + 1}</span>
              {c.thumb ? (
                <span className="relative size-10 shrink-0 overflow-hidden rounded-md bg-ink-800">
                  {thumb ? <Image src={thumb.url} alt="" fill sizes="40px" className="object-contain" unoptimized /> : null}
                </span>
              ) : null}
              <Link href={`/admin/${c.key}/${id}`} className="min-w-0 flex-1">
                <span className="block truncate font-semibold hover:text-lilac-300">{String(r[c.title] ?? "Untitled")}</span>
                {sub.length ? <span className="block truncate text-sm text-bone-400">{sub.join(" · ")}</span> : null}
              </Link>
              <ItemRowControls collection={c.key} id={id} published={Boolean(r.published)} first={i === 0} last={i === rows.length - 1} />
            </li>
          );
        })}
      </ol>
      {rows.length === 0 ? <p className="mt-8 text-bone-400">Nothing here yet.</p> : null}
    </div>
  );
}
