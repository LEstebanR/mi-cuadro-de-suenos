"use client";

import { useEffect, useRef } from "react";
import CoffeeLink from "./CoffeeLink";

const CONFETTI_COLORS = ["#b8361f", "#e3a92b", "#285e48", "#2b4c8c", "#f7f2e7", "#efcfc8"];

// confeti determinista (mismo dibujo siempre, sin parpadeos entre renders)
const CONFETTI = Array.from({ length: 46 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return {
    left: r(1) * 100,
    delay: r(2) * 1.6,
    duration: 2.6 + r(3) * 2.2,
    rotate: r(4) * 360,
    w: 6 + r(5) * 8,
    h: 10 + r(6) * 10,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  };
});

/** Palabras recortadas de revista: cada una con su papel, fuente y giro. */
const WORDS = [
  { text: "¡Feliz", bg: "#1d1a17", fg: "#f7f2e7", font: '"Fraunces Variable"', weight: 800, rot: -4, size: "clamp(2.2rem, 7vw, 3.6rem)" },
  { text: "año", bg: "#e3a92b", fg: "#1d1a17", font: '"Caveat Variable"', weight: 700, rot: 3, size: "clamp(2.8rem, 9vw, 4.6rem)" },
  { text: "2027!", bg: "#b8361f", fg: "#fff8ef", font: '"Anton"', weight: 400, rot: -2, size: "clamp(3rem, 11vw, 5.6rem)" },
];

export default function Celebration({ open, shared = false, onClose }: { open: boolean; shared?: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby="feliz-title"
      className="m-auto w-[min(94vw,520px)] max-w-none overflow-hidden rounded-xl bg-transparent p-0 shadow-2xl"
    >
      <div
        className="relative overflow-hidden px-6 pt-10 pb-7 text-center"
        style={{
          background: "radial-gradient(120% 90% at 50% 0%, #e8d6b5 0%, #d9c5a3 55%, #c9b18a 100%)",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          title="Cerrar"
          className="absolute top-3 right-3 z-10 grid size-10 place-items-center rounded-full bg-papel/85 text-tinta shadow-sm transition-colors hover:bg-papel"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {CONFETTI.map((c, i) => (
            <span
              key={i}
              className="confeti absolute top-[-24px] block rounded-[2px]"
              style={{
                left: `${c.left}%`,
                width: c.w,
                height: c.h,
                background: c.color,
                transform: `rotate(${c.rotate}deg)`,
                animationDelay: `${c.delay}s`,
                animationDuration: `${c.duration}s`,
              }}
            />
          ))}
        </div>

        <h2 id="feliz-title" className="relative flex flex-col items-center gap-2">
          {WORDS.map((w) => (
            <span
              key={w.text}
              className="inline-block px-4 py-1 leading-none shadow-[0_6px_14px_-6px_rgba(30,18,6,0.55)]"
              style={{
                background: w.bg,
                color: w.fg,
                fontFamily: w.font,
                fontWeight: w.weight,
                fontSize: w.size,
                transform: `rotate(${w.rot}deg)`,
                clipPath: "polygon(1% 4%, 9% 0, 22% 3%, 38% 0, 55% 4%, 71% 1%, 86% 3%, 99% 0, 100% 48%, 98% 96%, 84% 100%, 67% 97%, 50% 100%, 33% 96%, 17% 100%, 2% 97%, 0 52%)",
              }}
            >
              {w.text}
            </span>
          ))}
        </h2>

        <p className="relative mx-auto mt-6 max-w-sm rounded-xl bg-papel/90 px-4 py-3 text-tinta shadow-sm">
          {shared ? "Tu cuadro ya se compartió." : "Tu cuadro ya está guardado."} Ponlo de fondo y míralo cada día: que este año se cumplan todos tus sueños.
        </p>

        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="relative mt-5 min-h-12 rounded-lg bg-tinta px-7 font-semibold text-papel hover:bg-tinta/85"
        >
          ¡Gracias!
        </button>
        <p className="relative mt-4 flex flex-col items-center gap-2 text-sm text-tinta">
          ¿Te gustó? Puedes invitarme un café ☺
          <CoffeeLink onBeforeOpen={onClose} />
        </p>
      </div>
    </dialog>
  );
}
