import * as Crypto from 'expo-crypto';
import * as FileSystem from './nutra-file-system';
import * as SecureStore from './nutra-secure-store';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { createContext } from 'react';
import { isSupabaseConfigured, supabase } from './supabase';
import type { DietaryPattern } from '../data/socialRecipes';
import type { AppLanguage, MeasurementSystem } from './locale';
import { isAppLanguage } from './locale';
import type { Intention } from '../data/intentionOptions';
import { focusForIntention } from '../data/intentionOptions';

export { isSupabaseConfigured } from './supabase';

export const AUTH_SESSION_KEY = 'nutra.auth.completed.v1';
export const PENDING_SIGNUP_KEY = 'nutra.auth.pending-signup.v1';
const PENDING_SIGNUP_PASSWORD_KEY = 'nutra.auth.pending-signup-password.v1';
const LEGACY_DATA_MIGRATION_KEY = 'nutra.auth.legacy-data-owner.v1';
const ACCOUNT_KEY_PREFIX = 'nutra.auth.email-account.';
const PASSWORD_KEY_PREFIX = 'nutra.auth.email-password.';
const NUTRA_DATA_FILES = ['nutra-data.json', 'nutra-profile.json', 'nutra-recipes.json'];
const CLOUD_DATA_FILES = new Set(NUTRA_DATA_FILES);

export type LocalEmailAccount = { id: string; email: string; name: string };
export type PersonalizationData = {
  intention: Intention;
  age: number;
  biologicalSex: 'female' | 'male' | 'unspecified';
  heightCm: number;
  weightKg: number;
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'high';
  dietaryPattern: DietaryPattern;
  language?: AppLanguage;
  measurementSystem?: MeasurementSystem;
  macroGoals?: { calories: number; protein: number; fat: number; carbs: number };
};

export async function saveLocalePreferences(language: AppLanguage, measurementSystem: MeasurementSystem) {
  const path = getNutraFilePath('nutra-profile.json');
  if (!path) return;
  const info = await FileSystem.getInfoAsync(path);
  let profile: Record<string, unknown> = {};
  if (info.exists) {
    try { profile = JSON.parse(await FileSystem.readAsStringAsync(path)) as Record<string, unknown>; } catch { profile = {}; }
  }
  await writeNutraFile(path, JSON.stringify({ ...profile, language, measurementSystem }));
}

export async function loadLocalePreferences() {
  const path = getNutraFilePath('nutra-profile.json');
  if (!path || !(await FileSystem.getInfoAsync(path)).exists) return null;
  try {
    const profile = JSON.parse(await FileSystem.readAsStringAsync(path)) as { language?: AppLanguage; measurementSystem?: MeasurementSystem };
    return { language: isAppLanguage(profile.language) ? profile.language : 'es' as const, measurementSystem: profile.measurementSystem === 'imperial' ? 'imperial' as const : 'metric' as const };
  } catch { return null; }
}

let activeAccountId: string | null = null;
let cloudSyncTimer: ReturnType<typeof setTimeout> | null = null;

async function accountKey(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, normalizedEmail);
  return `${ACCOUNT_KEY_PREFIX}${digest}`;
}

async function passwordKey(email: string) {
  const key = await accountKey(email);
  return `${PASSWORD_KEY_PREFIX}${key.slice(ACCOUNT_KEY_PREFIX.length)}`;
}

function accountDataDirectory(accountId: string) {
  return FileSystem.documentDirectory ? `${FileSystem.documentDirectory}nutra-accounts/${accountId}/` : null;
}

export function getNutraFilePath(fileName: string) {
  if (!FileSystem.documentDirectory) return null;
  const directory = activeAccountId
    ? accountDataDirectory(activeAccountId)
    : FileSystem.documentDirectory;
  return directory ? `${directory}${fileName}` : null;
}

export function getNutraDirectoryPath(directoryName: string) {
  if (!FileSystem.documentDirectory) return null;
  const directory = activeAccountId
    ? accountDataDirectory(activeAccountId)
    : FileSystem.documentDirectory;
  return directory ? `${directory}${directoryName}` : null;
}

