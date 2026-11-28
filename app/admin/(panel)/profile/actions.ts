"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth/dal";

export type ProfileFormState = { error: string | null; saved: boolean };

const lines = (v: string) =>
  v
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

/** "A | B" per line → objects; lines without both halves are dropped. */
const pairs = <K extends string, L extends string>(v: string, a: K, b: L) =>
  lines(v)
    .map((line) => line.split("|").map((s) => s.trim()))
    .filter(([x, y]) => x && y)
    .map(([x, y]) => ({ [a]: x, [b]: y }) as Record<K | L, string>);

const schema = z.object({
  full_name: z.string().trim().min(1, "Full name is required.").max(160),
  short_name: z.string().trim().max(80),
  wordmark_top: z.string().trim().max(40),
  wordmark_bottom: z.string().trim().max(40),
  headline: z.string().trim().max(600),
  roles: z.string().transform(lines),
  bio: z.string().transform((v) =>
    v
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean),
  ),
  location: z.string().trim().max(120),
  timezone: z.string().trim().max(60),
  availability: z.string().trim().max(200),
  email: z.string().trim().email("That email doesn't look right."),
  socials: z
    .string()
    .transform((v) => pairs(v, "label", "href"))
    .refine((s) => s.every((x) => /^(https?:|mailto:)/.test(x.href)), "Each social link needs https://"),
  metrics: z.string().transform((v) => pairs(v, "value", "label")),
  resume_path: z
    .string()
    .trim()
    .transform((v) => v || null),
  footer_tagline: z.string().trim().max(300),
});

export async function saveProfile(_prev: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const { supabase } = await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries([...formData.entries()].map(([k, v]) => [k, String(v)])));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form.", saved: false };
  const { error } = await supabase.from("profile").update(parsed.data).eq("id", 1);
  if (error) return { error: error.message, saved: false };
  updateTag("content");
  refresh();
  return { error: null, saved: true };
}

const photo = z.object({ media_id: z.string().uuid(), slot: z.enum(["portrait", "about"]), caption: z.string().max(200) });

/** Replaces the profile photos (hero print stack = portrait + about, in this order). */
export async function saveProfilePhotos(photos: z.input<typeof photo>[]): Promise<{ error: string | null }> {
  const { supabase } = await requireAdmin();
  const parsed = z.array(photo).max(24).safeParse(photos);
  if (!parsed.success) return { error: "Invalid photo list." };
  const { error: delError } = await supabase.from("profile_media").delete().eq("profile_id", 1);
  if (delError) return { error: delError.message };
  if (parsed.data.length) {
    const { error } = await supabase
      .from("profile_media")
      .insert(parsed.data.map((p, position) => ({ ...p, profile_id: 1, position })));
    if (error) return { error: error.message };
  }
  updateTag("content");
  refresh();
  return { error: null };
}
