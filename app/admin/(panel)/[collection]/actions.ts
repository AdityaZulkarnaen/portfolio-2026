"use server";

import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getCollection, slugify, type Collection, type Field } from "@/lib/admin/collections";
import { requireAdmin } from "@/lib/auth/dal";

const uuid = z.string().uuid();

export type ItemFormState = { error: string | null; fieldErrors: Record<string, string>; saved: boolean };

function need(key: string): Collection {
  const c = getCollection(key);
  if (!c) throw new Error("Unknown collection");
  return c;
}

/** One input string → the column value, or an error message. */
function parseField(f: Field, raw: string, all: Record<string, string>): { value?: unknown; error?: string } {
  const v = raw.trim();
  if (!v) {
    if (f.type === "slug") {
      const derived = slugify((f.from ?? []).map((n) => all[n] ?? "").join(" "));
      return derived ? { value: derived } : { error: "Needs a slug." };
    }
    if (f.required) return { error: "Required." };
    if (f.type === "lines" || f.type === "tags") return { value: [] };
    if (f.type === "int") return { value: f.min ?? 0 };
    return { value: f.nullable ? null : "" };
  }
  if (f.maxLength && v.length > f.maxLength) return { error: `Keep it under ${f.maxLength} characters.` };
  switch (f.type) {
    case "slug":
      return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) ? { value: v } : { error: "Lowercase letters, numbers and single dashes." };
    case "url":
      return /^https?:\/\//.test(v) ? { value: v } : { error: "Start the link with https://" };
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(v) ? { value: v } : { error: "Pick a date." };
    case "select":
      return f.options?.some((o) => o.value === v) ? { value: v } : { error: "Pick one of the options." };
    case "int": {
      const n = Number(v);
      if (!Number.isInteger(n) || (f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) {
        return { error: `A whole number from ${f.min} to ${f.max}.` };
      }
      return { value: n };
    }
    case "media":
    case "project":
      return uuid.safeParse(v).success ? { value: v } : { error: "Invalid selection." };
    case "lines":
      return { value: v.split("\n").map((s) => s.trim()).filter(Boolean) };
    case "tags":
      return { value: v.split(",").map((s) => s.trim()).filter(Boolean) };
    default:
      return { value: v };
  }
}

export async function saveItem(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  const { supabase } = await requireAdmin();
  const c = need(String(formData.get("__collection")));
  const id = String(formData.get("__id") ?? "");
  const raw = Object.fromEntries([...formData.entries()].map(([k, v]) => [k, String(v)]));

  const row: Record<string, unknown> = { published: raw.published === "on" };
  const fieldErrors: Record<string, string> = {};
  for (const f of c.fields) {
    const res = parseField(f, raw[f.name] ?? "", raw);
    if (res.error) fieldErrors[f.name] = res.error;
    else row[f.name] = res.value;
  }
  if (c.table === "experiences" && row.end_date && row.start_date && String(row.end_date) < String(row.start_date)) {
    fieldErrors.end_date = "Ends before it starts.";
  }
  if (Object.keys(fieldErrors).length) return { error: "Some fields need another look.", fieldErrors, saved: false };

  // The table is chosen from a fixed list; the row shape is checked above and by Postgres.
  const table = supabase.from(c.table as "skills");
  if (id) {
    const { error } = await table.update(row as never).eq("id", uuid.parse(id));
    if (error) return { error: friendly(error.message), fieldErrors: {}, saved: false };
    updateTag("content");
    refresh();
    return { error: null, fieldErrors: {}, saved: true };
  }
  const { data: last } = await supabase.from(c.table as "skills").select("position").order("position", { ascending: false }).limit(1).maybeSingle();
  const { error } = await table.insert({ ...row, position: (last?.position ?? -1) + 1 } as never);
  if (error) return { error: friendly(error.message), fieldErrors: {}, saved: false };
  updateTag("content");
  redirect(`/admin/${c.key}`);
}

function friendly(message: string) {
  if (message.includes("duplicate key")) return "Another entry already uses that name or slug.";
  return message;
}

export async function toggleItem(key: string, id: string, published: boolean) {
  const { supabase } = await requireAdmin();
  const c = need(key);
  await supabase
    .from(c.table as "skills")
    .update({ published })
    .eq("id", uuid.parse(id));
  updateTag("content");
  refresh();
}

export async function moveItem(key: string, id: string, direction: -1 | 1) {
  const { supabase } = await requireAdmin();
  const c = need(key);
  const { data } = await supabase.from(c.table as "skills").select("id").order("position").order("created_at");
  if (!data) return;
  const ids = data.map((r) => r.id);
  const i = ids.indexOf(uuid.parse(id));
  const j = i + direction;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await Promise.all(ids.map((rid, position) => supabase.from(c.table as "skills").update({ position }).eq("id", rid)));
  updateTag("content");
  refresh();
}

export async function deleteItem(key: string, id: string) {
  const { supabase } = await requireAdmin();
  const c = need(key);
  await supabase
    .from(c.table as "skills")
    .delete()
    .eq("id", uuid.parse(id));
  updateTag("content");
  redirect(`/admin/${c.key}`);
}
