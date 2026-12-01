"use client";

import { useEffect, useState } from "react";
import { Loader } from "./Logo";

export const BUY_ME_A_COFFEE_URL = "https://buymeacoffee.com/lesteban?l=es";
/** Widget oficial de Buy Me a Coffee: a diferencia de la página normal, sí se puede mostrar dentro de la app. */
// l=es fuerza el español aunque el navegador esté en otro idioma
const WIDGET_URL = `https://www.buymeacoffee.com/widget/page/lesteban?l=es&description=${encodeURIComponent(
  "¡Gracias por apoyar Mi cuadro de sueños!",
)}&color=${encodeURIComponent("#b8361f")}`;

/** Evento para abrir el panel del café desde cualquier parte (por ejemplo, la tarjeta de Feliz año). */
const OPEN_EVENT = "abrir-cafe";
export const openCoffee = () => window.dispatchEvent(new Event(OPEN_EVENT));

function CupIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" />
      <path className="vapor" d="M7 2c0 1 1 1 1 2M11 2c0 1 1 1 1 2M15 2c0 1 1 1 1 2" />
    </svg>
  );
}

/** Botón amarillo (para la tarjeta de Feliz año): abre el mismo panel que el botón flotante. */
export default function CoffeeLink({ className = "", onBeforeOpen }: { className?: string; onBeforeOpen?: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        onBeforeOpen?.();
        openCoffee();
      }}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full bg-[#ffdd00] px-5 text-sm font-bold text-[#1d1a17] shadow-[0_8px_20px_-10px_rgba(0,0,0,0.5)] transition-transform hover:-translate-y-0.5 ${className}`}
    >
      <CupIcon size={18} />
      Invítame un café
    </button>
  );
}

/**
 * Botón flotante en la esquina inferior derecha que abre un panel con el pago de Buy Me a Coffee
 * dentro de la app. En celular, mientras se edita una pieza, el botón se vuelve una taza pequeña.
 */
export function CoffeeFloating({ compactOnMobile = false }: { compactOnMobile?: boolean }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Invítame un café"
        title="Invítame un café"
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}
        className={`group fixed right-4 z-40 inline-flex items-center gap-2 rounded-full bg-[#ffdd00] font-bold text-[#1d1a17] shadow-[0_10px_28px_-10px_rgba(0,0,0,0.55)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_32px_-10px_rgba(0,0,0,0.6)] ${
          compactOnMobile ? "bottom-[5.5rem] p-3 lg:bottom-5 lg:py-2.5 lg:pr-5 lg:pl-4" : "bottom-5 py-2.5 pr-5 pl-4"
        }`}
      >
        <CupIcon />
        <span className={`text-sm ${compactOnMobile ? "hidden lg:inline" : ""}`}>Invítame un café</span>
      </button>

      {open && (
        <>
          {/* fondo para cerrar tocando afuera (solo celular, donde el panel ocupa casi toda la pantalla) */}
          <div aria-hidden className="fixed inset-0 z-40 bg-tinta/30 lg:hidden" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Invítame un café"
            className="sheet-in fixed inset-x-2 bottom-2 z-50 flex h-[86dvh] flex-col overflow-hidden rounded-xl bg-papel shadow-[0_24px_60px_-20px_rgba(0,0,0,0.55)] lg:inset-x-auto lg:right-4 lg:bottom-20 lg:h-[min(640px,calc(100dvh-7rem))] lg:w-[380px]"
          >
            <header className="flex items-center gap-3 px-4 py-3">
              <span className="grid size-9 place-items-center rounded-full bg-[#ffdd00] text-[#1d1a17]">
                <CupIcon size={18} />
              </span>
              <div className="min-w-0">
                <p className="font-display text-base font-bold leading-tight">Invítame un café</p>
                <p className="text-xs text-tinta-suave">Si tu cuadro te gustó, me ayudas a seguir mejorándolo.</p>
                <p className="mt-0.5 text-xs font-semibold text-tinta">Los montos están en dólares (USD).</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar"
                className="ml-auto grid size-9 shrink-0 place-items-center rounded-full text-tinta-suave hover:bg-white hover:text-tinta"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </header>
            <div className="relative flex-1 bg-white">
              {!loaded && (
                <p className="absolute inset-0 flex items-center justify-center gap-2.5 text-sm text-tinta-suave">
                  <Loader label="Cargando Buy Me a Coffee" className="text-base" />
                  Cargando…
                </p>
              )}
              {/* contenido de Buy Me a Coffee: solo se carga cuando la persona abre el panel */}
              <iframe
                src={WIDGET_URL}
                title="Buy Me a Coffee"
                allow="payment"
                onLoad={() => setLoaded(true)}
                className="relative h-full w-full border-0"
              />
            </div>
            <a
              href={BUY_ME_A_COFFEE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 text-center text-xs text-tinta-suave underline-offset-4 hover:text-tinta hover:underline"
            >
              ¿No carga? Ábrelo en Buy Me a Coffee
            </a>
          </div>
        </>
      )}
    </>
  );
}
