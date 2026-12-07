import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useAppLanguage } from './locale';

const titles = {
  today: { es: 'Hoy', en: 'Today', fr: 'Aujourd’hui', de: 'Heute', it: 'Oggi', pt: 'Hoje' },
  progress: { es: 'Progreso', en: 'Progress', fr: 'Progrès', de: 'Fortschritt', it: 'Progressi', pt: 'Progresso' },
  analysis: { es: 'Análisis', en: 'Analysis', fr: 'Analyse', de: 'Analyse', it: 'Analisi', pt: 'Análise' },
  profile: { es: 'Perfil', en: 'Profile', fr: 'Profil', de: 'Profil', it: 'Profilo', pt: 'Perfil' },
};

function TabGlyph({ glyph, focused }: { glyph: string; focused: boolean }) {
  return <Text style={[styles.glyph, focused && styles.glyphActive]}>{glyph}</Text>;
}

function GlassBackground() {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glassBackground as any]}><View style={styles.glassHighlight} /><View style={styles.glassLowerSheen} /><View style={styles.glassEdge} /></View>;
}

export default function AppTabsWeb() {
  const language = useAppLanguage();
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: '#E8FF64',
      tabBarInactiveTintColor: '#A3A69C',
      tabBarBackground: GlassBackground,
      tabBarStyle: styles.tabBar,
      tabBarLabelStyle: styles.label,
      tabBarItemStyle: styles.item,
    }}>
      <Tabs.Screen name="index" options={{ title: titles.today[language], tabBarIcon: ({ focused }) => <TabGlyph glyph="⌂" focused={focused} /> }} />
      <Tabs.Screen name="explore" options={{ title: titles.progress[language], tabBarIcon: ({ focused }) => <TabGlyph glyph="◷" focused={focused} /> }} />
      <Tabs.Screen name="micronutrients" options={{ title: 'Micros', tabBarIcon: ({ focused }) => <TabGlyph glyph="▥" focused={focused} /> }} />
      <Tabs.Screen name="social" options={{ title: 'Social', tabBarIcon: ({ focused }) => <TabGlyph glyph="◎" focused={focused} /> }} />
      <Tabs.Screen name="profile" options={{ title: titles.profile[language], tabBarIcon: ({ focused }) => <TabGlyph glyph="◉" focused={focused} /> }} />
      <Tabs.Screen name="privacy" options={{ href: null }} />
      <Tabs.Screen name="analysis" options={{ href: null }} />
      <Tabs.Screen name="moderation" options={{ href: null }} />
      <Tabs.Screen name="_sitemap" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)',
    height: 72,
    paddingTop: 8,
    paddingBottom: 6,
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    borderRadius: 28,
    overflow: 'hidden',
    elevation: 0,
    shadowColor: '#000000',
    shadowOpacity: 0.32,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 7 },
  },
  glassBackground: {
    backgroundColor: 'rgba(45, 47, 43, 0.46)',
    backgroundImage: 'radial-gradient(ellipse at 50% -18%, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0) 58%), linear-gradient(180deg, rgba(255,255,255,0.15) 0%, rgba(255,255,255,0.035) 44%, rgba(12,13,12,0.21) 100%)',
    borderRadius: 28,
    backdropFilter: 'blur(38px) saturate(210%)',
    WebkitBackdropFilter: 'blur(38px) saturate(210%)',
  } as any,
  glassHighlight: { position: 'absolute', top: 1, left: 24, right: 24, height: 1, backgroundColor: 'rgba(255,255,255,0.48)' },
  glassLowerSheen: { position: 'absolute', left: 28, right: 28, bottom: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.09)' },
  glassEdge: { position: 'absolute', top: 1, left: 1, right: 1, bottom: 1, borderRadius: 27, borderWidth: 1, borderColor: 'rgba(255,255,255,0.055)' },
  item: { paddingTop: 2 },
  glyph: { color: '#A3A69C', fontSize: 20, lineHeight: 24, textAlign: 'center' },
  glyphActive: { color: '#E8FF64' },
  label: { fontSize: 9, lineHeight: 12, fontWeight: '600', marginBottom: 1 },
});
