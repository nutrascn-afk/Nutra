import { supabase } from '../components/supabase';

const rawSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabaseUrl = rawSupabaseUrl ? rawSupabaseUrl.replace(/\/+$/, '') : '';
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

/** Builds URLs for Supabase Edge Functions used by the web and native clients. */
export function getNutraApiUrl(route: string) {
  const normalizedRoute = route.split('/').filter(Boolean).join('/');
  if (!supabaseUrl || !/^[a-z0-9-]+$/.test(normalizedRoute)) return null;
  return supabaseUrl + '/functions/v1/' + normalizedRoute;
}

/** Attaches the public API key and the signed-in user's short-lived access token. */
export async function getNutraApiAuthHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  return {
    ...(publishableKey ? { apikey: publishableKey } : {}),
    ...(session ? { Authorization: 'Bearer ' + session.access_token } : {}),
  };
}