async function syncLocalDataToCloud() {
  if (!isSupabaseConfigured || !activeAccountId) return;
  const payload: Record<string, unknown> = {};
  for (const fileName of CLOUD_DATA_FILES) {
    const path = getNutraFilePath(fileName);
    if (!path || !(await FileSystem.getInfoAsync(path)).exists) continue;
    try {
      const value = JSON.parse(await FileSystem.readAsStringAsync(path)) as unknown;
      if (fileName === 'nutra-profile.json' && value && typeof value === 'object' && !Array.isArray(value)) {
        const { age: _age, biologicalSex: _biologicalSex, heightCm: _heightCm, weightKg: _weightKg, weightHistory: _weightHistory, insulinRatios: _insulinRatios, insulinSensitivity: _insulinSensitivity, insulinTarget: _insulinTarget, insulinCurrent: _insulinCurrent, insulinActive: _insulinActive, avatarUri: _avatarUri, ...shareableProfile } = value as Record<string, unknown>;
        payload[fileName] = shareableProfile;
      } else if (fileName === 'nutra-recipes.json' && Array.isArray(value)) {
        payload[fileName] = value.map((recipe) => recipe && typeof recipe === 'object' ? { ...(recipe as Record<string, unknown>), image: undefined } : recipe);
      } else payload[fileName] = value;
    } catch { /* Preserve local data if a file is not valid JSON. */ }
  }
  const { error } = await supabase.from('user_data').upsert({ user_id: activeAccountId, payload, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function writeNutraFile(path: string, contents: string) {
  await FileSystem.writeAsStringAsync(path, contents);
  const fileName = path.split(/[\\/]/).pop();
  if (!fileName || !CLOUD_DATA_FILES.has(fileName)) return;
  if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => { void syncLocalDataToCloud().catch(() => undefined); }, 700);
}

export async function restoreCloudAccountData(accountId: string) {
  if (!isSupabaseConfigured) return;
  const { data, error } = await supabase.from('user_data').select('payload').eq('user_id', accountId).maybeSingle();
  if (error) throw error;
  const payload = data?.payload as Record<string, unknown> | undefined;
  if (!payload) { await syncLocalDataToCloud(); return; }
  for (const fileName of CLOUD_DATA_FILES) {
    const path = getNutraFilePath(fileName);
    if (!path || payload[fileName] === undefined) continue;
    let cloudValue = payload[fileName];
    if (fileName === 'nutra-profile.json' && cloudValue && typeof cloudValue === 'object' && !Array.isArray(cloudValue) && (await FileSystem.getInfoAsync(path)).exists) {
      const localValue = JSON.parse(await FileSystem.readAsStringAsync(path)) as Record<string, unknown>;
      const cloudProfile = cloudValue as Record<string, unknown>;
      const localOnlyKeys = ['age', 'biologicalSex', 'heightCm', 'weightKg', 'insulinRatios', 'insulinSensitivity', 'insulinTarget', 'insulinCurrent', 'insulinActive', 'avatarUri'];
      cloudValue = { ...localValue, ...cloudProfile, ...Object.fromEntries(localOnlyKeys.filter((key) => localValue[key] !== undefined).map((key) => [key, localValue[key]])) };
    }
    if (fileName === 'nutra-recipes.json' && Array.isArray(cloudValue) && (await FileSystem.getInfoAsync(path)).exists) {
      const localRecipes = JSON.parse(await FileSystem.readAsStringAsync(path)) as Record<string, unknown>[];
      const imageById = new Map(localRecipes.map((recipe) => [String(recipe.id), recipe.image]));
      cloudValue = cloudValue.map((recipe) => {
        if (!recipe || typeof recipe !== 'object') return recipe;
        const item = recipe as Record<string, unknown>;
        return { ...item, image: imageById.get(String(item.id)) ?? item.image };
      });
    }
    await FileSystem.writeAsStringAsync(path, JSON.stringify(cloudValue));
  }
}

export async function exportLocalAccountData() {
  const exported: Record<string, unknown> = { exportedAt: new Date().toISOString(), files: {} };
  const files = exported.files as Record<string, unknown>;
  for (const fileName of CLOUD_DATA_FILES) {
    const path = getNutraFilePath(fileName);
    if (!path || !(await FileSystem.getInfoAsync(path)).exists) continue;
    try { files[fileName] = JSON.parse(await FileSystem.readAsStringAsync(path)) as unknown; }
    catch { files[fileName] = await FileSystem.readAsStringAsync(path); }
  }
  return exported;
}

export async function deleteCurrentAccount() {
  const session = isSupabaseConfigured ? (await supabase.auth.getSession()).data.session : null;
  if (session) {
    const { error } = await supabase.rpc('delete_my_account');
    if (error) throw error;
    await supabase.auth.signOut({ scope: 'local' });
  }
  const stored = await SecureStore.getItemAsync(AUTH_SESSION_KEY);
  let localAccount: LocalEmailAccount | null = null;
  if (stored && stored !== 'complete') {
    try { localAccount = JSON.parse(stored) as LocalEmailAccount; } catch { localAccount = null; }
  }
  const accountId = session?.user.id || localAccount?.id || activeAccountId;
  if (accountId) await FileSystem.deleteAsync(accountDataDirectory(accountId) || '', { idempotent: true });
  else if (FileSystem.documentDirectory) {
    for (const fileName of NUTRA_DATA_FILES) await FileSystem.deleteAsync(`${FileSystem.documentDirectory}${fileName}`, { idempotent: true });
    await FileSystem.deleteAsync(`${FileSystem.documentDirectory}recipe-images/`, { idempotent: true }).catch(() => undefined);
  }
  if (localAccount?.email) {
    await SecureStore.deleteItemAsync(await accountKey(localAccount.email));
    await SecureStore.deleteItemAsync(await passwordKey(localAccount.email));
  }
  activeAccountId = null;
  await SecureStore.deleteItemAsync(AUTH_SESSION_KEY);
  await AsyncStorage.removeItem(PENDING_SIGNUP_KEY);
  await SecureStore.deleteItemAsync(PENDING_SIGNUP_PASSWORD_KEY);
}

export async function signOutRemoteAccount() {
  if (isSupabaseConfigured) await supabase.auth.signOut().catch(() => undefined);
  await clearLocalAccountSession();
}

async function prepareAccountData(account: LocalEmailAccount, migrateLegacyData = false) {
  const directory = accountDataDirectory(account.id);
  if (!directory) return;

  const directoryInfo = await FileSystem.getInfoAsync(directory);
  if (!directoryInfo.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });

  if (migrateLegacyData && FileSystem.documentDirectory) {
    const migrationOwner = await SecureStore.getItemAsync(LEGACY_DATA_MIGRATION_KEY);
    if (!migrationOwner) {
      for (const fileName of NUTRA_DATA_FILES) {
        const oldPath = `${FileSystem.documentDirectory}${fileName}`;
        const newPath = `${directory}${fileName}`;
        const [oldFile, newFile] = await Promise.all([
          FileSystem.getInfoAsync(oldPath),
          FileSystem.getInfoAsync(newPath),
        ]);
        if (oldFile.exists && !newFile.exists) await FileSystem.copyAsync({ from: oldPath, to: newPath });
      }
      await SecureStore.setItemAsync(LEGACY_DATA_MIGRATION_KEY, account.id);
    }
  }

  const profilePath = `${directory}nutra-profile.json`;
  const profileInfo = await FileSystem.getInfoAsync(profilePath);
  let profile: Record<string, unknown> = {};
  if (profileInfo.exists) {
    try {
      profile = JSON.parse(await FileSystem.readAsStringAsync(profilePath)) as Record<string, unknown>;
    } catch {
      profile = {};
    }
  }
  await writeNutraFile(profilePath, JSON.stringify({ ...profile, name: account.name, email: account.email }));
}

export async function isLocalEmailAccountRegistered(email: string) {
  const key = await accountKey(email);
  return Boolean(await SecureStore.getItemAsync(key));
}

function getAuthRedirectUrl() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return new URL('/Nutra/', window.location.origin).toString();
  return Linking.createURL('auth/callback');
}

