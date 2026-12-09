import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
const isServerRenderedWeb = Platform.OS === 'web' && typeof window === 'undefined';

// Keep Supabase auth in one persistent browser store across all web screens.
// This avoids a mismatch where the app appears signed in locally but a
// feature screen receives a null Supabase session.
const authStorage = {
  getItem: async (key: string) => {
    if (isServerRenderedWeb) return null;
    if (Platform.OS === 'web') {
      try { return window.localStorage.getItem(key); } catch { /* Fall back below. */ }
    }
    return AsyncStorage.getItem(key);
  },
  setItem: async (key: string, value: string) => {
    if (isServerRenderedWeb) return;
    if (Platform.OS === 'web') {
      try { window.localStorage.setItem(key, value); return; } catch { /* Fall back below. */ }
    }
    await AsyncStorage.setItem(key, value);
  },
  removeItem: async (key: string) => {
    if (isServerRenderedWeb) return;
    if (Platform.OS === 'web') {
      try { window.localStorage.removeItem(key); return; } catch { /* Fall back below. */ }
    }
    await AsyncStorage.removeItem(key);
  },
};

export const supabase = createClient(
  supabaseUrl || 'https://nutra-not-configured.supabase.co',
  supabasePublishableKey || 'nutra-not-configured',
  {
    auth: {
      storage: authStorage,
      flowType: Platform.OS === 'web' ? 'implicit' : 'pkce',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);
