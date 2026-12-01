import type { MetadataRoute } from "next";

// Para guardar la app en la pantalla de inicio del celular
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mi cuadro de sueños 2027",
    short_name: "Mi cuadro",
    description: "Escribe tus propósitos y arma un collage de recortes listo para usar como fondo de pantalla.",
    lang: "es",
    start_url: "/",
    display: "standalone",
    background_color: "#f0efec",
    theme_color: "#f0efec",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
