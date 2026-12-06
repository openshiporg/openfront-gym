import type { MetadataRoute } from "next";
import { getClassTypes } from "@/features/storefront/lib/data/classes";
import { getInstructors } from "@/features/storefront/lib/data/instructors";

export const dynamic = "force-dynamic";

const PUBLIC_PAGES = ["", "/schedule", "/classes", "/memberships", "/instructors", "/facilities", "/gift-cards", "/contact", "/join"];

/** The club's public pages, plus one entry per published class and coach. Empty when no site address is configured. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXTAUTH_URL?.trim().replace(/\/$/, "") || "";
  if (!base) return [];
  const [classes, coaches] = await Promise.all([getClassTypes().catch(() => []), getInstructors().catch(() => [])]);
  return [
    ...PUBLIC_PAGES.map((path) => ({ url: `${base}${path || "/"}`, changeFrequency: path === "/schedule" ? ("daily" as const) : ("weekly" as const) })),
    ...classes.map((item) => ({ url: `${base}/classes/${item.id}`, changeFrequency: "weekly" as const })),
    ...coaches.map((item) => ({ url: `${base}/instructors/${item.id}`, changeFrequency: "weekly" as const })),
  ];
}
