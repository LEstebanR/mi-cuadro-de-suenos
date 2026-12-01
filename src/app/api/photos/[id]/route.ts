import { isValidUploadId, readUploadFile } from "@/lib/uploads-store";

// Sirve la imagen desde el mismo origen para que el lienzo no quede «contaminado» y se pueda exportar.
export async function GET(_req: Request, ctx: RouteContext<"/api/photos/[id]">) {
  const { id } = await ctx.params;
  if (!isValidUploadId(id)) return new Response("No encontrada", { status: 404 });
  const file = await readUploadFile(id);
  if (!file) return new Response("No encontrada", { status: 404 });
  return new Response(file.body, {
    headers: {
      "Content-Type": file.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
