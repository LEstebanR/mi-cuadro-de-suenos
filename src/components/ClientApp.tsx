"use client";

import dynamic from "next/dynamic";

// El cuadro vive en localStorage y en Canvas: se renderiza solo en el navegador.
const DreamBoardApp = dynamic(() => import("./DreamBoardApp"), {
  ssr: false,
  loading: () => (
    <main className="grid min-h-dvh place-items-center">
      <p className="font-display text-2xl text-tinta-suave">Preparando tu cuadro…</p>
    </main>
  ),
});

export default function ClientApp() {
  return <DreamBoardApp />;
}
