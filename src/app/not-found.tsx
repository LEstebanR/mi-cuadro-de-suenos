import Link from "next/link";
import Logo from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">
        <Logo className="size-16" />
        <h1 className="font-display text-2xl font-bold tracking-tight">Esta página no existe</h1>
        <p className="text-tinta-suave">Puede que el enlace esté mal escrito o que la página se haya movido.</p>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-lg bg-tomate px-5 text-sm font-semibold text-papel hover:bg-tomate-oscuro">
          Ir a mi cuadro de sueños
        </Link>
      </div>
    </main>
  );
}
