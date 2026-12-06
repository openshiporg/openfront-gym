import { parseDayHours } from "@/features/keystone/lib/gym-hours";
import { publicSupportEmail } from "@/features/storefront/lib/contact-config";

/** The site's public address, when one is configured. */
export function siteOrigin() {
  return process.env.NEXTAUTH_URL?.trim().replace(/\/$/, "") || "";
}

const DAY_NAMES: Record<string, string> = {
  monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday",
};
const clock = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

type ClubFacts = {
  description?: string | null;
  heroSubheadline?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  hours?: unknown;
  heroImageUrl?: string | null;
};

/**
 * Search-engine description of the club (schema.org HealthClub), built only from what the club
 * has published in Store Settings. Null when there is no public address to anchor it to.
 */
export function clubJsonLd(config: ClubFacts | null | undefined, name: string) {
  const origin = siteOrigin();
  if (!config || !origin) return null;
  const hours = config.hours && typeof config.hours === "object" && !Array.isArray(config.hours) ? (config.hours as Record<string, unknown>) : {};
  const openingHoursSpecification = Object.entries(hours).flatMap(([key, value]) => {
    const dayOfWeek = DAY_NAMES[key.toLowerCase()];
    const parsed = dayOfWeek ? parseDayHours(value) : null;
    if (!parsed || parsed === "closed") return [];
    if (parsed === "all") return [{ "@type": "OpeningHoursSpecification", dayOfWeek, opens: "00:00", closes: "23:59" }];
    return parsed.map((range) => ({ "@type": "OpeningHoursSpecification", dayOfWeek, opens: clock(range.start), closes: clock(range.end) }));
  });
  const email = publicSupportEmail(config.email);
  const data = {
    "@context": "https://schema.org",
    "@type": "HealthClub",
    name,
    url: `${origin}/`,
    ...(config.heroSubheadline || config.description ? { description: config.heroSubheadline || config.description } : {}),
    ...(config.heroImageUrl ? { image: `${origin}/club-photo` } : {}),
    ...(config.address ? { address: config.address } : {}),
    ...(config.phone ? { telephone: config.phone } : {}),
    ...(email ? { email } : {}),
    ...(openingHoursSpecification.length ? { openingHoursSpecification } : {}),
  };
  // "<" is escaped so published text can never close the script element.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
