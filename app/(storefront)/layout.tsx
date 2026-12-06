import type { Metadata } from "next";
import StorefrontServer from "@/features/storefront/screens/StorefrontServer";
import { UNCONFIGURED_STOREFRONT } from "@/features/storefront/lib/brand";
import { getStorefrontConfig } from "@/features/storefront/lib/data/gym-settings";

export async function generateMetadata(): Promise<Metadata> {
  const config = await getStorefrontConfig();
  const configuredOrigin = process.env.NEXTAUTH_URL?.trim();
  const metadataBase = configuredOrigin ? new URL(configuredOrigin) : undefined;
  if (!config) {
    return {
      metadataBase,
      title: UNCONFIGURED_STOREFRONT.name,
      description: UNCONFIGURED_STOREFRONT.description,
      robots: { index: false, follow: false },
    };
  }
  const description = config.heroSubheadline || config.description || config.tagline || undefined;
  return {
    metadataBase,
    title: { default: config.name, template: `%s · ${config.name}` },
    description,
    openGraph: {
      type: "website",
      siteName: config.name,
      title: config.name,
      description,
      // A stable address: uploaded photos are served through short-lived signed links.
      images: config.heroImageUrl ? [{ url: "/club-photo" }] : undefined,
    },
    twitter: { card: config.heroImageUrl ? "summary_large_image" : "summary" },
  };
}

export default function StorefrontLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <StorefrontServer>{children}</StorefrontServer>;
}
