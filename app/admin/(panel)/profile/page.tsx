import type { Metadata } from "next";

import { MEDIA_COLUMNS, toAdminMedia } from "@/lib/admin/media";
import { requireAdmin } from "@/lib/auth/dal";

import { PhotosEditor } from "./photos-editor";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profile" };

type Pair = Record<string, string>;
const join = (items: unknown, a: string, b: string) => ((items as Pair[]) ?? []).map((x) => `${x[a]} | ${x[b]}`).join("\n");

export default async function ProfilePage() {
  const { supabase } = await requireAdmin();
  const [profileRes, photosRes, mediaRes] = await Promise.all([
    supabase.from("profile").select("*").eq("id", 1).maybeSingle(),
    supabase.from("profile_media").select("media_id, slot, caption, position").order("position"),
    supabase.from("media").select(MEDIA_COLUMNS).order("path"),
  ]);
  const p = profileRes.data;
  if (!p) return <p className="text-[#ff9b8a]">No profile row. Run the seed first.</p>;

  const values = {
    full_name: p.full_name,
    short_name: p.short_name,
    wordmark_top: p.wordmark_top,
    wordmark_bottom: p.wordmark_bottom,
    headline: p.headline,
    roles: p.roles.join("\n"),
    bio: p.bio.join("\n\n"),
    location: p.location,
    timezone: p.timezone,
    availability: p.availability,
    email: p.email,
    socials: join(p.socials, "label", "href"),
    metrics: join(p.metrics, "value", "label"),
    resume_path: p.resume_path ?? "",
    footer_tagline: p.footer_tagline,
  };

  return (
    <div className="grid gap-12">
      <div>
        <h1 className="text-4xl font-bold tracking-tight">Profile</h1>
        <p className="mt-2 text-bone-400">Your name, words and photos across the hero, about and contact.</p>
      </div>
      <ProfileForm values={values} />
      <section>
        <h2 className="text-2xl font-bold tracking-tight">Photos</h2>
        <p className="mt-2 max-w-[70ch] text-bone-400">
          The hero&apos;s photo stack cycles through these in order. The first portrait also stands for you in search results.
        </p>
        <PhotosEditor
          initial={(photosRes.data ?? []).map((x) => ({ media_id: x.media_id, slot: x.slot as "portrait" | "about", caption: x.caption }))}
          media={(mediaRes.data ?? []).map(toAdminMedia)}
        />
      </section>
    </div>
  );
}
