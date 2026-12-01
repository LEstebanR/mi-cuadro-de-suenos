import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mi cuadro de sueños 2027",
  description: "Escribe tus propósitos y arma un collage de recortes listo para usar como fondo de pantalla.",
};

export const viewport: Viewport = {
  themeColor: "#f4ecdd",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full">
        {children}
        {/* Vercel Web Analytics: visitas anónimas, sin cookies (se activa en el panel de Vercel) */}
        <Analytics />
      </body>
    </html>
  );
}
