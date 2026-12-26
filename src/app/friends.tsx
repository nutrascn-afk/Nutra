import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as FileSystem from '../components/nutra-file-system';
import { getNutraFilePath } from '../components/auth-session';
import { supabase } from '../components/supabase';

type Person = { id: string; display_name: string; username: string; avatar_path?: string | null; relation?: 'none' | 'sent' | 'received' | 'friends'; share_meals_with_friends?: boolean };
type Nutrients = Record<string, number | null | undefined>;
type Meal = { id?: string; day: string; name: string; category: string; grams: number; calories: number; protein: number; carbs: number; fat: number; micronutrients?: Nutrients };
type DayHistory = Record<string, Meal[]>;
const microLabels: Record<string, { label: string; unit: string }> = { vitaminA: { label: 'Vitamina A', unit: 'µg' }, vitaminC: { label: 'Vitamina C', unit: 'mg' }, vitaminD: { label: 'Vitamina D', unit: 'µg' }, vitaminE: { label: 'Vitamina E', unit: 'mg' }, vitaminB12: { label: 'Vitamina B12', unit: 'µg' }, calcium: { label: 'Calcio', unit: 'mg' }, iron: { label: 'Hierro', unit: 'mg' }, potassium: { label: 'Potasio', unit: 'mg' }, magnesium: { label: 'Magnesio', unit: 'mg' }, zinc: { label: 'Zinc', unit: 'mg' } };
const displayNumber = (value: number) => Number(value || 0).toLocaleString('es-ES', { maximumFractionDigits: 1 });
const format = (value: number) => Number(value || 0).toLocaleString('es-MX', { maximumFractionDigits: 1 });
function avatarUrl(path?: string | null) { return path ? supabase.storage.from('profile-avatars').getPublicUrl(path).data.publicUrl : ''; }
function PersonAvatar({ person, size = 40 }: { person: Person; size?: number }) { const uri = avatarUrl(person.avatar_path); return <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>{uri ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} resizeMode="cover" /> : <Text style={styles.avatarText}>{person.display_name.slice(0,1).toUpperCase()}</Text>}</View>; }
function foodScore(name: string) { const n = name.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''); if (/agua/.test(n)) return 10; if (/vino|cerveza|licor|sidra|vermut|sangria|caramelo|golosina|refresco|bebida energetica/.test(n)) return 2; if (/chocolate|galleta|pastel|helado|dulce/.test(n)) return 3; if (/manzana|pera|limon|naranja|fresa|mango|uva|platano|banana|papaya|melon|sandia|pina|brocoli|zanahoria|espinaca|lechuga|tomate|verdura|fruta|lenteja|frijol|garbanzo/.test(n)) return 9; if (/salmon|atun|pescado|camaron|pollo|pavo|pechuga|avena|integral|quinoa/.test(n)) return 8; return 6; }


async function community(action: string, payload: Record<string, unknown> = {}) {
  let { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error('No se pudo comprobar tu sesión. Cierra sesión y vuelve a entrar.');
  let session = sessionData.session;
  if (!session) throw new Error('No se ha encontrado una sesión activa de Nutra. Cierra sesión y vuelve a iniciar sesión para utilizar Amigos.');
  if (session.expires_at && session.expires_at * 1000 < Date.now() + 30_000) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.error || !refreshed.data.session) throw new Error('Tu sesión ha caducado. Vuelve a iniciar sesión para utilizar Amigos.');
    session = refreshed.data.session;
  }
  const { data, error } = await supabase.functions.invoke('community', {
    body: { action, ...payload },
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) {
    let message = error.message || 'No se pudo completar la acción.';
    const context = (error as any).context;
    if (context && typeof context.clone === 'function') {
      const result = await context.clone().json().catch(() => null);
      if (typeof result?.message === 'string') message = result.message;
    }
    throw new Error(message);
  }
  return data;
}

type TrendDay = { key: string; date: Date; meals: Meal[]; calories: number; protein: number; carbs: number; fat: number; rating: number; weightKg?: number };
type Period = 'day' | 'week' | 'month' | 'year' | 'always';
const periodDays: Partial<Record<Period, number>> = { day: 1, week: 7, month: 30, year: 365 };
function trendDayKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }

