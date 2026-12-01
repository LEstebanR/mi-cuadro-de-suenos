export const BUY_ME_A_COFFEE_URL = "https://buymeacoffee.com/lesteban?l=es";

export default function CoffeeLink({ className = "" }: { className?: string }) {
  return (
    <a
      href={BUY_ME_A_COFFEE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex min-h-10 items-center gap-2 rounded-full bg-[#ffdd00] px-4 text-sm font-semibold text-[#1d1a17] shadow-sm transition-transform hover:-translate-y-0.5 ${className}`}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1M6 2v2" />
      </svg>
      Invítame un café
    </a>
  );
}

/** Botón flotante en la esquina inferior derecha. */
export function CoffeeFloating({ hiddenOnMobile = false }: { hiddenOnMobile?: boolean }) {
  return (
    <a
      href={BUY_ME_A_COFFEE_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Invítame un café en Buy Me a Coffee"
      className={`group fixed right-4 bottom-4 z-40 ${hiddenOnMobile ? "max-lg:hidden" : ""} inline-flex items-center gap-2 rounded-full bg-papel/90 py-2 pr-4 pl-3 text-sm font-semibold text-tinta shadow-[0_8px_24px_-12px_rgba(42,33,24,0.45)] ring-1 ring-black/10 backdrop-blur transition hover:-translate-y-0.5 hover:bg-[#ffdd00]`}
    >
      <span aria-hidden className="relative grid place-items-center">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" />
          <path className="vapor" d="M7 2c0 1 1 1 1 2M11 2c0 1 1 1 1 2M15 2c0 1 1 1 1 2" />
        </svg>
      </span>
      <span>Invítame un café</span>
    </a>
  );
}
