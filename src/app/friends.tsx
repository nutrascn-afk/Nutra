import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as FileSystem from '../components/nutra-file-system';
import { getNutraFilePath } from '../components/auth-session';
import { supabase } from '../components/supabase';

type Person = { id: string; display_name: string; username: string; relation?: 'none' | 'sent' | 'received' | 'friends'; share_meals_with_friends?: boolean };
type Meal = { day: string; name: string; category: string; grams: number; calories: number; protein: number; carbs: number; fat: number };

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

export default function FriendsScreen() {
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [friends, setFriends] = useState<Person[]>([]);
  const [incoming, setIncoming] = useState<Person[]>([]);
  const [sharing, setSharing] = useState(false);
  const [selected, setSelected] = useState<Person | null>(null);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [progress, setProgress] = useState<any>(null);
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

  useEffect(() => { void refresh(); }, [refresh]);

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
    setBusy(true); setSelected(person); setMeals([]); setProgress(null); setDetailError(''); setShared(null);
    try {
      const result = await community('friend_detail', { friendId: person.id });
      setMeals(result.meals || []);
      setProgress(result.progress || null);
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
            <Text style={styles.muted}>Solo tus amigos aceptados podrán ver tus comidas y los totales de los últimos 7 días.</Text>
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
        {selected && <View style={styles.detail}>
          <View style={styles.detailHeader}><Text style={styles.section}>{selected.display_name}</Text><Pressable onPress={() => { setSelected(null); setDetailError(''); setShared(null); }}><Text style={styles.arrow}>×</Text></Pressable></View>
          {busy ? <ActivityIndicator color="#E8FF64" /> : detailError ? <Text style={styles.notice}>{detailError}</Text> : shared === false ? <Text style={styles.muted}>Este usuario no ha activado la opción de compartir.</Text> : progress ? <>
            <Text style={styles.muted}>Últimos {progress.days} días registrados</Text>
            <View style={styles.stats}><Text style={styles.stat}>{Math.round(progress.calories)} kcal</Text><Text style={styles.stat}>{Math.round(progress.protein)} g proteína</Text><Text style={styles.stat}>{Math.round(progress.carbs)} g carbohidratos</Text><Text style={styles.stat}>{Math.round(progress.fat)} g grasas</Text></View>
            <Text style={styles.section}>Comidas recientes</Text>
            {meals.map((meal, index) => <View key={index} style={styles.meal}><Text style={styles.personName}>{meal.name}</Text><Text style={styles.muted}>{meal.day} · {meal.category} · {meal.grams} g · {Math.round(meal.calories)} kcal</Text></View>)}
          </> : shared === true ? <Text style={styles.muted}>Todavía no hay comidas registradas en los últimos 7 días.</Text> : null}
        </View>}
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
  detailHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { color: '#E8FF64', backgroundColor: '#2A2C22', padding: 9, borderRadius: 8, fontWeight: '700', fontSize: 12 },
  meal: { borderTopWidth: 1, borderTopColor: '#373930', paddingVertical: 9 },
  notice: { color: '#E8FF64', fontSize: 12, lineHeight: 18 },
});
