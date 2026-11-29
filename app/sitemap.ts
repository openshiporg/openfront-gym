import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

const PUBLIC_PAGES = ["", "/schedule", "/classes", "/memberships", "/instructors", "/facilities", "/gift-cards", "/contact", "/join"];

/** The club's public pages. Relative to the request's own origin when no site address is configured. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXTAUTH_URL?.trim().replace(/\/$/, "") || "";
  if (!base) return [];
  return PUBLIC_PAGES.map((path) => ({ url: `${base}${path || "/"}`, changeFrequency: path === "/schedule" ? "daily" : "weekly" }));
}
