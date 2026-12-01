import { ImageResponse } from "next/og";
import { LOGO_SVG } from "@/components/Logo";

// Ícono para «Agregar a pantalla de inicio» en iPhone (180×180, fondo liso: iOS no admite transparencia)
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

const LOGO = `data:image/svg+xml;base64,${Buffer.from(LOGO_SVG).toString("base64")}`;

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#f0efec" }}>
        <img src={LOGO} alt="" width={132} height={132} />
      </div>
    ),
    size,
  );
}
