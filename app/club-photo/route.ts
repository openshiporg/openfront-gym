import { getStorefrontConfig } from "@/features/storefront/lib/data/gym-settings";

export const dynamic = "force-dynamic";

/**
 * The club's main photo at a stable address, for link previews and search engines. Uploaded photos
 * are served from storage through short-lived signed links, which a shared link cannot keep.
 */
export async function GET() {
  const config = await getStorefrontConfig().catch(() => null);
  const source = config?.heroImageUrl;
  if (!source || !/^https:\/\//.test(source)) return new Response(null, { status: 404 });
  const upstream = await fetch(source, { cache: "no-store" }).catch(() => null);
  const type = upstream?.headers.get("content-type") || "";
  if (!upstream?.ok || !upstream.body || !type.startsWith("image/")) return new Response(null, { status: 404 });
  return new Response(upstream.body, {
    headers: { "content-type": type, "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" },
  });
}
