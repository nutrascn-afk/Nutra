import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
const isServerRenderedWeb = Platform.OS === 'web' && typeof window === 'undefined';
const authStorage = {
  getItem: (key: string) => isServerRenderedWeb ? Promise.resolve(null) : AsyncStorage.getItem(key),
  setItem: (key: string, value: string) => isServerRenderedWeb ? Promise.resolve() : AsyncStorage.setItem(key, value),
  removeItem: (key: string) => isServerRenderedWeb ? Promise.resolve() : AsyncStorage.removeItem(key),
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
