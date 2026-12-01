export default function Footer({ onCredits }: { onCredits: () => void }) {
  return (
    <footer className="mt-8 w-full text-sm lg:mt-2">
      <div className="flex flex-wrap items-center justify-center gap-x-1 gap-y-3 sm:gap-x-2">
        <a
          href="https://github.com/LEstebanR/mi-cuadro-de-suenos"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Proyecto en GitHub"
          className="text-tinta-suave transition-colors hover:text-tinta"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
            <path d="M9 18c-4.51 2-5-2-7-2" />
          </svg>
        </a>
        <div aria-hidden className="mx-2 h-[30px] w-[0.5px] rotate-[20deg] bg-tinta/20" />
        <div className="flex items-center gap-x-1 text-xs sm:text-base">
          <span className="text-tinta-suave">Hecho con</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="text-red-500" aria-label="amor" role="img">
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
          </svg>
          <span className="text-tinta-suave">por</span>
          <a href="https://lesteban.dev" target="_blank" rel="noopener noreferrer" className="font-semibold underline-offset-4 hover:underline">
            LEstebanR
          </a>
        </div>
      </div>
      <p className="mt-3 text-center lg:mt-1">
        <button type="button" onClick={onCredits} className="text-xs text-tinta-suave/80 underline-offset-4 hover:text-tinta hover:underline">
          Créditos de las fotos
        </button>
      </p>
    </footer>
  );
}
