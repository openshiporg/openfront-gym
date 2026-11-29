import { getGymSettings } from "@/features/storefront/lib/data/gym-settings";

/** The club's public name for the staff sign-in pages; null when settings cannot be read. */
export async function getClubName() {
  try {
    return (await getGymSettings())?.name?.trim() || null;
  } catch {
    return null;
  }
}