function TrendChart({ title, caption, days, selectedKey, onSelect, series, maxValue, period, axisUnit }: {
  title: string; caption: string; days: TrendDay[]; selectedKey: string; onSelect: (key: string) => void;
  series: { key: keyof TrendDay; label: string; color: string }[]; maxValue: number; period: Period; axisUnit: string;
}) {
  const axisWidth = 48;
  const pointGap = period === 'day' ? 280 : period === 'week' ? 36 : period === 'month' ? 13 : period === 'year' ? 7 : 5;
  const graphHeight = 112;
  const graphWidth = axisWidth + Math.max(280 - axisWidth, days.length * pointGap);
  const tickLabel = (day: TrendDay) => {
    if (period === 'day') return day.date.toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '');
    if (period === 'week') return day.date.toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '');
    if (period === 'year' || period === 'always') return day.date.getDate() === 1 ? day.date.toLocaleDateString('es-MX', { month: 'short', ...(period === 'always' ? { year: '2-digit' } : {}) }).replace('.', '') : '';
    return day.date.getDate() % 5 === 0 || day.key === selectedKey ? String(day.date.getDate()) : '';
  };
  return <View style={styles.sectionCard}>
    <Text style={styles.sectionTitle}>{title}</Text><Text style={styles.sectionCaption}>{caption}</Text>
    <View style={styles.legend}>{series.map((item) => <View key={item.key} style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: item.color }]} /><Text style={styles.legendText}>{item.label}</Text></View>)}</View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trendScroll}>
      <View style={{ width: graphWidth, height: 145 }}>
        <Text style={styles.axisUnit}>{axisUnit}</Text>
        {[0, 1, 2, 3].map((line) => {
          const tickValue = maxValue * (1 - line / 3);
          const top = 5 + line * (graphHeight / 3);
          return <View key={line} style={[styles.gridLine, { top, left: axisWidth }]}><Text numberOfLines={1} adjustsFontSizeToFit style={styles.axisTick}>{format(tickValue)}</Text></View>;
        })}
        {series.map((item) => {
          const points = days.map((day, index) => ({
            day,
            x: axisWidth + index * pointGap + pointGap / 2,
            value: day[item.key],
            y: graphHeight - Math.min(1, (Number(day[item.key]) || 0) / maxValue) * graphHeight + 5,
          }));
          return <View key={item.key} pointerEvents="none" style={StyleSheet.absoluteFill}>
            {points.slice(0, -1).map((point, index) => {
              const next = points[index + 1];
              if (typeof point.value !== 'number' || typeof next.value !== 'number') return null;
              const dx = next.x - point.x; const dy = next.y - point.y;
              const length = Math.sqrt(dx * dx + dy * dy);
              const angle = `${Math.atan2(dy, dx)}rad`;
              return <View key={`${point.day.key}-line`} style={[styles.trendLineSegment, { left: (point.x + next.x - length) / 2, top: (point.y + next.y) / 2, width: length, backgroundColor: item.color, transform: [{ rotate: angle }] }]} />;
            })}
            {points.filter((point) => typeof point.value === 'number').map((point) => <View key={`${point.day.key}-point`} style={[styles.trendPoint, { left: point.x - 4, top: point.y - 4, borderColor: item.color }]} />)}
          </View>;
        })}
        {days.map((day, index) => <Pressable key={day.key} onPress={() => onSelect(day.key)} style={[styles.trendTapTarget, { left: axisWidth + index * pointGap, width: pointGap, height: graphHeight + 28 }]}><Text style={[styles.tickLabel, day.key === selectedKey && styles.tickLabelActive]} numberOfLines={1}>{tickLabel(day)}</Text></Pressable>)}
      </View>
    </ScrollView>
    <Text style={styles.trendSelected}>{new Date(`${selectedKey}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })} · {series.map((item) => { const value = days.find((day) => day.key === selectedKey)?.[item.key]; return `${item.label} ${typeof value === 'number' ? format(value) : '—'}`; }).join('  ·  ')}</Text>
    <View style={styles.trendAverages}>
      <Text style={styles.trendAverageLabel}>MEDIA DEL PERIODO</Text>
      {series.map((item) => {
        const values = days.flatMap((day) => {
          const value = day[item.key];
          const hasData = item.key === 'weightKg' ? typeof value === 'number' : day.meals.length > 0;
          return hasData && typeof value === 'number' && Number.isFinite(value) ? [value] : [];
        });
        const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
        const unit = item.key === 'weightKg' ? axisUnit : item.key === 'calories' ? 'kcal' : item.key === 'rating' ? '/10' : 'g';
        return <Text key={item.key} style={styles.trendAverageValue}>{item.label}: {average === null ? '—' : `${format(average)} ${unit}`}</Text>;
      })}
    </View>
  </View>;
}


export default function FriendsScreen() {
  const router = useRouter();
  const routeParams = useLocalSearchParams<{ friendId?: string | string[] }>();
  const friendId = Array.isArray(routeParams.friendId) ? routeParams.friendId[0] : routeParams.friendId;
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [friends, setFriends] = useState<Person[]>([]);
  const [incoming, setIncoming] = useState<Person[]>([]);
  const [sharing, setSharing] = useState(false);
  const [selected, setSelected] = useState<Person | null>(null);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [progress, setProgress] = useState<any>(null);
  const [mealHistory, setMealHistory] = useState<DayHistory>({});
  const [weightHistory, setWeightHistory] = useState<Record<string, number>>({});
  const [measurementSystem, setMeasurementSystem] = useState<'metric' | 'imperial'>('metric');
  const [activePage, setActivePage] = useState(0);
  const [foodPageHeight, setFoodPageHeight] = useState(0);
  const [chartsPageHeight, setChartsPageHeight] = useState(0);
  const [chartPeriod, setChartPeriod] = useState<Period>('week');
  const [selectedTrendDay, setSelectedTrendDay] = useState('');

  const progressPagerRef = useRef<ScrollView>(null);
  const detailScrollRef = useRef<ScrollView>(null);
  const progressTouchStart = useRef<{ x: number; y: number } | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(null);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const pageContentHeight = activePage === 0 ? foodPageHeight : chartsPageHeight;
  const cardWidth = Math.max(240, Math.min(windowWidth - 76, 520));
  const friendSheetHeight = Math.min(windowHeight * 0.88, Math.max(320, (pageContentHeight || 420) + 154));
  const changeFriendPage = (page: number) => {
    setActivePage(page);
    progressPagerRef.current?.scrollTo({ x: page * cardWidth, animated: true });
    detailScrollRef.current?.scrollTo({ y: 0, animated: false });
  };
  const [detailError, setDetailError] = useState('');
  const [shared, setShared] = useState<boolean | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      let authorName = 'Usuario Nutra';
      const path = getNutraFilePath('nutra-profile.json');
      if (path && (await FileSystem.getInfoAsync(path)).exists) {
        try { authorName = JSON.parse(await FileSystem.readAsStringAsync(path)).name || authorName; } catch {}
      }
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user) throw new Error('No se ha encontrado una sesión activa de Nutra. Vuelve a iniciar sesión.');
      await community('ensure_profile', { authorName });
      const result = await community('friends_overview');
      setFriends(result.friends || []);
      setIncoming(result.incoming || []);
      setSharing(Boolean(result.sharing));
      return (result.friends || []) as Person[];
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudieron cargar los amigos.'); return [] as Person[]; }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => {
      const loadedFriends = await refresh();
      if (!active || !friendId) return;
      const person = loadedFriends.find((item) => item.id === friendId);
      if (person) await openFriend(person);
      else if (active) setNotice('No se ha encontrado ese amigo en tu lista.');
    })();
    return () => { active = false; };
  }, [refresh, friendId]));

  async function searchPeople(value: string) {
    setQuery(value);
    const username = value.trim().replace(/^@/, '').toLowerCase();
    if (username.length < 2) { setPeople([]); return; }
    try { const result = await community('search_people', { query: username }); setPeople(result.people || []); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo buscar.'); }
  }

  async function sendRequest(person: Person) {
    setBusy(true);
    try { await community('send_friend_request', { friendId: person.id }); setNotice('Solicitud de amistad enviada.'); await searchPeople(query); await refresh(); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo enviar la solicitud.'); }
    finally { setBusy(false); }
  }

  async function respond(person: Person, accept: boolean) {
    setBusy(true);
    try { await community('respond_friend_request', { friendId: person.id, accept }); setNotice(accept ? 'Solicitud aceptada.' : 'Solicitud rechazada.'); await refresh(); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo responder.'); }
    finally { setBusy(false); }
  }

  async function openFriend(person: Person) {
    setBusy(true); setSelected(person); setMeals([]); setProgress(null); setMealHistory({}); setWeightHistory({}); setActivePage(0); setChartPeriod('week'); setSelectedTrendDay(''); progressPagerRef.current?.scrollTo({ x: 0, animated: false }); progressTouchStart.current = null; setSelectedMeal(null); setDetailError(''); setShared(null);
    try {
      const result = await community('friend_detail', { friendId: person.id });
      setMeals(result.meals || []);
      setProgress(result.progress || null);
      setMealHistory(result.mealHistory || {});
      setWeightHistory(result.weightHistory || {});
      setMeasurementSystem(result.measurementSystem === 'imperial' ? 'imperial' : 'metric');
      setShared(Boolean(result.shared));
      if (!result.shared) setNotice('Este amigo todavía no comparte sus comidas y progreso.');
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : 'No se pudo cargar el progreso compartido.');
      setNotice('No se pudo cargar el progreso compartido.');
    }
    finally { setBusy(false); }
  }

  const registeredTotals = meals.reduce((sum, meal) => ({
    calories: sum.calories + (Number(meal.calories) || 0),
    protein: sum.protein + (Number(meal.protein) || 0),
    carbs: sum.carbs + (Number(meal.carbs) || 0),
    fat: sum.fat + (Number(meal.fat) || 0),
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });

  const trendDays = (() => {
    const savedKeys = [...new Set([...Object.keys(mealHistory), ...Object.keys(weightHistory)])].sort();
    const latestKey = savedKeys[savedKeys.length - 1] || new Date().toISOString().slice(0, 10);
    const selectedKey = selectedTrendDay || latestKey;
    const end = chartPeriod === 'always' ? new Date(`${latestKey}T12:00:00`) : new Date(`${selectedKey}T12:00:00`);
    const available = savedKeys.filter((key) => key <= trendDayKey(end));
    const first = chartPeriod === 'always' && available.length ? new Date(`${available[0]}T12:00:00`) : new Date(end);
    const count = chartPeriod === 'always'
      ? Math.max(1, Math.round((end.getTime() - first.getTime()) / 86400000) + 1)
      : (periodDays[chartPeriod] || 1);
    if (chartPeriod !== 'always') first.setDate(first.getDate() - count + 1);
    return Array.from({ length: count }, (_, index) => {
      const date = new Date(first); date.setDate(first.getDate() + index);
      const key = trendDayKey(date);
      const dayMeals = mealHistory[key] || [];
      const totals = dayMeals.reduce((sum, meal) => ({
        calories: sum.calories + (Number(meal.calories) || 0),
        protein: sum.protein + (Number(meal.protein) || 0),
        carbs: sum.carbs + (Number(meal.carbs) || 0),
        fat: sum.fat + (Number(meal.fat) || 0),
      }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
      return {
        key, date, meals: dayMeals, ...totals,
        rating: dayMeals.length ? dayMeals.reduce((sum, meal) => sum + foodScore(meal.name), 0) / dayMeals.length : 0,
        ...(Number.isFinite(weightHistory[key]) ? { weightKg: Number(weightHistory[key]) * (measurementSystem === 'imperial' ? 2.2046226218 : 1) } : {}),
      };
    });
  })();
  const selectedChartKey = selectedTrendDay || trendDays[trendDays.length - 1]?.key || new Date().toISOString().slice(0, 10);
  const chartWeightUnit = measurementSystem === 'imperial' ? 'lb' : 'kg';

  async function toggleSharing(value: boolean) {
    setSharing(value);
    try { await community('set_friend_sharing', { enabled: value }); setNotice(value ? 'Tus amigos ya pueden ver tus comidas y progreso.' : 'Has dejado de compartir tus comidas y progreso.'); }
    catch (error) { setSharing(!value); setNotice(error instanceof Error ? error.message : 'No se pudo cambiar la privacidad.'); }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10, backgroundColor: '#0C0D0B' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cerrar Amigos y volver" onPress={() => router.back()} hitSlop={12} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#20221D', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#E8FF64', fontSize: 23, lineHeight: 26 }}>‹</Text></Pressable>
        <Text style={{ color: '#F3F4EE', fontSize: 15, fontWeight: '800', marginLeft: 12 }}>Amigos</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.eyebrow}>NUTRA / SOCIAL</Text>
        <Text style={styles.title}>Amigos</Text>
        <Text style={styles.subtitle}>Encuentra a tus amigos y sigue su progreso.</Text>
        <View style={styles.privacy}>
          <View style={{ flex: 1 }}>
            <Text style={styles.section}>Compartir mi progreso</Text>
            <Text style={styles.muted}>Solo tus amigos aceptados podrán consultar tus comidas y tu evolución nutricional. La vista es de solo lectura.</Text>
          </View>
          <Switch value={sharing} onValueChange={toggleSharing} />
        </View>
        <Text style={styles.section}>Buscar personas</Text>
        <TextInput value={query} onChangeText={searchPeople} placeholder="@nombredeusuario" placeholderTextColor="#85877D" style={styles.search} />
        {people.map(person => <View key={person.id} style={styles.person}>
          <PersonAvatar person={person} />
          <View style={{ flex: 1 }}><Text style={styles.personName}>{person.display_name}</Text><Text style={styles.username}>@{person.username}</Text><Text style={styles.muted}>{person.relation === 'friends' ? 'Ya sois amigos' : person.relation === 'sent' ? 'Solicitud enviada' : person.relation === 'received' ? 'Te ha enviado una solicitud' : 'Usuario de Nutra'}</Text></View>
          {person.relation === 'none' && <Pressable disabled={busy} onPress={() => sendRequest(person)} style={styles.action}><Text style={styles.actionText}>Añadir</Text></Pressable>}
          {person.relation === 'friends' && <Pressable onPress={() => openFriend(person)} style={styles.action}><Text style={styles.actionText}>Ver</Text></Pressable>}
        </View>)}
        {!!incoming.length && <><Text style={styles.section}>Solicitudes recibidas</Text>{incoming.map(person => <View key={person.id} style={styles.person}><PersonAvatar person={person} /><View style={{ flex: 1 }}><View><Text style={styles.personName}>{person.display_name}</Text><Text style={styles.username}>@{person.username}</Text></View></View><Pressable onPress={() => respond(person, true)} style={styles.action}><Text style={styles.actionText}>Aceptar</Text></Pressable><Pressable onPress={() => respond(person, false)} style={styles.secondary}><Text style={styles.secondaryText}>Rechazar</Text></Pressable></View>)}</>}
        <Text style={styles.section}>Mis amigos · {friends.length}</Text>
        {loading ? <ActivityIndicator color="#E8FF64" /> : friends.map(person => <Pressable key={person.id} onPress={() => openFriend(person)} style={styles.person}><PersonAvatar person={person} /><View style={{ flex: 1 }}><Text style={styles.personName}>{person.display_name}</Text><Text style={styles.username}>@{person.username}</Text><Text style={styles.muted}>{person.share_meals_with_friends ? 'Comparte su progreso' : 'Progreso privado'}</Text></View><Text style={styles.arrow}>›</Text></Pressable>)}

        <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => { setSelected(null); setDetailError(''); setShared(null); setSelectedMeal(null); }}>
          <View style={styles.friendProgressBackdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => { setSelected(null); setDetailError(''); setShared(null); setSelectedMeal(null); }} accessibilityRole="button" accessibilityLabel="Cerrar progreso del amigo" />
            <View style={[styles.friendProgressSheet, { height: friendSheetHeight }]}>
              <View style={styles.friendProgressGrip} />
              <View style={styles.detailHeader}><View style={{ flexDirection:'row', alignItems:'center', gap:10 }}><PersonAvatar person={selected || { id:'', display_name:'?', username:'' }} size={42} /><View><Text style={styles.section}>{selected?.display_name}</Text><Text style={styles.muted}>Progreso compartido · solo lectura</Text></View></View><Pressable onPress={() => { setSelected(null); setDetailError(''); setShared(null); setSelectedMeal(null); }}><Text style={styles.arrow}>×</Text></Pressable></View>
              <ScrollView ref={detailScrollRef} style={{flex:1}} contentContainerStyle={{paddingBottom:24}} showsVerticalScrollIndicator={false} scrollEventThrottle={16}>

          {busy ? <ActivityIndicator color="#E8FF64" /> : detailError ? <Text style={styles.notice}>{detailError}</Text> : shared === false ? <Text style={styles.muted}>Este usuario no ha activado la opción de compartir.</Text> : shared === true ? <>
            <View style={styles.pageTabs}>
              <Pressable onPress={() => changeFriendPage(0)}><Text style={[styles.pageTab, activePage === 0 && styles.pageTabActive]}>01 · Lo que ha comido</Text></Pressable>
              <Pressable onPress={() => changeFriendPage(1)}><Text style={[styles.pageTab, activePage === 1 && styles.pageTabActive]}>02 · Gráficos</Text></Pressable>
            </View>
            <ScrollView ref={progressPagerRef} horizontal pagingEnabled nestedScrollEnabled directionalLockEnabled scrollEnabled bounces={false} decelerationRate="fast" showsHorizontalScrollIndicator={false} onTouchStart={(event) => { progressTouchStart.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }; }} onTouchEnd={(event) => {
              const start = progressTouchStart.current;
              progressTouchStart.current = null;
              if (!start) return;
              const dx = event.nativeEvent.pageX - start.x;
              const dy = event.nativeEvent.pageY - start.y;
              if (Math.abs(dx) < 38 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
              const nextPage = dx < 0 ? 1 : 0;
              changeFriendPage(nextPage);
            }} onMomentumScrollEnd={(event) => { setActivePage(Math.round(event.nativeEvent.contentOffset.x / cardWidth)); detailScrollRef.current?.scrollTo({ y: 0, animated: false }); }} style={{width: cardWidth, flexGrow: 0, flexShrink: 0, ...(Platform.OS === 'web' ? { overflow: 'scroll' as const } : {})}} contentContainerStyle={{alignItems:'flex-start'}}>
              <View onLayout={(event) => setFoodPageHeight(event.nativeEvent.layout.height)} style={{width:cardWidth, paddingRight:12}}>
                <Text style={styles.pageHeading}>Alimentación registrada</Text>
                <Text style={styles.muted}>Un resumen de lo que ha comido, organizado por días.</Text>
                <View style={styles.foodOverview}>
                  <View style={styles.foodOverviewTop}><View><Text style={styles.foodOverviewKicker}>RESUMEN DEL REGISTRO</Text><Text style={styles.foodOverviewCalories}>{Math.round(registeredTotals.calories).toLocaleString('es-ES')} <Text style={styles.foodOverviewUnit}>kcal</Text></Text></View><View style={styles.foodCountBubble}><Text style={styles.foodCountNumber}>{meals.length}</Text><Text style={styles.foodCountCaption}>alimentos</Text></View></View>
                  <View style={styles.foodMacroGrid}>
                    {[{label:'Proteína',value:registeredTotals.protein,color:'#8FC9A0',unit:'g'},{label:'Carbohidratos',value:registeredTotals.carbs,color:'#E8FF64',unit:'g'},{label:'Grasas',value:registeredTotals.fat,color:'#C6B5FF',unit:'g'}].map(item=><View key={item.label} style={styles.foodMacroItem}><View style={[styles.foodMacroDot,{backgroundColor:item.color}]}/><Text style={styles.foodMacroValue}>{displayNumber(item.value)} {item.unit}</Text><Text style={styles.foodMacroLabel}>{item.label}</Text></View>)}
                  </View>
                </View>
                {meals.length ? Object.keys(mealHistory).sort((a,b)=>b.localeCompare(a)).map(day=>{
                  const dayMeals=(mealHistory[day]||[]).slice();
                  if(!dayMeals.length)return null;
                  const dayTotals=dayMeals.reduce((sum,meal)=>({calories:sum.calories+(Number(meal.calories)||0),protein:sum.protein+(Number(meal.protein)||0),carbs:sum.carbs+(Number(meal.carbs)||0),fat:sum.fat+(Number(meal.fat)||0)}),{calories:0,protein:0,carbs:0,fat:0});
                  return <View key={day} style={styles.foodDayCard}>
                    <View style={styles.foodDayHeader}><View><Text style={styles.foodDayTitle}>{new Date(`${day}T12:00:00`).toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'})}</Text><Text style={styles.foodDaySub}>{dayMeals.length} {dayMeals.length===1?'alimento registrado':'alimentos registrados'}</Text></View><Text style={styles.foodDayCalories}>{Math.round(dayTotals.calories)} kcal</Text></View>
                    {dayMeals.map((meal,index)=><Pressable key={meal.id||`${day}-${meal.name}-${index}`} onPress={()=>setSelectedMeal(meal)} style={styles.foodMealCard}>
                      <View style={styles.foodMealIcon}><Text style={styles.foodMealIconText}>{(meal.category||'C').slice(0,1).toUpperCase()}</Text></View>
                      <View style={styles.foodMealMain}><Text numberOfLines={2} style={styles.foodMealName}>{meal.name}</Text><Text style={styles.foodMealMeta}>{meal.category||'Comida'} · {displayNumber(meal.grams)} g</Text><View style={styles.foodMealMacroLine}><Text style={styles.foodMealMacro}>P {displayNumber(meal.protein)}</Text><Text style={styles.foodMealMacro}>C {displayNumber(meal.carbs)}</Text><Text style={styles.foodMealMacro}>G {displayNumber(meal.fat)}</Text></View></View>
                      <View style={styles.foodMealRight}><View style={styles.foodScorePill}><Text style={styles.foodScoreValue}>{foodScore(meal.name)}/10</Text></View><Text style={styles.foodMealKcal}>{Math.round(meal.calories)}</Text><Text style={styles.foodMealKcalUnit}>kcal</Text><Text style={styles.foodMealOpen}>Ver detalle ›</Text></View>
                    </Pressable>)}
                  </View>;
                }) : <View style={styles.foodEmpty}><Text style={styles.foodEmptyTitle}>Aún no hay comidas registradas</Text><Text style={styles.muted}>Cuando tu amigo registre alimentos y los comparta, aparecerán aquí.</Text></View>}
              </View>
              <View onLayout={(event) => setChartsPageHeight(event.nativeEvent.layout.height)} style={{width:cardWidth, paddingLeft:4, paddingRight:12}}>
                <Text style={styles.pageHeading}>Evolución y tendencias</Text>
                <Text style={styles.muted}>Los mismos gráficos y filtros que en tu pantalla de Progreso.</Text>
                <View style={styles.periodPicker}>{(['day', 'week', 'month', 'year', 'always'] as Period[]).map((value) => <Pressable key={value} onPress={() => setChartPeriod(value)} style={[styles.periodButton, chartPeriod === value && styles.periodButtonActive]}><Text style={[styles.periodText, chartPeriod === value && styles.periodTextActive]}>{({ day: 'Día', week: 'Semana', month: 'Mes', year: 'Año', always: 'Siempre' } as Record<Period, string>)[value]}</Text></Pressable>)}</View>
                {chartPeriod === 'day' && <View style={styles.chartDayPicker}><Pressable onPress={() => { const date = new Date(`${selectedChartKey}T12:00:00`); date.setDate(date.getDate() - 1); setSelectedTrendDay(trendDayKey(date)); }} style={styles.chartDayArrow}><Text style={styles.chartDayArrowText}>‹</Text></Pressable><Text style={styles.chartDayLabel}>{new Date(`${selectedChartKey}T12:00:00`).toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'})}</Text><Pressable onPress={() => { const date = new Date(`${selectedChartKey}T12:00:00`); date.setDate(date.getDate() + 1); setSelectedTrendDay(trendDayKey(date)); }} style={styles.chartDayArrow}><Text style={styles.chartDayArrowText}>›</Text></Pressable></View>}
                <TrendChart title="Evolución del peso" caption={`Peso registrado por día · ${chartWeightUnit}`} days={trendDays} selectedKey={selectedChartKey} onSelect={setSelectedTrendDay} series={[{key:'weightKg',label:chartWeightUnit,color:'#E8FF64'}]} maxValue={Math.max(chartWeightUnit === 'lb' ? 220 : 100,...trendDays.map(day=>day.weightKg||0))} period={chartPeriod} axisUnit={chartWeightUnit}/>
                <TrendChart title="Calorías por día" caption="Energía registrada cada día · desliza para recorrer el periodo" days={trendDays} selectedKey={selectedChartKey} onSelect={setSelectedTrendDay} series={[{key:'calories',label:'kcal',color:'#E8FF64'}]} maxValue={Math.max(2100,...trendDays.map(day=>day.calories))} period={chartPeriod} axisUnit="kcal"/>
                <TrendChart title="Macros por día" caption="Proteínas, carbohidratos y grasas en gramos" days={trendDays} selectedKey={selectedChartKey} onSelect={setSelectedTrendDay} series={[{key:'protein',label:'Proteína',color:'#8FC9A0'},{key:'carbs',label:'Carbos',color:'#E8FF64'},{key:'fat',label:'Grasas',color:'#C6B5FF'}]} maxValue={Math.max(210,...trendDays.map(day=>Math.max(day.protein,day.carbs,day.fat)))} period={chartPeriod} axisUnit="g"/>
                <TrendChart title="Valoración de la comida" caption="Promedio diario de valoración orientativa de los alimentos, sobre 10" days={trendDays} selectedKey={selectedChartKey} onSelect={setSelectedTrendDay} series={[{key:'rating',label:'Valoración /10',color:'#E8FF64'}]} maxValue={10} period={chartPeriod} axisUnit="/10"/>
              </View>
            </ScrollView>
            <View style={styles.pageDots}><Text style={[styles.pageDot, activePage===0 && styles.pageDotActive]}>●</Text><Text style={[styles.pageDot, activePage===1 && styles.pageDotActive]}>●</Text><Text style={styles.swipeHint}>Desliza para cambiar de sección →</Text></View>
          </> : null}

              </ScrollView>
            </View>
          </View>
        </Modal>
        <Modal visible={!!selectedMeal} transparent animationType="fade" onRequestClose={() => setSelectedMeal(null)}>
          <View style={styles.modalBackdrop}><View style={styles.mealModal}>
            <View style={styles.detailHeader}><View style={{flex:1}}><Text style={styles.section}>{selectedMeal?.name || 'Comida'}</Text><Text style={styles.muted}>{selectedMeal?.day} · {selectedMeal?.category || 'Comida'} · {displayNumber(selectedMeal?.grams || 0)} g</Text></View><Pressable onPress={()=>setSelectedMeal(null)}><Text style={styles.arrow}>×</Text></Pressable></View>
            <Text style={styles.modalSection}>Macronutrientes</Text>
            <View style={styles.stats}><Text style={styles.stat}>{displayNumber(selectedMeal?.calories || 0)} kcal</Text><Text style={styles.stat}>Proteína {displayNumber(selectedMeal?.protein || 0)} g</Text><Text style={styles.stat}>Carbohidratos {displayNumber(selectedMeal?.carbs || 0)} g</Text><Text style={styles.stat}>Grasas {displayNumber(selectedMeal?.fat || 0)} g</Text></View>
            <Text style={styles.modalSection}>Micronutrientes</Text>
            <ScrollView style={{maxHeight:260}}>{Object.entries(selectedMeal?.micronutrients || {}).filter(([,value])=>typeof value==='number' && Number.isFinite(value)).map(([key,value])=><View key={key} style={styles.microRow}><Text style={styles.muted}>{microLabels[key]?.label || key}</Text><Text style={styles.personName}>{displayNumber(Number(value))} {microLabels[key]?.unit || ''}</Text></View>)}
              {!Object.values(selectedMeal?.micronutrients || {}).some(value=>typeof value==='number' && Number.isFinite(value)) && <Text style={styles.muted}>No hay datos de micronutrientes disponibles para este alimento.</Text>}
            </ScrollView>
            <Text style={styles.readOnlyNote}>Vista de solo lectura. No puedes modificar los registros de otra persona.</Text>
          </View></View>
        </Modal>
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#10110F' },
  content: { padding: 22, paddingBottom: 60, gap: 14 },
  eyebrow: { color: '#E8FF64', fontSize: 11, letterSpacing: 2, marginTop: 10 },
  title: { color: '#F3F4EE', fontSize: 34, fontWeight: '800' },
  subtitle: { color: '#A5A79E', fontSize: 14, marginBottom: 8 },
  privacy: { backgroundColor: '#1A1B19', borderColor: '#34362E', borderWidth: 1, borderRadius: 16, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  section: { color: '#F3F4EE', fontWeight: '700', fontSize: 16, marginTop: 8 },
  muted: { color: '#A5A79E', fontSize: 12, lineHeight: 18 },
  search: { backgroundColor: '#1A1B19', borderRadius: 12, padding: 14, color: '#F3F4EE', borderColor: '#373930', borderWidth: 1 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: '#1A1B19', borderRadius: 14, borderWidth: 1, borderColor: '#30322B' },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#33372A', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#E8FF64', fontWeight: '800', fontSize: 17 },
  personName: { color: '#F3F4EE', fontWeight: '700', fontSize: 14 },
  username: { color: '#E8FF64', fontSize: 11, marginTop: 2 },
  action: { backgroundColor: '#E8FF64', borderRadius: 10, paddingHorizontal: 13, paddingVertical: 9 },
  actionText: { color: '#171813', fontWeight: '800', fontSize: 12 },
  secondary: { borderWidth: 1, borderColor: '#55574D', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  secondaryText: { color: '#D5D7CC', fontSize: 12 },
  arrow: { color: '#E8FF64', fontSize: 26 },

  detail: { marginTop: 10, padding: 16, backgroundColor: '#1A1B19', borderRadius: 16, gap: 10 },
  friendProgressBackdrop: { flex:1, backgroundColor:'rgba(0,0,0,0.76)', justifyContent:'center', alignItems:'center', paddingHorizontal:18, paddingVertical:16 },
  friendProgressSheet: { width:'100%', maxWidth:560, alignSelf:'center', backgroundColor:'#171815', borderRadius:26, borderWidth:1, borderColor:'#414338', paddingHorizontal:20, paddingTop:10, paddingBottom:18, gap:12, overflow:'hidden' },
  friendProgressGrip: { width:42, height:4, borderRadius:3, backgroundColor:'#62645A', alignSelf:'center', marginBottom:2 },

  detailHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { color: '#E8FF64', backgroundColor: '#2A2C22', padding: 9, borderRadius: 8, fontWeight: '700', fontSize: 12 },
  meal: { borderTopWidth: 1, borderTopColor: '#373930', paddingVertical: 9 },
  pageTabs: { flexDirection:'row', gap:10, borderBottomWidth:1, borderBottomColor:'#373930', paddingBottom:10 },
  pageTab: { color:'#85877F', fontSize:10, fontWeight:'800' },
  pageTabActive: { color:'#E8FF64' },
  pageHeading: { color:'#F3F4EE', fontSize:15, fontWeight:'800', marginTop:8, marginBottom:4 },
  mealButton: { flexDirection:'row', alignItems:'center', gap:8, borderTopWidth:1, borderTopColor:'#373930', paddingVertical:12 },
  mealCalories: { color:'#E8FF64', fontSize:11, fontWeight:'800' },
  mealMacros: { color:'#A5A79E', fontSize:9, marginTop:3 },
  pageDots: { flexDirection:'row', alignItems:'center', gap:7, justifyContent:'center', paddingTop:7 },
  pageDot: { color:'#55574D', fontSize:10 },
  pageDotActive: { color:'#E8FF64' },
  swipeHint: { color:'#85877F', fontSize:9, marginLeft:5 },
  modalBackdrop: { flex:1, backgroundColor:'rgba(0,0,0,0.78)', justifyContent:'center', padding:20 },
  mealModal: { backgroundColor:'#1A1B19', borderColor:'#45483B', borderWidth:1, borderRadius:20, padding:18, maxHeight:'80%', gap:10 },
  modalSection: { color:'#E8FF64', fontSize:12, fontWeight:'800', marginTop:5 },
  microRow: { flexDirection:'row', justifyContent:'space-between', paddingVertical:8, borderBottomWidth:1, borderBottomColor:'#30312C' },
  readOnlyNote: { color:'#85877F', fontSize:9, marginTop:8 },
  sectionCard: { backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C', borderRadius: 19, padding: 15, marginBottom: 12 },
  sectionTitle: { color: '#F3F4EE', fontSize: 14, fontWeight: '800' },
  sectionCaption: { color: '#92948A', fontSize: 9, marginTop: 4, marginBottom: 9 },
  chartSectionCard: { backgroundColor:'#1A1B19', borderWidth:1, borderColor:'#30312C', borderRadius:19, padding:15, marginBottom:12 },
  chartSectionTitle: { color:'#F3F4EE', fontSize:14, fontWeight:'800' },
  chartSectionCaption: { color:'#92948A', fontSize:9, marginTop:4, marginBottom:9 },
  legend: { flexDirection:'row', flexWrap:'wrap', gap:12, marginBottom:8 },
  legendItem: { flexDirection:'row', alignItems:'center', gap:5 },
  legendDot: { width:7, height:7, borderRadius:4 },
  legendText: { color:'#BFC0B8', fontSize:8 },
  trendScroll: { paddingBottom:2 },
  trendLineSegment: { position:'absolute', height:2, borderRadius:2 },
  trendPoint: { position:'absolute', width:8, height:8, borderRadius:5, borderWidth:2, backgroundColor:'#10110F' },
  trendTapTarget: { position:'absolute', top:0, alignItems:'center', justifyContent:'flex-end', zIndex:2 },
  gridLine: { position:'absolute', right:0, height:1, backgroundColor:'#30312C' },
  axisUnit: { position:'absolute', left:0, top:-1, width:42, color:'#92948A', fontSize:8, textAlign:'right' },
  axisTick: { position:'absolute', left:-47, top:-5, width:42, color:'#92948A', fontSize:8, textAlign:'right', backgroundColor:'#1A1B19' },
  tickLabel: { color:'#777970', fontSize:7, height:14, textAlign:'center' },
  tickLabelActive: { color:'#E8FF64', fontWeight:'800' },
  trendSelected: { color:'#92948A', fontSize:8, marginTop:7 },
  trendAverages: { marginTop:9, paddingTop:9, borderTopWidth:1, borderTopColor:'#30312C', flexDirection:'row', flexWrap:'wrap', alignItems:'center', gap:8 },
  trendAverageLabel: { color:'#E8FF64', fontSize:7, fontWeight:'900', letterSpacing:0.8 },
  trendAverageValue: { color:'#DADBD4', fontSize:8, fontWeight:'700' },
  periodPicker: { flexDirection:'row', gap:4, marginTop:8, marginBottom:10 },
  periodButton: { flex:1, alignItems:'center', paddingHorizontal:3, paddingVertical:8, borderRadius:12, borderWidth:1, borderColor:'#30312C', backgroundColor:'#1A1B19' },
  periodButtonActive: { borderColor:'#E8FF64', backgroundColor:'#292B22' },
  periodText: { color:'#92948A', fontSize:8, fontWeight:'700' },
  periodTextActive: { color:'#E8FF64' },
  chartDayPicker: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', marginBottom:10, paddingHorizontal:4 },
  chartDayArrow: { width:32, height:32, borderRadius:11, borderWidth:1, borderColor:'#30312C', backgroundColor:'#1A1B19', alignItems:'center', justifyContent:'center' },
  chartDayArrowText: { color:'#E8FF64', fontSize:20 },
  chartDayLabel: { color:'#DADBD4', fontSize:10, fontWeight:'700', textTransform:'capitalize' },
  foodOverview: { backgroundColor:'#202119', borderWidth:1, borderColor:'#4C502F', borderRadius:18, padding:14, marginTop:12, marginBottom:13 },
  foodOverviewTop: { flexDirection:'row', alignItems:'center', justifyContent:'space-between' },
  foodOverviewKicker: { color:'#E8FF64', fontSize:8, letterSpacing:1.2, fontWeight:'900' },
  foodOverviewCalories: { color:'#F3F4EE', fontSize:27, fontWeight:'900', marginTop:4 },
  foodOverviewUnit: { color:'#A5A79E', fontSize:11, fontWeight:'700' },
  foodCountBubble: { width:54, height:54, borderRadius:18, backgroundColor:'#E8FF64', alignItems:'center', justifyContent:'center' },
  foodCountNumber: { color:'#202119', fontSize:18, fontWeight:'900' },
  foodCountCaption: { color:'#343728', fontSize:7, fontWeight:'800' },
  foodMacroGrid: { flexDirection:'row', justifyContent:'space-between', gap:7, marginTop:13, paddingTop:12, borderTopWidth:1, borderTopColor:'#414331' },
  foodMacroItem: { flex:1, minWidth:0 },
  foodMacroDot: { width:7, height:7, borderRadius:4, marginBottom:5 },
  foodMacroValue: { color:'#F3F4EE', fontSize:11, fontWeight:'800' },
  foodMacroLabel: { color:'#92948A', fontSize:8, marginTop:3 },
  foodDayCard: { backgroundColor:'#1A1B19', borderWidth:1, borderColor:'#30312C', borderRadius:17, padding:11, marginBottom:11 },
  foodDayHeader: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', paddingHorizontal:3, paddingBottom:10 },
  foodDayTitle: { color:'#F3F4EE', fontSize:11, fontWeight:'800', textTransform:'capitalize' },
  foodDaySub: { color:'#85877F', fontSize:8, marginTop:3 },
  foodDayCalories: { color:'#E8FF64', fontSize:11, fontWeight:'900' },
  foodMealCard: { flexDirection:'row', alignItems:'center', gap:9, backgroundColor:'#242520', borderRadius:13, padding:10, marginTop:6, borderWidth:1, borderColor:'#34362E' },
  foodMealIcon: { width:34, height:34, borderRadius:11, backgroundColor:'#33372A', alignItems:'center', justifyContent:'center' },
  foodMealIconText: { color:'#E8FF64', fontSize:13, fontWeight:'900' },
  foodMealMain: { flex:1, minWidth:0 },
  foodMealName: { color:'#F3F4EE', fontSize:10, fontWeight:'800' },
  foodMealMeta: { color:'#92948A', fontSize:8, marginTop:3 },
  foodMealMacroLine: { flexDirection:'row', gap:8, marginTop:6 },
  foodMealMacro: { color:'#C6C7C0', fontSize:8, fontWeight:'700' },
  foodMealRight: { alignItems:'flex-end', justifyContent:'center', minWidth:54 },
  foodScorePill: { backgroundColor:'#33372A', borderWidth:1, borderColor:'#505638', borderRadius:8, paddingHorizontal:7, paddingVertical:3, marginBottom:5 },
  foodScoreValue: { color:'#E8FF64', fontSize:8, fontWeight:'900' },
  foodMealKcal: { color:'#E8FF64', fontSize:12, fontWeight:'900' },
  foodMealKcalUnit: { color:'#92948A', fontSize:7, marginTop:-1 },
  foodMealOpen: { color:'#85877F', fontSize:7, marginTop:5 },
  foodEmpty: { backgroundColor:'#1A1B19', borderRadius:15, padding:17, borderWidth:1, borderColor:'#30312C', marginTop:10 },
  foodEmptyTitle: { color:'#F3F4EE', fontSize:12, fontWeight:'800', marginBottom:5 },
  notice: { color: '#E8FF64', fontSize: 12, lineHeight: 18 },
});
