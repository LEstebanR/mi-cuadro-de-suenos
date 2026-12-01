/**
 * Logotipo: el cuadro en miniatura. Un papel kraft, una tarjeta recortada con su «foto»
 * y la tira de texto. Sin letras ni números, se lee igual a 16 px que en grande.
 */
export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><polygon points="4,6 14,4 26,6 38,4 44,8 43,20 45,32 42,44 30,42 18,44 6,43 3,31 5,19" fill="#d9c5a3"/><g transform="rotate(-6 24 22)"><polygon points="12,10 18,9 25,10.5 31,9 36,10 35.5,17 36.5,25 35,34 28,33 20,34.5 12.5,33.5 11.5,26 12.5,18" fill="#f8f4ea"/><rect x="15" y="13" width="18" height="15" fill="#b8361f"/><circle cx="27.5" cy="17.5" r="3" fill="#e3a92b"/></g><polygon points="13,30 22,29 34,30.5 33.5,36 23,37 13.5,36" fill="#2a2118"/></svg>`;

export default function Logo({ className = "", animated = false }: { className?: string; animated?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <polygon className={animated ? "recorte-entra" : undefined} points="4,6 14,4 26,6 38,4 44,8 43,20 45,32 42,44 30,42 18,44 6,43 3,31 5,19" fill="#d9c5a3" />
      <g transform="rotate(-6 24 22)">
        <g className={animated ? "recorte-entra recorte-2" : undefined}>
          <polygon points="12,10 18,9 25,10.5 31,9 36,10 35.5,17 36.5,25 35,34 28,33 20,34.5 12.5,33.5 11.5,26 12.5,18" fill="#f8f4ea" />
          <rect x="15" y="13" width="18" height="15" fill="#b8361f" />
          <circle cx="27.5" cy="17.5" r="3" fill="#e3a92b" />
        </g>
      </g>
      <polygon className={animated ? "recorte-entra recorte-3" : undefined} points="13,30 22,29 34,30.5 33.5,36 23,37 13.5,36" fill="#2a2118" />
    </svg>
  );
}

/** Loader: tres recortes que laten por turnos (kraft, tomate, tinta). */
export function Loader({ className = "", label = "Cargando" }: { className?: string; label?: string }) {
  return (
    <span role="status" aria-label={label} className={`inline-flex items-center gap-1 ${className}`}>
      <span className="recorte-late block size-[0.55em] -rotate-6 bg-kraft" />
      <span className="recorte-late recorte-2 block size-[0.55em] rotate-3 bg-tomate" />
      <span className="recorte-late recorte-3 block size-[0.55em] -rotate-2 bg-tinta" />
    </span>
  );
}
