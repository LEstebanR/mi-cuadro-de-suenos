"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import Logo, { Loader } from "./Logo";

// El cuadro vive en localStorage y en Canvas: se renderiza solo en el navegador.
const loadApp = () => import("./DreamBoardApp");
const DreamBoardApp = dynamic(loadApp, { ssr: false, loading: () => null });

/** Tiempo mínimo de la pantalla de inicio: lo justo para ver entrar los recortes. */
const MIN_SPLASH_MS = 900;

export default function ClientApp() {
  const [phase, setPhase] = useState<"show" | "fade" | "gone">("show");

  useEffect(() => {
    let alive = true;
    Promise.all([loadApp(), new Promise((r) => setTimeout(r, MIN_SPLASH_MS))]).then(() => {
      if (!alive) return;
      setPhase("fade");
      setTimeout(() => alive && setPhase("gone"), 320);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <>
      <DreamBoardApp />
      {phase !== "gone" && (
        <div
          aria-hidden={phase === "fade"}
          className={`fixed inset-0 z-[100] grid place-items-center bg-crema transition-opacity duration-300 ease-out ${phase === "fade" ? "pointer-events-none opacity-0" : "opacity-100"}`}
        >
          <div className="flex flex-col items-center gap-5">
            <Logo animated className="size-20" />
            <p className="font-display text-2xl font-bold tracking-tight text-tinta">Mi cuadro de sueños</p>
            <p className="flex items-center gap-2.5 text-sm text-tinta-suave">
              <Loader label="Preparando tu cuadro" className="text-base" />
              Preparando tu cuadro…
            </p>
          </div>
        </div>
      )}
    </>
  );
}
