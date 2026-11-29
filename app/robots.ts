import type { MetadataRoute } from "next";

const origin = () => process.env.NEXTAUTH_URL?.trim().replace(/\/$/, "") || "";

/** Public club pages are open to search engines; staff, account and kiosk pages are not. */
export default function robots(): MetadataRoute.Robots {
  const base = origin();
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/dashboard", "/admin", "/api", "/account", "/member", "/kiosk"] }],
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