export async function startCloudEmailSignup(name: string, username: string, email: string, password: string, personalization: PersonalizationData) {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured');
  const normalizedEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.signUp({ email: normalizedEmail, password, options: { emailRedirectTo: getAuthRedirectUrl(), data: { display_name: name.trim(), username: username.trim().toLowerCase() } } });
  // A previous attempt may have created the Auth user before the app could
  // finish onboarding. Reuse that account instead of trapping the user in a
  // repeated "email already registered" signup failure.
  if (error) {
    const retry = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
    if (retry.error || !retry.data.user || !retry.data.session) throw error;
    const recovered: LocalEmailAccount = {
      id: retry.data.user.id,
      email: normalizedEmail,
      name: String(retry.data.user.user_metadata?.display_name || name).trim(),
    };
    const recoveredDirectory = accountDataDirectory(recovered.id);
    if (!recoveredDirectory) throw new Error('Account storage is unavailable');
    activeAccountId = recovered.id;
    await prepareAccountData(recovered);
    await writePersonalizationToPath(`${recoveredDirectory}nutra-profile.json`, personalization);
    await AsyncStorage.setItem(PENDING_SIGNUP_KEY, JSON.stringify({ account: recovered, personalization }));
    await SecureStore.setItemAsync(PENDING_SIGNUP_PASSWORD_KEY, password);
    await completeCloudEmailSignup();
    return { account: recovered, requiresVerification: false };
  }
  if (!data.user) throw new Error('Supabase did not return an account');
  const account: LocalEmailAccount = { id: data.user.id, email: normalizedEmail, name: name.trim() };
  const directory = accountDataDirectory(account.id);
  if (!directory) throw new Error('Account storage is unavailable');
  await prepareAccountData(account);
  await writePersonalizationToPath(`${directory}nutra-profile.json`, personalization);
  await AsyncStorage.setItem(PENDING_SIGNUP_KEY, JSON.stringify({ account, personalization }));
  await SecureStore.setItemAsync(PENDING_SIGNUP_PASSWORD_KEY, password);
  activeAccountId = account.id;
  if (data.session) await completeCloudEmailSignup();
  return { account, requiresVerification: !data.session };
}

