import { useEffect, useRef, useState } from "react";

const DELAY_MS = 60;

/**
 * Fast tooltip for every element with a `title` (or `data-tip`). The native tooltip waits ~1s;
 * this one shows after DELAY_MS. The title attribute is moved to data-tip so the native one never appears.
 */
export function Tooltip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const current = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const hide = () => {
      clearTimeout(timer.current);
      current.current = null;
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      if (document.body.classList.contains("dragging")) return;
      const el = (e.target as HTMLElement | null)?.closest?.<HTMLElement>("[title],[data-tip]") ?? null;
      if (el === current.current) return;
      hide();
      if (!el) return;
      const t = el.getAttribute("title");
      if (t) {
        el.setAttribute("data-tip", t);
        el.removeAttribute("title");
      }
      const text = el.getAttribute("data-tip");
      if (!text) return;
      current.current = el;
      const x = e.clientX;
      const y = e.clientY;
      timer.current = setTimeout(() => setTip({ text, x, y }), DELAY_MS);
    };
    const move = (e: PointerEvent) => {
      if (!current.current) return;
      setTip((t) => (t ? { ...t, x: e.clientX, y: e.clientY } : t));
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("pointerleave", hide);
      window.removeEventListener("blur", hide);
    };
  }, []);

  if (!tip) return null;
  const flip = tip.x > window.innerWidth - 260;
  return (
    <div className="tip" style={{ left: flip ? tip.x - 14 : tip.x + 14, top: tip.y + 16, transform: flip ? "translateX(-100%)" : undefined }}>
      {tip.text}
    </div>
  );
}
