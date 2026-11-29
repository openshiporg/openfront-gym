import type { MetadataRoute } from "next";
import { getClubName } from "@/features/dashboard/lib/clubName";

export const dynamic = "force-dynamic";

/** Lets a member add the club to their phone's home screen under the club's own name. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const name = (await getClubName()) || "Gym";
  return {
    name,
    short_name: name.length > 12 ? name.split(" ")[0] : name,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      { src: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
