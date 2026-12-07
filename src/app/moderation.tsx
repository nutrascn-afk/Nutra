import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { NutraText as Text, useNutraFonts } from '../components/NutraText';
import { NutraRefreshScrollView } from '../components/NutraRefreshScrollView';
import { getNutraApiAuthHeaders, getNutraApiUrl } from '../data/nutraApi';

type ReportTarget = { kind: 'recipe' | 'comment'; id: string; title?: string; author_name?: string; ingredients?: string; instructions?: string; image_path?: string; body?: string; moderation_status?: string };
type Report = { id: string; target_ref?: string | null; reason: string; status: 'open' | 'reviewing'; created_at: string; target: ReportTarget | null };

function showModerationAlert(title: string, message: string, onConfirm?: () => void) {
  if (typeof window !== 'undefined') {
    if (onConfirm) { if (window.confirm(`${title}\n\n${message}`)) onConfirm(); }
    else window.alert(`${title}\n\n${message}`);
    return;
  }
  if (onConfirm) Alert['alert'](title, message, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Retirar', style: 'destructive', onPress: onConfirm },
  ]);
  else Alert['alert'](title, message);
}

async function requestModeration(method: 'GET' | 'POST', data?: Record<string, string>) {
  const endpoint = getNutraApiUrl('moderation-queue');
  if (!endpoint) throw new Error('El servidor de moderación no está conectado.');
  const response = await fetch(endpoint, {
    method,
    headers: { ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...await getNutraApiAuthHeaders() },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  const raw = await response.text();
  let result: { message?: unknown; reports?: unknown } | null = null;
  try { result = JSON.parse(raw) as { message?: unknown; reports?: unknown }; } catch { /* A proxy or missing API route can return HTML instead of JSON. */ }
  if (!response.ok) throw new Error(typeof result?.message === 'string' ? result.message : `El servidor respondió con un error (HTTP ${response.status}).`);
  if (!result) throw new Error(`El servidor devolvió una respuesta no válida (HTTP ${response.status}).`);
  return result;
}

export default function ModerationScreen({ onClose }: { onClose?: () => void }) {
  const fontsLoaded = useNutraFonts();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const loadReports = useCallback(async (refresh = false) => {
    if (!refresh) setLoading(true);
    setError('');
    try { const result = await requestModeration('GET'); setReports(Array.isArray(result.reports) ? result.reports : []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los reportes.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { const timer = setTimeout(() => { void loadReports(); }, 0); return () => clearTimeout(timer); }, [loadReports]);

  async function act(report: Report, action: 'reviewing' | 'resolve' | 'dismiss' | 'remove') {
    if (busyId) return;
    setBusyId(report.id);
    try {
      await requestModeration('POST', { reportId: report.id, action });
      await loadReports(true);
    } catch (cause) { showModerationAlert('No se pudo guardar', cause instanceof Error ? cause.message : 'Inténtalo de nuevo.'); }
    finally { setBusyId(''); }
  }

  if (!fontsLoaded) return <SafeAreaView style={styles.safe} />;
  return <SafeAreaView style={styles.safe}>
    <StatusBar style="light" />
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={() => onClose ? onClose() : router.back()} style={styles.back}><Text style={styles.backText}>‹</Text></Pressable>
      <View style={styles.headerCopy}><Text style={styles.kicker}>NUTRA · EQUIPO</Text><Text style={styles.title}>Revisión de reportes</Text></View>
      <Pressable accessibilityRole="button" onPress={() => void loadReports(true)} style={styles.refresh}><Text style={styles.refreshText}>↻</Text></Pressable>
    </View>
    <Text style={styles.caption}>Los reportes están ordenados del más antiguo al más reciente. Revisa el contenido y elige una acción.</Text>
    {loading ? <View style={styles.center}><ActivityIndicator color="#E8FF64" /><Text style={styles.muted}>Cargando reportes…</Text></View> : error ? <View style={styles.empty}><Text style={styles.emptyTitle}>No se pudo abrir la bandeja</Text><Text style={styles.muted}>{error}</Text><Pressable onPress={() => void loadReports()} style={styles.primary}><Text style={styles.primaryText}>Reintentar</Text></Pressable></View> : <NutraRefreshScrollView onRefresh={() => loadReports(true)} contentContainerStyle={styles.list}>
      {reports.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>Todo al día</Text><Text style={styles.muted}>No hay reportes abiertos ni en revisión.</Text></View> : reports.map((report) => {
        const target = report.target;
        const title = target?.kind === 'recipe' ? target.title || 'Receta reportada' : target?.kind === 'comment' ? 'Comentario reportado' : report.target_ref || 'Contenido reportado';
        return <View key={report.id} style={styles.card}>
          <View style={styles.cardTop}><View style={styles.statusDot} /><Text style={styles.status}>{report.status === 'reviewing' ? 'EN REVISIÓN' : 'PENDIENTE'}</Text><Text style={styles.date}>{new Date(report.created_at).toLocaleDateString()}</Text></View>
          <Text style={styles.targetTitle}>{title}</Text>
          {!!target?.author_name && <Text style={styles.author}>Publicado por {target.author_name}</Text>}
          {!!target?.image_path && target.kind === 'recipe' && <Image source={{ uri: target.image_path }} style={styles.image} resizeMode="cover" />}
          {!!target?.body && <Text style={styles.content}>{target.body}</Text>}
          {!!target?.ingredients && <Text style={styles.content} numberOfLines={4}>Ingredientes: {target.ingredients}</Text>}
          <Text style={styles.reason}>{report.reason}</Text>
          <View style={styles.actions}>
            {report.status === 'open' && <Pressable disabled={busyId === report.id} onPress={() => void act(report, 'reviewing')} style={styles.secondary}><Text style={styles.secondaryText}>Revisar</Text></Pressable>}
            <Pressable disabled={busyId === report.id} onPress={() => void act(report, 'dismiss')} style={styles.secondary}><Text style={styles.secondaryText}>Descartar</Text></Pressable>
            <Pressable disabled={busyId === report.id} onPress={() => void act(report, 'resolve')} style={styles.secondary}><Text style={styles.secondaryText}>Resolver</Text></Pressable>
            {!!target && <Pressable disabled={busyId === report.id} onPress={() => showModerationAlert('Retirar contenido', 'Se ocultará esta receta o comentario de la comunidad.', () => void act(report, 'remove'))} style={styles.remove}><Text style={styles.removeText}>{busyId === report.id ? 'Guardando…' : 'Retirar'}</Text></Pressable>}
          </View>
        </View>;
      })}
    </NutraRefreshScrollView>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#10110F', paddingHorizontal: 18, paddingTop: 68 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 10, paddingBottom: 16 },
  back: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#202119' },
  backText: { color: '#E8FF64', fontSize: 30, lineHeight: 34, marginTop: -4 },
  headerCopy: { flex: 1 }, kicker: { color: '#A0A28F', fontSize: 8, fontWeight: '800', letterSpacing: 1.1 },
  title: { color: '#F3F4EE', fontSize: 20, fontWeight: '800', marginTop: 4 },
  refresh: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#202119' },
  refreshText: { color: '#E8FF64', fontSize: 23 },
  caption: { color: '#92948A', fontSize: 10, lineHeight: 16, marginBottom: 15 },
  list: { gap: 12, paddingBottom: 28 },
  card: { padding: 14, borderRadius: 18, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 11 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#E8FF64' }, status: { color: '#E8FF64', fontSize: 8, fontWeight: '800', letterSpacing: 0.7 },
  date: { color: '#777A70', fontSize: 8, marginLeft: 'auto' },
  targetTitle: { color: '#F3F4EE', fontSize: 14, fontWeight: '800' }, author: { color: '#B6B8AC', fontSize: 9, marginTop: 4 },
  image: { width: '100%', height: 170, borderRadius: 12, marginTop: 10, backgroundColor: '#222320' },
  content: { color: '#D1D2CA', fontSize: 10, lineHeight: 15, marginTop: 9 },
  reason: { color: '#92948A', fontSize: 9, lineHeight: 14, marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: '#30312C' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 13 },
  secondary: { paddingHorizontal: 11, paddingVertical: 9, borderRadius: 10, backgroundColor: '#292B22', borderWidth: 1, borderColor: '#41452C' },
  secondaryText: { color: '#D5D7CC', fontSize: 9, fontWeight: '700' },
  remove: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: '#34201B', borderWidth: 1, borderColor: '#5B382D' },
  removeText: { color: '#F0A18B', fontSize: 9, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  empty: { padding: 18, borderRadius: 16, backgroundColor: '#1A1B19', borderWidth: 1, borderColor: '#30312C', marginTop: 8, gap: 8 },
  emptyTitle: { color: '#F3F4EE', fontSize: 14, fontWeight: '800' }, muted: { color: '#92948A', fontSize: 10, lineHeight: 15 },
  primary: { alignSelf: 'flex-start', backgroundColor: '#E8FF64', borderRadius: 11, paddingHorizontal: 14, paddingVertical: 10, marginTop: 4 },
  primaryText: { color: '#202119', fontSize: 9, fontWeight: '800' },
});
