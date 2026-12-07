"use client";

import { useEffect } from "react";

// Laat de website om de pop-up heen (public/widget.js) het venster sluiten als de gast
// op Escape drukt terwijl de focus in het reserveervenster staat.
export function useEmbedEscape(embed: boolean) {
  useEffect(() => {
    if (!embed || window.parent === window) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") window.parent.postMessage({ type: "tafelwerk:sluiten" }, "*");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [embed]);
}
