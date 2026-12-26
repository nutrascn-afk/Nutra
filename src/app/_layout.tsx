import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { ActivityIndicator, Platform, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import AuthGate from '@/components/auth-gate';
import { DailyAds } from '@/components/daily-ads';
import { AuthSessionContext, deleteCurrentAccount, exportLocalAccountData, handleSupabaseAuthRedirect, restoreLocalAccountSession, signOutRemoteAccount } from '@/components/auth-session';
import { isSupabaseConfigured, supabase } from '@/components/supabase';
if (Platform.OS !== 'web') void SplashScreen.preventAutoHideAsync();
export default function TabLayout() {
  const colorScheme = useColorScheme();
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [passwordRecoveryEmail, setPasswordRecoveryEmail] = useState<string | null>(null);
  const handleAuthenticated = useCallback(() => setAuthenticated(true), []);
  const handleSignOut = useCallback(async () => {
    try { await signOutRemoteAccount(); } catch { /* Return to the welcome screen even if secure storage is unavailable. */ }
    setAuthenticated(false);
  }, []);
  const handleDeleteAccount = useCallback(async () => {
    await deleteCurrentAccount();
    setAuthenticated(false);
  }, []);
  const handleExportData = useCallback(async () => exportLocalAccountData(), []);

  // Restore a persisted Supabase session before mounting private routes. The
  // helper validates the user against Auth and restores the matching data scope.
  useEffect(() => {
    let active = true;
    let authEventVersion = 0;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' || event === 'PASSWORD_RECOVERY') {
        authEventVersion += 1;
        setAuthenticated(false);
        setCheckingAuth(false);
      }
    });
    const restoreSession = async () => {
      if (!isSupabaseConfigured) {
        if (active) setCheckingAuth(false);
        return;
      }
      const version = authEventVersion;
      try {
        const account = await restoreLocalAccountSession();
        if (active && authEventVersion === version) setAuthenticated(Boolean(account));
      } catch {
        if (active && authEventVersion === version) setAuthenticated(false);
      } finally {
        if (active && authEventVersion === version) setCheckingAuth(false);
      }
    };
    void restoreSession();
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    const handleUrl = async (url: string) => {
      try {
        const result = await handleSupabaseAuthRedirect(url);
        if (!active || !result) return;
        if (result.type === 'signup') setAuthenticated(true);
        else { setPasswordRecoveryEmail(result.email); setAuthenticated(false); }
      } catch {
        // An unrelated or expired deep link should not prevent the app from opening.
      }
    };
    const subscription = Linking.addEventListener('url', ({ url }) => { void handleUrl(url); });
    void Linking.getInitialURL().then((url) => { if (url) void handleUrl(url); });
    return () => { active = false; subscription.remove(); };
  }, []);
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, paddingTop: Platform.OS === 'web' ? 28 : 0 }}>
        <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
          <AnimatedSplashOverlay />
          {checkingAuth ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0C0D0B' }}><ActivityIndicator color="#E8FF64" /></View> : authenticated ? <AuthSessionContext.Provider value={{ signOut: handleSignOut, deleteAccount: handleDeleteAccount, exportData: handleExportData }}><DailyAds /><AppTabs /></AuthSessionContext.Provider> : <AuthGate key={passwordRecoveryEmail ? 'recovery:' + passwordRecoveryEmail : 'auth'} onAuthenticated={handleAuthenticated} passwordRecoveryEmail={passwordRecoveryEmail} />}
        </ThemeProvider>
      </View>
    </SafeAreaProvider>
  );
}