export async function completeCloudEmailSignup(email?: string, token?: string) {
  if (email && token) {
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: token.trim(), type: 'signup' });
    if (error) throw error;
  }
  const pendingRaw = await AsyncStorage.getItem(PENDING_SIGNUP_KEY);
  if (!pendingRaw) throw new Error('No pending account data was found on this device');
  const pending = JSON.parse(pendingRaw) as { account: LocalEmailAccount; personalization: PersonalizationData };
  activeAccountId = pending.account.id;
  await prepareAccountData(pending.account);
  // Restore older cloud data first so the answers from this onboarding pass
  // take precedence. A failed optional restore must not block account access.
  await restoreCloudAccountData(pending.account.id).catch(() => undefined);
  await writePersonalizationToPath(`${accountDataDirectory(pending.account.id)}nutra-profile.json`, pending.personalization);
  await saveLocalAccountSession(pending.account);
  await AsyncStorage.removeItem(PENDING_SIGNUP_KEY);
  await SecureStore.deleteItemAsync(PENDING_SIGNUP_PASSWORD_KEY);
  return pending.account;
}

export async function resendCloudSignupEmail(email: string) {
  const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim().toLowerCase(), options: { emailRedirectTo: getAuthRedirectUrl() } });
  if (error) throw error;
}

export async function restorePendingCloudSignup() {
  const raw = await AsyncStorage.getItem(PENDING_SIGNUP_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw) as { account: LocalEmailAccount; personalization: PersonalizationData }; }
  catch { await AsyncStorage.removeItem(PENDING_SIGNUP_KEY); return null; }
}

export async function resumePendingCloudEmailSignup(passwordOverride?: string) {
  const pending = await restorePendingCloudSignup();
  if (!pending || !isSupabaseConfigured) return null;
  const currentSession = (await supabase.auth.getSession()).data.session;
  if (currentSession?.user.id === pending.account.id) return completeCloudEmailSignup();
  const password = passwordOverride || await SecureStore.getItemAsync(PENDING_SIGNUP_PASSWORD_KEY);
  if (!password) return null;
  const { data, error } = await supabase.auth.signInWithPassword({ email: pending.account.email, password });
  if (error || !data.session || data.user.id !== pending.account.id) return null;
  return completeCloudEmailSignup();
}

