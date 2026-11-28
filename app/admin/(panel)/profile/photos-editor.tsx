"use client";

import Image from "next/image";
import { useState, useTransition } from "react";

import { MediaPicker } from "@/components/admin/media-picker";
import { INPUT, SMALL_BTN } from "@/components/admin/ui";
import type { AdminMedia } from "@/lib/admin/media";

import { saveProfilePhotos } from "./actions";

type Photo = { media_id: string; slot: "portrait" | "about"; caption: string };

export function PhotosEditor({ initial, media }: { initial: Photo[]; media: AdminMedia[] }) {
  // Portraits first, as the site reads them.
  const [photos, setPhotos] = useState(() => [...initial].sort((a, b) => (a.slot === b.slot ? 0 : a.slot === "portrait" ? -1 : 1)));
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const byId = new Map(media.map((m) => [m.id, m]));

  const update = (next: Photo[]) => {
    setPhotos(next);
    setDirty(true);
    setStatus(null);
  };
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= photos.length) return;
    const next = [...photos];
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  };

  return (
    <div className="mt-6 grid gap-4">
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {photos.map((p, i) => {
          const m = byId.get(p.media_id);
          return (
            <li key={`${p.media_id}-${p.slot}`} className="grid content-start gap-2">
              <span className="relative aspect-[3/4] overflow-hidden rounded-lg bg-ink-800 shadow-[inset_0_0_0_1px_var(--color-line)]">
                {m ? <Image src={m.url} alt="" fill sizes="200px" className="object-cover" unoptimized /> : null}
              </span>
              <select
                aria-label="Slot"
                value={p.slot}
                onChange={(e) => update(photos.map((x, j) => (j === i ? { ...x, slot: e.target.value as Photo["slot"] } : x)))}
                className={`${INPUT} mt-0 py-1.5 text-sm`}
              >
                <option value="portrait">Portrait</option>
                <option value="about">About</option>
              </select>
              <div className="flex gap-1.5">
                <button type="button" aria-label="Move earlier" disabled={i === 0} className={SMALL_BTN} onClick={() => move(i, -1)}>
                  ←
                </button>
                <button type="button" aria-label="Move later" disabled={i === photos.length - 1} className={SMALL_BTN} onClick={() => move(i, 1)}>
                  →
                </button>
                <button type="button" aria-label="Remove photo" className={`${SMALL_BTN} text-[#ff9b8a]`} onClick={() => update(photos.filter((_, j) => j !== i))}>
                  ✕
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-4">
        <MediaPicker
          media={media}
          label="Add photo"
          onPick={(m) => {
            if (!photos.some((p) => p.media_id === m.id && p.slot === "about")) update([...photos, { media_id: m.id, slot: "about", caption: "" }]);
          }}
        />
        <button
          type="button"
          disabled={!dirty || pending}
          className="pill-btn min-h-10"
          onClick={() =>
            start(async () => {
              const res = await saveProfilePhotos(photos);
              setStatus(res.error ? { error: true, text: res.error } : { error: false, text: "Photos saved." });
              if (!res.error) setDirty(false);
            })
          }
        >
          {pending ? "Saving…" : "Save photos"}
        </button>
        <p role="status" className={`text-sm ${status?.error ? "text-[#ff9b8a]" : "text-bone-400"}`}>
          {status?.text ?? (dirty ? "Unsaved changes." : "")}
        </p>
      </div>
    </div>
  );
}
