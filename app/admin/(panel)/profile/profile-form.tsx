"use client";

import { useActionState } from "react";

import { CARD, INPUT, LABEL } from "@/components/admin/ui";

import { saveProfile, type ProfileFormState } from "./actions";

type Values = Record<string, string>;

export function ProfileForm({ values }: { values: Values }) {
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(saveProfile, { error: null, saved: false });

  const input = (name: string, label: string, hint?: string) => (
    <label className={LABEL}>
      {label}
      <input name={name} defaultValue={values[name]} placeholder={hint} className={INPUT} />
    </label>
  );
  const area = (name: string, label: string, rows: number, hint?: string) => (
    <label className={`${LABEL} md:col-span-2`}>
      {label}
      <textarea name={name} defaultValue={values[name]} rows={rows} placeholder={hint} className={INPUT} />
    </label>
  );

  return (
    <form action={action} className="grid gap-8">
      <div className={`${CARD} grid gap-5 md:grid-cols-2`}>
        {input("full_name", "Full name")}
        {input("short_name", "Short name (header)")}
        {input("wordmark_top", "Wordmark, top line")}
        {input("wordmark_bottom", "Wordmark, bottom line")}
        {input("email", "Email")}
        {input("location", "Location")}
        {input("timezone", "Timezone", "Asia/Jakarta")}
        {input("availability", "Availability")}
        {input("resume_path", "Résumé file", "/Aditya-Zulkarnaen-CV.pdf")}
        {input("footer_tagline", "Footer tagline")}
      </div>
      <div className={`${CARD} grid gap-5 md:grid-cols-2`}>
        {area("headline", "Headline", 3)}
        {area("roles", "Roles (one per line; the hero cycles through them)", 5)}
        {area("bio", "Bio (paragraphs separated by a blank line; *word* for the serif highlight)", 8)}
        {area("socials", "Social links (one per line: Label | https://…)", 4, "GitHub | https://github.com/…")}
        {area("metrics", "Headline numbers (one per line: Value | Label)", 3, "5+ | Clients")}
      </div>
      <div className="flex items-center gap-5">
        <button type="submit" disabled={pending} className="pill-btn bg-bone-100 text-ink-950">
          {pending ? "Saving…" : "Save profile"}
        </button>
        <p role="status" className={`text-sm ${state.error ? "text-[#ff9b8a]" : "text-bone-400"}`}>
          {state.error ?? (state.saved && !pending ? "Saved. The site refreshes on its next visit." : "")}
        </p>
      </div>
    </form>
  );
}
