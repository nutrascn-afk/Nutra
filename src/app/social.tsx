import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Image, Keyboard, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, TextInput, useWindowDimensions, View, type ImageStyle, type ScrollViewInstance, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as FileSystem from '../components/nutra-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { NutraText as Text, useNutraFonts } from '../components/NutraText';
import { SwipeDismissScrollView } from '../components/SwipeDismissScrollView';
import { NutraRefreshScrollView } from '../components/NutraRefreshScrollView';
import { getNutraDirectoryPath, getNutraFilePath, writeNutraFile } from '../components/auth-session';
import { addRecipeMealToToday } from '../data/recipeMealLog';
import { getNutraApiAuthHeaders, getNutraApiUrl } from '../data/nutraApi';
import { analyzeRecipeIngredients, completeRecipeMicros, detectPotentialRecipeAllergens, dietaryPatterns, generateRecipeLibrary, mealSlots, recipeFitsDiet, shuffleRecipes, type CommunityRecipe as Recipe, type RecipeComment, type DietaryPattern, type MealSlot, type MicroKey } from '../data/socialRecipes';
import { getUserContentSafetyIssue } from '../data/contentSafety';
import { isSupabaseConfigured, supabase } from '../components/supabase';

type DraftRecipe = { name: string; ingredients: string; instructions: string; image?: string; private: boolean; commentsEnabled: boolean; mealSlot: MealSlot };
type FriendPreview = { id: string; display_name: string; username: string; avatar_path?: string | null };
const recipeFile = () => getNutraFilePath('nutra-recipes.json');
const profileFile = () => getNutraFilePath('nutra-profile.json');
const reportsFile = () => getNutraFilePath('nutra-community-reports.json');
const likedRecipesFile = () => getNutraFilePath('nutra-liked-recipes.json');
const imageDirectory = () => getNutraDirectoryPath('recipe-images/');
const blankRecipe = (): DraftRecipe => ({ name: '', ingredients: '', instructions: '', private: false, commentsEnabled: true, mealSlot: 'Comida' });
type NutraAlertButton = { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
function showSocialAlert(title: string, message: string, buttons?: NutraAlertButton[]) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (!buttons?.length) { window.alert(`${title}\n\n${message}`); return; }
    const actions = buttons.filter((button) => button.style !== 'cancel');
    if (actions.length === 1 && buttons.length === 2) {
      if (window.confirm(`${title}\n\n${message}`)) actions[0].onPress?.();
      return;
    }
    if (actions.length === 1) { window.alert(`${title}\n\n${message}`); actions[0].onPress?.(); return; }
    const choices = actions.map((button, index) => `${index + 1}. ${button.text}`).join('\n');
    const selected = window.prompt(`${title}\n${message}\n\n${choices}\n\nEscribe el número de la opción o cancela.`);
    const index = Number(selected) - 1;
    if (selected !== null && Number.isInteger(index) && index >= 0 && index < actions.length) actions[index].onPress?.();
    return;
  }
  Alert['alert'](title, message, buttons);
}
const microFields: { key: MicroKey; label: string; unit: string }[] = [
  { key: 'vitaminA', label: 'Vitamina A', unit: 'µg' }, { key: 'vitaminC', label: 'Vitamina C', unit: 'mg' },
  { key: 'vitaminD', label: 'Vitamina D', unit: 'µg' }, { key: 'vitaminE', label: 'Vitamina E', unit: 'mg' },
  { key: 'vitaminB12', label: 'Vitamina B12', unit: 'µg' }, { key: 'calcium', label: 'Calcio', unit: 'mg' },
  { key: 'iron', label: 'Hierro', unit: 'mg' }, { key: 'potassium', label: 'Potasio', unit: 'mg' },
  { key: 'magnesium', label: 'Magnesio', unit: 'mg' }, { key: 'zinc', label: 'Zinc', unit: 'mg' },
];
const normalizeSocialSearch = (value: string) => value.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const isSharedRecipeId = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
async function callCommunityApi(action: string, payload: Record<string, unknown>) {
  const endpoint = getNutraApiUrl('community');
  if (!endpoint) throw new Error('El servidor de comunidad no está conectado.');
  const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...await getNutraApiAuthHeaders() }, body: JSON.stringify({ action, ...payload }) });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof result?.message === 'string' ? result.message : 'No se pudo completar la acción de comunidad.');
  return result;
}
function mapSharedRecipe(row: any, likes: string[], likeCount: number, comments: RecipeComment[], userId: string): Recipe {
  const nutrition = row.nutrition && typeof row.nutrition === 'object' ? row.nutrition : {};
  return {
    id: String(row.id), name: String(row.title || 'Receta'), ingredients: String(row.ingredients || ''), instructions: String(row.instructions || ''),
    calories: Number(nutrition.calories) || 0, protein: Number(nutrition.protein) || 0, carbs: Number(nutrition.carbs) || 0, fat: Number(nutrition.fat) || 0,
    micros: completeRecipeMicros(nutrition.micros && typeof nutrition.micros === 'object' ? nutrition.micros : {}), author: String(row.author_name || 'Usuario Nutra'),
    image: typeof row.image_path === 'string' ? row.image_path : undefined, mine: row.author_id === userId, private: false,
    commentsEnabled: row.comments_enabled !== false, likes, likeCount, comments, mealSlot: mealSlots.includes(row.meal_slot) ? row.meal_slot : 'Comida',
    nutritionEstimate: row.nutrition_is_estimated !== false, nutritionNote: typeof nutrition.note === 'string' ? nutrition.note : undefined,
    ingredientParts: [],
  };
}
function recipePortionGrams(recipe: Recipe) {
  if (Number(recipe.servingGrams) > 0) return Number(recipe.servingGrams);
  const listedWeights = [...recipe.ingredients.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramos?)\b/gi)].map((match) => Number(match[1].replace(',', '.'))).filter((amount) => amount > 0);
  return listedWeights.reduce((sum, amount) => sum + amount, 0) || 300;
}
function recipeCategory(recipe: Recipe) {
  const text = normalizeSocialSearch(`${recipe.name} ${recipe.ingredients}`);
  if (/salmon|atun|tuna|merluza|bacalao|cod|pescado|fish|sardina|trucha|gamba|shrimp|prawn|langostino|pulpo|calamar|marisco|seafood|crab|lobster/.test(text)) return 'Pescado';
  if (/ternera|vacuno|cerdo|pork|beef|cordero|lamb|carne|res|jamon|ham|chorizo|hamburguesa|venison|sausage/.test(text)) return 'Carne';
  if (/pollo|chicken|pavo|turkey|pato|duck|ave/.test(text)) return 'Ave';
  if (/huevo|egg|queso|cheese|yogur|yogurt|leche|milk/.test(text)) return 'Vegetariana';
  if (/lenteja|lentil|garbanzo|chickpea|frijol|bean|alubia|tofu|vegetable|verdura/.test(text)) return 'Vegetal';
  if (/pasta|noodle|espagueti|macarron/.test(text)) return 'Pasta';
  if (/arroz|rice|quinoa|cuscus|couscous/.test(text)) return 'Cereal';
  return 'Vegetariana';
}

function RecipePhoto({ uri, title, style }: { uri?: string; title: string; style: ImageStyle }) {
  const [failedUri, setFailedUri] = useState('');
  if (!uri || failedUri === uri) return <View style={[style as ViewStyle, styles.recipeImageFallback]}><Text style={styles.recipeImageFallbackMark}>✳</Text><Text numberOfLines={2} style={styles.recipeImageFallbackTitle}>{title}</Text></View>;
  return <Image source={{ uri }} style={style} onError={() => setFailedUri(uri)} />;
}


