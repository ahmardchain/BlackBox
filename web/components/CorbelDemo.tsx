"use client";
// The 21st.dev demo for the Corbel dashboard, kept as a component preview. Every figure in it is the template's own
// sample shop data, not Rangekeeper data, so the page says so above the component.
import { useEffect, useState } from "react";
import CorbelDashboard, { type CorbelPalette } from "@/components/ui/corbel-sales-dashboard";

const settings = { storeName: "Corbel Supply Co.", ownerName: "Mara Reyes", palette: "mono" };
const PALETTES: CorbelPalette[] = ["mono", "pastel", "ocean", "sage"];

/** Follows the page's `dark` class (this app is dark by default). */
function usePageDark() {
  const [dark, setDark] = useState(true);
  useEffect(() => {
    const html = document.documentElement;
    setDark(html.classList.contains("dark"));
    const mo = new MutationObserver(() => setDark(html.classList.contains("dark")));
    mo.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

export default function CorbelDemo(props: Partial<typeof settings> = {}) {
  const s = { ...settings, ...props };
  const dark = usePageDark();
  const palette = PALETTES.find((p) => p === s.palette) ?? "mono";
  return (
    <div className="min-h-screen w-full">
      <p className="bg-amber-400 px-4 py-2 text-center text-sm font-medium text-amber-950">
        Component preview: the Corbel dashboard from 21st.dev with its own sample shop data. None of these numbers are Rangekeeper&apos;s.
      </p>
      <CorbelDashboard storeName={s.storeName} ownerName={s.ownerName} palette={palette} theme={dark ? "dark" : "light"} />
    </div>
  );
}
