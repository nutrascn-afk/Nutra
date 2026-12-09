import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from 'expo-router';
import * as FileSystem from '../components/nutra-file-system';
import { getNutraFilePath } from '../components/auth-session';
import { supabase } from '../components/supabase';

type Person = { id: string; display_name: string; username: string; relation?: 'none' | 'sent' | 'received' | 'friends'; share_meals_with_friends?: boolean };
type Nutrients = Record<string, number | null | undefined>;
type Meal = { id?: string; day: string; name: string; category: string; grams: number; calories: number; protein: number; carbs: number; fat: number; micronutrients?: Nutrients };
type DayHistory = Record<string, Meal[]>;
const microLabels: Record<string, { label: string; unit: string }> = { vitaminA: { label: 'Vitamina A', unit: 'µg' }, vitaminC: { label: 'Vitamina C', unit: 'mg' }, vitaminD: { label: 'Vitamina D', unit: 'µg' }, vitaminE: { label: 'Vitamina E', unit: 'mg' }, vitaminB12: { label: 'Vitamina B12', unit: 'µg' }, calcium: { label: 'Calcio', unit: 'mg' }, iron: { label: 'Hierro', unit: 'mg' }, potassium: { label: 'Potasio', unit: 'mg' }, magnesium: { label: 'Magnesio', unit: 'mg' }, zinc: { label: 'Zinc', unit: 'mg' } };
const displayNumber = (value: number) => Number(value || 0).toLocaleString('es-ES', { maximumFractionDigits: 1 });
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

function FriendChart({title,unit,days,color,max,multi=false}:{title:string;unit:string;days:any[];color?:string;max?:number;multi?:boolean}) {
  const values = multi ? days.flatMap((d:any)=>[d.protein||0,d.carbs||0,d.fat||0]) : days.map((d:any)=>Number(d.value)||0);
  const ceiling = max || Math.max(1,...values);
  return <View style={styles.chartCard}><Text style={styles.chartTitle}>{title}</Text><Text style={styles.muted}>{unit} · últimos registros</Text>
    <View style={styles.chartBars}>{days.map((d:any,index:number)=><View key={d.day} style={styles.chartColumn}>
      {multi ? <View style={styles.multiBars}>{[['protein','#8FC9A0'],['carbs','#E8FF64'],['fat','#C6B5FF']].map(([key,tint]:any)=><View key={key} style={styles.barTrack}><View style={[styles.barFill,{height:`${Math.max(2,Math.min(100,(Number(d[key])||0)/ceiling*100))}%`,backgroundColor:tint}]}/></View>)}</View> : <View style={styles.barTrack}><View style={[styles.barFill,{height:`${Math.max(2,Math.min(100,(Number(d.value)||0)/ceiling*100))}%`,backgroundColor:color||'#E8FF64'}]}/></View>}
      <Text style={styles.chartLabel}>{d.day.slice(5)}</Text>
    </View>)}</View>
    {multi && <Text style={styles.chartLegend}>● Proteína　● Carbohidratos　● Grasas</Text>}
    {!days.length && <Text style={styles.muted}>No hay datos para este gráfico.</Text>}
  </View>;
}

