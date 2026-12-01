import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

const description = "Escribe tus propósitos y arma un collage de recortes listo para usar como fondo de pantalla.";

export const metadata: Metadata = {
  // base para que las imágenes de compartir tengan URL absoluta
  metadataBase: new URL(siteUrl),
  title: "Mi cuadro de sueños 2027",
  description,
  openGraph: {
    title: "Mi cuadro de sueños 2027",
    description,
    siteName: "Mi cuadro de sueños",
    locale: "es_ES",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Mi cuadro de sueños 2027",
    description,
  },
};

export const viewport: Viewport = {
  themeColor: "#f0efec",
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