export async function signInCloudEmailAccount(email: string, password: string) {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured');
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw error;
  const account: LocalEmailAccount = { id: data.user.id, email: data.user.email || email.trim().toLowerCase(), name: String(data.user.user_metadata?.display_name || data.user.user_metadata?.name || data.user.email || email).trim() };
  await saveLocalAccountSession(account);
  await restoreCloudAccountData(account.id);
  return account;
}

export async function sendPasswordRecoveryCode(email: string) {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured');
  // Recovery uses an email OTP entered inside Nutra, so it does not depend on
  // localhost or an Expo Go deep link when the email is opened externally.
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase());
  if (error) throw error;
}

export async function handleSupabaseAuthRedirect(url: string) {
  const parsedUrl = new URL(url); const queryParams = Object.fromEntries(new URLSearchParams(parsedUrl.search)); const hashParams = Object.fromEntries(new URLSearchParams(parsedUrl.hash.replace(/^#/, ''))); const params = { ...queryParams, ...hashParams };
  const code = typeof params.code === 'string' ? params.code : null; const accessToken = typeof params.access_token === 'string' ? params.access_token : null; const refreshToken = typeof params.refresh_token === 'string' ? params.refresh_token : null;
  if (!code && !(accessToken && refreshToken)) return null;
  const { data, error } = code ? await supabase.auth.exchangeCodeForSession(code) : await supabase.auth.setSession({ access_token: accessToken!, refresh_token: refreshToken! });
  if (error) throw error;
  if (!data.session) return null;
  const pendingSignup = await restorePendingCloudSignup();
  if (pendingSignup?.account.id === data.session.user.id) {
    await completeCloudEmailSignup();
    return { type: 'signup' } as const;
  }
  if (params.type === 'recovery') return { type: 'recovery', email: data.session.user.email ?? '' } as const; const account: LocalEmailAccount = { id: data.session.user.id, email: data.session.user.email ?? '', name: String(data.session.user.user_metadata?.display_name || data.session.user.user_metadata?.name || data.session.user.email || 'Nutra').trim() }; activeAccountId = account.id; await prepareAccountData(account); await restoreCloudAccountData(account.id).catch(() => undefined); await saveLocalAccountSession(account); return { type: 'signup' } as const;
}

export async function verifyPasswordRecoveryCode(email: string, token: string) {
  const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: token.trim(), type: 'recovery' });
  if (error) throw error;
}

export async function updateCloudAccountPassword(password: string) {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session) throw new Error('No hay una sesión online activa.');
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

export async function verifyCloudAccountPassword(email: string, password: string) {
  const { data: { session: currentSession }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!currentSession) throw new Error('No hay una sesión online activa.');
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) throw new Error('Supabase is not configured');
  const verifier = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const accountEmail = currentSession.user.email || email;
  const { data, error } = await verifier.auth.signInWithPassword({ email: accountEmail.trim().toLowerCase(), password });
  if (error) {
    if (error.status === 400 || ('code' in error && error.code === 'invalid_credentials')) throw new Error('CURRENT_PASSWORD_INVALID');
    throw new Error('CURRENT_PASSWORD_CHECK_FAILED');
  }
  if (!data.user || data.user.id !== currentSession.user.id) throw new Error('CURRENT_PASSWORD_INVALID');
}

export async function hasCloudAuthSession() {
  if (!isSupabaseConfigured) return false;
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  return Boolean(session);
}

export async function getCurrentAccountEmail() {
  if (isSupabaseConfigured) {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user.email) return session.user.email;
  }
  const saved = await SecureStore.getItemAsync(AUTH_SESSION_KEY);
  if (!saved || saved === 'complete') return '';
  try {
    const account = JSON.parse(saved) as Partial<LocalEmailAccount>;
    return typeof account.email === 'string' ? account.email : '';
  } catch {
    return '';
  }
}