export default function SocialScreen() {
  const router = useRouter();
  const fontsLoaded = useNutraFonts();
  const [pullRefreshKey, setPullRefreshKey] = useState(0);
  const { width: windowWidth } = useWindowDimensions();
  const pageWidth = Math.max(270, Math.min(windowWidth - 76, 480));
  const recipeLibrary = useMemo(() => generateRecipeLibrary(), []);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [communityRecipes, setCommunityRecipes] = useState<Recipe[]>([]);
  const [sharedRecipes, setSharedRecipes] = useState<Recipe[]>([]);
  const [currentUserId, setCurrentUserId] = useState('');
  const [followedAuthors, setFollowedAuthors] = useState<string[]>([]);
  const [blockedAuthors, setBlockedAuthors] = useState<string[]>([]);
  const [feedPage, setFeedPage] = useState<0 | 1>(0);
  const [friendPreview, setFriendPreview] = useState<FriendPreview[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(true);
  const [activeMealSlot, setActiveMealSlot] = useState<MealSlot | null>(null);
  const [showMealSlotPicker, setShowMealSlotPicker] = useState(false);
  const [dietaryPattern, setDietaryPattern] = useState<DietaryPattern>('omnivore');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedLimit, setFeedLimit] = useState(12);
  const [showComposer, setShowComposer] = useState(false);
  const [showKeyboardDismiss, setShowKeyboardDismiss] = useState(false);
  const [keyboardDismissOffset] = useState(() => new Animated.Value(0));
  const keyboardHideScheduled = useRef(false);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [likedRecipes, setLikedRecipes] = useState<Recipe[]>([]);
  const [likingRecipeIds, setLikingRecipeIds] = useState<string[]>([]);
  const likingRecipeIdsRef = useRef(new Set<string>());
  const [showLogRecipe, setShowLogRecipe] = useState(false);
  const [logRecipeGrams, setLogRecipeGrams] = useState('');
  const [logRecipeMeal, setLogRecipeMeal] = useState<MealSlot>('Comida');
  const [draft, setDraft] = useState(blankRecipe);
  const [page, setPage] = useState(0);
  const nutritionPagerRef = useRef<ScrollViewInstance | null>(null);
  const nutritionTouchStart = useRef<{ x: number; y: number; page: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [commentDraft, setCommentDraft] = useState('');
  const [publishing, setPublishing] = useState(false);
  const selectedRecipeId = selectedRecipe?.id;
  const ingredientAnalysis = useMemo(() => analyzeRecipeIngredients(draft.ingredients), [draft.ingredients]);
  const [feedTranslation] = useState(() => new Animated.Value(0));
  const [feedSlotScales] = useState(() => Array.from({ length: 6 }, () => new Animated.Value(1)));
  useFocusEffect(useCallback(() => {
    let active = true;
    const loadFriendPreview = async () => {
      setFriendsLoading(true);
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!sessionData.session) { if (active) setFriendPreview([]); return; }
        let authorName = 'Usuario Nutra';
        const path = profileFile();
        if (path && (await FileSystem.getInfoAsync(path)).exists) {
          try { authorName = JSON.parse(await FileSystem.readAsStringAsync(path)).name?.trim() || authorName; } catch { /* Keep fallback. */ }
        }
        const authHeaders = { Authorization: 'Bearer ' + sessionData.session.access_token };
        await supabase.functions.invoke('community', { body: { action: 'ensure_profile', authorName }, headers: authHeaders });
        const { data, error } = await supabase.functions.invoke('community', { body: { action: 'friends_overview' }, headers: authHeaders });
        if (error) throw error;
        if (active) setFriendPreview(Array.isArray(data?.friends) ? data.friends : []);
      } catch { if (active) setFriendPreview([]); }
      finally { if (active) setFriendsLoading(false); }
    };
    void loadFriendPreview();
    return () => { active = false; };
  }, []));

  useEffect(() => {
    feedSlotScales.forEach((scale, index) => {
      Animated.spring(scale, { toValue: (index === 0 ? activeMealSlot === null : mealSlots[index - 1] === activeMealSlot) ? 1.06 : 0.94, friction: 6, tension: 130, useNativeDriver: true }).start();
    });
  }, [activeMealSlot, feedSlotScales]);

  useEffect(() => {
    const moveButton = (height: number, duration: number) => {
      Animated.timing(keyboardDismissOffset, {
        toValue: -Math.max(0, height),
        duration,
        useNativeDriver: true,
      }).start();
    };
    const hideButton = () => {
      if (keyboardHideScheduled.current) return;
      keyboardHideScheduled.current = true;
      Animated.timing(keyboardDismissOffset, { toValue: 0, duration: 100, useNativeDriver: true })
        .start(({ finished }) => { if (finished) setShowKeyboardDismiss(false); });
    };
    const followKeyboardFrame = (event: Parameters<typeof Keyboard.scheduleLayoutAnimation>[0]) => {
      if (event.endCoordinates.height <= 0) {
        hideButton();
        return;
      }
      keyboardHideScheduled.current = false;
      setShowKeyboardDismiss(true);
      moveButton(event.endCoordinates.height, event.duration || 180);
    };
    const showSubscription = Keyboard.addListener('keyboardDidShow', (event) => {
      keyboardHideScheduled.current = false;
      setShowKeyboardDismiss(true);
      moveButton(event.endCoordinates.height, 180);
    });
    const frameSubscription = Keyboard.addListener('keyboardWillChangeFrame', followKeyboardFrame);
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => {
      hideButton();
    });
    const hidingSubscription = Keyboard.addListener('keyboardWillHide', hideButton);
    return () => {
      showSubscription.remove();
      frameSubscription.remove();
      hideSubscription.remove();
      hidingSubscription.remove();
      keyboardDismissOffset.stopAnimation();
    };
  }, [keyboardDismissOffset]);

  useEffect(() => {
    let mounted = true;
    async function loadRecipes() {
      let saved: Recipe[] = [];
      try {
        const path = recipeFile();
        if (path && (await FileSystem.getInfoAsync(path)).exists) {
          const stored = JSON.parse(await FileSystem.readAsStringAsync(path)) as Recipe[];
          if (Array.isArray(stored)) {
            const ownRecipes = stored.filter((recipe) => recipe && recipe.mine);
            saved = ownRecipes.map((recipe) => ({ ...recipe, micros: completeRecipeMicros(recipe.micros), ...(recipe.likes?.includes('local-user') ? { likes: recipe.likes.filter((id) => id !== 'local-user'), likeCount: Math.max(0, (recipe.likeCount ?? recipe.likes.length) - 1) } : {}) }));
            if (saved.some((recipe, index) => recipe !== ownRecipes[index]) && path) await writeNutraFile(path, JSON.stringify(saved));
          }
        }
      } catch { /* Keep the generated catalog available when local storage cannot be read. */ }
      if (mounted) {
        setCommunityRecipes(shuffleRecipes(recipeLibrary));
        setRecipes(saved);
        setLoading(false);
      }
    }
    void loadRecipes();
    return () => { mounted = false; };
  }, [pullRefreshKey, recipeLibrary]);

  useFocusEffect(useCallback(() => {
    let active = true;
    async function refreshFollowedAuthors() {
      try {
        const path = profileFile();
        if (!path || !(await FileSystem.getInfoAsync(path)).exists) { if (active) { setFollowedAuthors([]); setBlockedAuthors([]); setDietaryPattern('omnivore'); } return; }
        const profile = JSON.parse(await FileSystem.readAsStringAsync(path)) as { following?: string[]; blockedAuthors?: string[]; dietaryPattern?: DietaryPattern };
        const people: Record<string, string> = { 'lucia-verde': '@lucia.verde', 'marco-cocina': '@marco.cocina', 'sara-equilibrio': '@sara.equilibrio' };
        if (active) {
          setFollowedAuthors((profile.following || []).map((id) => people[id]).filter((author): author is string => Boolean(author)));
          setBlockedAuthors(Array.isArray(profile.blockedAuthors) ? profile.blockedAuthors : []);
          setDietaryPattern(profile.dietaryPattern || 'omnivore');
        }
      } catch { if (active) { setFollowedAuthors([]); setBlockedAuthors([]); setDietaryPattern('omnivore'); } }
    }
    void refreshFollowedAuthors();
    return () => { active = false; };
    // The focus effect must rerun when the user pulls to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullRefreshKey]));

  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => {
      try {
        const path = likedRecipesFile();
        if (!path || !(await FileSystem.getInfoAsync(path)).exists) { if (active) setLikedRecipes([]); return; }
        const saved = JSON.parse(await FileSystem.readAsStringAsync(path)) as Recipe[];
        const safeSaved = Array.isArray(saved) ? saved.filter((recipe) => recipe && !recipe.mine) : [];
        if (active) setLikedRecipes(safeSaved);
        if (safeSaved.length !== saved.length) await writeNutraFile(path, JSON.stringify(safeSaved));
      } catch { if (active) setLikedRecipes([]); }
    })();
    return () => { active = false; };
    // The focus effect must rerun when the user pulls to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullRefreshKey]));

  useFocusEffect(useCallback(() => {
    let active = true;
    async function loadSharedRecipes() {
      if (!isSupabaseConfigured) { if (active) setSharedRecipes([]); return; }
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (active) setCurrentUserId(session?.user.id || '');
        const { data: rows, error } = await supabase.from('recipes').select('id,author_id,author_name,title,ingredients,instructions,meal_slot,image_path,comments_enabled,nutrition,nutrition_is_estimated,created_at').eq('is_public', true).eq('moderation_status', 'approved').order('created_at', { ascending: false }).limit(60);
        if (error) throw error;
        if (!rows?.length) { if (active) setSharedRecipes([]); return; }
        const ids = rows.map((row) => row.id);
        const [commentsResult, likesResult] = await Promise.all([
          supabase.from('recipe_comments').select('id,recipe_id,author_name,body,created_at').in('recipe_id', ids).eq('moderation_status', 'approved').order('created_at', { ascending: true }).limit(400),
          supabase.rpc('get_recipe_like_counts', { recipe_ids: ids }),
        ]);
        if (commentsResult.error) throw commentsResult.error;
        if (likesResult.error) throw likesResult.error;
        const commentsByRecipe = new Map<string, RecipeComment[]>();
        for (const comment of commentsResult.data || []) {
          const comments = commentsByRecipe.get(comment.recipe_id) || [];
          comments.push({ id: comment.id, author: comment.author_name || 'Usuario Nutra', text: comment.body, createdAt: comment.created_at });
          commentsByRecipe.set(comment.recipe_id, comments);
        }
        const likeRows = (likesResult.data || []) as { recipe_id: string; like_count: number | string; liked_by_me: boolean }[];
        const likesByRecipe = new Map<string, { recipe_id: string; like_count: number | string; liked_by_me: boolean }>(likeRows.map((like) => [like.recipe_id, like]));
        let mapped = rows.map((row) => {
          const engagement = likesByRecipe.get(row.id);
          return mapSharedRecipe(row, engagement?.liked_by_me && session?.user.id ? [session.user.id] : [], Number(engagement?.like_count) || 0, commentsByRecipe.get(row.id) || [], session?.user.id || '');
        });
        const selfLikedIds = mapped.filter((recipe) => recipe.mine && session?.user.id && recipe.likes?.includes(session.user.id)).map((recipe) => recipe.id);
        if (selfLikedIds.length && session?.user.id) {
          const { error: cleanupError } = await supabase.from('recipe_likes').delete().eq('user_id', session.user.id).in('recipe_id', selfLikedIds);
          if (!cleanupError) mapped = mapped.map((recipe) => selfLikedIds.includes(recipe.id) ? { ...recipe, likes: [], likeCount: Math.max(0, (recipe.likeCount || 0) - 1) } : recipe);
        }
        if (active) setSharedRecipes(mapped);
      } catch {
        if (active) setNotice('No se pudo actualizar el feed de la comunidad. Comprueba la conexión e inténtalo de nuevo.');
      }
    }
    void loadSharedRecipes();
    return () => { active = false; };
    // The focus effect must rerun when the user pulls to refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullRefreshKey]));

  const shareRecipe = useCallback(async (recipe: Recipe) => {
    const preparation = recipe.mine ? '' : `\n\nPreparación:\n${recipe.instructions}`;
    const nutrition = recipe.nutritionAvailable === false ? '\n\nEsta receta no incluye valores nutricionales.' : `\n\n${recipe.nutritionEstimate ? 'Estimación nutricional por ración · ' : ''}${recipe.calories} kcal · Proteína ${recipe.protein} g · Carbohidratos ${recipe.carbs} g · Grasas ${recipe.fat} g${recipe.nutritionNote ? `\n${recipe.nutritionNote}` : ''}`;
    const message = `${recipe.name}\n\nIngredientes: ${recipe.ingredients}${preparation}${nutrition}\nCompartido desde Nutra`;
    try { await Share.share({ title: recipe.name, message }); }
    catch { setNotice('No se pudo abrir el menú para compartir.'); }
  }, []);

  useEffect(() => {
    if (!selectedRecipeId) return;
    nutritionPagerRef.current?.scrollTo({ x: 0, animated: false });
  }, [selectedRecipeId]);

  async function choosePhoto() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [4, 3], quality: 0.82, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible });
      if (result.canceled || !result.assets[0]) return;
      let image = result.assets[0].uri;
      const directory = imageDirectory();
      if (directory && FileSystem.documentDirectory) {
        await FileSystem.makeDirectoryAsync(directory, { intermediates: true }).catch(() => undefined);
        const extension = result.assets[0].mimeType?.includes('png') ? 'png' : result.assets[0].mimeType?.includes('heic') ? 'heic' : result.assets[0].mimeType?.includes('heif') ? 'heif' : result.assets[0].mimeType?.includes('webp') ? 'webp' : 'jpg';
        const savedImage = `${directory}recipe-${Date.now()}.${extension}`;
        await FileSystem.copyAsync({ from: image, to: savedImage });
        image = savedImage;
      }
      setDraft((previous) => ({ ...previous, image }));
    } catch { setNotice('No se pudo añadir la foto. Inténtalo de nuevo.'); }
  }

  async function publishRecipe() {
    if (publishing) return;
    if (!draft.name.trim() || !draft.ingredients.trim()) {
      setNotice('Añade el nombre y describe los ingredientes con sus pesos.');
      return;
    }
    const safetyIssue = getUserContentSafetyIssue(`${draft.name}\n${draft.ingredients}\n${draft.instructions}`);
    if (safetyIssue) { setNotice(safetyIssue); return; }
    if (ingredientAnalysis.unrecognized.length || ingredientAnalysis.missingWeights.length || !ingredientAnalysis.ingredients.length) {
      const issues = [
        ingredientAnalysis.unrecognized.length ? `No reconozco: ${ingredientAnalysis.unrecognized.join(', ')}.` : '',
        ingredientAnalysis.missingWeights.length ? `Añade el peso en gramos a: ${ingredientAnalysis.missingWeights.join(', ')}.` : '',
        !ingredientAnalysis.ingredients.length ? 'Escribe ingredientes que estén en el catálogo de Nutra.' : '',
      ].filter(Boolean).join(' ');
      setNotice(issues);
      return;
    }
    setPublishing(true);
    setNotice(draft.private ? 'Guardando tu receta privada…' : 'Revisando y publicando la receta…');
    try {
      let recipe: Recipe;
      if (draft.private) {
        recipe = {
          id: `mine-${Date.now()}`, name: draft.name.trim(), ingredients: draft.ingredients.trim(), instructions: draft.instructions.trim(), private: true, mealSlot: draft.mealSlot, ingredientParts: ingredientAnalysis.ingredients,
          calories: ingredientAnalysis.calories, protein: ingredientAnalysis.protein, carbs: ingredientAnalysis.carbs, fat: ingredientAnalysis.fat,
          author: 'Tú', image: draft.image, micros: ingredientAnalysis.micros, mine: true, commentsEnabled: draft.commentsEnabled, likes: [], comments: [],
        };
      } else {
        if (!isSupabaseConfigured) throw new Error('La comunidad online todavía no está conectada.');
        const imageInfo = draft.image ? await FileSystem.getInfoAsync(draft.image) : null;
        let image: { base64: string; mimeType: string } | undefined;
        if (draft.image) {
          if (!imageInfo?.exists || !('size' in imageInfo) || imageInfo.size > 8 * 1024 * 1024) throw new Error('La foto no se puede leer o supera 8 MB. Elige otra imagen.');
          const extension = draft.image.toLowerCase().match(/\.(png|webp)$/)?.[1];
          const mimeType = extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
          image = { base64: await FileSystem.readAsStringAsync(draft.image, { encoding: FileSystem.EncodingType.Base64 }), mimeType };
        }
        let authorName = 'Usuario Nutra';
        const profilePath = profileFile();
        if (profilePath && (await FileSystem.getInfoAsync(profilePath)).exists) {
          try { authorName = (JSON.parse(await FileSystem.readAsStringAsync(profilePath)) as { name?: string }).name?.trim() || authorName; } catch { /* Use the account fallback. */ }
        }
        const result = await callCommunityApi('publish_recipe', {
          authorName,
          recipe: {
            title: draft.name.trim(), ingredients: draft.ingredients.trim(), instructions: draft.instructions.trim(), mealSlot: draft.mealSlot,
            commentsEnabled: draft.commentsEnabled, image,
            nutrition: { calories: ingredientAnalysis.calories, protein: ingredientAnalysis.protein, carbs: ingredientAnalysis.carbs, fat: ingredientAnalysis.fat, micros: ingredientAnalysis.micros, note: 'Estimación por ración basada en los ingredientes registrados.' },
            possibleAllergens: detectPotentialRecipeAllergens(draft.ingredients),
          },
        });
        recipe = mapSharedRecipe(result.recipe, [], 0, [], (await supabase.auth.getSession()).data.session?.user.id || '');
      }
      const updated = [recipe, ...recipes.filter((item) => item.mine && item.id !== recipe.id)];
      setRecipes(updated);
      if (!recipe.private && isSharedRecipeId(recipe.id)) setSharedRecipes((current) => [recipe, ...current.filter((item) => item.id !== recipe.id)]);
      const path = recipeFile();
      if (path) await writeNutraFile(path, JSON.stringify(updated));
      setDraft(blankRecipe());
      setShowComposer(false);
      setSelectedRecipe(recipe);
      setPage(0);
      setNotice(recipe.private ? 'Receta guardada solo para ti.' : 'Receta publicada y disponible para la comunidad.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No se pudo guardar la receta. Inténtalo de nuevo.');
    } finally { setPublishing(false); }
  }

  async function saveRecipeEngagement(recipeId: string, transform: (recipe: Recipe) => Recipe) {
    const updated = recipes.map((recipe) => recipe.id === recipeId ? transform(recipe) : recipe);
    setRecipes(updated);
    setSelectedRecipe((current) => current?.id === recipeId ? transform(current) : current);
    const path = recipeFile();
    if (!path) return;
    try { await writeNutraFile(path, JSON.stringify(updated)); }
    catch { setNotice('No se pudo guardar este cambio en el teléfono.'); }
  }

  function deleteOwnRecipe(recipe: Recipe) {
    if (!recipe.mine) return;
    showSocialAlert('Eliminar receta', `¿Quieres eliminar «${recipe.name}»? Esta acción no se puede deshacer.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => { void (async () => {
        const updated = recipes.filter((item) => item.id !== recipe.id);
        const path = recipeFile();
        if (!path) { setNotice('No se pudo acceder al almacenamiento para eliminar la receta.'); return; }
        try {
          if (isSharedRecipeId(recipe.id)) await callCommunityApi('delete_recipe', { recipeId: recipe.id });
          await writeNutraFile(path, JSON.stringify(updated));
          setRecipes(updated);
          setSharedRecipes((current) => current.filter((item) => item.id !== recipe.id));
          setSelectedRecipe((current) => current?.id === recipe.id ? null : current);
          const directory = imageDirectory();
          if (recipe.image && directory && recipe.image.startsWith(directory)) {
            await FileSystem.deleteAsync(recipe.image, { idempotent: true }).catch(() => undefined);
          }
          setNotice('Receta eliminada.');
        } catch {
          setNotice('No se pudo eliminar la receta. Inténtalo de nuevo.');
        }
      })(); } },
    ]);
  }

  async function toggleRecipeLike(recipe: Recipe) {
    if (recipe.private || recipe.mine || likingRecipeIdsRef.current.has(recipe.id)) return;
    likingRecipeIdsRef.current.add(recipe.id);
    setLikingRecipeIds((ids) => [...ids, recipe.id]);
    try {
      if (isSharedRecipeId(recipe.id)) {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) { setNotice('Inicia sesión para dar “me gusta”.'); return; }
        let authorName = 'Usuario Nutra';
        const profilePath = profileFile();
        if (profilePath && (await FileSystem.getInfoAsync(profilePath)).exists) {
          try { authorName = (JSON.parse(await FileSystem.readAsStringAsync(profilePath)) as { name?: string }).name?.trim() || authorName; } catch { /* Use the account fallback. */ }
        }
        await callCommunityApi('ensure_profile', { authorName });
        const { data: engagement, error: engagementError } = await supabase.rpc('get_recipe_like_counts', { recipe_ids: [recipe.id] });
        if (engagementError) throw engagementError;
        const current = (engagement || [])[0] as { like_count: number | string; liked_by_me: boolean } | undefined;
        // Reconcile all three sources: the current server state, this feed snapshot,
        // and the locally saved Profile list. This lets the user undo even if one is stale.
        const liked = Boolean(current?.liked_by_me)
          || Boolean(recipe.likes?.includes(session.user.id))
          || likedRecipes.some((item) => item.id === recipe.id);
        const result = liked
        ? await supabase.from('recipe_likes').delete().eq('recipe_id', recipe.id).eq('user_id', session.user.id)
        : await supabase.from('recipe_likes').insert({ recipe_id: recipe.id, user_id: session.user.id });
        if (result.error) throw result.error;
        let finalLiked = !liked;
        let finalCount = Math.max(0, (Number(current?.like_count) || 0) + (liked ? -1 : 1));
        const { data: refreshedEngagement, error: refreshError } = await supabase.rpc('get_recipe_like_counts', { recipe_ids: [recipe.id] });
        const refreshed = !refreshError ? (refreshedEngagement || [])[0] as { like_count: number | string; liked_by_me: boolean } | undefined : undefined;
        if (refreshed) finalCount = Number(refreshed.like_count) || 0;
        const update = (item: Recipe) => item.id === recipe.id ? { ...item, likes: finalLiked ? [...(item.likes || []).filter((id) => id !== session.user.id), session.user.id] : (item.likes || []).filter((id) => id !== session.user.id), likeCount: finalCount } : item;
        setSharedRecipes((currentRecipes) => currentRecipes.map(update)); setRecipes((currentRecipes) => currentRecipes.map(update));
        setCommunityRecipes((currentRecipes) => currentRecipes.map(update));
        setSelectedRecipe((current) => current?.id === recipe.id ? update(current) : current);
        await persistLikedRecipe(recipe, finalLiked);
        setNotice(finalLiked ? 'Te gusta esta receta. Se guardó en Perfil.' : 'Se quitó de tus recetas que te gustan.');
      } else {
        const liked = likedRecipes.some((item) => item.id === recipe.id) || Boolean(recipe.mine && recipe.likes?.includes('local-user'));
        if (recipe.mine) await saveRecipeEngagement(recipe.id, (current) => {
          const likes = current.likes || [];
          const nextLikes = liked ? likes.filter((id) => id !== 'local-user') : [...likes.filter((id) => id !== 'local-user'), 'local-user'];
          return { ...current, likes: nextLikes, likeCount: nextLikes.length };
        });
        await persistLikedRecipe(recipe, !liked);
        setNotice(!liked ? 'Te gusta esta receta. Se guardó en Perfil.' : 'Se quitó de tus recetas que te gustan.');
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No se pudo actualizar el “me gusta”. Comprueba tu conexión.');
    } finally {
      likingRecipeIdsRef.current.delete(recipe.id);
      setLikingRecipeIds((ids) => ids.filter((id) => id !== recipe.id));
    }
  }

  async function persistLikedRecipe(recipe: Recipe, shouldLike: boolean) {
    const next = shouldLike ? [recipe, ...likedRecipes.filter((item) => item.id !== recipe.id)] : likedRecipes.filter((item) => item.id !== recipe.id);
    setLikedRecipes(next);
    const path = likedRecipesFile();
    if (path) await writeNutraFile(path, JSON.stringify(next)).catch(() => setNotice('No se pudo guardar el cambio en tus recetas favoritas.'));
  }

  async function addRecipeToToday() {
    const grams = Number(logRecipeGrams.replace(',', '.'));
    if (!Number.isFinite(grams) || grams <= 0) { setNotice('Indica un peso en gramos mayor que cero.'); return; }
    try {
      await addRecipeMealToToday({ name: selectedRecipe!.name, grams, servingGrams: recipePortionGrams(selectedRecipe!), category: logRecipeMeal,
        calories: selectedRecipe!.calories, protein: selectedRecipe!.protein, carbs: selectedRecipe!.carbs, fat: selectedRecipe!.fat, micronutrients: selectedRecipe!.micros });
      setShowLogRecipe(false);
      setNotice(`Añadido a ${logRecipeMeal.toLowerCase()} de Hoy · ${grams} g.`);
    } catch { setNotice('No se pudo añadir la receta a Hoy. Inténtalo de nuevo.'); }
  }

  function openLogRecipe(recipe: Recipe) {
    setSelectedRecipe(recipe);
    setLogRecipeGrams(String(recipePortionGrams(recipe)));
    setLogRecipeMeal(recipe.mealSlot || 'Comida');
    setShowLogRecipe(true);
  }

  async function addRecipeComment(recipe: Recipe) {
    const text = commentDraft.trim();
    if (!text || !recipe.commentsEnabled) return;
    const safetyIssue = getUserContentSafetyIssue(text);
    if (safetyIssue) { setNotice(safetyIssue); return; }
    if (!isSharedRecipeId(recipe.id)) { setNotice('Los comentarios compartidos estarán disponibles en recetas públicas de la comunidad.'); return; }
    try {
      setNotice('Revisando y publicando el comentario…');
      let authorName = 'Usuario Nutra';
      const profilePath = profileFile();
      if (profilePath && (await FileSystem.getInfoAsync(profilePath)).exists) {
        try { authorName = (JSON.parse(await FileSystem.readAsStringAsync(profilePath)) as { name?: string }).name?.trim() || authorName; } catch { /* Use the account fallback. */ }
      }
      const result = await callCommunityApi('comment', { recipeId: recipe.id, authorName, text });
      const row = result.comment;
      const comment: RecipeComment = { id: row.id, author: row.author_name || authorName, text: row.body, createdAt: row.created_at };
      setCommentDraft('');
      const update = (item: Recipe) => item.id === recipe.id ? { ...item, comments: [...(item.comments || []), comment] } : item;
      setSharedRecipes((current) => current.map(update)); setRecipes((current) => current.map(update));
      setSelectedRecipe((current) => current?.id === recipe.id ? update(current) : current);
      setNotice('Comentario publicado tras la revisión.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo publicar el comentario.'); }
  }

  async function setRecipeCommentsEnabled(recipe: Recipe, enabled: boolean) {
    try {
      if (isSharedRecipeId(recipe.id)) await callCommunityApi('set_comments_enabled', { recipeId: recipe.id, enabled });
      else if (!recipe.mine) return;
      const update = (item: Recipe) => item.id === recipe.id ? { ...item, commentsEnabled: enabled } : item;
      setRecipes((current) => current.map(update)); setSharedRecipes((current) => current.map(update));
      setSelectedRecipe((current) => current?.id === recipe.id ? update(current) : current);
      setNotice(enabled ? 'Comentarios activados.' : 'Comentarios desactivados.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo actualizar la receta.'); }
  }

  function showRecipeSafetyOptions(recipe: Recipe) {
    if (recipe.mine) return;
    showSocialAlert('Cuidar la comunidad', recipe.author, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Ocultar autor en este teléfono', onPress: () => void hideRecipeAuthor(recipe.author) },
      { text: 'Reportar receta', style: 'destructive', onPress: () => void saveRecipeReport(recipe) },
    ]);
  }

  async function hideRecipeAuthor(author: string) {
    const normalizedAuthor = normalizeSocialSearch(author);
    const next = [...new Set([...blockedAuthors, normalizedAuthor])];
    setBlockedAuthors(next);
    const path = profileFile();
    if (path) {
      try {
        const existing = (await FileSystem.getInfoAsync(path)).exists ? JSON.parse(await FileSystem.readAsStringAsync(path)) as Record<string, unknown> : {};
        await writeNutraFile(path, JSON.stringify({ ...existing, blockedAuthors: next }));
      } catch { setNotice('No se pudo guardar la lista de autores ocultos.'); return; }
    }
    setNotice(`Se ocultaron las recetas de ${author} en este teléfono.`);
  }

  async function saveRecipeReport(recipe: Recipe, commentId?: string) {
    if (isSupabaseConfigured) {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user.id) {
        try {
          let authorName = 'Usuario Nutra';
          const profilePath = profileFile();
          if (profilePath && (await FileSystem.getInfoAsync(profilePath)).exists) {
            try { authorName = (JSON.parse(await FileSystem.readAsStringAsync(profilePath)) as { name?: string }).name?.trim() || authorName; } catch { /* Use the account fallback. */ }
          }
          await callCommunityApi('ensure_profile', { authorName });
          const targetRef = commentId ? `comment:${commentId} · receta:${recipe.id} · ${recipe.name}` : `recipe:${recipe.id} · ${recipe.name}`;
          const reportedComment = commentId ? recipe.comments?.find((comment) => comment.id === commentId) : undefined;
          const reason = (reportedComment ? `Comentario reportado en «${recipe.name}»: ${reportedComment.text}` : `Receta reportada «${recipe.name}» de ${recipe.author}: contenido potencialmente inadecuado`).slice(0, 500);
          const { error } = await supabase.from('content_reports').insert({ reporter_id: session.user.id, target_ref: targetRef.slice(0, 300), reason, status: 'open' });
          if (!error) { setNotice('Reporte enviado al equipo de moderación. Gracias por ayudar a cuidar Nutra.'); return; }
        } catch { /* Keep a local report if the server cannot accept it. */ }
      }
    }
    const path = reportsFile();
    if (!path) { setNotice('No se pudo guardar el reporte en este dispositivo.'); return; }
    try {
      const current = (await FileSystem.getInfoAsync(path)).exists ? JSON.parse(await FileSystem.readAsStringAsync(path)) as { recipeId: string; commentId?: string; author: string; reason: string; createdAt: string }[] : [];
      current.push({ recipeId: recipe.id, commentId, author: recipe.author, reason: 'Contenido potencialmente inadecuado', createdAt: new Date().toISOString() });
      await FileSystem.writeAsStringAsync(path, JSON.stringify(current));
      setNotice('Reporte guardado solo en este teléfono; no llegó al equipo de moderación. Comprueba tu sesión y la configuración del servidor.');
    } catch { setNotice('No se pudo guardar el reporte en este dispositivo.'); }
  }

  const changeFeedPage = useCallback((nextPage: 0 | 1) => {
    if (nextPage === feedPage) return;
    feedTranslation.setValue(nextPage > feedPage ? 34 : -34);
    setFeedPage(nextPage);
    setFeedLimit(12);
    Animated.spring(feedTranslation, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 5 }).start();
  }, [feedPage, feedTranslation]);

  const feedPanResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 22 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.25,
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dx < -48) changeFeedPage(1);
      else if (gesture.dx > 48) changeFeedPage(0);
    },
  }), [changeFeedPage]);
  const matchingRecipes = useMemo(() => {
    const followed = new Set(followedAuthors.map(normalizeSocialSearch));
    const localIds = new Set(recipes.map((recipe) => recipe.id));
    const shared = sharedRecipes.filter((recipe) => !localIds.has(recipe.id));
    const latestById = new Map(sharedRecipes.map((recipe) => [recipe.id, recipe]));
    const source = feedPage === 0
      ? [...recipes.filter((recipe) => recipe.mine && !recipe.private).map((recipe) => latestById.get(recipe.id) || recipe), ...shared, ...communityRecipes]
      : [...shared, ...communityRecipes].filter((recipe) => followed.has(normalizeSocialSearch(recipe.author)));
    const blocked = new Set(blockedAuthors);
    const dietSource = source.filter((recipe) => !blocked.has(normalizeSocialSearch(recipe.author)) && recipeFitsDiet(recipe, dietaryPattern));
    const query = normalizeSocialSearch(searchQuery);
    return query ? dietSource.filter((recipe) => normalizeSocialSearch(`${recipe.name} ${recipe.ingredients} ${recipeCategory(recipe)} ${recipe.mealSlot || ''}`).includes(query)) : dietSource;
  }, [blockedAuthors, communityRecipes, dietaryPattern, feedPage, followedAuthors, recipes, searchQuery, sharedRecipes]);
  const isLiked = (recipe: Recipe) => likedRecipes.some((item) => item.id === recipe.id) || (isSharedRecipeId(recipe.id) ? Boolean(currentUserId && recipe.likes?.includes(currentUserId)) : Boolean(recipe.mine && recipe.likes?.includes('local-user')));
  const displayedLikeCount = (recipe: Recipe) => {
    const count = Number(recipe.likeCount ?? recipe.likes?.length ?? 0);
    if (isSharedRecipeId(recipe.id) || recipe.mine) return Math.max(0, count);
    return Math.max(0, count + (isLiked(recipe) ? 1 : 0));
  };
  const filteredRecipes = matchingRecipes.filter((recipe) => !activeMealSlot || (recipe.mealSlot || 'Comida') === activeMealSlot);
  const visibleRecipes = filteredRecipes.slice(0, feedLimit);

  if (!fontsLoaded) return <SafeAreaView style={styles.safeArea} />;
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <NutraRefreshScrollView onRefresh={() => setPullRefreshKey((key) => key + 1)} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.eyebrow}>NUTRA  /  RECETAS</Text>
        <View style={styles.headingRow}><View style={styles.headingCopy}><Text style={styles.title}>Social</Text><Text style={styles.subtitle}>{loading ? 'Cargando recetas…' : `${communityRecipes.length} recetas · filtro: ${dietaryPatterns.find((item) => item.value === dietaryPattern)?.label.toLowerCase()}.`}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Crear receta" onPress={() => { setNotice(''); setDraft(blankRecipe()); setShowComposer(true); }} style={styles.socialCreateButton}><Text style={styles.socialCreateGlyph}>＋</Text></Pressable></View>
        <View style={styles.friendsPreviewCard}>
          <View style={styles.friendsPreviewHeader}><View style={styles.friendsPreviewTitleRow}><Text style={styles.friendsPreviewIcon}>♧</Text><Text style={styles.friendsPreviewTitle}>Amigos</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Ver todos los amigos" onPress={() => router.push("/friends")} hitSlop={8} style={styles.friendsSeeAll}><Text style={styles.friendsSeeAllText}>Ver todos  →</Text></Pressable></View>
          {friendsLoading ? <ActivityIndicator color="#E8FF64" style={{ paddingVertical: 15 }} /> : friendPreview.length ? <ScrollView horizontal nestedScrollEnabled directionalLockEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={styles.friendsPreviewList}>
            <Link href="/friends" asChild><Pressable accessibilityRole="link" hitSlop={8} style={styles.friendPreviewItem}><View style={styles.friendAddAvatar}><Text style={styles.friendAddGlyph}>＋</Text></View><Text numberOfLines={1} style={styles.friendPreviewName}>Añadir</Text></Pressable></Link>
            {friendPreview.map((person) => { const avatar = person.avatar_path ? supabase.storage.from('profile-avatars').getPublicUrl(person.avatar_path).data.publicUrl : ''; return <Link key={person.id} href={{ pathname: '/friends', params: { friendId: person.id } }} asChild><Pressable accessibilityRole="link" accessibilityLabel={'Abrir amigos: ' + person.display_name} hitSlop={8} style={styles.friendPreviewItem}><View style={styles.friendAvatarRing}>{avatar ? <Image source={{ uri: avatar }} style={styles.friendPreviewAvatar} /> : <Text style={styles.friendPreviewInitial}>{(person.display_name || person.username || '?').slice(0, 1).toUpperCase()}</Text>}</View><Text numberOfLines={1} style={styles.friendPreviewName}>{person.display_name || person.username}</Text></Pressable></Link>; })}
          </ScrollView> : <Link href="/friends" asChild><Pressable accessibilityRole="link" hitSlop={8} style={styles.friendsEmpty}><Text style={styles.friendsEmptyText}>Aún no tienes amigos. Busca personas y añádelas a tu comunidad.</Text><Text style={styles.friendsSeeAllText}>Buscar amigos  →</Text></Pressable></Link>}
          {!!friendPreview.length && <Text style={styles.friendsPreviewCaption}>Consulta sus perfiles y actividad</Text>}
        </View>
        <View style={styles.communityFeedHeading}><Text style={styles.communityFeedTitle}>Recetas de la comunidad</Text></View>
        <View style={styles.feedTabs}>
          <Pressable onPress={() => changeFeedPage(0)} style={[styles.feedTab, feedPage === 0 && styles.feedTabActive]}><Text style={[styles.feedTabText, feedPage === 0 && styles.feedTabTextActive]}>Públicas</Text></Pressable>
          <Pressable onPress={() => changeFeedPage(1)} style={[styles.feedTab, feedPage === 1 && styles.feedTabActive]}><Text style={[styles.feedTabText, feedPage === 1 && styles.feedTabTextActive]}>Siguiendo</Text></Pressable>
        </View>
        <View style={styles.searchBox}><Text style={styles.searchIcon}>⌕</Text><TextInput value={searchQuery} onChangeText={(value) => { setSearchQuery(value); setFeedLimit(12); }} placeholder="Busca por receta, ingrediente o tipo" placeholderTextColor="#777A70" style={styles.searchInput} returnKeyType="search" /><Pressable accessibilityLabel="Borrar búsqueda" onPress={() => setSearchQuery('')}><Text style={styles.clearSearch}>{searchQuery ? '×' : ''}</Text></Pressable></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Seleccionar tipo de comida" accessibilityState={{ expanded: showMealSlotPicker }} onPress={() => setShowMealSlotPicker(true)} style={styles.mealSlotDropdown}>
          <View style={styles.mealSlotDropdownCopy}><Text style={styles.mealSlotDropdownLabel}>MOSTRAR COMIDAS</Text><Text style={styles.mealSlotDropdownValue}>{activeMealSlot || 'Todas las comidas'}</Text></View>
          <Text style={styles.mealSlotDropdownChevron}>⌄</Text>
        </Pressable>
        <Animated.View {...feedPanResponder.panHandlers} style={{ transform: [{ translateX: feedTranslation }] }}>
          <View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>{activeMealSlot || (feedPage === 0 ? 'Recetas públicas' : 'Recetas de tus amigos')}</Text><Text style={styles.sectionCaption}>{activeMealSlot ? `Opciones pensadas para ${activeMealSlot.toLocaleLowerCase('es')}` : 'Desliza para cambiar de lista · toca para ver detalles'}</Text></View><View style={styles.feedBadge}><View style={styles.feedDot} /><Text style={styles.feedBadgeText}>{feedPage === 0 ? 'PÚBLICAS' : 'SIGUIENDO'}</Text></View></View>
          {loading ? <ActivityIndicator color="#E8FF64" style={{ marginTop: 26 }} /> : visibleRecipes.length > 0 ? <>
            {(() => {
              const featured = visibleRecipes[0];
              return <View style={styles.socialFeaturedCard}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Abrir receta ${featured.name}`} onPress={() => { setSelectedRecipe(featured); setPage(0); }} style={styles.socialFeaturedMedia}>
                  <RecipePhoto uri={featured.image} title={featured.name} style={styles.socialFeaturedPhoto} />
                  <View style={styles.socialFeaturedShade} />
                  <View style={styles.socialFeaturedBadge}><Text style={styles.socialFeaturedBadgeText}>LO MÁS COCINADO HOY · {featured.mealSlot || recipeCategory(featured)}</Text></View>
                  <View style={styles.socialFeaturedCopy}><Text numberOfLines={2} style={styles.socialFeaturedTitle}>{featured.name}</Text><Text style={styles.socialFeaturedAuthor}>@{featured.author}</Text></View>
                </Pressable>
                <View style={styles.socialFeaturedFooter}><Text style={styles.socialFeaturedMacros}>{featured.nutritionAvailable === false ? 'Sin datos nutricionales' : `${Math.round(featured.calories)} kcal · ${featured.protein} g proteína`}</Text><View style={styles.socialFeaturedActions}>
                  {!featured.mine && <Pressable accessibilityRole="button" disabled={likingRecipeIds.includes(featured.id)} onPress={() => void toggleRecipeLike(featured)} style={styles.socialTinyAction}><Text style={styles.socialTinyActionText}>{isLiked(featured) ? '♥' : '♡'} {displayedLikeCount(featured)}</Text></Pressable>}
                  <Pressable accessibilityRole="button" onPress={() => openLogRecipe(featured)} style={styles.socialQuickAdd}><Text style={styles.socialQuickAddText}>＋ Hoy</Text></Pressable>
                </View></View>
              </View>;
            })()}
            <View style={styles.socialGrid}>
              {visibleRecipes.slice(1).map((recipe) => <View key={recipe.id} style={styles.socialGridCard}>
                <View style={styles.socialGridMedia}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Abrir receta ${recipe.name}`} onPress={() => { setSelectedRecipe(recipe); setPage(0); }} style={StyleSheet.absoluteFill}>
                    <RecipePhoto uri={recipe.image} title={recipe.name} style={styles.socialGridPhoto} />
                    <View style={styles.socialGridOverlay}><Text style={styles.socialGridOverlayText}>{recipe.mealSlot || recipeCategory(recipe)}</Text></View>
                  </Pressable>
                  {!recipe.mine && <Pressable accessibilityRole="button" accessibilityLabel={isLiked(recipe) ? 'Quitar de guardadas' : 'Guardar receta'} onPress={() => void toggleRecipeLike(recipe)} style={styles.socialGridHeart}><Text style={styles.socialGridHeartText}>{isLiked(recipe) ? '♥' : '♡'}</Text></Pressable>}
                </View>
                <Pressable accessibilityRole="button" onPress={() => { setSelectedRecipe(recipe); setPage(0); }} style={styles.socialGridCopy}><Text numberOfLines={2} style={styles.socialGridTitle}>{recipe.name}</Text><Text numberOfLines={1} style={styles.socialGridAuthor}>{recipe.author}</Text><Text style={styles.socialGridMacros}>{recipe.nutritionAvailable === false ? 'Macros —' : `${Math.round(recipe.calories)} kcal · P ${recipe.protein} g`}</Text></Pressable>
                <View style={styles.socialGridActions}><Pressable accessibilityRole="button" onPress={() => openLogRecipe(recipe)} style={styles.socialGridAdd}><Text style={styles.socialGridAddText}>＋ Hoy</Text></Pressable><Pressable accessibilityRole="button" onPress={() => { setSelectedRecipe(recipe); setPage(0); }} style={styles.socialGridMore}><Text style={styles.socialGridMoreText}>Ver receta ›</Text></Pressable></View>
              </View>)}
            </View>
          </> : null}
          {!loading && visibleRecipes.length === 0 && <View style={styles.emptyFeed}><Text style={styles.emptyFeedTitle}>{feedPage === 1 && !followedAuthors.length ? 'Aún no sigues perfiles' : 'No encontramos recetas'}</Text><Text style={styles.emptyFeedHint}>{feedPage === 1 && !followedAuthors.length ? 'Sigue perfiles desde tu Perfil y sus recetas aparecerán aquí.' : 'Prueba con otro nombre, ingrediente o categoría.'}</Text></View>}
          {!loading && filteredRecipes.length > visibleRecipes.length && <Pressable accessibilityRole="button" onPress={() => setFeedLimit((current) => current + 12)} style={styles.loadMoreButton}><Text style={styles.loadMoreText}>Ver más recetas  ·  {filteredRecipes.length - visibleRecipes.length} disponibles  ↓</Text></Pressable>}
        </Animated.View>
        {!!notice && !showComposer && <Text style={styles.notice}>{notice}</Text>}
        <Text style={styles.footerNote}>Las recetas propias se guardan en este teléfono. Al compartirlas, eliges una app del dispositivo.</Text>
      </NutraRefreshScrollView>

      <Modal visible={Boolean(selectedRecipe) && !showLogRecipe} transparent animationType="fade" onRequestClose={() => setSelectedRecipe(null)}>
        <View style={styles.backdrop}><Pressable style={styles.recipeDismissTopArea} onPress={() => setSelectedRecipe(null)} accessibilityRole="button" accessibilityLabel="Cerrar receta" /><ScrollView style={styles.detailModalScroll} contentContainerStyle={styles.detailModalCard} showsVerticalScrollIndicator={false} nestedScrollEnabled directionalLockEnabled scrollEnabled bounces={false}>
          {selectedRecipe && <>
            <View style={styles.detailHeroWrap}><RecipePhoto uri={selectedRecipe.image} title={selectedRecipe.name} style={styles.detailHero} /><View style={styles.heroShade} /><Pressable accessibilityLabel="Cerrar receta" onPress={() => setSelectedRecipe(null)} style={styles.heroClose}><Text style={styles.closeText}>✕</Text></Pressable><View style={styles.heroText}><Text style={styles.heroAuthor}>{selectedRecipe.mine ? 'TU RECETA' : selectedRecipe.author.toUpperCase()}</Text><Text style={styles.heroTitle}>{selectedRecipe.name}</Text></View></View>
            <View style={styles.servingRow}><Text style={styles.servingCaption}>{selectedRecipe.nutritionAvailable === false ? 'SIN DATOS NUTRICIONALES' : selectedRecipe.nutritionEstimate ? 'ESTIMACIÓN POR RACIÓN' : selectedRecipe.mine ? 'VALORES DE LA RECETA' : 'VALORES POR PORCIÓN'}</Text><View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{selectedRecipe.mine && <Pressable accessibilityRole="button" onPress={() => deleteOwnRecipe(selectedRecipe)} style={styles.deleteButton}><Text style={styles.deleteButtonText}>Eliminar</Text></Pressable>}{!selectedRecipe.private && <Pressable onPress={() => void shareRecipe(selectedRecipe)} style={styles.shareButton}><Text style={styles.shareButtonText}>Compartir ↗</Text></Pressable>}</View></View>
            <Pressable accessibilityRole="button" onPress={() => { setLogRecipeGrams(String(recipePortionGrams(selectedRecipe))); setLogRecipeMeal(selectedRecipe.mealSlot || 'Comida'); setShowLogRecipe(true); }} style={styles.logRecipeButton}><Text style={styles.logRecipeButtonText}>＋  Añadir a lo que comí hoy</Text></Pressable>
            <ScrollView ref={nutritionPagerRef} horizontal pagingEnabled nestedScrollEnabled directionalLockEnabled scrollEnabled bounces={false} decelerationRate="fast" showsHorizontalScrollIndicator={false} style={{ width: pageWidth, alignSelf: 'center', flexGrow: 0, flexShrink: 0 }} onTouchStart={({ nativeEvent }) => { nutritionTouchStart.current = { x: nativeEvent.pageX, y: nativeEvent.pageY, page }; }} onTouchEnd={({ nativeEvent }) => {
              const start = nutritionTouchStart.current;
              nutritionTouchStart.current = null;
              if (!start) return;
              const dx = nativeEvent.pageX - start.x;
              const dy = nativeEvent.pageY - start.y;
              if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
              const nextPage = Math.max(0, Math.min(1, start.page + (dx < 0 ? 1 : -1)));
              if (nextPage !== page) { setPage(nextPage); nutritionPagerRef.current?.scrollTo({ x: pageWidth * nextPage, animated: true }); }
            }} onMomentumScrollEnd={(event) => setPage(Math.max(0, Math.min(1, Math.round(event.nativeEvent.contentOffset.x / pageWidth))))}>
              <View style={[styles.nutritionPage, { width: pageWidth }]}>
                <View style={styles.energyTile}><Text style={styles.energyLabel}>ENERGÍA</Text><Text style={styles.energyNumber}>{selectedRecipe.nutritionAvailable === false ? '—' : selectedRecipe.calories}<Text style={styles.energyUnit}>{selectedRecipe.nutritionAvailable === false ? '' : ' kcal'}</Text></Text></View>
                <View style={styles.detailMacroGrid}><DetailMacro label="Proteína" value={selectedRecipe.nutritionAvailable === false ? '—' : selectedRecipe.protein} unit={selectedRecipe.nutritionAvailable === false ? '' : 'g'} color="#E8FF64" /><DetailMacro label="Carbohidratos" value={selectedRecipe.nutritionAvailable === false ? '—' : selectedRecipe.carbs} unit={selectedRecipe.nutritionAvailable === false ? '' : 'g'} color="#9BC8FF" /><DetailMacro label="Grasas" value={selectedRecipe.nutritionAvailable === false ? '—' : selectedRecipe.fat} unit={selectedRecipe.nutritionAvailable === false ? '' : 'g'} color="#FFB86B" /></View>
                {!!selectedRecipe.nutritionNote && <Text style={styles.recipeSectionCaption}>{selectedRecipe.nutritionNote}</Text>}
                {(selectedRecipe.mine || selectedRecipe.nutritionEstimate) && <Text style={safetyStyles.nutritionDisclaimer}>Valores orientativos. Pueden variar por marca, cantidades reales y preparación; no son consejo médico.</Text>}
              </View>
              <View style={[styles.nutritionPage, { width: pageWidth }]}>
                <Text style={styles.microTitle}>Vitaminas y minerales</Text>
                {selectedRecipe.nutritionEstimate && <Text style={styles.recipeSectionCaption}>Valores estimados con perfiles genéricos; pueden variar según marcas, cantidades y cocción.</Text>}
                {selectedRecipe.micros && Object.keys(selectedRecipe.micros).length ? <View style={styles.microGrid}>{microFields.filter(({ key }) => selectedRecipe.micros?.[key] !== undefined).map(({ key, label, unit }) => <View key={key} style={styles.microTile}><Text style={styles.microLabel}>{label}</Text><Text style={styles.microValue}>{formatAmount(selectedRecipe.micros?.[key] || 0)} <Text style={styles.microUnit}>{unit}</Text></Text></View>)}</View> : <View style={styles.noMicro}><Text style={styles.noMicroIcon}>✳</Text><Text style={styles.noMicroText}>No hay datos suficientes para estimar los micronutrientes.</Text><Text style={styles.noMicroHint}>Comprueba ingredientes y cantidades antes de usar el resultado.</Text></View>}
              </View>
            </ScrollView>
            <View style={styles.pagerFooter}><View style={[styles.pagerDot, page === 0 && styles.pagerDotActive]} /><Text style={styles.pagerHint}>{page === 0 ? 'DESLIZA PARA VER MICROS' : 'DESLIZA PARA VER MACROS'}</Text><View style={[styles.pagerDot, page === 1 && styles.pagerDotActive]} /></View>
            <View style={styles.ingredientsPanel}>
              <View style={styles.recipeSectionHeading}><View style={styles.recipeSectionIcon}><Text style={styles.recipeSectionIconText}>≋</Text></View><View><Text style={styles.recipeSectionTitle}>{selectedRecipe.mine ? 'Ingredientes y pesos' : 'Ingredientes'}</Text><Text style={styles.recipeSectionCaption}>Lo que necesitas para esta receta</Text></View></View>
              <Text style={styles.ingredientText}>{selectedRecipe.ingredients}</Text>
            </View>
            <View style={safetyStyles.allergenPanel}><Text style={safetyStyles.allergenTitle}>Alérgenos · revisión orientativa</Text><Text style={safetyStyles.allergenList}>{detectPotentialRecipeAllergens(selectedRecipe.ingredients).length ? `Posibles: ${detectPotentialRecipeAllergens(selectedRecipe.ingredients).join(' · ')}` : 'No se detectaron alérgenos comunes en el texto.'}</Text><Text style={safetyStyles.allergenDisclaimer}>El análisis de palabras puede pasar por alto alérgenos o contaminación cruzada. Confirma siempre los ingredientes y las etiquetas; Nutra no puede garantizar que una receta sea segura para una alergia.</Text></View>
            {!!selectedRecipe.instructions?.trim() && <View style={styles.preparationPanel}>
              <View style={styles.recipeSectionHeading}><View style={[styles.recipeSectionIcon, styles.preparationIcon]}><Text style={styles.recipeSectionIconText}>✦</Text></View><View><Text style={styles.recipeSectionTitle}>Preparación</Text><Text style={styles.recipeSectionCaption}>Sigue los pasos a tu ritmo</Text></View></View>
              {selectedRecipe.instructions.split(/\n+|[.!?]+/).map((step) => step.trim()).filter(Boolean).map((step, index) => <View key={`${selectedRecipe.id}-step-${index}`} style={styles.preparationStep}><View style={styles.stepNumber}><Text style={styles.stepNumberText}>{String(index + 1).padStart(2, '0')}</Text></View><Text style={styles.stepText}>{step}</Text></View>)}
            </View>}
            {!!selectedRecipe.sourceUrl && <View style={styles.preparationPanel}><Text style={styles.recipeSectionCaption}>Fuente de la receta · {selectedRecipe.contentLicense || 'TheMealDB'}</Text><Pressable onPress={() => void Linking.openURL(selectedRecipe.sourceUrl!)}><Text style={styles.moreButtonText}>Abrir receta original ↗</Text></Pressable>{!!selectedRecipe.imageCreditUrl && <Pressable onPress={() => void Linking.openURL(selectedRecipe.imageCreditUrl!)}><Text style={styles.recipeSectionCaption}>Ver crédito y licencia de la imagen: {selectedRecipe.imageFileName || 'Wikimedia'}</Text></Pressable>}</View>}
            {!selectedRecipe.private && <View style={styles.engagementPanel}>
              <View style={styles.engagementHeader}><View><Text style={styles.recipeSectionTitle}>Comunidad</Text><Text style={styles.recipeSectionCaption}>{displayedLikeCount(selectedRecipe)} me gusta · {selectedRecipe.comments?.length || 0} comentarios</Text></View>{!selectedRecipe.mine ? <Pressable accessibilityRole="button" disabled={likingRecipeIds.includes(selectedRecipe.id)} accessibilityState={{ selected: isLiked(selectedRecipe), disabled: likingRecipeIds.includes(selectedRecipe.id) }} onPress={() => void toggleRecipeLike(selectedRecipe)} style={[styles.likeButton, isLiked(selectedRecipe) && styles.likeButtonActive]}><Text style={[styles.likeButtonText, isLiked(selectedRecipe) && styles.likeButtonTextActive]}>{isLiked(selectedRecipe) ? '♥ Me gusta' : '♡ Me gusta'}</Text></Pressable> : <Text style={styles.recipeSectionCaption}>No puedes dar “me gusta” a tu propia receta.</Text>}</View>
              {selectedRecipe.mine && <View style={styles.commentSetting}><View style={styles.commentSettingCopy}><Text style={styles.commentSettingTitle}>Permitir comentarios</Text><Text style={styles.recipeSectionCaption}>Puedes desactivarlos cuando quieras.</Text></View><Switch value={selectedRecipe.commentsEnabled !== false} onValueChange={(enabled) => void setRecipeCommentsEnabled(selectedRecipe, enabled)} trackColor={{ false: '#3A3B36', true: '#87933C' }} thumbColor={selectedRecipe.commentsEnabled !== false ? '#E8FF64' : '#B8BAB2'} /></View>}
              {(selectedRecipe.comments || []).map((comment) => <View key={comment.id} style={styles.commentItem}><View style={styles.commentAvatar}><Text style={styles.commentAvatarText}>{comment.author.trim().charAt(0).toUpperCase()}</Text></View><View style={styles.commentCopy}><Text style={styles.commentAuthor}>{comment.author}</Text><Text style={styles.commentBody}>{comment.text}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Reportar comentario" onPress={() => void saveRecipeReport(selectedRecipe, comment.id)} style={safetyStyles.commentReportButton}><Text style={safetyStyles.commentReportText}>⚑</Text></Pressable></View>)}
              {(selectedRecipe.mine || isSharedRecipeId(selectedRecipe.id)) && (selectedRecipe.commentsEnabled !== false ? <View style={styles.commentComposer}><TextInput value={commentDraft} onChangeText={(value) => { setCommentDraft(value); setNotice(''); }} placeholder="Escribe un comentario respetuoso…" placeholderTextColor="#777A70" style={styles.commentInput} maxLength={500} multiline /><Pressable accessibilityRole="button" accessibilityLabel="Publicar comentario" onPress={() => addRecipeComment(selectedRecipe)} style={styles.commentSend}><Text style={styles.commentSendText}>↑</Text></Pressable></View> : <Text style={styles.commentsClosed}>Los comentarios están desactivados para esta receta.</Text>)}
              {!!notice && !showComposer && <Text style={styles.notice}>{notice}</Text>}
            </View>}
          </>}
        </ScrollView><Pressable style={styles.recipeDismissBottomArea} onPress={() => setSelectedRecipe(null)} accessibilityRole="button" accessibilityLabel="Cerrar receta" /></View>
      </Modal>

      <Modal visible={showMealSlotPicker} transparent animationType="fade" onRequestClose={() => setShowMealSlotPicker(false)}>
        <View style={styles.mealSlotPickerBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowMealSlotPicker(false)} accessibilityRole="button" accessibilityLabel="Cerrar selector de comidas" />
          <View style={styles.mealSlotPickerPanel}>
            <View style={styles.mealSlotPickerHeader}><View><Text style={styles.mealSlotPickerEyebrow}>FILTRAR EL FEED</Text><Text style={styles.mealSlotPickerTitle}>Selecciona una comida</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={() => setShowMealSlotPicker(false)} style={styles.mealSlotPickerClose}><Text style={styles.mealSlotPickerCloseText}>×</Text></Pressable></View>
            {[null, ...mealSlots].map((slot) => <Pressable key={slot || 'all'} accessibilityRole="button" accessibilityState={{ selected: activeMealSlot === slot }} onPress={() => { setActiveMealSlot(slot); setFeedLimit(12); setShowMealSlotPicker(false); }} style={[styles.mealSlotOption, activeMealSlot === slot && styles.mealSlotOptionActive]}><Text style={[styles.mealSlotOptionText, activeMealSlot === slot && styles.mealSlotOptionTextActive]}>{slot || 'Todas las comidas'}</Text><Text style={styles.mealSlotOptionMark}>{activeMealSlot === slot ? '✓' : ''}</Text></Pressable>)}
          </View>
        </View>
      </Modal>
      <Modal visible={showLogRecipe} transparent={false} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setShowLogRecipe(false)}>
        <View style={{ flex: 1, minHeight: 0, backgroundColor: '#10110F' }}>
          <View style={{ minHeight: 58, paddingHorizontal: 20, paddingTop: Platform.OS === 'web' ? 12 : 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#30312C' }}>
            <Text style={styles.eyebrow}>REGISTRO DE HOY</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={() => setShowLogRecipe(false)} hitSlop={12} style={{ padding: 8 }}><Text style={{ color: '#E8FF64', fontSize: 13, fontWeight: '800' }}>Cerrar ×</Text></Pressable>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 26, paddingBottom: 40, gap: 14 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>Añadir receta</Text>
            <Text style={styles.recipeSectionCaption}>{selectedRecipe?.name || 'Receta'} · indica la cantidad que comiste.</Text>
            <Text style={styles.inputLabel}>PESO (G)</Text>
            <TextInput value={logRecipeGrams} onChangeText={setLogRecipeGrams} keyboardType="decimal-pad" placeholder="300" placeholderTextColor="#777A70" style={styles.input} />
            <Text style={styles.inputLabel}>COMIDA</Text>
            <View style={styles.mealChoiceRow}>{mealSlots.map((slot) => <Pressable key={slot} onPress={() => setLogRecipeMeal(slot)} style={[styles.mealChoice, logRecipeMeal === slot && styles.mealChoiceActive]}><Text style={[styles.mealChoiceText, logRecipeMeal === slot && styles.mealChoiceTextActive]}>{slot}</Text></Pressable>)}</View>
            <Pressable onPress={() => void addRecipeToToday()} style={styles.publishButton}><Text style={styles.publishText}>Añadir a Hoy</Text></Pressable>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={showComposer} transparent animationType="fade" onRequestClose={() => setShowComposer(false)}>
        <View style={styles.backdrop}><Pressable style={[StyleSheet.absoluteFill, { zIndex: 0 }]} onPress={() => setShowComposer(false)} accessibilityRole="button" accessibilityLabel="Cerrar ventana" /><SwipeDismissScrollView onSwipeDismiss={() => setShowComposer(false)} style={styles.modalScroll} contentContainerStyle={styles.modalCard} keyboardShouldPersistTaps="always">
          <View style={styles.modalHeading}><View><Text style={styles.eyebrow}>COMUNIDAD NUTRA</Text><Text style={styles.modalTitle}>Tu receta</Text></View><Pressable onPress={() => setShowComposer(false)} style={styles.closeButton}><Text style={styles.closeText}>✕</Text></Pressable></View>
          <Pressable accessibilityRole="button" onPress={() => void choosePhoto()} style={styles.photoPicker}>{draft.image ? <Image source={{ uri: draft.image }} style={styles.draftPhoto} /> : <View style={styles.photoPlaceholder}><Text style={styles.photoIcon}>▧</Text><Text style={styles.photoPrompt}>Añadir foto de la receta</Text></View>}</Pressable>
          {!!draft.image && <Pressable accessibilityRole="button" onPress={() => { setDraft((previous) => ({ ...previous, image: undefined })); setNotice(''); }} style={styles.removePhotoButton}><Text style={styles.removePhotoText}>Quitar foto</Text></Pressable>}
          <Text style={styles.visibilityHint}>Al publicar una receta pública con foto, Nutra enviará esa imagen al servidor de Nutra y a Gemini solo para revisar que sea segura. Las fotos privadas y las imágenes de perfil no se envían.</Text>
          <Text style={styles.inputLabel}>NOMBRE DE LA RECETA</Text><TextInput value={draft.name} onChangeText={(name) => setDraft((prev) => ({ ...prev, name }))} placeholder="Ej. Ensalada fresca" placeholderTextColor="#777A70" style={styles.input} />
          <Text style={styles.inputLabel}>¿PARA QUÉ MOMENTO?</Text><ScrollView horizontal scrollEnabled alwaysBounceHorizontal directionalLockEnabled nestedScrollEnabled keyboardShouldPersistTaps="handled" decelerationRate="fast" showsHorizontalScrollIndicator={Platform.OS === "web"} style={[{ width: '100%', maxWidth: '100%', minWidth: 0, flexGrow: 0, flexShrink: 1, alignSelf: 'stretch' }, Platform.OS === "web" ? ({ overflowX: "auto", overflowY: "hidden", touchAction: "pan-x", overscrollBehaviorX: "contain", WebkitOverflowScrolling: "touch" } as any) : null]} contentContainerStyle={[styles.slotFilters, Platform.OS === "web" ? ({ width: "max-content", minWidth: "max-content" } as any) : null]}>{mealSlots.map((slot) => <Pressable key={slot} accessibilityRole="button" onPress={() => setDraft((prev) => ({ ...prev, mealSlot: slot }))} style={[styles.slotFilter, draft.mealSlot === slot && styles.slotFilterActive]}><Text style={[styles.slotFilterText, draft.mealSlot === slot && styles.slotFilterTextActive]}>{slot}</Text></Pressable>)}</ScrollView>
          <Text style={styles.inputLabel}>VISIBILIDAD</Text><View style={styles.visibilityOptions}><Pressable accessibilityRole="button" onPress={() => setDraft((prev) => ({ ...prev, private: false }))} style={[styles.visibilityOption, !draft.private && styles.visibilityOptionActive]}><Text style={[styles.visibilityOptionText, !draft.private && styles.visibilityOptionTextActive]}>◉  Pública</Text></Pressable><Pressable accessibilityRole="button" onPress={() => setDraft((prev) => ({ ...prev, private: true }))} style={[styles.visibilityOption, draft.private && styles.visibilityOptionActive]}><Text style={[styles.visibilityOptionText, draft.private && styles.visibilityOptionTextActive]}>⌑  Solo para ti</Text></Pressable></View>
          <Text style={styles.visibilityHint}>{draft.private ? 'Solo aparecerá en tu perfil y al registrar comidas desde Hoy.' : 'Aparecerá en el feed público y en tu perfil.'}</Text>
          {!draft.private && <View style={styles.commentSetting}><View style={styles.commentSettingCopy}><Text style={styles.commentSettingTitle}>Permitir comentarios</Text><Text style={styles.recipeSectionCaption}>Puedes desactivarlos también después de publicar.</Text></View><Switch value={draft.commentsEnabled} onValueChange={(commentsEnabled) => setDraft((prev) => ({ ...prev, commentsEnabled }))} trackColor={{ false: '#3A3B36', true: '#87933C' }} thumbColor={draft.commentsEnabled ? '#E8FF64' : '#B8BAB2'} /></View>}
          <Text style={styles.inputLabel}>INGREDIENTES Y PESOS</Text><TextInput value={draft.ingredients} onChangeText={(ingredients) => { setDraft((prev) => ({ ...prev, ingredients })); setNotice(''); }} placeholder="Ej. 200 g de arroz, 150 g de pollo, 80 g de pimiento y 10 g de aceite" placeholderTextColor="#777A70" style={[styles.input, styles.multiline]} multiline />
          <Text style={styles.inputLabel}>PREPARACIÓN PASO A PASO · OPCIONAL</Text><TextInput value={draft.instructions} onChangeText={(instructions) => { setDraft((prev) => ({ ...prev, instructions })); setNotice(''); }} placeholder={'1. Prepara los ingredientes.\n2. Cocina y mezcla.\n3. Sirve.'} placeholderTextColor="#777A70" style={[styles.input, styles.multiline, styles.instructionsInput]} multiline maxLength={4000} />
          {!!detectPotentialRecipeAllergens(draft.ingredients).length && <Text style={safetyStyles.draftAllergenNote}>Posibles alérgenos: {detectPotentialRecipeAllergens(draft.ingredients).join(' · ')}. Revisa siempre etiquetas y contaminación cruzada.</Text>}
          <View style={styles.analysisPreview}>
            <Text style={styles.inputLabel}>ANÁLISIS AUTOMÁTICO · VALORES ESTIMADOS</Text>
            {ingredientAnalysis.ingredients.length ? <>
              <Text style={styles.analysisFound}>Detectados: {ingredientAnalysis.ingredients.map(({ name, grams, estimated }) => `${name} ${estimated ? '≈ ' : ''}${formatAmount(grams)} g`).join(' · ')}</Text>
              {ingredientAnalysis.ingredients.some(({ estimated }) => estimated) && <Text style={styles.analysisHelp}>Los pesos marcados con ≈ son estimaciones por unidad: por ejemplo, un huevo o un calabacín medianos. Para más precisión, indica los gramos.</Text>}
              <View style={styles.recipeMacroPreview}><MacroChip label="KCAL" value={`${ingredientAnalysis.calories}`} /><MacroChip label="PROTEÍNA" value={`${formatAmount(ingredientAnalysis.protein)} g`} /><MacroChip label="CARBOS" value={`${formatAmount(ingredientAnalysis.carbs)} g`} /><MacroChip label="GRASAS" value={`${formatAmount(ingredientAnalysis.fat)} g`} /></View>
              <Text style={styles.previewMicros}>{microFields.filter(({ key }) => ingredientAnalysis.micros[key] !== undefined).map(({ key, label, unit }) => `${label} ${formatAmount(ingredientAnalysis.micros[key] || 0)} ${unit}`).join('  ·  ') || 'Sin datos de micronutrientes para estos ingredientes.'}</Text>
            </> : <Text style={styles.analysisHelp}>Describe cada ingrediente con peso, por ejemplo: 100 g de arroz, 50 g de pollo.</Text>}
            {!!ingredientAnalysis.unrecognized.length && <Text style={styles.analysisWarning}>No reconocidos: {ingredientAnalysis.unrecognized.join(', ')}</Text>}
            {!!ingredientAnalysis.missingWeights.length && <Text style={styles.analysisWarning}>Falta indicar el peso: {ingredientAnalysis.missingWeights.join(', ')}</Text>}
          </View>
          {!!notice && <Text style={styles.notice}>{notice}</Text>}
          <Pressable accessibilityRole="button" disabled={publishing} onPress={() => void publishRecipe()} style={[styles.publishButton, publishing && { opacity: 0.7 }]}>{publishing ? <ActivityIndicator color="#202119" /> : <Text style={styles.publishText}>Guardar receta  →</Text>}</Pressable>
        </SwipeDismissScrollView>{showKeyboardDismiss && <Animated.View style={styles.keyboardDismissMotion} pointerEvents="box-none"><Animated.View style={{ transform: [{ translateY: keyboardDismissOffset }] }}><Pressable accessibilityRole="button" accessibilityLabel="Ocultar teclado" onPress={() => Keyboard.dismiss()} style={styles.keyboardDismissButton}><Text style={styles.keyboardDismissIcon}>⌄</Text><Text style={styles.keyboardDismissText}>Ocultar teclado</Text></Pressable></Animated.View></Animated.View>}</View>
      </Modal>
    </SafeAreaView>
  );
}

function formatAmount(value: number) { return Number(value || 0).toLocaleString('es-ES', { maximumFractionDigits: 1 }); }
function MacroChip({ label, value }: { label: string; value: string }) { return <View style={styles.macroChip}><Text style={styles.macroValue}>{value}</Text><Text style={styles.macroLabel}>{label}</Text></View>; }
function DetailMacro({ label, value, unit, color }: { label: string; value: number | string; unit: string; color: string }) { return <View style={styles.detailMacroTile}><View style={[styles.detailMacroDot, { backgroundColor: color }]} /><Text style={styles.detailMacroValue}>{typeof value === 'number' ? formatAmount(value) : value}{unit ? ` ${unit}` : ''}</Text><Text style={styles.detailMacroLabel}>{label}</Text></View>; }

const styles = StyleSheet.create({
  mealSlotDropdown: { minHeight: 55, marginBottom: 13, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 15, borderWidth: 1, borderColor: '#34362E', backgroundColor: '#1A1B19', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, mealSlotDropdownCopy: { flex: 1, gap: 3 }, mealSlotDropdownLabel: { color: '#8E9184', fontSize: 7, fontWeight: '900', letterSpacing: 1.1 }, mealSlotDropdownValue: { color: '#E8FF64', fontSize: 12, fontWeight: '800' }, mealSlotDropdownChevron: { color: '#E8FF64', fontSize: 23, paddingHorizontal: 4, lineHeight: 26 },
  mealSlotPickerBackdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 22, backgroundColor: 'rgba(0,0,0,0.78)' }, mealSlotPickerPanel: { width: '100%', maxWidth: 390, alignSelf: 'center', padding: 16, borderRadius: 20, borderWidth: 1, borderColor: '#393B32', backgroundColor: '#1A1B19' }, mealSlotPickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }, mealSlotPickerEyebrow: { color: '#A2A594', fontSize: 8, fontWeight: '900', letterSpacing: 1.1 }, mealSlotPickerTitle: { color: '#F3F4EE', fontSize: 16, fontWeight: '800', marginTop: 4 }, mealSlotPickerClose: { width: 31, height: 31, borderRadius: 11, backgroundColor: '#292B22', alignItems: 'center', justifyContent: 'center' }, mealSlotPickerCloseText: { color: '#E8FF64', fontSize: 22, lineHeight: 25 }, mealSlotOption: { minHeight: 43, borderTopWidth: 1, borderTopColor: '#30312C', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 }, mealSlotOptionActive: { backgroundColor: '#292B22', borderRadius: 10, borderTopColor: 'transparent', paddingHorizontal: 12 }, mealSlotOptionText: { color: '#C6C7C0', fontSize: 11, fontWeight: '700' }, mealSlotOptionTextActive: { color: '#E8FF64' }, mealSlotOptionMark: { color: '#E8FF64', fontSize: 15, fontWeight: '900' },
  socialCreateButton: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8FF64' }, socialCreateGlyph: { color: '#202119', fontSize: 27, lineHeight: 30, fontWeight: '500' },
  socialFeaturedCard: { marginBottom: 13, borderRadius: 17, overflow: 'hidden', backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C' }, socialFeaturedMedia: { height: 226, backgroundColor: '#292B22' }, socialFeaturedPhoto: { width: '100%', height: '100%' }, socialFeaturedShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.28)' }, socialFeaturedBadge: { position: 'absolute', top: 12, left: 12, borderRadius: 9, backgroundColor: '#E8FF64', paddingHorizontal: 9, paddingVertical: 6 }, socialFeaturedBadgeText: { color: '#202119', fontSize: 7, fontWeight: '900' }, socialFeaturedCopy: { position: 'absolute', left: 14, right: 14, bottom: 13 }, socialFeaturedTitle: { color: '#FFFFFF', fontSize: 20, lineHeight: 24, fontWeight: '800' }, socialFeaturedAuthor: { color: '#E8FF64', fontSize: 8, fontWeight: '800', marginTop: 5 }, socialFeaturedFooter: { minHeight: 43, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 11, gap: 8 }, socialFeaturedMacros: { flex: 1, color: '#C6C7C0', fontSize: 8 }, socialFeaturedActions: { flexDirection: 'row', alignItems: 'center', gap: 7 }, socialTinyAction: { paddingHorizontal: 9, paddingVertical: 7, borderRadius: 10, backgroundColor: '#292B22' }, socialTinyActionText: { color: '#E8FF64', fontSize: 8, fontWeight: '800' }, socialQuickAdd: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: '#E8FF64' }, socialQuickAddText: { color: '#202119', fontSize: 8, fontWeight: '900' },
  socialGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 11 }, socialGridCard: { width: '48.5%', overflow: 'hidden', borderRadius: 15, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C', marginBottom: 2 }, socialGridMedia: { height: 126, backgroundColor: '#292B22' }, socialGridPhoto: { width: '100%', height: '100%' }, socialGridOverlay: { position: 'absolute', left: 8, bottom: 8, borderRadius: 8, backgroundColor: 'rgba(16,17,15,0.82)', paddingHorizontal: 7, paddingVertical: 5 }, socialGridOverlayText: { color: '#E8FF64', fontSize: 6, fontWeight: '900' }, socialGridHeart: { position: 'absolute', top: 7, right: 7, width: 27, height: 27, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(16,17,15,0.82)' }, socialGridHeartText: { color: '#E8FF64', fontSize: 15 }, socialGridCopy: { paddingHorizontal: 9, paddingTop: 9, gap: 4 }, socialGridTitle: { minHeight: 30, color: '#F3F4EE', fontSize: 9, lineHeight: 13, fontWeight: '800' }, socialGridAuthor: { color: '#A7A99F', fontSize: 7 }, socialGridMacros: { color: '#D5D7CB', fontSize: 7, marginTop: 2 }, socialGridActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingTop: 9, paddingBottom: 9 }, socialGridAdd: { borderRadius: 8, backgroundColor: '#E8FF64', paddingHorizontal: 9, paddingVertical: 6 }, socialGridAddText: { color: '#202119', fontSize: 7, fontWeight: '900' }, socialGridMore: { paddingHorizontal: 3, paddingVertical: 5 }, socialGridMoreText: { color: '#E8FF64', fontSize: 7, fontWeight: '800' },
  logRecipeButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: 11, marginBottom: 13, borderRadius: 12, backgroundColor: '#E8FF64' }, logRecipeButtonText: { color: '#202119', fontSize: 9, fontWeight: '800' }, quickLogButton: { alignItems: 'center', justifyContent: 'center', minHeight: 30, paddingHorizontal: 9, borderRadius: 10, backgroundColor: '#E8FF64' }, quickLogButtonText: { color: '#202119', fontSize: 8, fontWeight: '800' }, logRecipeSheet: { zIndex: 2, width: '100%', maxWidth: 430, alignSelf: 'center', padding: 18, borderRadius: 20, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#353630' }, mealChoiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 5 }, mealChoice: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: '#222320', borderWidth: 1, borderColor: '#353630' }, mealChoiceActive: { backgroundColor: '#292B22', borderColor: '#87933C' }, mealChoiceText: { color: '#C6C7C0', fontSize: 10, fontWeight: '700' }, mealChoiceTextActive: { color: '#E8FF64' },
  safeArea: { flex: 1, backgroundColor: '#10110F' }, content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 20, paddingBottom: Platform.OS === 'web' ? 148 : 42 }, eyebrow: { color: '#9B9D94', fontSize: 9, letterSpacing: 1.7, fontWeight: '800' }, headingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8, marginBottom: 19 }, headingCopy: { flex: 1 }, title: { color: '#F3F4EE', fontSize: 30, fontWeight: '800', letterSpacing: -0.8 }, subtitle: { color: '#9B9D94', fontSize: 11, lineHeight: 16, marginTop: 5 }, communityMark: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22', borderWidth: 1, borderColor: '#41452C' }, communityMarkText: { color: '#E8FF64', fontSize: 22 },
  friendsPreviewCard: { backgroundColor: 'transparent', borderRadius: 0, paddingHorizontal: 0, paddingTop: 2, paddingBottom: 12, marginTop: 0, marginBottom: 7 }, friendsPreviewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }, friendsPreviewTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 }, friendsPreviewIcon: { color: '#E8FF64', fontSize: 19 }, friendsPreviewTitle: { color: '#F3F4EE', fontSize: 15, fontWeight: '800' }, friendsSeeAll: { paddingVertical: 5, paddingHorizontal: 3 }, friendsSeeAllText: { color: '#E8FF64', fontSize: 10, fontWeight: '800' }, friendsPreviewList: { gap: 13, paddingHorizontal: 1, paddingBottom: 2 }, friendPreviewItem: { width: 62, alignItems: 'center', gap: 5 }, friendAvatarRing: { width: 58, height: 58, borderRadius: 29, borderWidth: 2, borderColor: '#A7D94C', backgroundColor: '#25271F', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, friendPreviewAvatar: { width: 54, height: 54, borderRadius: 27 }, friendPreviewInitial: { color: '#E8FF64', fontSize: 21, fontWeight: '800' }, friendAddAvatar: { width: 58, height: 58, borderRadius: 29, borderWidth: 1, borderColor: '#41452C', backgroundColor: '#25271F', alignItems: 'center', justifyContent: 'center' }, friendAddGlyph: { color: '#E8FF64', fontSize: 25 }, friendPreviewName: { color: '#F3F4EE', fontSize: 9, fontWeight: '700', maxWidth: 62 }, friendsPreviewCaption: { color: '#92948A', fontSize: 9, textAlign: 'center', marginTop: 9 }, friendsEmpty: { backgroundColor: '#202119', borderRadius: 13, padding: 13, gap: 7 }, friendsEmptyText: { color: '#A5A79E', fontSize: 10, lineHeight: 15 }, communityFeedHeading: { marginTop: 2, marginBottom: 10 }, communityFeedTitle: { color: '#F3F4EE', fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  introCard: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 14, borderRadius: 19, backgroundColor: '#202119', borderWidth: 1, borderColor: '#41452C', marginBottom: 18 }, introIcon: { width: 39, height: 39, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' }, introIconText: { color: '#E8FF64', fontSize: 20, fontWeight: '800' }, introCopy: { flex: 1 }, introTitle: { color: '#F3F4EE', fontSize: 11, fontWeight: '700' }, introText: { color: '#9B9D94', fontSize: 9, lineHeight: 14, marginTop: 4 }, addButton: { width: 34, height: 34, borderRadius: 12, backgroundColor: '#E8FF64', alignItems: 'center', justifyContent: 'center' }, addButtonVertical: { position: 'absolute', width: 2, height: 15, borderRadius: 2, backgroundColor: '#202119' }, addButtonHorizontal: { width: 15, height: 2, borderRadius: 2, backgroundColor: '#202119' }, feedTabs: { flexDirection: 'row', backgroundColor: '#1A1B19', borderRadius: 15, padding: 4, marginBottom: 11 }, feedTab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 11 }, feedTabActive: { backgroundColor: '#E8FF64' }, feedTabText: { color: '#A7A99F', fontSize: 10, fontWeight: '700' }, feedTabTextActive: { color: '#202119' }, searchBox: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C', marginBottom: 19 }, searchIcon: { color: '#E8FF64', fontSize: 19 }, searchInput: { flex: 1, color: '#F3F4EE', paddingVertical: 8, fontSize: 10 }, clearSearch: { width: 18, textAlign: 'center', color: '#A7A99F', fontSize: 17 }, sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }, sectionTitle: { color: '#F3F4EE', fontSize: 17, fontWeight: '800', letterSpacing: -0.3 }, sectionCaption: { color: '#92948A', fontSize: 9, marginTop: 4 }, feedBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#222320', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 7 }, feedDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#E8FF64' }, feedBadgeText: { color: '#C6C7C0', fontSize: 7, fontWeight: '800', letterSpacing: 0.7 },
  dayPlanCard: { backgroundColor: '#1A1B19', borderRadius: 21, borderWidth: 1, borderColor: '#34362D', padding: 15, marginBottom: 18 }, planHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, planEyebrow: { color: '#E8FF64', fontSize: 8, letterSpacing: 1.2, fontWeight: '800' }, planTitle: { color: '#F3F4EE', fontSize: 16, fontWeight: '800', marginTop: 5 }, planIcon: { color: '#E8FF64', fontSize: 21 }, planSummary: { color: '#B7B9AF', fontSize: 9, lineHeight: 15, marginTop: 9, marginBottom: 5 }, planMeal: { paddingTop: 12, paddingBottom: 11, borderTopWidth: 1, borderTopColor: '#30312C' }, planMealTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, planMealLabel: { color: '#A8AA9F', fontSize: 8, fontWeight: '800', letterSpacing: 1 }, planChange: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: '#292B22' }, planChangeText: { color: '#E8FF64', fontSize: 8, fontWeight: '700' }, planRecipeName: { color: '#F3F4EE', fontSize: 11, lineHeight: 16, fontWeight: '700', marginTop: 6 }, planRecipeMacros: { color: '#D5D7CB', fontSize: 8, marginTop: 5 }, planRecommendation: { color: '#92948A', fontSize: 8, lineHeight: 13, marginTop: 6 }, planDisclaimer: { color: '#777A70', fontSize: 7, lineHeight: 11, marginTop: 2 }, feedSlotFilters: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingBottom: 12 }, feedSlotFilter: { minHeight: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: '#30312C', backgroundColor: '#1A1B19', paddingHorizontal: 12, paddingVertical: 7 }, feedSlotFilterText: { color: '#A7A99F', fontSize: 10, lineHeight: 14, fontWeight: '700', textAlign: 'center' }, slotFilters: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', minWidth: 520, gap: 7, paddingBottom: 12 }, slotFilter: { borderRadius: 14, borderWidth: 1, borderColor: '#30312C', backgroundColor: '#1A1B19', paddingHorizontal: 12, paddingVertical: 8 }, slotFilterActive: { backgroundColor: '#292B22', borderColor: '#78813E' }, slotFilterText: { color: '#A7A99F', fontSize: 8, fontWeight: '700' }, slotFilterTextActive: { color: '#E8FF64' },
  recipeCard: { backgroundColor: '#1A1B19', borderRadius: 20, borderWidth: 1, borderColor: '#30312C', padding: 14, marginBottom: 11 }, recipeTop: { flexDirection: 'row', alignItems: 'center', gap: 10 }, recipeThumb: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#292B22' }, recipeImageFallback: { alignItems: 'center', justifyContent: 'center', padding: 5, backgroundColor: '#292B22', borderWidth: 1, borderColor: '#41452C' }, recipeImageFallbackMark: { color: '#E8FF64', fontSize: 15, lineHeight: 17 }, recipeImageFallbackTitle: { maxWidth: '100%', color: '#C6C7C0', fontSize: 5, textAlign: 'center', marginTop: 2 }, recipeHeading: { flex: 1 }, recipeNameRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 5 }, recipeName: { color: '#F3F4EE', flex: 1, fontSize: 12, fontWeight: '700' }, categoryBadge: { borderRadius: 9, backgroundColor: '#292B22', borderWidth: 1, borderColor: '#41452C', paddingHorizontal: 7, paddingVertical: 4 }, categoryText: { color: '#E8FF64', fontSize: 7, fontWeight: '800' }, recipeAuthor: { color: '#E8FF64', fontSize: 7, fontWeight: '800', letterSpacing: 1, marginTop: 5 }, recipeMacroRow: { flexDirection: 'row', gap: 5, marginTop: 12 }, noMacroData: { color: '#92948A', fontSize: 8, marginTop: 12 }, macroChip: { flex: 1, minWidth: 0, backgroundColor: '#222320', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 6 }, macroValue: { color: '#E6E8DC', fontSize: 9, fontWeight: '700' }, macroLabel: { color: '#85877F', fontSize: 6, letterSpacing: 0.35, marginTop: 3 }, recipeActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 11, paddingTop: 9, borderTopWidth: 1, borderTopColor: '#30312C' }, moreButton: { paddingVertical: 6, paddingRight: 12 }, moreButtonText: { color: '#E8FF64', fontSize: 9, fontWeight: '700' }, shareButton: { backgroundColor: '#292B22', borderWidth: 1, borderColor: '#41452C', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }, shareButtonText: { color: '#E8FF64', fontSize: 8, fontWeight: '700' }, deleteButton: { backgroundColor: '#2A1D1B', borderWidth: 1, borderColor: '#70463C', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 }, deleteButtonText: { color: '#F0A18B', fontSize: 8, fontWeight: '700' }, loadMoreButton: { alignItems: 'center', backgroundColor: '#202119', borderWidth: 1, borderColor: '#41452C', borderRadius: 15, paddingVertical: 13, marginTop: 3, marginBottom: 10 }, loadMoreText: { color: '#E8FF64', fontSize: 9, fontWeight: '700' }, emptyFeed: { alignItems: 'center', backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C', borderRadius: 18, padding: 20 }, emptyFeedTitle: { color: '#F3F4EE', fontSize: 11, fontWeight: '700' }, emptyFeedHint: { color: '#92948A', fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 6 }, footerNote: { color: '#777A70', fontSize: 8, lineHeight: 13, textAlign: 'center', marginTop: 9 }, notice: { color: '#E8FF64', fontSize: 9, lineHeight: 14, marginVertical: 8 },
  recipeDismissTopArea: { position: 'absolute', top: 0, left: 0, right: 0, height: '50%', zIndex: 0, elevation: 0 }, recipeDismissBottomArea: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '21%', zIndex: 0, elevation: 0 },
  backdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 25, backgroundColor: 'rgba(0,0,0,0.86)' }, detailModalScroll: { zIndex: 1, elevation: 2, width: '100%', maxWidth: 520, height: '90%', maxHeight: '90%', alignSelf: 'center', flexGrow: 0, flexShrink: 1, backgroundColor: '#1A1B19', borderRadius: 26, borderWidth: 1, borderColor: '#353630', overflow: 'hidden' }, detailModalCard: { padding: 14, paddingBottom: 20 }, detailHeroWrap: { height: 194, borderRadius: 19, overflow: 'hidden', backgroundColor: '#292B22' }, detailHero: { width: '100%', height: '100%' }, heroShade: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.34)' }, heroClose: { position: 'absolute', right: 10, top: 10, width: 32, height: 32, borderRadius: 12, backgroundColor: 'rgba(16,17,15,0.82)', alignItems: 'center', justifyContent: 'center' }, closeText: { color: '#F3F4EE', fontSize: 12 }, heroText: { position: 'absolute', left: 14, right: 14, bottom: 14 }, heroAuthor: { color: '#E8FF64', fontSize: 7, fontWeight: '800', letterSpacing: 1.3 }, heroTitle: { color: '#FFFFFF', fontSize: 21, lineHeight: 26, fontWeight: '800', marginTop: 4 }, servingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 13, marginBottom: 9 }, servingCaption: { color: '#9B9D94', fontSize: 7, letterSpacing: 1.1, fontWeight: '800' }, nutritionPage: { minHeight: 153, justifyContent: 'center', paddingHorizontal: 2 }, energyTile: { backgroundColor: '#292B22', borderRadius: 15, borderWidth: 1, borderColor: '#41452C', padding: 12, marginBottom: 8 }, energyLabel: { color: '#9B9D94', fontSize: 7, letterSpacing: 1.1, fontWeight: '800' }, energyNumber: { color: '#E8FF64', fontSize: 21, fontWeight: '800', marginTop: 4 }, energyUnit: { color: '#C7CE9E', fontSize: 10 }, detailMacroGrid: { flexDirection: 'row', gap: 7 }, detailMacroTile: { flex: 1, minHeight: 66, justifyContent: 'center', backgroundColor: '#222320', borderRadius: 13, padding: 10, borderWidth: 1, borderColor: '#30312C' }, detailMacroDot: { width: 6, height: 6, borderRadius: 4, marginBottom: 6 }, detailMacroValue: { color: '#F3F4EE', fontSize: 11, fontWeight: '700' }, detailMacroLabel: { color: '#92948A', fontSize: 7, marginTop: 4 }, microTitle: { color: '#F3F4EE', fontSize: 13, fontWeight: '700', marginBottom: 8 }, microGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, microTile: { width: '48%', backgroundColor: '#222320', borderRadius: 11, paddingHorizontal: 9, paddingVertical: 8 }, microLabel: { color: '#92948A', fontSize: 7 }, microValue: { color: '#E8FF64', fontSize: 10, fontWeight: '700', marginTop: 4 }, microUnit: { color: '#A5A79D', fontSize: 8, fontWeight: '500' }, noMicro: { flex: 1, minHeight: 107, alignItems: 'center', justifyContent: 'center', backgroundColor: '#222320', borderRadius: 15, padding: 14 }, noMicroIcon: { color: '#E8FF64', fontSize: 19 }, noMicroText: { color: '#D3D5CC', fontSize: 9, textAlign: 'center', marginTop: 5 }, noMicroHint: { color: '#85877F', fontSize: 7, textAlign: 'center', marginTop: 4 }, pagerFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4, marginBottom: 14 }, pagerDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#494B43' }, pagerDotActive: { width: 17, backgroundColor: '#E8FF64' }, pagerHint: { color: '#85877F', fontSize: 7, letterSpacing: 1, fontWeight: '800' }, prepHeading: { color: '#F3F4EE', fontSize: 15, fontWeight: '800', marginBottom: 11 }, ingredientLabel: { color: '#E8FF64', fontSize: 7, letterSpacing: 1.1, fontWeight: '800', marginBottom: 5 }, ingredientText: { color: '#D4D6CD', fontSize: 9, lineHeight: 15 }, prepDivider: { height: 1, backgroundColor: '#30312C', marginVertical: 11 }, prepText: { color: '#D4D6CD', fontSize: 10, lineHeight: 16 },
  ingredientsPanel: { backgroundColor: '#222320', borderRadius: 17, borderWidth: 1, borderColor: '#353630', padding: 13, marginTop: 4 }, preparationPanel: { backgroundColor: '#1D1F1B', borderRadius: 17, borderWidth: 1, borderColor: '#353630', padding: 13, marginTop: 12 }, recipeSectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 11 }, recipeSectionIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' }, preparationIcon: { backgroundColor: '#30351A' }, recipeSectionIconText: { color: '#E8FF64', fontSize: 16, fontWeight: '800' }, recipeSectionTitle: { color: '#F3F4EE', fontSize: 12, fontWeight: '800' }, recipeSectionCaption: { color: '#85877F', fontSize: 8, marginTop: 3 }, preparationStep: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#30312C' }, stepNumber: { width: 27, height: 27, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' }, stepNumberText: { color: '#E8FF64', fontSize: 8, fontWeight: '800' }, stepText: { flex: 1, color: '#D4D6CD', fontSize: 10, lineHeight: 16, paddingTop: 4 },
  engagementRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: '#30312C', marginTop: 7, paddingTop: 8 }, engagementButton: { minHeight: 30, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 10, backgroundColor: '#222320' }, engagementText: { color: '#C6C7C0', fontSize: 8, fontWeight: '700' }, engagementTextActive: { color: '#E8FF64' }, engagementPanel: { marginTop: 13, padding: 13, borderRadius: 17, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C' }, engagementHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, likeButton: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#292A27', borderWidth: 1, borderColor: '#41423D' }, likeButtonActive: { backgroundColor: '#292B22', borderColor: '#87933C' }, likeButtonText: { color: '#C6C7C0', fontSize: 9, fontWeight: '700' }, likeButtonTextActive: { color: '#E8FF64' }, commentSetting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 11, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#30312C' }, commentSettingCopy: { flex: 1, paddingRight: 8 }, commentSettingTitle: { color: '#E6E8DF', fontSize: 9, fontWeight: '700' }, commentItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 11 }, commentAvatar: { width: 26, height: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292B22' }, commentAvatarText: { color: '#E8FF64', fontSize: 9, fontWeight: '800' }, commentCopy: { flex: 1, paddingTop: 2 }, commentAuthor: { color: '#E8FF64', fontSize: 8, fontWeight: '700' }, commentBody: { color: '#D4D6CD', fontSize: 9, lineHeight: 14, marginTop: 3 }, commentComposer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }, commentInput: { flex: 1, minHeight: 40, maxHeight: 90, color: '#F3F4EE', backgroundColor: '#121310', borderWidth: 1, borderColor: '#353630', borderRadius: 13, paddingHorizontal: 11, paddingVertical: 9, fontSize: 9 }, commentSend: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8FF64' }, commentSendText: { color: '#202119', fontSize: 17, fontWeight: '800' }, commentsClosed: { color: '#92948A', fontSize: 8, marginTop: 11 },
  modalScroll: { width: '100%', maxWidth: 520, maxHeight: '90%', alignSelf: 'center', flexGrow: 0, flexShrink: 1, backgroundColor: '#1A1B19', borderRadius: 25, borderWidth: 1, borderColor: '#353630', overflow: 'hidden' }, modalCard: { paddingHorizontal: 17, paddingTop: 12, paddingBottom: 18 }, grip: { width: 38, height: 4, borderRadius: 4, backgroundColor: '#52544B', alignSelf: 'center', marginBottom: 15 }, modalHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }, modalTitle: { color: '#F3F4EE', fontSize: 21, fontWeight: '800', marginTop: 5 }, closeButton: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#292A27' }, photoPicker: { height: 118, borderRadius: 15, overflow: 'hidden', backgroundColor: '#222320', borderWidth: 1, borderColor: '#353630', marginTop: 4 }, draftPhoto: { width: '100%', height: '100%' }, photoPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 }, photoIcon: { color: '#E8FF64', fontSize: 22 }, photoPrompt: { color: '#B8BAB2', fontSize: 9 }, removePhotoButton: { alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 5 }, removePhotoText: { color: '#F0A18B', fontSize: 8, fontWeight: '700' }, inputLabel: { color: '#C6C7C0', fontSize: 8, fontWeight: '800', letterSpacing: 0.9, marginTop: 10, marginBottom: 6 }, input: { color: '#F3F4EE', backgroundColor: '#121310', borderWidth: 1, borderColor: '#353630', borderRadius: 13, paddingHorizontal: 12, paddingVertical: 10, fontSize: 11 }, visibilityOptions: { flexDirection: 'row', gap: 8 }, visibilityOption: { flex: 1, alignItems: 'center', borderWidth: 1, borderColor: '#353630', backgroundColor: '#121310', borderRadius: 12, paddingVertical: 10 }, visibilityOptionActive: { backgroundColor: '#292B22', borderColor: '#87933C' }, visibilityOptionText: { color: '#9B9D94', fontSize: 9, fontWeight: '700' }, visibilityOptionTextActive: { color: '#E8FF64' }, visibilityHint: { color: '#85877F', fontSize: 8, lineHeight: 12, marginTop: 6 }, multiline: { minHeight: 70, textAlignVertical: 'top' }, instructionsInput: { minHeight: 104 }, analysisPreview: { marginTop: 10, padding: 12, backgroundColor: '#222320', borderRadius: 15, borderWidth: 1, borderColor: '#353630' }, analysisFound: { color: '#C6C7C0', fontSize: 8, lineHeight: 13 }, recipeMacroPreview: { flexDirection: 'row', gap: 5, marginTop: 10 }, previewMicros: { color: '#AEB4A3', fontSize: 8, lineHeight: 14, marginTop: 9 }, analysisHelp: { color: '#92948A', fontSize: 8, lineHeight: 13 }, analysisWarning: { color: '#F3B06C', fontSize: 8, lineHeight: 13, marginTop: 6 }, publishButton: { alignItems: 'center', backgroundColor: '#E8FF64', borderRadius: 14, paddingVertical: 13, marginTop: 14 }, publishText: { color: '#202119', fontSize: 11, fontWeight: '800' }, keyboardDismissMotion: { position: 'absolute', right: 16, bottom: 14, zIndex: 20 }, keyboardDismissButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 15, backgroundColor: '#E8FF64', borderWidth: 1, borderColor: '#F0FFA0', elevation: 8 }, keyboardDismissIcon: { color: '#202119', fontSize: 17, lineHeight: 18, fontWeight: '900' }, keyboardDismissText: { color: '#202119', fontSize: 10, fontWeight: '800' },
});

const safetyStyles = StyleSheet.create({
  safetyMenuButton: { alignSelf: 'flex-start', marginTop: 8, paddingVertical: 5, paddingHorizontal: 8, borderRadius: 9, backgroundColor: '#222320' },
  safetyMenuText: { color: '#C6C7C0', fontSize: 8 },
  nutritionDisclaimer: { color: '#B8A67A', fontSize: 8, lineHeight: 12, marginTop: 8 },
  allergenPanel: { backgroundColor: '#2A211B', borderRadius: 15, borderWidth: 1, borderColor: '#5A4430', padding: 12, marginTop: 10 },
  allergenTitle: { color: '#FFD29D', fontSize: 9, fontWeight: '800' },
  allergenList: { color: '#F3E8D8', fontSize: 9, lineHeight: 14, marginTop: 5 },
  allergenDisclaimer: { color: '#B9A995', fontSize: 7, lineHeight: 11, marginTop: 7 },
  commentReportButton: { padding: 6 },
  commentReportText: { color: '#85877F', fontSize: 11 },
  draftAllergenNote: { color: '#FFD29D', fontSize: 8, lineHeight: 12, marginTop: 7 },
});



