import { useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Image, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as FileSystem from '../components/nutra-file-system';
import * as SecureStore from '../components/nutra-secure-store';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { useFocusEffect, useRouter } from 'expo-router';
import { NutraText as Text, useNutraFonts } from '../components/NutraText';
import { AuthSessionContext, getCurrentAccountEmail, getNutraDirectoryPath, getNutraFilePath, hasCloudAuthSession, passwordStorageKeyForEmail, sendPasswordRecoveryCode, updateCloudAccountPassword, verifyCloudAccountPassword, verifyPasswordRecoveryCode, writeNutraFile } from '../components/auth-session';
import { SwipeDismissScrollView } from '../components/SwipeDismissScrollView';
import { NutraRefreshScrollView } from '../components/NutraRefreshScrollView';
import { dietaryPatterns, type DietaryPattern } from '../data/socialRecipes';
import { getAppLanguage, isAppLanguage, setAppLanguage, type AppLanguage, type MeasurementSystem } from '../components/locale';
import { supportedLanguages } from '../components/locale';
import { PreferenceDropdown } from '../components/PreferenceDropdown';
import { supabase } from '../components/supabase';
import { focusForIntention, intentionOptions, intentionForFocus, type Intention } from '../data/intentionOptions';
import { addRecipeMealToToday } from '../data/recipeMealLog';
import ModerationScreen from './moderation';
import PrivacyScreen from './privacy';

type MacroGoals = { calories: number; protein: number; fat: number; carbs: number };
const communityModerators = new Set((process.env.EXPO_PUBLIC_COMMUNITY_MODERATOR_EMAILS || '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean));
const defaultMacroGoals: MacroGoals = { calories: 2100, protein: 140, fat: 65, carbs: 210 };
type ProfileData = { coverUri?: string; age?: number; biologicalSex?: 'female' | 'male' | 'unspecified'; name?: string; focus?: string; intention?: Intention; email?: string; avatarUri?: string; isPrivate?: boolean; following?: string[]; blockedAuthors?: string[]; followers?: number; waterSoundEnabled?: boolean; dietaryPattern?: DietaryPattern; language?: AppLanguage; measurementSystem?: MeasurementSystem; macroGoals?: Partial<MacroGoals>; clinicianInsulinPlan?: string };
type DiscoverPerson = { id: string; display_name: string; username: string; avatar_path?: string | null; relation?: 'none' | 'sent' | 'received' | 'friends' };
type UploadedRecipe = { id: string; name: string; ingredients?: string; ingredientLines?: string[]; ingredientParts?: { name: string; grams: number }[]; instructions?: string; image?: string; calories: number; protein: number; carbs: number; fat: number; micros?: Record<string, number | null>; servingGrams?: number; mealSlot?: string; author?: string; mine?: boolean; private?: boolean };
const profilePath = () => getNutraFilePath('nutra-profile.json');
const recipesPath = () => getNutraFilePath('nutra-recipes.json');
const likedRecipesPath = () => getNutraFilePath('nutra-liked-recipes.json');
const suggestedPeople = [
  { id: 'lucia-verde', name: 'Lucía Martín', handle: '@lucia.verde', note: 'Recetas frescas y de temporada', icon: '🥑' },
  { id: 'marco-cocina', name: 'Marco Ruiz', handle: '@marco.cocina', note: 'Comida sencilla para cada día', icon: '🍳' },
  { id: 'sara-equilibrio', name: 'Sara León', handle: '@sara.equilibrio', note: 'Ideas equilibradas sin complicarse', icon: '🥗' },
];

function SettingsSection({ title, subtitle, expanded, onPress, children }: { title: string; subtitle: string; expanded: boolean; onPress: () => void; children: ReactNode }) {
  return <View style={{ marginTop: 10, overflow: 'hidden', backgroundColor: '#171815', borderRadius: 17, borderWidth: 1, borderColor: '#30312C' }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onPress} style={{ minHeight: 66, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 15, paddingVertical: 12 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: '#E6E8DF', fontSize: 12, fontWeight: '700' }}>{title}</Text>
        <Text style={{ color: '#92948A', fontSize: 9, lineHeight: 13 }}>{subtitle}</Text>
      </View>
      <View style={{ width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: expanded ? '#292B22' : '#222320' }}><Text style={{ color: '#E8FF64', fontSize: 18, lineHeight: 21, fontWeight: '500' }}>{expanded ? '−' : '+'}</Text></View>
    </Pressable>
    {expanded && <View style={{ paddingHorizontal: 13, paddingBottom: 14, gap: 10 }}>{children}</View>}
  </View>;
}

export default function ProfileScreen() {
  const fontsLoaded = useNutraFonts();
  const [pullRefreshKey, setPullRefreshKey] = useState(0);
  const { width: screenWidth } = useWindowDimensions();
  const router = useRouter();
  const authSession = useContext(AuthSessionContext);
  const [name, setName] = useState('Nutra User');
  const [draftName, setDraftName] = useState('Nutra User');
  const [editingName, setEditingName] = useState(false);
  const [email, setEmail] = useState('');
  const [avatarUri, setAvatarUri] = useState('');
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [coverUri, setCoverUri] = useState('');
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [showCoverCrop, setShowCoverCrop] = useState(false);
  const [pendingCoverAsset, setPendingCoverAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [coverCropOffset, setCoverCropOffset] = useState({ x: 0, y: 0 });
  const coverCropOffsetRef = useRef({ x: 0, y: 0 });
  const coverCropDragStart = useRef({ x: 0, y: 0 });
  const coverCropBoundsRef = useRef({ minX: 0, minY: 0 });
  const coverDisplayWidth = Math.min(screenWidth, 560);
  const coverDisplayHeight = 154;
  const coverCropFrameWidth = Math.min(Math.max(screenWidth - 74, 240), 520);
  const coverCropFrameHeight = coverCropFrameWidth * coverDisplayHeight / coverDisplayWidth;
  const setCoverCropPosition = useCallback((position: { x: number; y: number }) => {
    coverCropOffsetRef.current = position;
    setCoverCropOffset(position);
  }, []);
  const coverCropPanResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => true,
    onPanResponderGrant: () => { coverCropDragStart.current = coverCropOffsetRef.current; },
    onPanResponderMove: (_, gesture) => {
      const bounds = coverCropBoundsRef.current;
      setCoverCropPosition({
        x: Math.max(bounds.minX, Math.min(0, coverCropDragStart.current.x + gesture.dx)),
        y: Math.max(bounds.minY, Math.min(0, coverCropDragStart.current.y + gesture.dy)),
      });
    },
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
  }), [setCoverCropPosition]);
  const coverCropScale = pendingCoverAsset
    ? Math.max(coverCropFrameWidth / Math.max(1, pendingCoverAsset.width), coverCropFrameHeight / Math.max(1, pendingCoverAsset.height))
    : 1;
  const coverCropImageWidth = pendingCoverAsset ? pendingCoverAsset.width * coverCropScale : coverCropFrameWidth;
  const coverCropImageHeight = pendingCoverAsset ? pendingCoverAsset.height * coverCropScale : coverCropFrameHeight;
  const [draftEmail, setDraftEmail] = useState('');
  const [editingEmail, setEditingEmail] = useState(false);
  const [focus, setFocus] = useState('Controlar hábitos');
  const [ageInput, setAgeInput] = useState('');
  const [biologicalSex, setBiologicalSex] = useState<'female' | 'male' | 'unspecified'>('unspecified');
  const [clinicianInsulinPlan, setClinicianInsulinPlan] = useState('');
  const [dietaryPattern, setDietaryPattern] = useState<DietaryPattern>('omnivore');
  const [language, setLanguage] = useState<AppLanguage>(getAppLanguage());
  const [measurementSystem, setMeasurementSystem] = useState<MeasurementSystem>('metric');
  const [isPrivate, setIsPrivate] = useState(false);
  const [following, setFollowing] = useState<string[]>([]);
  const [discoverPeople, setDiscoverPeople] = useState<DiscoverPerson[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [blockedAuthors, setBlockedAuthors] = useState<string[]>([]);
  const [followers, setFollowers] = useState(0);
  const [waterSoundEnabled, setWaterSoundEnabled] = useState(true);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [recoverySending, setRecoverySending] = useState(false);
  const [recoveryToken, setRecoveryToken] = useState('');
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savedMessage, setSavedMessage] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [settingsSubpage, setSettingsSubpage] = useState<'moderation' | 'privacy' | null>(null);
  const [expandedSettingsSection, setExpandedSettingsSection] = useState<string | null>(null);
  const [uploadedRecipes, setUploadedRecipes] = useState<UploadedRecipe[]>([]);
  const [likedRecipes, setLikedRecipes] = useState<UploadedRecipe[]>([]);
  const [recipeSearch, setRecipeSearch] = useState('');
  const [recipePage, setRecipePage] = useState(0);
  const [showLogRecipe, setShowLogRecipe] = useState(false);
  const [logRecipeGrams, setLogRecipeGrams] = useState('');
  const [logRecipeMeal, setLogRecipeMeal] = useState('Comida');
  const recipePagerRef = useRef<ScrollViewInstance>(null);
  const [selectedRecipe, setSelectedRecipe] = useState<UploadedRecipe | null>(null);
  const [recipeImageFailed, setRecipeImageFailed] = useState(false);
  const [macroGoalInputs, setMacroGoalInputs] = useState<Record<keyof MacroGoals, string>>({ calories: '2100', protein: '140', fat: '65', carbs: '210' });

  useFocusEffect(useCallback(() => {
    let mounted = true;
    async function loadDiscoverPeople() {
      setDiscoverLoading(true);
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        let session = sessionData.session;
        if (!session) { if (mounted) setDiscoverPeople([]); return; }
        if (session.expires_at && session.expires_at * 1000 < Date.now() + 30000) {
          const refreshed = await supabase.auth.refreshSession();
          if (refreshed.error || !refreshed.data.session) throw refreshed.error || new Error('Sesión caducada');
          session = refreshed.data.session;
        }
        let authorName = 'Usuario Nutra';
        const path = profilePath();
        if (path && (await FileSystem.getInfoAsync(path)).exists) {
          try { authorName = JSON.parse(await FileSystem.readAsStringAsync(path)).name || authorName; } catch {}
        }
        const headers = { Authorization: `Bearer ${session.access_token}` };
        await supabase.functions.invoke('community', { body: { action: 'ensure_profile', authorName }, headers });
        const { data, error } = await supabase.functions.invoke('community', { body: { action: 'discover_people' }, headers });
        if (error) throw error;
        const { data: stats, error: statsError } = await supabase.functions.invoke('community', { body: { action: 'profile_stats' }, headers });
        if (statsError) throw statsError;
        if (mounted) {
          setDiscoverPeople(Array.isArray(data?.people) ? data.people : []);
          setFollowing(Array.isArray(stats?.followingIds) ? stats.followingIds : []);
          setFollowers(Number(stats?.followers) || 0);
        }
      } catch {
        if (mounted) setDiscoverPeople([]);
      } finally {
        if (mounted) setDiscoverLoading(false);
      }
    }
    void loadDiscoverPeople();
    return () => { mounted = false; };
  }, []));

  useFocusEffect(useCallback(() => {
    let mounted = true;
    async function loadProfile() {
      const accountEmail = await getCurrentAccountEmail().catch(() => '');
      if (mounted && accountEmail) { setEmail(accountEmail); setDraftEmail(accountEmail); }
      try {
        const path = profilePath();
        if (path && (await FileSystem.getInfoAsync(path)).exists) {
          const profile = JSON.parse(await FileSystem.readAsStringAsync(path)) as ProfileData;
          if (mounted) {
          const savedName = profile.name || 'Nutra User';
          const savedEmail = accountEmail || profile.email || '';
          setAvatarUri(profile.avatarUri || '');
          setCoverUri(profile.coverUri || '');
          const savedIntention = profile.intention ?? intentionForFocus(profile.focus);
          setName(savedName); setDraftName(savedName); setFocus(savedIntention ? focusForIntention(savedIntention) : 'Controlar hábitos');
           setAgeInput(profile.age ? String(profile.age) : ''); setBiologicalSex(profile.biologicalSex || 'unspecified');
          setDietaryPattern(profile.dietaryPattern || 'omnivore');
          const savedLanguage = isAppLanguage(profile.language) ? profile.language : 'es';
          setLanguage(savedLanguage); setAppLanguage(savedLanguage);
          setMeasurementSystem(profile.measurementSystem === 'imperial' ? 'imperial' : 'metric');
          setEmail(savedEmail); setDraftEmail(savedEmail); setIsPrivate(Boolean(profile.isPrivate));
          // Los contadores sociales se cargan desde las relaciones reales de Supabase.
          setBlockedAuthors(Array.isArray(profile.blockedAuthors) ? profile.blockedAuthors : []);
          setMacroGoalInputs({ calories: String(profile.macroGoals?.calories ?? defaultMacroGoals.calories), protein: String(profile.macroGoals?.protein ?? defaultMacroGoals.protein), fat: String(profile.macroGoals?.fat ?? defaultMacroGoals.fat), carbs: String(profile.macroGoals?.carbs ?? defaultMacroGoals.carbs) });
          setWaterSoundEnabled(profile.waterSoundEnabled !== false);
          setClinicianInsulinPlan(profile.clinicianInsulinPlan || '');
          }
        }
      } catch { /* Show a fresh local profile when no saved profile is available. */ }
      // Recover the account avatar from the canonical community profile when
      // the browser has no local copy (for example after clearing site data).
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const userId = sessionData.session?.user.id;
        if (userId) {
          const { data: remoteProfile } = await supabase.from('profiles').select('avatar_path').eq('id', userId).maybeSingle();
          if (mounted && remoteProfile?.avatar_path) {
            const { data: avatarPublic } = supabase.storage.from('profile-avatars').getPublicUrl(remoteProfile.avatar_path);
            if (avatarPublic?.publicUrl) setAvatarUri((current) => current || avatarPublic.publicUrl);
          }
          // Restore the profile cover stored in Supabase even on a fresh browser/device.
          const { data: remoteUserData } = await supabase.from('user_data').select('payload').eq('user_id', userId).maybeSingle();
          const remoteProfileData = remoteUserData?.payload as { ['nutra-profile.json']?: { coverUri?: string } } | null;
          const remoteCoverUri = remoteProfileData?.['nutra-profile.json']?.coverUri;
          if (mounted && typeof remoteCoverUri === 'string' && (remoteCoverUri.startsWith('https://') || remoteCoverUri.startsWith('http://') || remoteCoverUri.startsWith('data:image/'))) {
            setCoverUri((current) => current || remoteCoverUri);
          }
        }
      } catch { /* Keep the locally saved avatar if the remote profile is unavailable. */ }
      try {
        const path = recipesPath();
        if (path && (await FileSystem.getInfoAsync(path)).exists) {
          const recipes = JSON.parse(await FileSystem.readAsStringAsync(path)) as UploadedRecipe[];
          if (mounted) setUploadedRecipes(Array.isArray(recipes) ? recipes.filter((recipe) => recipe?.mine) : []);
        } else if (mounted) setUploadedRecipes([]);
      } catch { if (mounted) setUploadedRecipes([]); }
      try {
        const path = likedRecipesPath();
        const savedLikes = path && (await FileSystem.getInfoAsync(path)).exists ? JSON.parse(await FileSystem.readAsStringAsync(path)) as UploadedRecipe[] : [];
        const validLikes = Array.isArray(savedLikes) ? savedLikes.filter((recipe) => recipe && !recipe.mine) : [];
        if (mounted) setLikedRecipes(validLikes);
        if (path && validLikes.length !== savedLikes.length) await writeNutraFile(path, JSON.stringify(validLikes));
      } catch { if (mounted) setLikedRecipes([]); }
    }
    void loadProfile();
    return () => { mounted = false; };
    // The focus effect must rerun when the user pulls to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullRefreshKey]));

  const filteredProfileRecipes = (items: UploadedRecipe[]) => {
    const query = recipeSearch.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return query ? items.filter((recipe) => `${recipe.name} ${recipe.ingredients || ''} ${recipe.instructions || ''}`.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(query)) : items;
  };

  async function logProfileRecipe(recipe: UploadedRecipe) {
    const grams = Number(logRecipeGrams.replace(',', '.'));
    if (!Number.isFinite(grams) || grams <= 0) { setSavedMessage('Indica un peso en gramos mayor que cero.'); return; }
    const servingGrams = Number(recipe.servingGrams) || recipe.ingredientParts?.reduce((sum, item) => sum + (Number(item.grams) || 0), 0) || 300;
    try {
      await addRecipeMealToToday({ name: recipe.name, grams, servingGrams, category: logRecipeMeal, calories: recipe.calories, protein: recipe.protein, carbs: recipe.carbs, fat: recipe.fat, micronutrients: recipe.micros });
      setShowLogRecipe(false);
      setSelectedRecipe(null);
      setSavedMessage(`Añadido a ${logRecipeMeal.toLowerCase()} de Hoy · ${grams} g.`);
    } catch { setSavedMessage('No se pudo añadir la receta a Hoy. Inténtalo de nuevo.'); }
  }

  function openProfileLogRecipe(recipe: UploadedRecipe) {
    setLogRecipeGrams(String(Number(recipe.servingGrams) || recipe.ingredientParts?.reduce((sum, item) => sum + (Number(item.grams) || 0), 0) || 300));
    setLogRecipeMeal(recipe.mealSlot || 'Comida');
    setShowLogRecipe(true);
  }

  async function saveProfile(patch: Partial<ProfileData>, message = 'Cambios guardados en este teléfono.') {
    const storedGoals = Object.fromEntries(Object.entries(macroGoalInputs).map(([key, value]) => [key, positiveNumber(value) ?? defaultMacroGoals[key as keyof MacroGoals]])) as unknown as MacroGoals;
    const path = profilePath();
    if (path) {
      try {
        let existing: Partial<ProfileData> = {};
        if ((await FileSystem.getInfoAsync(path)).exists) existing = JSON.parse(await FileSystem.readAsStringAsync(path)) as Partial<ProfileData>;
        const safeExisting = { ...existing } as Record<string, unknown>;
        for (const key of ['insulinRatios', 'insulinSensitivity', 'insulinTarget', 'insulinCurrent', 'insulinActive']) delete safeExisting[key];
        const profile: ProfileData = { ...safeExisting, name, focus, email, isPrivate, following, followers, dietaryPattern, macroGoals: storedGoals, ...patch };
        await writeNutraFile(path, JSON.stringify(profile)); setSavedMessage(message);
      }
      catch { setSavedMessage('No se pudieron guardar los cambios.'); }
    } else setSavedMessage(message);
  }

  async function saveMacroGoals() {
    const goals = { calories: positiveNumber(macroGoalInputs.calories), protein: positiveNumber(macroGoalInputs.protein), fat: positiveNumber(macroGoalInputs.fat), carbs: positiveNumber(macroGoalInputs.carbs) };
    if (!goals.calories || !goals.protein || !goals.fat || !goals.carbs) { setSavedMessage('Introduce objetivos mayores que cero en todos los campos.'); return; }
    const validGoals = goals as MacroGoals;
    setMacroGoalInputs({ calories: String(validGoals.calories), protein: String(validGoals.protein), fat: String(validGoals.fat), carbs: String(validGoals.carbs) });
    await saveProfile({ macroGoals: validGoals }, 'Objetivos diarios guardados en este teléfono.');
  }

  async function saveName() {
    const value = draftName.trim() || 'Nutra User';
    setName(value); setDraftName(value); setEditingName(false);
    await saveProfile({ name: value });
  }
  async function saveEmail() {
    const value = draftEmail.trim();
    if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { setSavedMessage('Revisa el formato del correo.'); return; }
    setEmail(value); setEditingEmail(false);
    await saveProfile({ email: value }, 'Correo actualizado en este teléfono.');
  }
  async function setPrivacy(value: boolean) {
    setIsPrivate(value);
    await saveProfile({ isPrivate: value }, value ? 'Perfil privado activado en este teléfono.' : 'Perfil público activado en este teléfono.');
  }
  async function setWaterSound(value: boolean) {
    setWaterSoundEnabled(value);
    await saveProfile({ waterSoundEnabled: value }, value ? 'Sonido del vaso activado.' : 'Sonido del vaso desactivado.');
  }
  async function toggleFriend(person: DiscoverPerson) {
    if (person.relation === 'friends' || person.relation === 'sent') return;
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) throw new Error('Inicia sesión de nuevo para añadir amigos.');
      const session = sessionData.session;
      const { data, error } = await supabase.functions.invoke('community', {
        body: { action: 'send_friend_request', friendId: person.id },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (error) {
        const context = (error as any).context;
        const detail = context && typeof context.clone === 'function' ? await context.clone().json().catch(() => null) : null;
        throw new Error(detail?.message || error.message || 'No se pudo enviar la solicitud.');
      }
      const relation = data?.accepted || data?.alreadyFriends ? 'friends' : 'sent';
      setDiscoverPeople((current) => current.map((item) => item.id === person.id ? { ...item, relation } : item));
      const { data: stats, error: statsError } = await supabase.functions.invoke('community', {
        body: { action: 'profile_stats' },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!statsError) {
        setFollowing(Array.isArray(stats?.followingIds) ? stats.followingIds : []);
        setFollowers(Number(stats?.followers) || 0);
      }
      setSavedMessage(relation === 'friends' ? 'Ahora sois amigos. Ya podéis ver el progreso si lo compartís.' : 'Solicitud enviada. Cuando te siga de vuelta, apareceréis como amigos.');
    } catch (error) {
      setSavedMessage(error instanceof Error ? error.message : 'No se pudo añadir a este perfil.');
    }
  }
  async function unblockAuthor(author: string) {
    const next = blockedAuthors.filter((item) => item !== author);
    setBlockedAuthors(next);
    await saveProfile({ blockedAuthors: next }, 'Autor visible de nuevo en este teléfono.');
  }
  async function savePassword() {
    setSavedMessage('');
    if (newPassword.length < 8) { setSavedMessage('La contraseña nueva debe tener al menos 8 caracteres.'); return; }
    if (newPassword !== confirmPassword) { setSavedMessage('Las contraseñas nuevas no coinciden.'); return; }
    try {
      const key = await passwordStorageKeyForEmail(email);
      const existing = await SecureStore.getItemAsync(key);
      const cloudSessionActive = await hasCloudAuthSession();
      if (cloudSessionActive) {
        if (!recoveryVerified) {
          if (!currentPassword) { setSavedMessage('Introduce tu contraseña actual o verifica el código de recuperación.'); return; }
          await verifyCloudAccountPassword(email, currentPassword);
        }
        await updateCloudAccountPassword(newPassword);
        if (existing !== null) await SecureStore.setItemAsync(key, newPassword);
      } else {
        if (existing && currentPassword !== existing) { setSavedMessage('La contraseña actual no coincide.'); return; }
        await SecureStore.setItemAsync(key, newPassword);
      }
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setRecoveryToken(''); setRecoveryVerified(false); setShowPasswordModal(false);
      setSavedMessage(cloudSessionActive ? 'Contraseña actualizada en tu cuenta. Ya puedes usarla al iniciar sesión.' : 'Contraseña guardada de forma segura en este dispositivo.');
    } catch (error) {
      const message = error instanceof Error && error.message === 'CURRENT_PASSWORD_INVALID'
        ? 'La contraseña actual no es correcta.'
        : error instanceof Error && error.message === 'CURRENT_PASSWORD_CHECK_FAILED'
        ? 'No se pudo verificar la contraseña por un problema de conexión o del servicio. Inténtalo de nuevo.'
        : error instanceof Error && error.message.includes('session')
        ? 'Tu sesión online no está activa. Cierra sesión e inicia de nuevo para cambiar la contraseña de la cuenta.'
        : 'No se pudo cambiar la contraseña. Comprueba tu conexión e inténtalo de nuevo.';
      setSavedMessage(message);
    }
  }

  async function requestPasswordReset() {
    if (!email) { setSavedMessage('No encontramos el correo de tu cuenta. Vuelve a iniciar sesión y prueba otra vez.'); return; }
    setRecoverySending(true);
    setSavedMessage('');
    setRecoveryToken('');
    setRecoveryVerified(false);
    try {
      await sendPasswordRecoveryCode(email);
      setSavedMessage('Código enviado. Escríbelo abajo y revisa también la carpeta de spam.');
    } catch {
      setSavedMessage('No se pudo enviar el código. Comprueba la conexión e inténtalo de nuevo más tarde.');
    } finally { setRecoverySending(false); }
  }

  async function verifyRecoveryCode() {
    const token = recoveryToken.replace(/\D/g, '').slice(0, 10);
    if (token.length < 6) { setSavedMessage('Escribe el código numérico del correo.'); return; }
    try {
      await verifyPasswordRecoveryCode(email, token);
      setRecoveryVerified(true);
      setCurrentPassword('');
      setSavedMessage('Correo verificado. Ahora elige tu nueva contraseña.');
    } catch {
      setSavedMessage('El código no es válido o ha caducado. Solicita uno nuevo e inténtalo otra vez.');
    }
  }

  async function exportAccountData() {
    try {
      const data = await authSession?.exportData();
      if (!data || !FileSystem.cacheDirectory) throw new Error('No se pudo preparar el archivo');
      const path = `${FileSystem.cacheDirectory}nutra-datos-${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(path, JSON.stringify(data, null, 2));
      if (!(await Sharing.isAvailableAsync())) { setSavedMessage('La opción de compartir no está disponible en este dispositivo.'); return; }
      await Sharing.shareAsync(path, { mimeType: 'application/json', dialogTitle: 'Exportar mis datos de Nutra' });
    } catch { setSavedMessage('No se pudieron exportar tus datos. Inténtalo de nuevo.'); }
  }

  function confirmDeleteAccount() {
    if (Platform.OS === 'web') { if (typeof window !== 'undefined' && window.confirm('Se eliminarán la cuenta y sus datos de Nutra de forma permanente. Esta acción no se puede deshacer.')) { void authSession?.deleteAccount().catch(() => setSavedMessage('No se pudo eliminar la cuenta. Comprueba la conexión e inténtalo de nuevo.')); } return; } Alert.alert('Eliminar cuenta y datos', 'Se eliminarán la cuenta y sus datos de Nutra de forma permanente. Esta acción no se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar cuenta', style: 'destructive', onPress: () => { void authSession?.deleteAccount().catch(() => setSavedMessage('No se pudo eliminar la cuenta. Comprueba la conexión e inténtalo de nuevo.')); } },
    ]);
  }

  async function changeAvatar(source: 'gallery' | 'camera') {
    try {
      if (source === 'camera' && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setSavedMessage('Permite el acceso a la cámara para hacer una foto de perfil.');
          return;
        }
      }
      // Start the native/browser picker directly from the user gesture before dismissing the modal.
      const pickerPromise = source === 'gallery'
        ? ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.82 })
        : ImagePicker.launchCameraAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.82 });
      setShowAvatarPicker(false);
      const result = await pickerPromise;
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType || 'image/jpeg';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
        setSavedMessage('Elige una imagen JPG, PNG o WEBP.');
        return;
      }
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) throw new Error('Inicia sesión para guardar tu foto de perfil.');
      const session = sessionData.session;
      const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
      const objectPath = `${session.user.id}/avatar-${Date.now()}.${extension}`;
      // En web subimos el File nativo del selector; en móvil leemos el URI local.
      let uploadBody: File | ArrayBuffer;
      if (Platform.OS === 'web' && asset.file) {
        uploadBody = asset.file;
      } else {
        const response = await fetch(asset.uri);
        if (!response.ok) throw new Error('No se pudo leer la imagen seleccionada.');
        uploadBody = await response.arrayBuffer();
      }
      const imageSize = uploadBody instanceof ArrayBuffer ? uploadBody.byteLength : uploadBody.size;
      if (!imageSize) throw new Error('La imagen seleccionada está vacía. Elige otra foto.');
      if (imageSize > 5 * 1024 * 1024) {
        setSavedMessage('La imagen supera el límite de 5 MB. Elige una foto más ligera.');
        return;
      }
      const { error: uploadError } = await supabase.storage.from('profile-avatars').upload(objectPath, uploadBody, {
        contentType: mimeType,
        cacheControl: '3600',
        upsert: true,
      });
      if (uploadError) throw uploadError;
      const { data: publicUrl } = supabase.storage.from('profile-avatars').getPublicUrl(objectPath);
      const { data: avatarResult, error: profileError } = await supabase.functions.invoke('community', {
        body: { action: 'set_avatar', avatarPath: objectPath },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (profileError) throw profileError;
      if (!avatarResult?.saved) throw new Error('La foto se ha subido, pero no se pudo vincular a tu perfil.');
      const nextUri = `${publicUrl.publicUrl}?v=${Date.now()}`;
      setAvatarUri(nextUri);
      await saveProfile({ avatarUri: nextUri }, 'Foto de perfil guardada y sincronizada.');
    } catch (error) {
      setSavedMessage(error instanceof Error ? error.message : 'No se pudo actualizar la foto. Inténtalo de nuevo.');
    }
  }

  async function changeCover() {
    try {
      // En web abrimos primero una herramienta propia para que el marco 16:5
      // sea visible y el usuario pueda mover la foto antes de guardarla.
      const pickerPromise = ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: Platform.OS !== 'web',
        aspect: [coverDisplayWidth, coverDisplayHeight],
        quality: 0.82,
      });
      setShowCoverPicker(false);
      const result = await pickerPromise;
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      if (Platform.OS === 'web' && asset.file) {
        const scale = Math.max(coverCropFrameWidth / Math.max(1, asset.width), coverCropFrameHeight / Math.max(1, asset.height));
        const imageWidth = asset.width * scale;
        const imageHeight = asset.height * scale;
        const initialOffset = { x: Math.min(0, (coverCropFrameWidth - imageWidth) / 2), y: Math.min(0, (coverCropFrameHeight - imageHeight) / 2) };
        coverCropBoundsRef.current = {
          minX: Math.min(0, coverCropFrameWidth - imageWidth),
          minY: Math.min(0, coverCropFrameHeight - imageHeight),
        };
        setCoverCropPosition(initialOffset);
        setPendingCoverAsset(asset);
        setShowCoverCrop(true);
        return;
      }
      await uploadCoverAsset(asset);
    } catch (error) {
      setSavedMessage(error instanceof Error ? error.message : 'No se pudo seleccionar la portada. Inténtalo de nuevo.');
    }
  }

  async function saveCoverCrop() {
    if (!pendingCoverAsset?.file) return;
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(pendingCoverAsset.file);
      const scale = Math.max(coverCropFrameWidth / bitmap.width, coverCropFrameHeight / bitmap.height);
      const sourceWidth = coverCropFrameWidth / scale;
      const sourceHeight = coverCropFrameHeight / scale;
      const sourceX = Math.max(0, Math.min(bitmap.width - sourceWidth, -coverCropOffset.x / scale));
      const sourceY = Math.max(0, Math.min(bitmap.height - sourceHeight, -coverCropOffset.y / scale));
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(2200, Math.max(1, Math.round(sourceWidth * Math.min(1, 2200 / sourceWidth))));
      canvas.height = Math.max(1, Math.round(canvas.width * coverDisplayHeight / coverDisplayWidth));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No se pudo preparar el recorte de la portada.');
      context.drawImage(bitmap, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
      const toJpeg = (quality: number) => new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('No se pudo generar la imagen recortada.')), 'image/jpeg', quality);
      });
      let cropped = await toJpeg(0.88);
      if (cropped.size > 3.5 * 1024 * 1024) cropped = await toJpeg(0.78);
      const file = new File([cropped], `nutra-cover-crop-${Date.now()}.jpg`, { type: 'image/jpeg' });
      const asset = pendingCoverAsset;
      setShowCoverCrop(false);
      setPendingCoverAsset(null);
      await uploadCoverAsset(asset, file);
    } catch (error) {
      setSavedMessage(error instanceof Error ? error.message : 'No se pudo recortar la portada. Inténtalo de nuevo.');
    } finally {
      bitmap?.close();
    }
  }

  async function uploadCoverAsset(asset: ImagePicker.ImagePickerAsset, croppedFile?: File) {
    try {
      const originalMime = (asset.mimeType || 'image/jpeg').toLowerCase();
      if (!originalMime.startsWith('image/')) throw new Error('El archivo seleccionado no es una imagen.');
      const originalSize = asset.file?.size ?? asset.fileSize ?? 0;
      if (originalSize > 20 * 1024 * 1024) throw new Error('La foto supera el nuevo límite de 20 MB. Elige una imagen más ligera.');

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) throw new Error('Inicia sesión para guardar la portada de tu perfil.');

      let uploadBody: File | ArrayBuffer;
      let contentType = originalMime;
      let extension = originalMime.split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '') || 'jpg';
      if (croppedFile) {
        uploadBody = croppedFile;
        contentType = 'image/jpeg';
        extension = 'jpg';
      } else if (Platform.OS === 'web' && asset.file) {
        let bitmap: ImageBitmap | null = null;
        try {
          bitmap = await createImageBitmap(asset.file);
          const maxDimension = 2200;
          const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('No se pudo preparar la imagen para comprimirla.');
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          const toJpeg = (quality: number) => new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('No se pudo comprimir la foto.')), 'image/jpeg', quality);
          });
          let compressed = await toJpeg(0.86);
          if (compressed.size > 3.5 * 1024 * 1024) compressed = await toJpeg(0.76);
          uploadBody = new File([compressed], `nutra-cover-${Date.now()}.jpg`, { type: 'image/jpeg' });
          contentType = 'image/jpeg';
          extension = 'jpg';
        } catch (error) {
          if (originalMime === 'image/heic' || originalMime === 'image/heif' || originalMime === 'image/avif') {
            throw new Error('Safari no ha podido convertir esta foto HEIC/AVIF. En Fotos, compártela como JPEG y vuelve a seleccionarla.');
          }
          throw error;
        } finally {
          bitmap?.close();
        }
      } else {
        const response = await fetch(asset.uri);
        if (!response.ok) throw new Error('No se pudo leer la imagen seleccionada en el dispositivo.');
        uploadBody = await response.arrayBuffer();
      }

      const imageSize = uploadBody instanceof ArrayBuffer ? uploadBody.byteLength : uploadBody.size;
      if (!imageSize) throw new Error('La imagen seleccionada está vacía. Elige otra foto.');
      if (imageSize > 20 * 1024 * 1024) throw new Error('La foto supera el límite de 20 MB. Elige otra imagen.');
      const objectPath = `${sessionData.session.user.id}/cover-${Date.now()}.${extension}`;
      const { data: uploaded, error: uploadError } = await supabase.storage.from('profile-avatars').upload(objectPath, uploadBody, {
        contentType,
        cacheControl: '3600',
        upsert: true,
      });
      if (uploadError) throw new Error(`No se pudo subir la portada a Storage: ${uploadError.message}`);
      if (!uploaded?.path || uploaded.path !== objectPath) throw new Error('Storage no confirmó la subida de la portada.');
      const fileName = objectPath.split('/').pop() || '';
      const { data: storedFiles, error: verifyError } = await supabase.storage.from('profile-avatars').list(sessionData.session.user.id, { search: fileName });
      if (verifyError) throw new Error(`La subida terminó, pero no se pudo verificar el archivo: ${verifyError.message}`);
      if (!storedFiles?.some((file) => file.name === fileName)) throw new Error('La imagen no aparece todavía en el almacenamiento. Vuelve a intentarlo.');
      const { data: publicUrl } = supabase.storage.from('profile-avatars').getPublicUrl(uploaded.path);
      if (!publicUrl?.publicUrl) throw new Error('La foto se subió, pero no se pudo obtener su dirección pública.');
      const nextUri = `${publicUrl.publicUrl}?v=${Date.now()}`;
      const { data: remoteData, error: readError } = await supabase.from('user_data').select('payload').eq('user_id', sessionData.session.user.id).maybeSingle();
      if (readError) throw new Error(`No se pudo comprobar el perfil remoto: ${readError.message}`);
      const currentPayload = (remoteData?.payload && typeof remoteData.payload === 'object' ? remoteData.payload : {}) as Record<string, unknown>;
      const currentProfile = (currentPayload['nutra-profile.json'] && typeof currentPayload['nutra-profile.json'] === 'object' ? currentPayload['nutra-profile.json'] : {}) as Record<string, unknown>;
      const { error: persistError } = await supabase.from('user_data').upsert({
        user_id: sessionData.session.user.id,
        payload: { ...currentPayload, 'nutra-profile.json': { ...currentProfile, coverUri: nextUri } },
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });
      if (persistError) throw new Error(`La imagen está en Storage, pero no se pudo guardar en tu perfil: ${persistError.message}`);
      await saveProfile({ coverUri: nextUri }, 'Portada recortada, subida y guardada en tu perfil.');
      setCoverUri(nextUri);
    } catch (error) {
      setSavedMessage(error instanceof Error ? error.message : 'No se pudo actualizar la portada. Inténtalo de nuevo.');
    }
  }

  async function removeCover() {
    setShowCoverPicker(false);
    setCoverUri('');
    await saveProfile({ coverUri: '' }, 'Portada del perfil eliminada.');
  }

  async function removeAvatar() {
    setShowAvatarPicker(false);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session) {
        const { error } = await supabase.functions.invoke('community', {
          body: { action: 'set_avatar', avatarPath: null },
          headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
        });
        if (error) throw error;
      }
      setAvatarUri('');
      await saveProfile({ avatarUri: '' }, 'Foto de perfil eliminada.');
    } catch (error) {
      setSavedMessage(error instanceof Error ? error.message : 'No se pudo quitar la foto.');
    }
  }

  const featuredProfileRecipe = uploadedRecipes[0] || likedRecipes[0] || null;
  const profileCollectionRecipes = Array.from(new Map<string, UploadedRecipe>([...uploadedRecipes, ...likedRecipes].map((recipe) => [recipe.mealSlot || 'Favoritas', recipe] as [string, UploadedRecipe])).values()).slice(0, 4);
  if (!fontsLoaded) return <SafeAreaView style={styles.safeArea} />;
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <NutraRefreshScrollView onRefresh={() => setPullRefreshKey((key) => key + 1)} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.profileCover}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cambiar foto de portada" onPress={() => setShowCoverPicker(true)} style={StyleSheet.absoluteFill}>
            {coverUri || featuredProfileRecipe?.image ? <Image source={{ uri: coverUri || featuredProfileRecipe?.image || '' }} style={styles.profileCoverImage} resizeMode="cover" /> : <View style={styles.profileCoverFallback}><Text style={styles.profileCoverMark}>N</Text></View>}
            {(coverUri || featuredProfileRecipe?.image) && <View pointerEvents="none" style={styles.profileCoverBlurClip}><Image source={{ uri: coverUri || featuredProfileRecipe?.image || '' }} style={styles.profileCoverBlurImage} resizeMode="cover" blurRadius={14} /></View>}
            <View pointerEvents="none" style={[styles.profileCoverTopFade, { backgroundImage: 'linear-gradient(180deg, #10110F 0%, rgba(16,17,15,0.98) 8%, rgba(16,17,15,0.82) 20%, rgba(16,17,15,0.48) 42%, rgba(16,17,15,0.16) 70%, rgba(16,17,15,0) 100%)' } as any]} />
            <View pointerEvents="none" style={styles.profileCoverBottomFade}>{Array.from({ length: 256 }, (_, index) => { const t = index / 255; const eased = t * t * (3 - 2 * t); return <View key={index} style={{ flex: 1, backgroundColor: `rgba(16,17,15,${eased})` }} />; })}</View>
            <View pointerEvents="none" style={styles.profileCoverEditHint}><Text style={styles.profileCoverEditHintText}>＋ CAMBIAR PORTADA</Text></View>
          </Pressable>
          <View pointerEvents="box-none" style={styles.profileCoverTop}><Text style={styles.profileCoverBrand}>NUTRA <Text style={styles.profileCoverSlash}>/ TU ESPACIO</Text></Text><Pressable accessibilityRole="button" accessibilityLabel="Abrir ajustes de perfil" onPress={() => { setSavedMessage(''); setShowSettings(true); }} style={styles.gearButton}><Text style={styles.gearText}>⚙</Text></Pressable></View>
        </View>
        <View style={styles.profileIdentityRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cambiar foto de perfil" onPress={() => setShowAvatarPicker(true)} style={styles.avatarLarge}>{avatarUri ? <Image source={{ uri: avatarUri }} style={styles.avatarImage} /> : <Text style={styles.avatarText}>{name.trim().charAt(0).toUpperCase() || 'N'}</Text>}<View style={styles.avatarEditBadge}><Text style={styles.avatarEditText}>＋</Text></View></Pressable>
          <View style={styles.identity}><Text style={styles.profileName}>{name}</Text><Text style={styles.profileHandle}>Mi espacio Nutra</Text><Text style={styles.profileCaption}>{isPrivate ? 'CUENTA PRIVADA' : 'CUENTA PÚBLICA'}</Text></View>
          <Pressable accessibilityRole="button" onPress={() => { setSavedMessage(''); setEditingName((value) => !value); }} style={styles.editButton}><Text style={styles.editButtonText}>{editingName ? 'Cerrar' : 'Editar perfil'}</Text></Pressable>
        </View>
        {editingName && <View style={styles.editCard}><Text style={styles.fieldLabel}>¿CÓMO TE LLAMAMOS?</Text><TextInput value={draftName} onChangeText={setDraftName} maxLength={28} placeholder="Tu nombre" placeholderTextColor="#777A70" style={styles.textInput} /><Pressable onPress={() => void saveName()} style={styles.saveButton}><Text style={styles.saveButtonText}>Guardar nombre</Text></Pressable></View>}
        <View style={styles.followStats}>
          <Pressable style={styles.followStat} onPress={() => setSavedMessage(followers ? 'Lista de seguidores disponible al conectar una cuenta.' : 'Aún no tienes seguidores en esta cuenta local.')}><Text style={styles.statValue}>{followers}</Text><Text style={styles.statLabel}>SEGUIDORES</Text></Pressable>
          <View style={styles.statDivider} />
          <Pressable style={styles.followStat} onPress={() => setSavedMessage(following.length ? `Sigues a ${following.length} perfil${following.length === 1 ? '' : 'es'}.` : 'Todavía no sigues perfiles. Puedes descubrirlos aquí debajo.')}><Text style={styles.statValue}>{following.length}</Text><Text style={styles.statLabel}>SEGUIDOS</Text></Pressable>
          <View style={styles.statDivider} />
          <View style={styles.followStat}><Text style={styles.statValue}>{likedRecipes.length}</Text><Text style={styles.statLabel}>GUARDADAS</Text></View>
        </View>
        <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Tu plato insignia</Text><Text style={styles.sectionHint}>Tu receta destacada</Text></View>
        {featuredProfileRecipe ? <Pressable accessibilityRole="button" accessibilityLabel={`Abrir receta ${featuredProfileRecipe.name}`} onPress={() => { setRecipeImageFailed(false); setSelectedRecipe(featuredProfileRecipe); }} style={styles.featuredProfileRecipe}>
          {featuredProfileRecipe.image ? <Image source={{ uri: featuredProfileRecipe.image }} style={styles.featuredProfileImage} resizeMode="cover" /> : <View style={styles.featuredProfileImageFallback}><Text style={styles.profileCoverMark}>✳</Text></View>}
          <View style={styles.featuredProfileShade} /><View style={styles.featuredProfileTag}><Text style={styles.featuredProfileTagText}>{(featuredProfileRecipe.mealSlot || 'RECETA').toUpperCase()} · {Math.round(featuredProfileRecipe.calories)} KCAL</Text></View>
          <View style={styles.featuredProfileCopy}><Text numberOfLines={2} style={styles.featuredProfileName}>{featuredProfileRecipe.name}</Text><Text style={styles.featuredProfileMeta}>{Math.round(featuredProfileRecipe.calories)} kcal · {featuredProfileRecipe.protein} g proteína</Text></View><Text style={styles.featuredProfileArrow}>›</Text>
        </Pressable> : <Pressable accessibilityRole="button" onPress={() => router.push('/social')} style={styles.profileEmptyFeature}><Text style={styles.profileEmptyTitle}>Tu primera receta destacada empieza aquí</Text><Text style={styles.profileEmptyHint}>Comparte una creación desde Social y aparecerá en tu perfil.</Text><Text style={styles.friendsSeeAllText}>Crear receta  →</Text></Pressable>}
        <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Mis colecciones</Text><Text style={styles.sectionHint}>{profileCollectionRecipes.length} colecciones</Text></View>
        {profileCollectionRecipes.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.profileCollections}>
          {profileCollectionRecipes.map((recipe) => <Pressable key={recipe.id} accessibilityRole="button" onPress={() => { setRecipeImageFailed(false); setSelectedRecipe(recipe); }} style={styles.profileCollectionItem}>
            {recipe.image ? <Image source={{ uri: recipe.image }} style={styles.profileCollectionImage} resizeMode="cover" /> : <View style={styles.profileCollectionFallback}><Text style={styles.profileCollectionFallbackText}>N</Text></View>}
            <Text numberOfLines={1} style={styles.profileCollectionName}>{recipe.mealSlot || 'Favoritas'}</Text><Text numberOfLines={1} style={styles.profileCollectionCaption}>{recipe.name}</Text>
          </Pressable>)}
        </ScrollView> : <Text style={styles.profileCollectionsEmpty}>Tus recetas y favoritas se organizarán aquí.</Text>}

        <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Tus recetas</Text><Pressable onPress={() => router.push('/social')}><Text style={styles.sectionHint}>Subir receta  →</Text></Pressable></View>
        <View style={styles.profileRecipeTabs}><Pressable onPress={() => { setRecipePage(0); recipePagerRef.current?.scrollTo({ x: 0, animated: true }); }} style={[styles.profileRecipeTab, recipePage === 0 && styles.profileRecipeTabActive]}><Text style={[styles.profileRecipeTabText, recipePage === 0 && styles.profileRecipeTabTextActive]}>Mis recetas · {uploadedRecipes.length}</Text></Pressable><Pressable onPress={() => { setRecipePage(1); recipePagerRef.current?.scrollTo({ x: screenWidth, animated: true }); }} style={[styles.profileRecipeTab, recipePage === 1 && styles.profileRecipeTabActive]}><Text style={[styles.profileRecipeTabText, recipePage === 1 && styles.profileRecipeTabTextActive]}>Me gustan · {likedRecipes.length}</Text></Pressable></View>
        <View style={styles.profileRecipeSearch}><Text style={styles.profileRecipeSearchIcon}>⌕</Text><TextInput value={recipeSearch} onChangeText={setRecipeSearch} placeholder={recipePage === 0 ? 'Buscar en mis recetas' : 'Buscar en las que me gustan'} placeholderTextColor="#777A70" style={styles.profileRecipeSearchInput} returnKeyType="search" /><Pressable accessibilityRole="button" accessibilityLabel="Borrar búsqueda" onPress={() => setRecipeSearch('')}><Text style={styles.profileRecipeClear}>{recipeSearch ? '×' : ''}</Text></Pressable></View>
        <ScrollView ref={recipePagerRef} horizontal pagingEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ alignItems: 'flex-start' }} onMomentumScrollEnd={(event) => setRecipePage(Math.round(event.nativeEvent.contentOffset.x / Math.max(1, screenWidth)))}>
          {[{ recipes: filteredProfileRecipes(uploadedRecipes), title: 'Aún no has subido recetas', hint: 'Crea una receta desde Social y aparecerá aquí.', mine: true }, { recipes: filteredProfileRecipes(likedRecipes), title: 'Aún no tienes recetas que te gusten', hint: 'Pulsa el corazón en cualquier receta para guardarla aquí.', mine: false }].map((page, pageIndex) => <View key={pageIndex} style={{ width: screenWidth, paddingHorizontal: 18 }}>
            {page.recipes.length ? <View style={styles.recipeList}>{page.recipes.map((recipe) => <View key={recipe.id} style={styles.recipeRow}><Pressable accessibilityRole="button" accessibilityLabel={`Abrir receta ${recipe.name}`} onPress={() => { setRecipeImageFailed(false); setSelectedRecipe(recipe); }}><View style={styles.uploadedRecipeHeading}><Text style={styles.recipeName}>{recipe.name}</Text><Text style={[styles.recipePrivacy, recipe.private && styles.recipePrivacyPrivate]}>{page.mine ? recipe.private ? 'PRIVADA' : 'PÚBLICA' : '♥'}</Text></View><Text style={styles.recipeMacros}>{Math.round(recipe.calories)} kcal  ·  P {recipe.protein} g  ·  C {recipe.carbs} g  ·  G {recipe.fat} g</Text></Pressable>{!!recipe.instructions?.trim() && <View style={styles.recipePreparationCard}><Text style={styles.recipePreparationLabel}>PREPARACIÓN</Text><Text numberOfLines={3} style={styles.recipePreparationText}>{recipe.instructions}</Text></View>}<View style={styles.profileRecipeActions}><Pressable accessibilityRole="button" onPress={() => { setRecipeImageFailed(false); setSelectedRecipe(recipe); }}><Text style={styles.recipeOpenHint}>Ver receta  →</Text></Pressable><Pressable accessibilityRole="button" onPress={() => { setSelectedRecipe(recipe); openProfileLogRecipe(recipe); }} style={styles.profileQuickLog}><Text style={styles.profileQuickLogText}>＋ Añadir a Hoy</Text></Pressable></View></View>)}</View> : <View style={styles.emptyRecipes}><Text style={styles.emptyRecipesTitle}>{recipeSearch ? 'No encontramos recetas' : page.title}</Text><Text style={styles.emptyRecipesHint}>{recipeSearch ? 'Prueba con otro nombre o ingrediente.' : page.hint}</Text></View>}
          </View>)}
        </ScrollView>

        <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Descubre perfiles</Text><Text style={styles.sectionHint}>Encuentra inspiración</Text></View>
        <View style={styles.peopleCard}>{discoverLoading ? <Text style={styles.personNote}>Buscando perfiles reales...</Text> : discoverPeople.length ? discoverPeople.map((person, index) => <View key={person.id} style={[styles.personRow, index === discoverPeople.length - 1 && styles.lastPersonRow]}><View style={styles.personAvatar}>{person.avatar_path ? <Image source={{ uri: supabase.storage.from('profile-avatars').getPublicUrl(person.avatar_path).data.publicUrl }} style={{ width: '100%', height: '100%', borderRadius: 13 }} resizeMode="cover" /> : <Text style={styles.personAvatarText}>{person.display_name.trim().charAt(0).toUpperCase() || 'N'}</Text>}</View><View style={styles.personCopy}><Text style={styles.personName}>{person.display_name}</Text><Text style={styles.personHandle}>@{person.username}</Text><Text style={styles.personNote}>{person.relation === 'friends' ? 'Ya sois amigos' : person.relation === 'sent' ? 'Solicitud enviada' : person.relation === 'received' ? 'Solicitud pendiente' : 'Usuario de Nutra'}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`${following.includes(person.id) ? 'Dejar de seguir' : 'Seguir'} a ${person.display_name}`} onPress={() => void toggleFriend(person)} disabled={person.relation === 'friends' || person.relation === 'sent'} style={[styles.followButton, (person.relation === 'friends' || person.relation === 'sent') && styles.followingButton]}><Text style={[styles.followButtonText, (person.relation === 'friends' || person.relation === 'sent') && styles.followingButtonText]}>{person.relation === 'friends' ? 'Amigos' : person.relation === 'sent' ? 'Solicitada' : person.relation === 'received' ? 'Aceptar' : 'Añadir'}</Text></Pressable></View>) : <Text style={styles.personNote}>Todavía no hay otros perfiles públicos disponibles. Vuelve más tarde.</Text>}</View>

        <Pressable accessibilityRole="button" accessibilityLabel="Cerrar sesión y volver al inicio" onPress={() => void authSession?.signOut()} style={styles.signOutButton}><Text style={styles.signOutButtonText}>Cerrar sesión</Text></Pressable>
        <Text style={styles.version}>NUTRA  ·  CUIDA TU PROCESO</Text>
      </NutraRefreshScrollView>

      <Modal visible={Boolean(selectedRecipe)} transparent animationType="fade" onRequestClose={() => setSelectedRecipe(null)}>
        <View style={styles.recipeDetailBackdrop}>
          <Pressable style={styles.recipeDismissTopArea} onPress={() => setSelectedRecipe(null)} accessibilityRole="button" accessibilityLabel="Cerrar receta" />
          <SwipeDismissScrollView onSwipeDismiss={() => setSelectedRecipe(null)} style={styles.recipeDetailSheet} contentContainerStyle={styles.recipeDetailContent} showsVerticalScrollIndicator={false}>
            {selectedRecipe && <>
              <View style={styles.recipeDetailTop}><View style={styles.recipeDetailHeadingCopy}><Text style={styles.eyebrow}>TU RECETA · {selectedRecipe.private ? 'PRIVADA' : 'PÚBLICA'}</Text><Text style={styles.recipeDetailTitle}>{selectedRecipe.name}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Cerrar receta" onPress={() => setSelectedRecipe(null)} style={styles.closeButton}><Text style={styles.closeText}>✕</Text></Pressable></View>
              {selectedRecipe.image && !recipeImageFailed ? <Image source={{ uri: selectedRecipe.image }} onError={() => setRecipeImageFailed(true)} style={styles.recipeDetailImage} /> : <View style={styles.recipeDetailImageFallback}><Text style={styles.recipeDetailImageMark}>✳</Text><Text style={styles.recipeDetailImageCaption}>NUTRA · RECETA</Text></View>}
              <View style={styles.recipeDetailMacros}><View style={styles.recipeDetailEnergy}><Text style={styles.recipeDetailLabel}>ENERGÍA</Text><Text style={styles.recipeDetailEnergyValue}>{Math.round(selectedRecipe.calories)} kcal</Text></View><View style={styles.recipeDetailMacro}><Text style={styles.recipeDetailLabel}>PROTEÍNA</Text><Text style={styles.recipeDetailValue}>{selectedRecipe.protein} g</Text></View><View style={styles.recipeDetailMacro}><Text style={styles.recipeDetailLabel}>CARBOS</Text><Text style={styles.recipeDetailValue}>{selectedRecipe.carbs} g</Text></View><View style={styles.recipeDetailMacro}><Text style={styles.recipeDetailLabel}>GRASAS</Text><Text style={styles.recipeDetailValue}>{selectedRecipe.fat} g</Text></View></View>
              <Pressable accessibilityRole="button" onPress={() => { setLogRecipeGrams(String(Number(selectedRecipe.servingGrams) || selectedRecipe.ingredientParts?.reduce((sum, item) => sum + item.grams, 0) || 300)); setLogRecipeMeal(selectedRecipe.mealSlot || 'Comida'); setShowLogRecipe(true); }} style={styles.profileLogRecipeButton}><Text style={styles.profileLogRecipeButtonText}>＋  Añadir a lo que comí hoy</Text></Pressable>
              {!!selectedRecipe.instructions?.trim() && <View style={styles.recipeDetailSection}><Text style={styles.recipeDetailSectionTitle}>Preparación</Text><Text style={styles.recipeDetailBody}>{selectedRecipe.instructions}</Text></View>}
            </>}
          </SwipeDismissScrollView>
          <Pressable style={styles.recipeDismissBottomArea} onPress={() => setSelectedRecipe(null)} accessibilityRole="button" accessibilityLabel="Cerrar receta" />
        </View>
      </Modal>

      <Modal visible={showLogRecipe} transparent={false} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setShowLogRecipe(false)}>
        <View style={{ flex: 1, minHeight: 0, backgroundColor: '#10110F' }}>
          <View style={{ minHeight: 58, paddingHorizontal: 20, paddingTop: Platform.OS === 'web' ? 12 : 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#30312C' }}>
            <Text style={styles.eyebrow}>REGISTRO DE HOY</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={() => setShowLogRecipe(false)} hitSlop={12} style={{ padding: 8 }}><Text style={{ color: '#E8FF64', fontSize: 13, fontWeight: '800' }}>Cerrar ×</Text></Pressable>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 26, paddingBottom: 40, gap: 14 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.settingsTitle}>Añadir receta</Text>
            <Text style={styles.recipeDetailBody}>{selectedRecipe?.name || 'Receta'} · indica el peso que comiste.</Text>
            <Text style={styles.fieldLabel}>PESO (G)</Text>
            <TextInput value={logRecipeGrams} onChangeText={setLogRecipeGrams} keyboardType="decimal-pad" placeholder="300" placeholderTextColor="#777A70" style={styles.textInput} />
            <Text style={styles.fieldLabel}>COMIDA</Text>
            <View style={styles.profileMealChoices}>{['Desayuno', 'Almuerzo', 'Comida', 'Merienda', 'Cena'].map((meal) => <Pressable key={meal} onPress={() => setLogRecipeMeal(meal)} style={[styles.profileMealChoice, logRecipeMeal === meal && styles.profileMealChoiceActive]}><Text style={[styles.profileMealChoiceText, logRecipeMeal === meal && styles.profileMealChoiceTextActive]}>{meal}</Text></Pressable>)}</View>
            <Pressable onPress={() => selectedRecipe && void logProfileRecipe(selectedRecipe)} style={styles.saveButton}><Text style={styles.saveButtonText}>Añadir a Hoy</Text></Pressable>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={showSettings} transparent animationType="slide" onRequestClose={() => setShowSettings(false)}>
        <View style={styles.settingsBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowSettings(false)} accessibilityRole="button" accessibilityLabel="Cerrar ventana" />
          {settingsSubpage === 'moderation' ? <ModerationScreen onClose={() => setSettingsSubpage(null)} /> : settingsSubpage === 'privacy' ? <PrivacyScreen onClose={() => setSettingsSubpage(null)} /> :
          <SwipeDismissScrollView onSwipeDismiss={() => setShowSettings(false)} containerStyle={styles.settingsSheetContainer} style={styles.settingsSheet} contentContainerStyle={styles.settingsSheetContent} showsVerticalScrollIndicator={false}>
            <View style={styles.settingsHeader}><View><Text style={styles.eyebrow}>TU PERFIL</Text><Text style={styles.settingsTitle}>Ajustes</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Cerrar ajustes" onPress={() => setShowSettings(false)} style={styles.closeButton}><Text style={styles.closeText}>✕</Text></Pressable></View>
            <SettingsSection title="Cuenta y privacidad" subtitle="Acceso, seguridad y tus datos" expanded={expandedSettingsSection === 'account'} onPress={() => setExpandedSettingsSection(expandedSettingsSection === 'account' ? null : 'account')}>
            <View style={styles.settingsCard}>
              <View style={[styles.settingRow, styles.settingRowWithSwitch]}><View style={styles.settingIcon}><Text style={styles.settingIconText}>⌑</Text></View><View style={styles.settingCopy}><Text style={styles.settingTitle}>Cuenta privada</Text><Text style={styles.settingSubtitle}>Controla quién puede ver tu perfil</Text></View><View style={styles.switchSlot}><Switch value={isPrivate} onValueChange={(value) => void setPrivacy(value)} trackColor={{ false: '#3A3B36', true: '#87933C' }} thumbColor={isPrivate ? '#E8FF64' : '#B8BAB2'} /></View></View>
              <View style={styles.settingRow}><View style={styles.settingIcon}><Text style={styles.settingIconText}>@</Text></View><View style={styles.settingCopy}><Text style={styles.settingTitle}>Correo electrónico</Text><Text style={styles.settingSubtitle} numberOfLines={1}>{email || 'Añade un correo electrónico'}</Text></View><Pressable accessibilityRole="button" onPress={() => { setSavedMessage(''); setDraftEmail(email); setEditingEmail((value) => !value); }} style={styles.settingAction}><Text style={styles.settingActionText}>{editingEmail ? 'Cerrar' : 'Cambiar'}</Text></Pressable></View>
              {editingEmail && <View style={styles.inlineEditor}><TextInput value={draftEmail} onChangeText={setDraftEmail} keyboardType="email-address" autoCapitalize="none" placeholder="tu@correo.com" placeholderTextColor="#777A70" style={styles.textInput} /><Pressable onPress={() => void saveEmail()} style={styles.saveButton}><Text style={styles.saveButtonText}>Guardar correo</Text></Pressable></View>}
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showPasswordModal }} onPress={() => { setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setSavedMessage(''); setShowPasswordModal((visible) => !visible); }} style={[styles.settingRow, styles.lastSettingRow]}><View style={[styles.settingIcon, styles.lockIcon]}><View style={styles.lockShackle} /><View style={styles.lockBody}><View style={styles.lockKeyhole} /></View></View><View style={styles.settingCopy}><Text style={styles.settingTitle}>Contraseña</Text><Text style={styles.settingSubtitle}>Actualiza la contraseña de tu cuenta</Text></View><Text style={styles.settingChevron}>{showPasswordModal ? '⌄' : '›'}</Text></Pressable>
            </View>
            {showPasswordModal && <View style={styles.passwordCard}><View style={styles.passwordHeader}><View><Text style={styles.eyebrow}>SEGURIDAD DE CUENTA</Text><Text style={styles.passwordTitle}>Cambiar contraseña</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Cerrar cambio de contraseña" onPress={() => setShowPasswordModal(false)} style={styles.closeButton}><Text style={styles.closeText}>✕</Text></Pressable></View>{!recoveryVerified && <><Text style={styles.fieldLabel}>CONTRASEÑA ACTUAL</Text><TextInput value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry autoComplete="current-password" placeholder="Contraseña actual" placeholderTextColor="#777A70" style={styles.textInput} /></>}<Text style={styles.fieldLabel}>NUEVA CONTRASEÑA · 8 CARACTERES MÍNIMO</Text><TextInput value={newPassword} onChangeText={setNewPassword} secureTextEntry autoComplete="new-password" placeholder="Nueva contraseña" placeholderTextColor="#777A70" style={styles.textInput} /><Text style={styles.fieldLabel}>REPITE LA NUEVA CONTRASEÑA</Text><TextInput value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoComplete="new-password" placeholder="Repite la contraseña" placeholderTextColor="#777A70" style={styles.textInput} /><Text style={styles.securityNote}>Tu contraseña actual se verifica antes de guardar. También puedes verificar tu correo con un código de recuperación.</Text>{!!savedMessage && <Text style={styles.savedMessage}>{savedMessage}</Text>}{!recoveryVerified && <Pressable accessibilityRole="button" disabled={recoverySending} onPress={() => void requestPasswordReset()} style={styles.recoveryButton}><Text style={styles.recoveryButtonText}>{recoverySending ? 'Enviando código…' : 'Olvidé mi contraseña'}</Text></Pressable>}{!!savedMessage.includes('Código enviado') && !recoveryVerified && <><Text style={styles.fieldLabel}>CÓDIGO DE RECUPERACIÓN</Text><TextInput value={recoveryToken} onChangeText={(value) => setRecoveryToken(value.replace(/\D/g, '').slice(0, 10))} keyboardType="number-pad" maxLength={10} placeholder="Código del correo" placeholderTextColor="#777A70" style={styles.textInput} /><Pressable accessibilityRole="button" onPress={() => void verifyRecoveryCode()} style={styles.recoveryButton}><Text style={styles.recoveryButtonText}>Verificar código</Text></Pressable></>}<Pressable accessibilityRole="button" onPress={() => void savePassword()} style={styles.saveButton}><Text style={styles.saveButtonText}>Guardar contraseña</Text></Pressable></View>}
            <View style={styles.accountPrivacyActions}>{communityModerators.has(email.trim().toLowerCase()) && <Pressable accessibilityRole="button" onPress={() => setSettingsSubpage('moderation')} style={styles.exportDataButton}><Text style={styles.exportDataText}>Revisar reportes de la comunidad</Text></Pressable>}<Pressable accessibilityRole="button" onPress={() => setSettingsSubpage('privacy')} style={styles.exportDataButton}><Text style={styles.exportDataText}>Leer política de privacidad</Text></Pressable><Pressable accessibilityRole="button" onPress={() => void exportAccountData()} style={styles.exportDataButton}><Text style={styles.exportDataText}>Exportar mis datos</Text></Pressable><Pressable accessibilityRole="button" onPress={confirmDeleteAccount} style={styles.deleteAccountButton}><Text style={styles.deleteAccountText}>Eliminar cuenta y datos</Text></Pressable></View>
            {blockedAuthors.length > 0 && <View style={{ padding: 13, backgroundColor: '#1A1B19', borderRadius: 17, borderWidth: 1, borderColor: '#30312C', marginTop: 10 }}><Text style={styles.settingTitle}>Autores ocultos en este teléfono</Text>{blockedAuthors.map((author) => <View key={author} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#30312C', marginTop: 8, paddingTop: 8 }}><Text style={{ flex: 1, color: '#C6C7C0', fontSize: 9 }}>{author}</Text><Pressable accessibilityRole="button" onPress={() => void unblockAuthor(author)} style={styles.settingAction}><Text style={styles.settingActionText}>Mostrar</Text></Pressable></View>)}</View>}
            </SettingsSection><SettingsSection title="Preferencias" subtitle="Idioma, medidas y pequeños detalles" expanded={expandedSettingsSection === 'preferences'} onPress={() => setExpandedSettingsSection(expandedSettingsSection === 'preferences' ? null : 'preferences')}>
            <View style={[styles.settingsCard, { paddingVertical: 8 }]}>
              <PreferenceDropdown label="Idioma" value={language} options={supportedLanguages} onChange={(value) => { const next = value as AppLanguage; setLanguage(next); setAppLanguage(next); void saveProfile({ language: next }, 'Idioma actualizado.'); }} />
              <PreferenceDropdown label="Sistema de medidas" value={measurementSystem} options={[{ value: 'metric', label: 'kg · cm', detail: 'Métrico' }, { value: 'imperial', label: 'lb · in', detail: 'Imperial' }]} onChange={(value) => { const next = value as MeasurementSystem; setMeasurementSystem(next); void saveProfile({ measurementSystem: next }, 'Sistema de medidas actualizado.'); }} />
            </View>
            <View style={styles.settingsCard}><View style={[styles.settingRow, styles.settingRowWithSwitch, styles.lastSettingRow]}><View style={styles.settingIcon}><Text style={styles.settingIconText}>♪</Text></View><View style={styles.settingCopy}><Text style={styles.settingTitle}>Sonido al llenar vaso</Text><Text style={styles.settingSubtitle}>Reproduce agua al añadir un vaso</Text></View><View style={styles.switchSlot}><Switch value={waterSoundEnabled} onValueChange={(value) => void setWaterSound(value)} trackColor={{ false: '#3A3B36', true: '#87933C' }} thumbColor={waterSoundEnabled ? '#E8FF64' : '#B8BAB2'} /></View></View></View>
            </SettingsSection><SettingsSection title="Alimentación y objetivos" subtitle="Dieta y metas diarias de Nutra" expanded={expandedSettingsSection === 'nutrition'} onPress={() => setExpandedSettingsSection(expandedSettingsSection === 'nutrition' ? null : 'nutrition')}><View style={[styles.sectionHeading, styles.settingsSectionTitle]}><Text style={styles.sectionTitle}>Tipo de dieta</Text><Text style={styles.sectionHint}>Filtra las recetas para ti</Text></View>
            <View style={styles.focusCard}>{dietaryPatterns.map((pattern, index) => <Pressable key={pattern.value} accessibilityRole="button" accessibilityState={{ selected: dietaryPattern === pattern.value }} onPress={() => { setDietaryPattern(pattern.value); void saveProfile({ dietaryPattern: pattern.value }, 'Tipo de dieta actualizado. Las recetas de Hoy se ajustarán a esta preferencia.'); }} style={[styles.focusOption, index === dietaryPatterns.length - 1 && styles.lastDietOption]}><View style={[styles.focusIcon, dietaryPattern === pattern.value && styles.focusIconActive]}><Text style={styles.focusIconText}>{pattern.value === 'vegan' ? '◌' : pattern.value === 'carnivore' ? '◇' : pattern.value === 'pescatarian' ? '≈' : pattern.value === 'omnivore' ? '✦' : '◒'}</Text></View><View style={styles.dietOptionCopy}><Text style={[styles.focusText, dietaryPattern === pattern.value && styles.focusTextActive]}>{pattern.label}</Text><Text style={styles.dietOptionDetail}>{pattern.detail}</Text></View><View style={[styles.radio, dietaryPattern === pattern.value && styles.radioActive]}>{dietaryPattern === pattern.value && <View style={styles.radioDot} />}</View></Pressable>)}</View>
            <View style={styles.goalCard}>
              <Text style={styles.insulinPlanTitle}>Objetivos diarios</Text>
              <Text style={styles.insulinPlanNote}>Personaliza las cantidades que quieres alcanzar en Hoy.</Text>
              <View style={styles.insulinFields}>
                <ProfileInsulinField label="Calorías" unit="kcal" value={macroGoalInputs.calories} onChangeText={(value) => setMacroGoalInputs((previous) => ({ ...previous, calories: value }))} />
                <ProfileInsulinField label="Proteínas" unit="g" value={macroGoalInputs.protein} onChangeText={(value) => setMacroGoalInputs((previous) => ({ ...previous, protein: value }))} />
                <ProfileInsulinField label="Grasas" unit="g" value={macroGoalInputs.fat} onChangeText={(value) => setMacroGoalInputs((previous) => ({ ...previous, fat: value }))} />
                <ProfileInsulinField label="Carbohidratos" unit="g" value={macroGoalInputs.carbs} onChangeText={(value) => setMacroGoalInputs((previous) => ({ ...previous, carbs: value }))} />
              </View>
              <Pressable onPress={() => void saveMacroGoals()} style={styles.saveButton}><Text style={styles.saveButtonText}>Guardar objetivos</Text></Pressable>
            </View>
            </SettingsSection><SettingsSection title="Tu intención" subtitle="Meta personal y opciones de salud" expanded={expandedSettingsSection === 'intention'} onPress={() => setExpandedSettingsSection(expandedSettingsSection === 'intention' ? null : 'intention')}>
            <View style={styles.focusCard}>{intentionOptions.map((option) => <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: focus === option.label }} onPress={() => { setFocus(option.label); void saveProfile({ focus: option.label, intention: option.value }, option.value === 'health' ? 'Intención actualizada. Nutra mostrará el registro de carbohidratos, sin calcular dosis de insulina.' : 'Tu intención se ha actualizado.'); }} style={styles.focusOption}><View style={[styles.focusIcon, focus === option.label && styles.focusIconActive]}><Text style={styles.focusIconText}>{option.icon}</Text></View><View style={styles.focusOptionCopy}><Text style={[styles.focusText, focus === option.label && styles.focusTextActive]}>{option.label}</Text>{option.value === 'health' && <Text style={styles.dietOptionDetail}>{option.detail}</Text>}</View><View style={[styles.radio, focus === option.label && styles.radioActive]}>{focus === option.label && <View style={styles.radioDot} />}</View></Pressable>)}</View>
            {focus === 'Salud' && <View style={styles.insulinPlanCard}>
              <Text style={styles.insulinPlanTitle}>Tu pauta indicada por el profesional</Text>
              <Text style={styles.insulinPlanNote}>Puedes copiar aquí las instrucciones que te haya dado tu equipo de salud para tenerlas como referencia junto al registro de carbohidratos. Nutra no calcula, interpreta ni modifica dosis.</Text>
              <TextInput value={clinicianInsulinPlan} onChangeText={setClinicianInsulinPlan} multiline textAlignVertical="top" placeholder="Escribe o copia aquí tu pauta médica" placeholderTextColor="#777A70" style={styles.clinicianPlanInput} accessibilityLabel="Pauta de insulina indicada por tu profesional de salud" />
              <Pressable accessibilityRole="button" onPress={() => void saveProfile({ clinicianInsulinPlan: clinicianInsulinPlan.trim() }, 'Pauta guardada solo en este teléfono. Sigue siempre las indicaciones de tu profesional.')} style={styles.saveButton}><Text style={styles.saveButtonText}>Guardar pauta</Text></Pressable>
              <Text style={styles.insulinPlanCaution}>Sigue exactamente la pauta de tu profesional. Si tienes dudas, cambios en tu salud o una lectura inesperada, consulta con tu equipo sanitario; no ajustes la dosis basándote en Nutra.</Text>
            </View>}
            <View style={styles.privacyNote}><Text style={styles.privacyIcon}>⌑</Text><View style={styles.privacyCopy}><Text style={styles.privacyTitle}>Tus datos y controles</Text><Text style={styles.privacyText}>Los datos detallados de salud se guardan localmente. Puedes consultar la política, exportar tus datos o eliminar la cuenta desde Cuenta y privacidad.</Text></View></View></SettingsSection>
            {!!savedMessage && <Text style={styles.savedMessage}>{savedMessage}</Text>}
          </SwipeDismissScrollView>
          }
        </View>
      </Modal>

      <Modal visible={showCoverPicker} transparent animationType="fade" onRequestClose={() => setShowCoverPicker(false)}>
        <View style={styles.avatarBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowCoverPicker(false)} accessibilityRole="button" accessibilityLabel="Cerrar ventana" />
          <View style={styles.avatarSheet}>
            <Text style={styles.avatarSheetTitle}>Foto de portada</Text>
            <Text style={styles.avatarSheetCaption}>Elige una imagen panorámica para el fondo de tu perfil.</Text>
            <Pressable accessibilityRole="button" onPress={() => void changeCover()} style={styles.avatarAction}><Text style={styles.avatarActionText}>Elegir de la galería</Text></Pressable>
            {!!coverUri && <Pressable accessibilityRole="button" onPress={() => void removeCover()} style={styles.avatarRemove}><Text style={styles.avatarRemoveText}>Quitar portada</Text></Pressable>}
            <Pressable accessibilityRole="button" onPress={() => setShowCoverPicker(false)} style={styles.avatarCancel}><Text style={styles.avatarCancelText}>Cancelar</Text></Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={showCoverCrop} transparent animationType="fade" onRequestClose={() => { setShowCoverCrop(false); setPendingCoverAsset(null); }}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.92)' }}>
          <View style={{ width: '100%', maxWidth: 560, padding: 17, borderRadius: 23, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#353630' }}>
            <Text style={{ color: '#F3F4EE', fontSize: 18, fontWeight: '800' }}>Encuadra tu portada</Text>
            <Text style={{ color: '#A5A79E', fontSize: 10, lineHeight: 15, marginTop: 6, marginBottom: 15 }}>Arrastra la imagen para elegir qué parte aparecerá. El marco muestra exactamente la proporción de la portada de tu perfil.</Text>
            {pendingCoverAsset && <View {...coverCropPanResponder.panHandlers} style={{ width: coverCropFrameWidth, height: coverCropFrameHeight, maxWidth: '100%', alignSelf: 'center', overflow: 'hidden', backgroundColor: '#080908', borderWidth: 2, borderColor: '#E8FF64', borderRadius: 5, touchAction: 'none', userSelect: 'none' } as any}>
              <Image pointerEvents="none" source={{ uri: pendingCoverAsset.uri }} resizeMode="stretch" style={{ position: 'absolute', width: coverCropImageWidth, height: coverCropImageHeight, left: coverCropOffset.x, top: coverCropOffset.y }} />
              <View pointerEvents="none" style={{ ...StyleSheet.absoluteFillObject, borderWidth: 1, borderColor: 'rgba(255,255,255,0.72)' }}>
                <View style={{ position: 'absolute', top: '33.333%', left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.42)' }} />
                <View style={{ position: 'absolute', top: '66.666%', left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.42)' }} />
                <View style={{ position: 'absolute', left: '33.333%', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.42)' }} />
                <View style={{ position: 'absolute', left: '66.666%', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.42)' }} />
              </View>
            </View>}
            <Text style={{ color: '#92948A', fontSize: 9, textAlign: 'center', marginTop: 11 }}>Vista previa exacta del área que se guardará</Text>
            <View style={{ flexDirection: 'row', gap: 9, marginTop: 17 }}>
              <Pressable accessibilityRole="button" onPress={() => { setShowCoverCrop(false); setPendingCoverAsset(null); }} style={{ flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: 12, backgroundColor: '#292B22' }}><Text style={{ color: '#C6C7C0', fontSize: 10, fontWeight: '700' }}>Cancelar</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => void saveCoverCrop()} style={{ flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: 12, backgroundColor: '#E8FF64' }}><Text style={{ color: '#202119', fontSize: 10, fontWeight: '800' }}>Usar este recorte</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showAvatarPicker} transparent animationType="fade" onRequestClose={() => setShowAvatarPicker(false)}>
        <View style={styles.avatarBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowAvatarPicker(false)} accessibilityRole="button" accessibilityLabel="Cerrar ventana" />
          <View style={styles.avatarSheet}>
            <Text style={styles.avatarSheetTitle}>Foto de perfil</Text>
            <Text style={styles.avatarSheetCaption}>Elige una imagen para tu perfil de Nutra.</Text>
            <Pressable accessibilityRole="button" onPress={() => void changeAvatar('gallery')} style={styles.avatarAction}><Text style={styles.avatarActionText}>Elegir de la galería</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => void changeAvatar('camera')} style={styles.avatarAction}><Text style={styles.avatarActionText}>Hacer una foto</Text></Pressable>
            {!!avatarUri && <Pressable accessibilityRole="button" onPress={() => void removeAvatar()} style={styles.avatarRemove}><Text style={styles.avatarRemoveText}>Quitar foto</Text></Pressable>}
            <Pressable accessibilityRole="button" onPress={() => setShowAvatarPicker(false)} style={styles.avatarCancel}><Text style={styles.avatarCancelText}>Cancelar</Text></Pressable>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

function positiveNumber(value: string) { const normalized = value.trim().replace(',', '.'); const number = Number(normalized); return normalized && Number.isFinite(number) && number > 0 ? number : undefined; }
function ProfileInsulinField({ label, unit, value, onChangeText }: { label: string; unit: string; value: string; onChangeText: (value: string) => void }) { return <View style={styles.insulinField}><Text style={styles.insulinFieldLabel}>{label}</Text><View style={styles.insulinInputRow}><TextInput value={value} onChangeText={onChangeText} keyboardType="decimal-pad" placeholder="—" placeholderTextColor="#777A70" style={styles.insulinInput} /><Text style={styles.insulinUnit}>{unit}</Text></View></View>; }

const styles = StyleSheet.create({
  profileCover: { height: 154, marginHorizontal: -18, marginTop: -20, overflow: 'hidden', backgroundColor: '#222320' }, profileCoverImage: { width: '100%', height: '100%' }, profileCoverBlurClip: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '48%', overflow: 'hidden' }, profileCoverBlurImage: { position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: 154, opacity: 0.58 }, profileCoverTopFade: { position: 'absolute', left: 0, right: 0, top: 0, height: '44%', flexDirection: 'column' }, profileCoverBottomFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '34%', flexDirection: 'column', justifyContent: 'flex-end' }, profileCoverEditHint: { position: 'absolute', right: 16, bottom: 48, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: 'rgba(16,17,15,0.68)', borderWidth: 1, borderColor: 'rgba(232,255,100,0.45)' }, profileCoverEditHintText: { color: '#E8FF64', fontSize: 7, fontWeight: '900', letterSpacing: 0.6 }, profileCoverFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' }, profileCoverMark: { color: '#E8FF64', fontSize: 44, fontWeight: '800', opacity: 0.8 }, profileCoverShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.28)' }, profileCoverTop: { position: 'absolute', top: 16, left: 18, right: 18, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, profileCoverBrand: { color: '#F3F4EE', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 }, profileCoverSlash: { color: '#D4D6CD', fontWeight: '500' }, profileIdentityRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -28, paddingBottom: 8 }, avatarLarge: { width: 76, height: 76, borderRadius: 38, borderWidth: 3, borderColor: '#E8FF64', alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22', overflow: 'hidden' }, profileHandle: { color: '#A7A99F', fontSize: 9, marginTop: 3 }, featuredProfileRecipe: { height: 154, borderRadius: 16, overflow: 'hidden', marginTop: 10, backgroundColor: '#222320' }, featuredProfileImage: { width: '100%', height: '100%' }, featuredProfileImageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' }, featuredProfileShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)' }, featuredProfileTag: { position: 'absolute', top: 10, left: 10, borderRadius: 10, backgroundColor: '#E8FF64', paddingHorizontal: 9, paddingVertical: 5 }, featuredProfileTagText: { color: '#202119', fontSize: 7, fontWeight: '900' }, featuredProfileCopy: { position: 'absolute', left: 12, right: 40, bottom: 12 }, featuredProfileName: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' }, featuredProfileMeta: { color: '#F3F4EE', fontSize: 8, marginTop: 4 }, featuredProfileArrow: { position: 'absolute', right: 12, bottom: 10, color: '#FFFFFF', fontSize: 24 }, profileEmptyFeature: { marginTop: 10, padding: 14, borderRadius: 15, backgroundColor: '#1A1B19', gap: 6 }, profileEmptyTitle: { color: '#F3F4EE', fontSize: 11, fontWeight: '800' }, profileEmptyHint: { color: '#92948A', fontSize: 9, lineHeight: 14 }, profileCollections: { gap: 10, paddingVertical: 10 }, profileCollectionItem: { width: 112, gap: 4 }, profileCollectionImage: { width: 112, height: 86, borderRadius: 13, backgroundColor: '#292B22' }, profileCollectionFallback: { width: 112, height: 86, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' }, profileCollectionFallbackText: { color: '#E8FF64', fontSize: 22, fontWeight: '800' }, profileCollectionName: { color: '#F3F4EE', fontSize: 9, fontWeight: '800' }, profileCollectionCaption: { color: '#92948A', fontSize: 7 }, profileCollectionsEmpty: { color: '#92948A', fontSize: 9, paddingVertical: 14 },
  profileRecipeTabs: { flexDirection: 'row', gap: 7, marginTop: 11, padding: 4, borderRadius: 13, backgroundColor: '#171815', borderWidth: 1, borderColor: '#30312C' }, profileRecipeTab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 36, borderRadius: 10 }, profileRecipeTabActive: { backgroundColor: '#292B22' }, profileRecipeTabText: { color: '#92948A', fontSize: 8, fontWeight: '700' }, profileRecipeTabTextActive: { color: '#E8FF64' }, profileRecipeSearch: { flexDirection: 'row', alignItems: 'center', height: 40, marginTop: 9, marginBottom: 3, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: '#30312C', backgroundColor: '#171815' }, profileRecipeSearchIcon: { color: '#92948A', fontSize: 17, marginRight: 7 }, profileRecipeSearchInput: { flex: 1, color: '#F3F4EE', fontSize: 9, paddingVertical: 0 }, profileRecipeClear: { color: '#92948A', fontSize: 18, paddingHorizontal: 3 }, profileLogRecipeButton: { alignItems: 'center', justifyContent: 'center', minHeight: 42, marginTop: 11, borderRadius: 12, backgroundColor: '#E8FF64' }, profileLogRecipeButtonText: { color: '#202119', fontSize: 9, fontWeight: '800' }, profileLogSheet: { zIndex: 2, width: '100%', maxWidth: 430, alignSelf: 'center', padding: 18, borderRadius: 20, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#353630' }, profileMealChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 5 }, profileMealChoice: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: '#222320', borderWidth: 1, borderColor: '#353630' }, profileMealChoiceActive: { backgroundColor: '#292B22', borderColor: '#87933C' }, profileMealChoiceText: { color: '#C6C7C0', fontSize: 8, fontWeight: '700' }, profileMealChoiceTextActive: { color: '#E8FF64' },
  profileRecipeActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 7 }, profileQuickLog: { paddingHorizontal: 9, paddingVertical: 7, borderRadius: 10, backgroundColor: '#E8FF64' }, profileQuickLogText: { color: '#202119', fontSize: 8, fontWeight: '800' },
  goalCard: { marginTop: 10, padding: 13, borderRadius: 16, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C' },
  recoveryButton: { alignItems: 'center', paddingVertical: 10, marginTop: 5 }, recoveryButtonText: { color: '#C7D47A', fontSize: 9, fontWeight: '700' },
  insulinPlanCard: { marginTop: 12, padding: 13, borderRadius: 16, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#41452C' }, insulinPlanTitle: { color: '#F3F4EE', fontSize: 11, fontWeight: '800' }, insulinPlanNote: { color: '#A6A89F', fontSize: 8, lineHeight: 13, marginTop: 5 }, clinicianPlanInput: { minHeight: 82, marginTop: 10, padding: 10, color: '#F3F4EE', fontSize: 9, lineHeight: 14, backgroundColor: '#121310', borderRadius: 10, borderWidth: 1, borderColor: '#353630' }, insulinFields: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8, marginTop: 9 }, insulinField: { width: '48%' }, insulinFieldLabel: { color: '#C6C7C0', fontSize: 7, fontWeight: '700', marginBottom: 4 }, insulinInputRow: { height: 36, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, backgroundColor: '#121310', borderRadius: 9, borderWidth: 1, borderColor: '#353630' }, insulinInput: { flex: 1, color: '#F3F4EE', paddingVertical: 4, fontSize: 9 }, insulinUnit: { color: '#92948A', fontSize: 7 }, insulinPlanCaution: { color: '#B8A67A', fontSize: 7, lineHeight: 11, marginTop: 10 },
  safeArea: { flex: 1, backgroundColor: '#10110F' }, content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 20, paddingBottom: Platform.OS === 'web' ? 148 : 42 }, eyebrow: { color: '#9B9D94', fontSize: 9, letterSpacing: 1.7, fontWeight: '800' }, title: { color: '#F3F4EE', fontSize: 30, fontWeight: '800', letterSpacing: -0.8, marginTop: 8 }, subtitle: { color: '#9B9D94', fontSize: 11, marginTop: 5, marginBottom: 20 },
  topLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, gearButton: { width: 36, height: 36, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C' }, gearText: { color: '#E8FF64', fontSize: 19 },
  recipeDismissTopArea: { position: 'absolute', top: 0, left: 0, right: 0, height: '50%', zIndex: 0, elevation: 0 }, recipeDismissBottomArea: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '25%', zIndex: 0, elevation: 0 },
  recipeDetailBackdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 24, backgroundColor: 'rgba(0,0,0,0.86)' }, recipeDetailSheet: { zIndex: 1, elevation: 2, width: '100%', maxWidth: 520, maxHeight: '90%', alignSelf: 'center', flexGrow: 0, flexShrink: 1, backgroundColor: '#1A1B19', borderRadius: 25, borderWidth: 1, borderColor: '#353630', overflow: 'hidden' }, recipeDetailContent: { padding: 16, paddingBottom: 22 }, recipeDetailHeadingCopy: { flex: 1, minWidth: 0 }, recipeDetailTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 13 }, recipeDetailTitle: { color: '#F3F4EE', fontSize: 20, lineHeight: 25, fontWeight: '800', marginTop: 5, maxWidth: 340 }, recipeDetailImage: { width: '100%', height: 172, borderRadius: 17, backgroundColor: '#292B22' }, recipeDetailImageFallback: { height: 172, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22', borderWidth: 1, borderColor: '#41452C' }, recipeDetailImageMark: { color: '#E8FF64', fontSize: 32 }, recipeDetailImageCaption: { color: '#92948A', fontSize: 8, letterSpacing: 1.2, marginTop: 6 }, recipeDetailMacros: { flexDirection: 'row', gap: 6, marginTop: 11 }, recipeDetailEnergy: { flex: 1.3, justifyContent: 'center', backgroundColor: '#292B22', borderRadius: 13, padding: 10 }, recipeDetailMacro: { flex: 1, justifyContent: 'center', backgroundColor: '#222320', borderRadius: 13, padding: 8 }, recipeDetailLabel: { color: '#92948A', fontSize: 6, fontWeight: '800', letterSpacing: 0.5 }, recipeDetailEnergyValue: { color: '#E8FF64', fontSize: 13, fontWeight: '800', marginTop: 5 }, recipeDetailValue: { color: '#F3F4EE', fontSize: 10, fontWeight: '700', marginTop: 5 }, recipeDetailSection: { padding: 13, marginTop: 11, borderRadius: 15, backgroundColor: '#222320', borderWidth: 1, borderColor: '#30312C' }, recipeDetailSectionTitle: { color: '#E8FF64', fontSize: 10, fontWeight: '800', marginBottom: 7 }, recipeDetailBody: { color: '#D4D6CD', fontSize: 10, lineHeight: 16 },
  recipeList: { marginTop: 10, paddingHorizontal: 13, backgroundColor: '#1A1B19', borderRadius: 18, borderWidth: 1, borderColor: '#30312C' }, recipeRow: { paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#30312C' }, recipeOpenHint: { color: '#B3BA78', fontSize: 8, fontWeight: '700', marginTop: 8 }, uploadedRecipeHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, recipeName: { color: '#F3F4EE', flex: 1, fontSize: 11, fontWeight: '700' }, recipePrivacy: { color: '#E8FF64', fontSize: 7, letterSpacing: 0.7, fontWeight: '800' }, recipePrivacyPrivate: { color: '#C6C7C0' }, recipeMacros: { color: '#E8FF64', fontSize: 8, marginTop: 5 }, recipePreparationCard: { marginTop: 9, padding: 10, backgroundColor: '#222320', borderRadius: 12, borderWidth: 1, borderColor: '#353630' }, recipePreparationLabel: { color: '#E8FF64', fontSize: 8, fontWeight: '800', letterSpacing: 0.7 }, recipePreparationText: { color: '#E2E3DC', fontSize: 10, lineHeight: 15, marginTop: 5 }, emptyRecipes: { marginTop: 10, padding: 15, backgroundColor: '#1A1B19', borderRadius: 17, borderWidth: 1, borderColor: '#30312C' }, emptyRecipesTitle: { color: '#F3F4EE', fontSize: 10, fontWeight: '700' }, emptyRecipesHint: { color: '#92948A', fontSize: 8, marginTop: 5 },
  settingsBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.72)' }, settingsSheetContainer: { width: '100%', height: '88%' }, settingsSheet: { width: '100%', height: '100%', backgroundColor: '#10110F', borderTopLeftRadius: 26, borderTopRightRadius: 26, borderWidth: 1, borderColor: '#30312C' }, settingsSheetContent: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 36 }, settingsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }, settingsTitle: { color: '#F3F4EE', fontSize: 23, fontWeight: '800', marginTop: 4 }, settingsSectionTitle: { marginTop: 21 },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, backgroundColor: '#1A1B19', borderRadius: 20, borderWidth: 1, borderColor: '#30312C' }, avatar: { width: 54, height: 54, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8FF64', overflow: 'hidden' }, avatarText: { color: '#202119', fontSize: 22, fontWeight: '800' }, avatarImage: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%' }, avatarEditBadge: { position: 'absolute', right: 0, bottom: 0, width: 18, height: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#202119', borderTopLeftRadius: 8 }, avatarEditText: { color: '#E8FF64', fontSize: 13, lineHeight: 16, fontWeight: '800' }, avatarBackdrop: { flex: 1, justifyContent: 'flex-end', padding: 16, backgroundColor: 'rgba(0,0,0,0.74)' }, avatarSheet: { padding: 17, borderRadius: 23, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#353630' }, avatarSheetTitle: { color: '#F3F4EE', fontSize: 17, fontWeight: '800' }, avatarSheetCaption: { color: '#92948A', fontSize: 9, marginTop: 4, marginBottom: 13 }, avatarAction: { backgroundColor: '#292B22', borderRadius: 13, padding: 13, marginTop: 7 }, avatarActionText: { color: '#E8FF64', textAlign: 'center', fontSize: 10, fontWeight: '700' }, avatarRemove: { padding: 12, marginTop: 5 }, avatarRemoveText: { color: '#F0A18B', textAlign: 'center', fontSize: 9, fontWeight: '700' }, avatarCancel: { padding: 11, marginTop: 3 }, avatarCancelText: { color: '#B8BAB2', textAlign: 'center', fontSize: 9 }, identity: { flex: 1 }, profileName: { color: '#F3F4EE', fontSize: 14, fontWeight: '700' }, profileCaption: { color: '#E8FF64', fontSize: 7, letterSpacing: 1.1, fontWeight: '800', marginTop: 5 }, editButton: { backgroundColor: '#292B22', borderWidth: 1, borderColor: '#41452C', borderRadius: 11, paddingHorizontal: 11, paddingVertical: 8 }, editButtonText: { color: '#E8FF64', fontSize: 9, fontWeight: '700' },
  followStats: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1A1B19', borderRadius: 17, borderWidth: 1, borderColor: '#30312C', paddingVertical: 13, marginTop: 10, marginBottom: 23 }, followStat: { flex: 1, alignItems: 'center', gap: 3 }, statValue: { color: '#E8FF64', fontSize: 20, fontWeight: '800' }, statLabel: { color: '#92948A', fontSize: 7, fontWeight: '800', letterSpacing: 0.8 }, statDivider: { width: 1, height: 28, backgroundColor: '#30312C' }, sectionHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 20 }, sectionTitle: { color: '#F3F4EE', fontSize: 16, fontWeight: '800', letterSpacing: -0.2 }, sectionHint: { color: '#777A70', fontSize: 8 },
  peopleCard: { paddingHorizontal: 12, backgroundColor: '#1A1B19', borderRadius: 18, borderWidth: 1, borderColor: '#30312C', marginTop: 10, marginBottom: 22 }, personRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#30312C' }, lastPersonRow: { borderBottomWidth: 0 }, personAvatar: { width: 37, height: 37, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' }, personAvatarText: { fontSize: 18 }, personCopy: { flex: 1 }, personName: { color: '#F3F4EE', fontSize: 10, fontWeight: '700' }, personHandle: { color: '#E8FF64', fontSize: 8, marginTop: 2 }, personNote: { color: '#92948A', fontSize: 7, marginTop: 3 }, followButton: { backgroundColor: '#E8FF64', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 7 }, followButtonText: { color: '#202119', fontSize: 8, fontWeight: '800' }, followingButton: { backgroundColor: '#292B22', borderWidth: 1, borderColor: '#41452C' }, followingButtonText: { color: '#E8FF64' },
  settingRowWithSwitch: { paddingRight: 8 },
  dietOptionCopy: { flex: 1, paddingVertical: 8 }, dietOptionDetail: { color: '#92948A', fontSize: 8, lineHeight: 12, marginTop: 3 }, lastDietOption: { borderBottomWidth: 0 },
  accountPrivacyActions: { marginTop: 9, gap: 8 }, exportDataButton: { alignItems: 'center', borderRadius: 12, padding: 12, backgroundColor: '#202119', borderWidth: 1, borderColor: '#41452C' }, exportDataText: { color: '#E8FF64', fontSize: 9, fontWeight: '700' }, deleteAccountButton: { alignItems: 'center', borderRadius: 12, padding: 12, backgroundColor: '#241B19', borderWidth: 1, borderColor: '#4E332C' }, deleteAccountText: { color: '#E7A08A', fontSize: 9, fontWeight: '700' },
  settingsCard: { paddingHorizontal: 13, backgroundColor: '#1A1B19', borderRadius: 18, borderWidth: 1, borderColor: '#30312C', marginTop: 10 }, settingRow: { height: 72, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: '#30312C' }, lastSettingRow: { borderBottomWidth: 0 }, settingIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' }, settingIconText: { color: '#E8FF64', fontSize: 15, lineHeight: 20, fontWeight: '700', textAlign: 'center', textAlignVertical: 'center', includeFontPadding: false }, settingCopy: { flex: 1 }, settingTitle: { color: '#E6E8DF', fontSize: 10, fontWeight: '700' }, settingSubtitle: { color: '#92948A', fontSize: 8, marginTop: 4 }, settingAction: { paddingHorizontal: 8, paddingVertical: 7 }, settingActionText: { color: '#E8FF64', fontSize: 8, fontWeight: '700' }, settingChevron: { color: '#E8FF64', fontSize: 22, lineHeight: 26, paddingHorizontal: 4, textAlign: 'center', textAlignVertical: 'center', includeFontPadding: false }, switchSlot: { width: 52, height: 42, alignItems: 'center', justifyContent: 'center' }, lockIcon: { position: 'relative' }, lockShackle: { position: 'absolute', top: 7, width: 13, height: 12, borderTopLeftRadius: 8, borderTopRightRadius: 8, borderWidth: 2, borderBottomWidth: 0, borderColor: '#E8FF64' }, lockBody: { position: 'absolute', top: 16, width: 19, height: 13, borderRadius: 4, backgroundColor: '#E8FF64', alignItems: 'center', justifyContent: 'center' }, lockKeyhole: { width: 3, height: 5, borderRadius: 2, backgroundColor: '#202119' }, inlineEditor: { paddingVertical: 12, gap: 8, borderBottomWidth: 1, borderBottomColor: '#30312C' }, textInput: { color: '#F3F4EE', backgroundColor: '#121310', borderWidth: 1, borderColor: '#353630', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 10 }, fieldLabel: { color: '#9B9D94', fontSize: 7, letterSpacing: 0.75, fontWeight: '800', marginBottom: 6, marginTop: 10 }, saveButton: { alignItems: 'center', backgroundColor: '#E8FF64', borderRadius: 12, padding: 11, marginTop: 8 }, saveButtonText: { color: '#202119', fontSize: 9, fontWeight: '800' }, savedMessage: { color: '#E8FF64', fontSize: 8, lineHeight: 13, marginTop: 9 }, focusCard: { paddingHorizontal: 13, backgroundColor: '#1A1B19', borderRadius: 18, borderWidth: 1, borderColor: '#30312C', marginTop: 10 }, focusOption: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#30312C' }, focusOptionCopy: { flex: 1, minWidth: 0, justifyContent: 'center' }, focusIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#222320' }, focusIconText: { color: '#92948A', fontSize: 16, lineHeight: 20, textAlign: 'center', textAlignVertical: 'center', includeFontPadding: false }, focusIconActive: { backgroundColor: '#292B22' }, focusText: { color: '#C6C7C0', fontSize: 10, lineHeight: 14 }, focusTextActive: { color: '#F3F4EE', fontWeight: '700' }, radio: { width: 17, height: 17, borderRadius: 9, borderWidth: 1, borderColor: '#55574F', alignItems: 'center', justifyContent: 'center' }, radioActive: { borderColor: '#E8FF64' }, radioDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#E8FF64' }, privacyNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 19, padding: 13, borderRadius: 15, backgroundColor: '#1A1B19' }, privacyIcon: { color: '#E8FF64', fontSize: 18 }, privacyCopy: { flex: 1 }, privacyTitle: { color: '#D9DBD2', fontSize: 9, fontWeight: '700' }, privacyText: { color: '#92948A', fontSize: 8, lineHeight: 13, marginTop: 4 }, signOutButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#353630', borderRadius: 14, marginTop: 24 }, signOutButtonText: { color: '#A4A6A0', fontSize: 10, fontWeight: '700' }, version: { color: '#55574F', fontSize: 7, fontWeight: '800', letterSpacing: 1.2, textAlign: 'center', marginTop: 26 },
  backdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 26, backgroundColor: 'rgba(0,0,0,0.84)' }, passwordCard: { width: '100%', maxWidth: 460, alignSelf: 'center', backgroundColor: '#1A1B19', borderRadius: 24, borderWidth: 1, borderColor: '#353630', padding: 17 }, passwordHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }, passwordTitle: { color: '#F3F4EE', fontSize: 18, fontWeight: '800', marginTop: 5 }, closeButton: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292A27' }, closeText: { color: '#C6C7C0', fontSize: 12 }, securityNote: { color: '#92948A', fontSize: 8, lineHeight: 13, marginTop: 11 }, editCard: { padding: 13, backgroundColor: '#1A1B19', borderRadius: 17, borderWidth: 1, borderColor: '#30312C', marginTop: 9 },
});