async function writePersonalizationToPath(path: string, data: PersonalizationData) {
  const info = await FileSystem.getInfoAsync(path);
  let profile: Record<string, unknown> = {};
  if (info.exists) {
    try { profile = JSON.parse(await FileSystem.readAsStringAsync(path)) as Record<string, unknown>; } catch { profile = {}; }
  }
  if (data.age < 18) delete profile.macroGoals;
  const focus = focusForIntention(data.intention);
  await writeNutraFile(path, JSON.stringify({ ...profile, ...data, focus }));
}

export async function createLocalEmailAccount(name: string, email: string, password: string, personalization: PersonalizationData) {
  const normalizedEmail = email.trim().toLowerCase();
  const key = await accountKey(normalizedEmail);
  if (await SecureStore.getItemAsync(key)) return null;

  const account: LocalEmailAccount = { id: Crypto.randomUUID(), email: normalizedEmail, name: name.trim() };
  const passKey = await passwordKey(normalizedEmail);
  const directory = accountDataDirectory(account.id);
  if (!directory) throw new Error('Account storage is unavailable');
  try {
    await prepareAccountData(account);
    await writePersonalizationToPath(`${directory}nutra-profile.json`, personalization);
    await SecureStore.setItemAsync(key, JSON.stringify(account));
    await SecureStore.setItemAsync(passKey, password);
    activeAccountId = account.id;
    await prepareAccountData(account, true).catch(() => undefined);
    return account;
  } catch (error) {
    await Promise.all([SecureStore.deleteItemAsync(key), SecureStore.deleteItemAsync(passKey)]).catch(() => undefined);
    activeAccountId = null;
    await FileSystem.deleteAsync(directory, { idempotent: true }).catch(() => undefined);
    throw error;
  }
}

export async function authenticateLocalEmailAccount(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const key = await accountKey(normalizedEmail);
  const [storedAccount, storedPassword] = await Promise.all([
    SecureStore.getItemAsync(key),
    SecureStore.getItemAsync(await passwordKey(normalizedEmail)),
  ]);
  if (!storedAccount || storedPassword === null || storedPassword !== password) return null;

  const account = JSON.parse(storedAccount) as LocalEmailAccount;
  if (!account.id || !account.email || !account.name) return null;
  activeAccountId = account.id;
  await prepareAccountData(account);
  return account;
}

export async function saveLocalAccountSession(account: LocalEmailAccount) {
  await prepareAccountData(account);
  activeAccountId = account.id;
  await SecureStore.setItemAsync(AUTH_SESSION_KEY, JSON.stringify(account));
}

export async function savePersonalizationData(data: PersonalizationData) {
  const path = getNutraFilePath('nutra-profile.json');
  if (!path) throw new Error('Profile storage is unavailable');
  await writePersonalizationToPath(path, data);
}

export async function restoreLocalAccountSession() {
  if (isSupabaseConfigured) {
    // A cached session alone is not proof of identity. Ask Auth to validate it
    // before allowing access to any private Nutra screen or account data.
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error) throw error;
    if (!user) return null;
    const account: LocalEmailAccount = { id: user.id, email: user.email || '', name: String(user.user_metadata?.display_name || user.user_metadata?.name || user.email || 'Nutra User').trim() };
    activeAccountId = account.id;
    await prepareAccountData(account);
    await restoreCloudAccountData(account.id).catch(() => undefined);
    return account;
  }
  const saved = await SecureStore.getItemAsync(AUTH_SESSION_KEY);
  if (!saved || saved === 'complete') return null;
  try {
    const account = JSON.parse(saved) as LocalEmailAccount;
    if (!account.id || !account.email || !account.name) return null;
    activeAccountId = account.id;
    await prepareAccountData(account);
    return account;
  } catch {
    return null;
  }
}

export function passwordStorageKeyForEmail(email: string) {
  return passwordKey(email);
}

export async function clearLocalAccountSession() {
  activeAccountId = null;
  await SecureStore.deleteItemAsync(AUTH_SESSION_KEY);
}

export const AuthSessionContext = createContext<{ signOut: () => Promise<void>; deleteAccount: () => Promise<void>; exportData: () => Promise<unknown> } | null>(null);
