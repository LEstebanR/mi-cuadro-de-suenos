"use client";

import { useEffect, useRef, useState } from "react";

/** Pausa tras la cual un cambio queda como un paso del historial (agrupa arrastres y escritura). */
const GROUP_MS = 400;
const MAX_STEPS = 100;

interface History<T> {
  past: T[];
  future: T[];
  /** último estado guardado como paso */
  committed: T;
}

/**
 * Deshacer/rehacer sobre un estado inmutable. No envuelve setState: observa los cambios y los
 * agrupa por pausas, así un arrastre con cientos de movimientos cuenta como un solo paso.
 */
export function useHistory<T>(value: T, setValue: (v: T) => void) {
  const [hist, setHist] = useState<History<T>>({ past: [], future: [], committed: value });
  const skipRef = useRef(false);

  useEffect(() => {
    if (skipRef.current) {
      skipRef.current = false;
      return;
    }
    const t = setTimeout(() => {
      setHist((h) =>
        h.committed === value ? h : { past: [...h.past, h.committed].slice(-MAX_STEPS), future: [], committed: value },
      );
    }, GROUP_MS);
    return () => clearTimeout(t);
  }, [value]);

  const pending = value !== hist.committed;
  const canUndo = pending || hist.past.length > 0;
  const canRedo = !pending && hist.future.length > 0;

  const undo = () => {
    if (pending) {
      // primero se descarta el cambio que aún no era un paso
      skipRef.current = true;
      setHist((h) => ({ ...h, future: [value, ...h.future] }));
      setValue(hist.committed);
      return;
    }
    const prev = hist.past[hist.past.length - 1];
    if (prev === undefined) return;
    skipRef.current = true;
    setHist((h) => ({ past: h.past.slice(0, -1), future: [h.committed, ...h.future], committed: prev }));
    setValue(prev);
  };

  const redo = () => {
    const next = hist.future[0];
    if (next === undefined || pending) return;
    skipRef.current = true;
    setHist((h) => ({ past: [...h.past, h.committed], future: h.future.slice(1), committed: next }));
    setValue(next);
  };

  return { undo, redo, canUndo, canRedo };
}