export default function FriendsScreen() {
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
  const progressPagerRef = useRef<ScrollView>(null);
  const progressTouchStart = useRef<{ x: number; y: number } | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(null);
  const { width: windowWidth } = useWindowDimensions();
  const cardWidth = Math.max(240, Math.min(windowWidth - 76, 520));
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
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudieron cargar los amigos.'); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => {
    void refresh();
    return undefined;
  }, [refresh]));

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
    setBusy(true); setSelected(person); setMeals([]); setProgress(null); setMealHistory({}); setWeightHistory({}); setActivePage(0); progressPagerRef.current?.scrollTo({ x: 0, animated: false }); progressTouchStart.current = null; setSelectedMeal(null); setDetailError(''); setShared(null);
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

  async function toggleSharing(value: boolean) {
    setSharing(value);
    try { await community('set_friend_sharing', { enabled: value }); setNotice(value ? 'Tus amigos ya pueden ver tus comidas y progreso.' : 'Has dejado de compartir tus comidas y progreso.'); }
    catch (error) { setSharing(!value); setNotice(error instanceof Error ? error.message : 'No se pudo cambiar la privacidad.'); }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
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
          <View style={styles.avatar}><Text style={styles.avatarText}>{person.display_name.slice(0,1).toUpperCase()}</Text></View>
          <View style={{ flex: 1 }}><Text style={styles.personName}>{person.display_name}</Text><Text style={styles.username}>@{person.username}</Text><Text style={styles.muted}>{person.relation === 'friends' ? 'Ya sois amigos' : person.relation === 'sent' ? 'Solicitud enviada' : person.relation === 'received' ? 'Te ha enviado una solicitud' : 'Usuario de Nutra'}</Text></View>
          {person.relation === 'none' && <Pressable disabled={busy} onPress={() => sendRequest(person)} style={styles.action}><Text style={styles.actionText}>Añadir</Text></Pressable>}
          {person.relation === 'friends' && <Pressable onPress={() => openFriend(person)} style={styles.action}><Text style={styles.actionText}>Ver</Text></Pressable>}
        </View>)}
        {!!incoming.length && <><Text style={styles.section}>Solicitudes recibidas</Text>{incoming.map(person => <View key={person.id} style={styles.person}><View style={{ flex: 1 }}><View><Text style={styles.personName}>{person.display_name}</Text><Text style={styles.username}>@{person.username}</Text></View></View><Pressable onPress={() => respond(person, true)} style={styles.action}><Text style={styles.actionText}>Aceptar</Text></Pressable><Pressable onPress={() => respond(person, false)} style={styles.secondary}><Text style={styles.secondaryText}>Rechazar</Text></Pressable></View>)}</>}
        <Text style={styles.section}>Mis amigos · {friends.length}</Text>
        {loading ? <ActivityIndicator color="#E8FF64" /> : friends.map(person => <Pressable key={person.id} onPress={() => openFriend(person)} style={styles.person}><View style={styles.avatar}><Text style={styles.avatarText}>{person.display_name.slice(0,1).toUpperCase()}</Text></View><View style={{ flex: 1 }}><Text style={styles.personName}>{person.display_name}</Text><Text style={styles.username}>@{person.username}</Text><Text style={styles.muted}>{person.share_meals_with_friends ? 'Comparte su progreso' : 'Progreso privado'}</Text></View><Text style={styles.arrow}>›</Text></Pressable>)}

        <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => { setSelected(null); setDetailError(''); setShared(null); setSelectedMeal(null); }}>
          <View style={styles.friendProgressBackdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => { setSelected(null); setDetailError(''); setShared(null); setSelectedMeal(null); }} accessibilityRole="button" accessibilityLabel="Cerrar progreso del amigo" />
            <View style={styles.friendProgressSheet}>
              <View style={styles.friendProgressGrip} />
              <View style={styles.detailHeader}><View><Text style={styles.section}>{selected?.display_name}</Text><Text style={styles.muted}>Progreso compartido · solo lectura</Text></View><Pressable onPress={() => { setSelected(null); setDetailError(''); setShared(null); setSelectedMeal(null); }}><Text style={styles.arrow}>×</Text></Pressable></View>
              <ScrollView style={{flex:1}} contentContainerStyle={{paddingBottom:24}} showsVerticalScrollIndicator={false}>

          {busy ? <ActivityIndicator color="#E8FF64" /> : detailError ? <Text style={styles.notice}>{detailError}</Text> : shared === false ? <Text style={styles.muted}>Este usuario no ha activado la opción de compartir.</Text> : shared === true ? <>
            <View style={styles.pageTabs}>
              <Pressable onPress={() => { setActivePage(0); progressPagerRef.current?.scrollTo({ x: 0, animated: true }); }}><Text style={[styles.pageTab, activePage === 0 && styles.pageTabActive]}>01 · Lo que ha comido</Text></Pressable>
              <Pressable onPress={() => { setActivePage(1); progressPagerRef.current?.scrollTo({ x: cardWidth, animated: true }); }}><Text style={[styles.pageTab, activePage === 1 && styles.pageTabActive]}>02 · Gráficos</Text></Pressable>
            </View>
            <ScrollView ref={progressPagerRef} horizontal pagingEnabled nestedScrollEnabled directionalLockEnabled scrollEnabled bounces={false} decelerationRate="fast" showsHorizontalScrollIndicator={false} onTouchStart={(event) => { progressTouchStart.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }; }} onTouchEnd={(event) => {
              const start = progressTouchStart.current;
              progressTouchStart.current = null;
              if (!start) return;
              const dx = event.nativeEvent.pageX - start.x;
              const dy = event.nativeEvent.pageY - start.y;
              if (Math.abs(dx) < 38 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
              const nextPage = dx < 0 ? 1 : 0;
              setActivePage(nextPage);
              progressPagerRef.current?.scrollTo({ x: nextPage * cardWidth, animated: true });
            }} onMomentumScrollEnd={(event) => setActivePage(Math.round(event.nativeEvent.contentOffset.x / cardWidth))} style={{width: cardWidth, flexGrow: 0, flexShrink: 0, ...(Platform.OS === 'web' ? { overflow: 'scroll' as const } : {})}} contentContainerStyle={{alignItems:'flex-start'}}>
              <View style={{width:cardWidth, paddingRight:12}}>
                <Text style={styles.pageHeading}>Alimentación registrada</Text>
                <Text style={styles.muted}>Pulsa cualquier comida para consultar sus macros y micronutrientes.</Text>
                <View style={styles.stats}><Text style={styles.stat}>{Math.round(progress?.calories || 0)} kcal</Text><Text style={styles.stat}>{Math.round(progress?.protein || 0)} g proteína</Text><Text style={styles.stat}>{Math.round(progress?.carbs || 0)} g carbohidratos</Text><Text style={styles.stat}>{Math.round(progress?.fat || 0)} g grasas</Text></View>
                {meals.length ? meals.slice().sort((a,b)=>b.day.localeCompare(a.day)).map((meal, index) => <Pressable key={meal.id || `${meal.day}-${meal.name}-${index}`} onPress={() => setSelectedMeal(meal)} style={styles.mealButton}><View style={{flex:1}}><Text style={styles.personName}>{meal.name}</Text><Text style={styles.muted}>{meal.day} · {meal.category || 'Comida'} · {displayNumber(meal.grams)} g</Text></View><View style={{alignItems:'flex-end'}}><Text style={styles.mealCalories}>{displayNumber(meal.calories)} kcal</Text><Text style={styles.mealMacros}>P {displayNumber(meal.protein)} · C {displayNumber(meal.carbs)} · G {displayNumber(meal.fat)}</Text></View><Text style={styles.arrow}>›</Text></Pressable>) : <Text style={styles.muted}>Todavía no hay comidas registradas.</Text>}
              </View>
              <View style={{width:cardWidth, paddingLeft:4, paddingRight:12}}>
                <Text style={styles.pageHeading}>Evolución y tendencias</Text>
                <Text style={styles.muted}>Desliza horizontalmente para volver a las comidas.</Text>
                <FriendChart title="Calorías por día" unit="kcal" days={Object.keys(mealHistory).sort().slice(-14).map(day=>({day,value:(mealHistory[day]||[]).reduce((s,m)=>s+(Number(m.calories)||0),0)}))} color="#E8FF64"/>
                <FriendChart title="Macros por día" unit="g" multi days={Object.keys(mealHistory).sort().slice(-14).map(day=>({day,protein:(mealHistory[day]||[]).reduce((s,m)=>s+(Number(m.protein)||0),0),carbs:(mealHistory[day]||[]).reduce((s,m)=>s+(Number(m.carbs)||0),0),fat:(mealHistory[day]||[]).reduce((s,m)=>s+(Number(m.fat)||0),0)}))} />
                <FriendChart title="Valoración de la comida" unit="/10" days={Object.keys(mealHistory).sort().slice(-14).map(day=>({day,value:(mealHistory[day]||[]).length?(mealHistory[day]||[]).reduce((s,m)=>s+foodScore(m.name),0)/(mealHistory[day]||[]).length:0}))} color="#C6B5FF" max={10}/>
                <FriendChart title={`Evolución del peso (${measurementSystem === 'imperial' ? 'lb' : 'kg'})`} unit={measurementSystem === 'imperial' ? 'lb' : 'kg'} days={Object.keys(weightHistory).sort().slice(-14).map(day=>({day,value:Number(weightHistory[day])*(measurementSystem === 'imperial' ? 2.2046226218 : 1)}))} color="#8FC9A0"/>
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
  friendProgressSheet: { width:'100%', maxWidth:560, height:'88%', alignSelf:'center', backgroundColor:'#171815', borderRadius:26, borderWidth:1, borderColor:'#414338', paddingHorizontal:20, paddingTop:10, paddingBottom:18, gap:12, overflow:'hidden' },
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
  chartCard: { backgroundColor:'#20211E', borderWidth:1, borderColor:'#34362E', borderRadius:13, padding:12, marginTop:10 },
  chartTitle: { color:'#F3F4EE', fontSize:12, fontWeight:'800' },
  chartBars: { height:104, flexDirection:'row', alignItems:'flex-end', gap:3, paddingTop:10 },
  chartColumn: { flex:1, minWidth:0, height:'100%', alignItems:'center', justifyContent:'flex-end' },
  barTrack: { flex:1, width:'70%', backgroundColor:'#30312C', borderRadius:4, justifyContent:'flex-end', overflow:'hidden' },
  barFill: { width:'100%', borderTopLeftRadius:4, borderTopRightRadius:4 },
  chartLabel: { color:'#92948A', fontSize:7, marginTop:4 },
  multiBars: { flex:1, width:'100%', flexDirection:'row', gap:2, justifyContent:'center', alignItems:'stretch' },
  chartLegend: { color:'#A5A79E', fontSize:8, marginTop:7 },
  notice: { color: '#E8FF64', fontSize: 12, lineHeight: 18 },
});
