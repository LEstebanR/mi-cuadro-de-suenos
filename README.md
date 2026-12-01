# Mi cuadro de sueños 2027

Escribe de 1 a 9 propósitos y la app arma un collage con recortes de revista: elige una foto para cada meta y te deja mover, ampliar o reducir (con la manija de la esquina) fotos y textos —lo último que mueves queda encima—, mostrar u ocultar el texto sobre cada foto, cambiar fuentes, colores y papel de fondo (cartón, corcho, crema, cuaderno, rosa o pizarra), y descargar un PNG en dos formatos:

- **Celular**: 1080 × 1920 px → `mi-cuadro-de-suenos-2027.png`
- **Horizontal**: 1920 × 1080 px → `mi-cuadro-de-suenos-2027-horizontal.png`

El borrador (metas, orden, fotos y posiciones) se guarda en `localStorage`.

## Comandos

Requiere [Bun](https://bun.sh).

```bash
bun install      # instalar
bun run dev      # desarrollo en http://localhost:3000
bun run build    # compilación de producción
bun run start    # servir la compilación
bun test         # pruebas del selector de fotos
```

## Fotos

- **Catálogo incluido** (`public/photos`, datos en `src/lib/catalog.ts`): 42 fotos de Wikimedia Commons, 4–6 por categoría más 3 paisajes neutros. Todas con licencia que permite uso y redistribución (dominio público, CC0, CC BY o CC BY-SA). Autor, fuente y licencia de cada una se muestran en «Créditos de las fotos» dentro de la app. Las licencias se tomaron de los metadatos de Commons; no se revisó cada archivo a mano.
- **Fotos de la comunidad**: si nadie encuentra una foto adecuada, puede subir una con descripción, categorías y palabras clave. El navegador la comprime antes de enviarla (lado mayor ≤ 1600 px, WebP calidad 0,85, sin EXIF) y queda disponible al instante para todos.

### Dónde se guardan las subidas

| Entorno | Almacenamiento |
| --- | --- |
| Con `BLOB_READ_WRITE_TOKEN` (p. ej. Vercel con un Blob store conectado) | Vercel Blob (`uploads/`) |
| Sin esa variable | Disco local: `./data/uploads` (o `UPLOADS_DIR`) |

En Vercel el disco no persiste: conecta un Blob store al proyecto para que las subidas se conserven. Las imágenes se sirven desde `/api/photos/[id]` (mismo origen) para que el lienzo se pueda exportar.

Las subidas se publican sin moderación. Para quitar una, borra su `.json` y su imagen del almacenamiento.
