import { cookies, headers } from "next/headers";
import { endUserSource, internalGraphqlEndpoint, internalGraphqlFetch } from "@/features/keystone/lib/internal-origin";
import type { KeystoneResponse } from "@/features/dashboard/lib/keystoneClient";

/**
 * Whether errors prove that `mutationRoot` refused: successful HTTP, well-formed errors, and no
 * result beside them. An error below the root means the resolver returned, so it may have saved.
 */
function isUnambiguousRefusal(response: Response, body: { data?: unknown; errors?: unknown }, mutationRoot: string) {
  const { data, errors } = body;
  if (!response.ok || !Array.isArray(errors) || !errors.length) return false;
  const noResult = data === undefined || data === null || (
    typeof data === "object" && !Array.isArray(data) &&
    Object.keys(data).length === 1 && (data as Record<string, unknown>)[mutationRoot] === null
  );
  return noResult && errors.every((entry) =>
    typeof entry?.message === "string" && entry.message.trim() !== "" &&
    (entry.path === undefined || (Array.isArray(entry.path) && entry.path.length === 1 && entry.path[0] === mutationRoot)));
}

/**
 * Gym's credential-bearing GraphQL transport for its own server actions and loaders. The
 * session travels only to the deployment-owned internal origin (never one chosen by a
 * request's Host or forwarded headers), redirects are refused, and neither request variables
 * nor raw transport errors are logged or returned. Same result shape as the shared client.
 */
export async function gymGraphql<T = any>(query: string, variables: Record<string, unknown> = {}): Promise<KeystoneResponse<T>> {
  return sendGymGraphql<T>(query, variables);
}

/**
 * Opt-in for a single-root mutation whose retry depends on proof that nothing was saved: `errors`
 * is returned only for an unambiguous refusal. Any other failure has no `errors` and is unverified.
 */
export async function gymGraphqlVerifiedMutation<T = any>(mutationRoot: string, query: string, variables: Record<string, unknown> = {}): Promise<KeystoneResponse<T>> {
  return sendGymGraphql<T>(query, variables, mutationRoot);
}

async function sendGymGraphql<T>(query: string, variables: Record<string, unknown>, mutationRoot?: string): Promise<KeystoneResponse<T>> {
  try {
    const token = (await cookies()).get("keystonejs-session")?.value;
    const source = endUserSource(await headers());
    const response = await internalGraphqlFetch(internalGraphqlEndpoint(), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    }, source);
    const body = await response.json().catch(() => null) as { data?: T; errors?: Array<{ message?: string }> } | null;
    if (mutationRoot && body?.errors !== undefined && !isUnambiguousRefusal(response, body, mutationRoot)) {
      return { success: false, error: "The result could not be verified" };
    }
    if (body?.errors?.length) {
      return { success: false, error: body.errors.map((entry) => entry?.message || "Request failed").join("\n"), errors: body.errors };
    }
    if (!response.ok || !body?.data) return { success: false, error: `Request failed (${response.status})` };
    return { success: true, data: body.data };
  } catch (error) {
    console.error("Gym GraphQL request failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return { success: false, error: "The request could not be completed" };
  }
}
