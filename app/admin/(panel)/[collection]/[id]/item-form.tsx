"use client";

import Image from "next/image";
import { useActionState, useState, useTransition } from "react";

import { MediaPicker } from "@/components/admin/media-picker";
import { CARD, DANGER, INPUT, LABEL, SMALL_BTN } from "@/components/admin/ui";
import { getCollection, slugify, type Field } from "@/lib/admin/collections";
import type { AdminMedia } from "@/lib/admin/media";

import { deleteItem, saveItem, type ItemFormState } from "../actions";

type Props = {
  collection: string;
  id: string;
  values: Record<string, string>;
  published: boolean;
  media: AdminMedia[];
  projects: { id: string; name: string }[];
  label: string;
};

export function ItemForm({ collection, id, values, published, media, projects, label }: Props) {
  const c = getCollection(collection)!;
  const [state, action, pending] = useActionState<ItemFormState, FormData>(saveItem, { error: null, fieldErrors: {}, saved: false });
  const [vals, setVals] = useState(values);
  const [slugTouched, setSlugTouched] = useState(Boolean(id));
  const [deleting, startDelete] = useTransition();

  const set = (name: string, value: string) =>
    setVals((prev) => {
      const next = { ...prev, [name]: value };
      if (!slugTouched) {
        for (const f of c.fields) {
          if (f.type === "slug" && f.from?.includes(name)) next[f.name] = slugify(f.from.map((n) => next[n] ?? "").join(" "));
        }
      }
      return next;
    });

  const control = (f: Field) => {
    const common = { name: f.name, value: vals[f.name] ?? "", required: f.required, className: INPUT };
    switch (f.type) {
      case "textarea":
      case "lines":
        return <textarea {...common} rows={f.type === "lines" ? 5 : 4} onChange={(e) => set(f.name, e.target.value)} />;
      case "select":
        return (
          <select {...common} onChange={(e) => set(f.name, e.target.value)}>
            {f.options?.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        );
      case "project":
        return (
          <select {...common} onChange={(e) => set(f.name, e.target.value)}>
            <option value="">None</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        );
      case "media": {
        const m = media.find((x) => x.id === vals[f.name]);
        return (
          <span className="mt-2 flex items-center gap-4">
            <input type="hidden" name={f.name} value={vals[f.name] ?? ""} />
            <span className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-ink-800 shadow-[inset_0_0_0_1px_var(--color-line)]">
              {m ? <Image src={m.url} alt="" fill sizes="80px" className="object-contain" unoptimized /> : null}
            </span>
            <span className="grid gap-2 normal-case tracking-normal">
              <span className="text-sm text-bone-400">{m?.path ?? "None"}</span>
              <span className="flex gap-2">
                <MediaPicker media={media} label={m ? "Change" : "Choose"} onPick={(x) => set(f.name, x.id)} />
                {m ? (
                  <button type="button" className={SMALL_BTN} onClick={() => set(f.name, "")}>
                    Remove
                  </button>
                ) : null}
              </span>
            </span>
          </span>
        );
      }
      default:
        return (
          <input
            {...common}
            type={f.type === "date" ? "date" : f.type === "int" ? "number" : f.type === "url" ? "url" : "text"}
            min={f.min}
            max={f.max}
            placeholder={f.type === "url" ? "https://" : f.hint}
            onChange={(e) => {
              if (f.type === "slug") setSlugTouched(true);
              set(f.name, e.target.value);
            }}
          />
        );
    }
  };

  return (
    <form action={action} className="grid gap-8">
      <input type="hidden" name="__collection" value={collection} />
      <input type="hidden" name="__id" value={id} />
      <div className={`${CARD} grid gap-5 md:grid-cols-2`}>
        {c.fields.map((f) => (
          <label key={f.name} className={`${LABEL} ${f.wide || f.type === "media" ? "md:col-span-2" : ""}`}>
            {f.label}
            {control(f)}
            {state.fieldErrors[f.name] ? (
              <span className="mt-1.5 block text-sm normal-case tracking-normal text-[#ff9b8a]">{state.fieldErrors[f.name]}</span>
            ) : null}
          </label>
        ))}
        <label className="slate flex items-center gap-3 text-bone-100 md:col-span-2">
          <input type="checkbox" name="published" defaultChecked={published} className="size-4 accent-lilac-500" /> Shown on the site
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-5">
          <button type="submit" disabled={pending} className="pill-btn bg-bone-100 text-ink-950">
            {pending ? "Saving…" : id ? "Save changes" : `Create ${label}`}
          </button>
          <p role="status" className={`text-sm ${state.error ? "text-[#ff9b8a]" : "text-bone-400"}`}>
            {state.error ?? (state.saved && !pending ? "Saved. The site refreshes on its next visit." : "")}
          </p>
        </div>
        {id ? (
          <button
            type="button"
            disabled={deleting}
            className={`${SMALL_BTN} ${DANGER}`}
            onClick={() => {
              if (confirm(`Delete this ${label}? This can't be undone. Hiding it keeps it for later.`)) startDelete(() => deleteItem(collection, id));
            }}
          >
            {deleting ? "Deleting…" : `Delete ${label}`}
          </button>
        ) : null}
      </div>
    </form>
  );
}
