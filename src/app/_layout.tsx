import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { Platform, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import AuthGate from '@/components/auth-gate';
import { DailyAds } from '@/components/daily-ads';
import { AuthSessionContext, deleteCurrentAccount, exportLocalAccountData, handleSupabaseAuthRedirect, signOutRemoteAccount } from '@/components/auth-session';
if (Platform.OS !== 'web') void SplashScreen.preventAutoHideAsync();
export default function TabLayout() {
  const colorScheme = useColorScheme();
  const [authenticated, setAuthenticated] = useState(false);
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
          {Platform.OS !== 'web' ? <AnimatedSplashOverlay /> : null}
          {authenticated ? <AuthSessionContext.Provider value={{ signOut: handleSignOut, deleteAccount: handleDeleteAccount, exportData: handleExportData }}><DailyAds /><AppTabs /></AuthSessionContext.Provider> : <AuthGate key={passwordRecoveryEmail ? 'recovery:' + passwordRecoveryEmail : 'auth'} onAuthenticated={handleAuthenticated} passwordRecoveryEmail={passwordRecoveryEmail} />}
        </ThemeProvider>
      </View>
    </SafeAreaProvider>
  );
}
