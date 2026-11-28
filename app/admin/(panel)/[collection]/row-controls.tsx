"use client";

import { useTransition } from "react";

import { SMALL_BTN } from "@/components/admin/ui";

import { moveItem, toggleItem } from "./actions";

type Props = { collection: string; id: string; published: boolean; first: boolean; last: boolean };

export function ItemRowControls({ collection, id, published, first, last }: Props) {
  const [pending, start] = useTransition();
  return (
    <div className={`flex shrink-0 items-center gap-2 ${pending ? "opacity-50" : ""}`}>
      <button
        type="button"
        aria-pressed={published}
        className={`slate rounded-full px-3 py-1.5 transition-colors ${published ? "bg-lilac-500 text-ink-950" : "text-bone-400 shadow-[inset_0_0_0_1px_var(--color-line-strong)] hover:text-bone-100"}`}
        onClick={() => start(() => toggleItem(collection, id, !published))}
      >
        {published ? "Live" : "Hidden"}
      </button>
      <button type="button" aria-label="Move up" disabled={first || pending} className={SMALL_BTN} onClick={() => start(() => moveItem(collection, id, -1))}>
        ↑
      </button>
      <button type="button" aria-label="Move down" disabled={last || pending} className={SMALL_BTN} onClick={() => start(() => moveItem(collection, id, 1))}>
        ↓
      </button>
    </div>
  );
}
