import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useAppLanguage } from './locale';

const titles = {
  today: { es: 'Hoy', en: 'Today', fr: 'Aujourd’hui', de: 'Heute', it: 'Oggi', pt: 'Hoje' },
  streak: { es: 'Racha', en: 'Streak', fr: 'Série', de: 'Serie', it: 'Serie', pt: 'Sequência' },
  progress: { es: 'Progreso', en: 'Progress', fr: 'Progrès', de: 'Fortschritt', it: 'Progressi', pt: 'Progresso' },
  analysis: { es: 'Análisis', en: 'Analysis', fr: 'Analyse', de: 'Analyse', it: 'Analisi', pt: 'Análise' },
  profile: { es: 'Perfil', en: 'Profile', fr: 'Profil', de: 'Profil', it: 'Profilo', pt: 'Perfil' },
  friends: { es: 'Amigos', en: 'Friends', fr: 'Amis', de: 'Freunde', it: 'Amici', pt: 'Amigos' },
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
      <Tabs.Screen name="explore" options={{ title: titles.streak[language], tabBarIcon: ({ focused }) => <TabGlyph glyph="◷" focused={focused} /> }} />
      <Tabs.Screen name="analysis" options={{ title: titles.progress[language], tabBarIcon: ({ focused }) => <TabGlyph glyph="▥" focused={focused} /> }} />
      <Tabs.Screen name="social" options={{ title: 'Social', tabBarIcon: ({ focused }) => <TabGlyph glyph="◎" focused={focused} /> }} />
      <Tabs.Screen name="friends" options={{ title: titles.friends[language], tabBarIcon: ({ focused }) => <TabGlyph glyph="♧" focused={focused} /> }} />
      <Tabs.Screen name="profile" options={{ title: titles.profile[language], tabBarIcon: ({ focused }) => <TabGlyph glyph="◉" focused={focused} /> }} />
      <Tabs.Screen name="privacy" options={{ href: null }} />
      <Tabs.Screen name="micronutrients" options={{ href: null }} />
      <Tabs.Screen name="moderation" options={{ href: null }} />
      <Tabs.Screen name="_sitemap" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 'calc(8px + env(safe-area-inset-bottom, 0px))',
    height: 64,
    paddingTop: 0,
    paddingBottom: 0,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: 32,
    elevation: 0,
    shadowColor: '#000000',
    shadowOpacity: 0.38,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
  },
  glassBackground: {
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(25, 27, 24, 0.72)',
    backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(174,181,166,0.12) 38%, rgba(21,23,20,0.78) 100%)',
    backdropFilter: 'blur(34px) saturate(190%)',
    WebkitBackdropFilter: 'blur(34px) saturate(190%)',
  } as any,
  glassHighlight: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.32)' },
  glassLowerSheen: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.05)' },
  glassEdge: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 32, borderWidth: 1, borderColor: 'rgba(255,255,255,0.035)' },
  item: { alignItems: 'center', justifyContent: 'center', paddingTop: 0, paddingBottom: 4 },
  glyph: { color: '#A3A69C', fontSize: 20, lineHeight: 24, textAlign: 'center' },
  glyphActive: { color: '#E8FF64' },
  label: { fontSize: 9, lineHeight: 12, fontWeight: '600', marginBottom: 0 },
});
