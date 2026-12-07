import { supabase } from '../components/supabase';

/** Builds URLs for Nutra's hosted API routes in native apps and web. */
export function getNutraApiUrl(route: string) {
  const normalizedRoute = route.replace(/^\/+/, '');
  const configuredBase = process.env.EXPO_PUBLIC_CONTENT_SAFETY_API_URL?.trim().replace(/\/+$/, '');
  if (configuredBase) return `${configuredBase}/${normalizedRoute}`;
  if (typeof window !== 'undefined') return `/${normalizedRoute}`;
  return null;
}

/** Attaches the signed-in user's short-lived Supabase access token. */
export async function getNutraApiAuthHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  return session ? { Authorization: `Bearer ${session.access_token}` } : {};
}
