import { headers } from "next/headers";

/**
 * Get the base URL for the application dynamically
 * Works both server-side and client-side without requiring environment variables
 */

export async function getBaseUrl(): Promise<string> {
  // Client-side: use window.location
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }

  // Server-side: try to get from headers
  if (typeof process !== 'undefined') {
    try {
      // Import headers from next/headers (only works in app directory)
      const headersList = await headers();
      
      // APP_URL when set, else the Host this request arrived on.
      // X-Forwarded-* headers are never read: any caller can send them.
      const { originFromHeaders } = await import('@/features/keystone/mcp-oauth/core');
      const origin = originFromHeaders(headersList);
      if (origin) return origin;
    } catch (e) {
      // headers() might not be available in all contexts (e.g., API routes)
      // Fall through to default
    }
  }

  // Production fallback - return empty string and let relative URLs work
  return '';
}

/**
 * Get the GraphQL endpoint URL
 */
export async function getGraphQLEndpoint(): Promise<string> {
  const baseUrl = await getBaseUrl();
  return `${baseUrl}/api/graphql`;
}

/**
 * Server-side GraphQL target. On the server this is Gym's internal origin (same-process loopback)
 * with a signed per-end-user identity, so server renders don't share the public egress IP bucket.
 * In the browser, or when the internal origin is unknown, it is the public endpoint exactly as before.
 */
export async function getServerGraphQLTarget(
  sourceHeaders?: { get(name: string): string | null } | null,
): Promise<{ endpoint: string; fetch?: typeof fetch }> {
  if (typeof window === 'undefined') {
    const { internalGraphqlEndpoint, createInternalGraphqlFetch, endUserSource } = await import('@/features/keystone/lib/internal-origin');
    let endpoint: string | null = null;
    try { endpoint = internalGraphqlEndpoint(); } catch { endpoint = null; }
    if (endpoint) {
      let headersList = sourceHeaders ?? null;
      if (!headersList) {
        try { headersList = await headers(); } catch { headersList = null; }
      }
      return { endpoint, fetch: createInternalGraphqlFetch(endUserSource(headersList)) };
    }
  }
  return { endpoint: await getGraphQLEndpoint() };
}
