import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getCollection, toInput } from "@/lib/admin/collections";
import { MEDIA_COLUMNS, toAdminMedia } from "@/lib/admin/media";
import { requireAdmin } from "@/lib/auth/dal";

import { ItemForm } from "./item-form";

export const metadata: Metadata = { title: "Edit" };

export default async function ItemPage({ params }: PageProps<"/admin/[collection]/[id]">) {
  const { collection, id } = await params;
  const c = getCollection(collection);
  if (!c) notFound();
  const isNew = id === "new";
  const { supabase } = await requireAdmin();

  const needsMedia = c.fields.some((f) => f.type === "media");
  const needsProjects = c.fields.some((f) => f.type === "project");
  const [rowRes, mediaRes, projectsRes] = await Promise.all([
    isNew ? Promise.resolve({ data: null }) : supabase.from(c.table as "skills").select("*").eq("id", id).maybeSingle(),
    needsMedia ? supabase.from("media").select(MEDIA_COLUMNS).order("path") : Promise.resolve({ data: [] }),
    needsProjects ? supabase.from("projects").select("id, name").order("position") : Promise.resolve({ data: [] }),
  ]);
  const row = rowRes.data as Record<string, unknown> | null;
  if (!isNew && !row) notFound();

  const values = Object.fromEntries(c.fields.map((f) => [f.name, toInput(f, row?.[f.name])]));
  const title = row ? String(row[c.title] ?? "Untitled") : `New ${c.singular}`;

  return (
    <div className="grid gap-10">
      <div>
        <Link href={`/admin/${c.key}`} className="slate text-link">
          ← {c.label}
        </Link>
        <h1 className="mt-4 text-4xl font-bold tracking-tight">{title}</h1>
      </div>
      <ItemForm
        collection={c.key}
        id={row ? String(row.id) : ""}
        values={values}
        published={row ? Boolean(row.published) : true}
        media={(mediaRes.data ?? []).map(toAdminMedia)}
        projects={projectsRes.data ?? []}
        label={c.singular}
      />
    </div>
  );
}
