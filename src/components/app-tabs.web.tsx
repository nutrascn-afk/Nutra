import { Tabs, useRouter } from 'expo-router';
import { Animated, Pressable, Text, View } from 'react-native';
import { useEffect, useRef } from 'react';
import { useAppLanguage } from './locale';

// Lucide-style SVG artwork keeps the web tab icons crisp at every scale.
function VectorIcon({ color, paths }: { color: string; paths: string }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  const backgroundImage = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  return <View style={{ width: 24, height: 24, backgroundImage, backgroundRepeat: 'no-repeat', backgroundPosition: 'center', backgroundSize: 'contain' } as any} />;
}
function HomeGlyph({ color }: { color: string }) {
  return <VectorIcon color={color} paths={'<path d="m3 10 9-7 9 7"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-7h6v7"/>'} />;
}
function PeopleGlyph({ color }: { color: string }) {
  return <VectorIcon color={color} paths={'<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'} />;
}
function ProgressGlyph({ color }: { color: string }) {
  return <VectorIcon color={color} paths={'<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>'} />;
}
function ProfileGlyph({ color }: { color: string }) {
  return <VectorIcon color={color} paths={'<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>'} />;
}

function TabItem({ route, state, descriptors }: any) {
  const router = useRouter();
  const focused = state.routes[state.index]?.key === route.key;
  const scale = useRef(new Animated.Value(1)).current;
  const options = descriptors[route.key].options;
  const label = options.title ?? route.name;
  useEffect(() => {
    Animated.spring(scale, { toValue: focused ? 1.06 : 1, speed: 22, bounciness: 5, useNativeDriver: true }).start();
  }, [focused, scale]);
  const color = focused ? '#B7F36B' : '#A1A1AA';
  const icon = options.tabBarIcon?.({ focused, color, size: 22 });
  return <Pressable
    accessibilityRole="button"
    accessibilityState={focused ? { selected: true } : {}}
    accessibilityLabel={String(label)}
    onPress={() => {
      if (focused) return;
      const href = route.name === 'index' ? '/' : `/${route.name}`;
      router.navigate(href as any);
    }}
    style={{ flex: 1, flexBasis: 0, minWidth: 0, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 }}
  >
    <Animated.View style={{ width: '100%', alignItems: 'center', justifyContent: 'center', gap: 2, transform: [{ scale }] }}>
      <View style={{ width: 26, height: 24, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <Text numberOfLines={1} style={{ width: '100%', textAlign: 'center', color, fontSize: 10, lineHeight: 13, fontWeight: '600' }}>{label}</Text>
    </Animated.View>
  </Pressable>;
}
function FourTabBar(props: any) {
  const active = props.state.routes[props.state.index]?.name;
  if (active === 'friends' || active === 'explore') return null;
  const order = ['index', 'social', 'analysis', 'profile'];
  const routes = order.map(name => props.state.routes.find((r: any) => r.name === name)).filter(Boolean);
  return <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 8, alignItems: 'center' }}>
    <View style={{ flexDirection: 'row', width: '92%', maxWidth: 340, height: 66, alignItems: 'stretch', padding: 4, backgroundColor: 'rgba(23,25,27,0.98)', borderRadius: 33, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', elevation: 12, shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 16, shadowOffset: { width: 0, height: 5 } }}>
      {routes.map((route: any) => <TabItem key={route.key} route={route} state={props.state} descriptors={props.descriptors} />)}
    </View>
  </View>;
}

export default function AppTabsWeb() {
  const language = useAppLanguage();
  const labels = {
    today: { es: 'Hoy', en: 'Today', fr: 'Aujourd’hui', de: 'Heute', it: 'Oggi', pt: 'Hoje' },
    progress: { es: 'Progreso', en: 'Progress', fr: 'Progrès', de: 'Fortschritt', it: 'Progressi', pt: 'Progresso' },
    profile: { es: 'Perfil', en: 'Profile', fr: 'Profil', de: 'Profil', it: 'Profilo', pt: 'Perfil' },
  };
  return <Tabs tabBar={props => <FourTabBar {...props} />} screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true }}>
    <Tabs.Screen name="index" options={{ title: labels.today[language], tabBarIcon: ({ color }: any) => <HomeGlyph color={color} /> }} />
    <Tabs.Screen name="social" options={{ title: 'Social', tabBarIcon: ({ color }: any) => <PeopleGlyph color={color} /> }} />
    <Tabs.Screen name="analysis" options={{ title: labels.progress[language], tabBarIcon: ({ color }: any) => <ProgressGlyph color={color} /> }} />
    <Tabs.Screen name="explore" options={{ tabBarButton: () => null }} />
    <Tabs.Screen name="friends" options={{ tabBarButton: () => null }} />
    <Tabs.Screen name="profile" options={{ title: labels.profile[language], tabBarIcon: ({ color }: any) => <ProfileGlyph color={color} /> }} />
    <Tabs.Screen name="privacy" options={{ tabBarButton: () => null }} />
    <Tabs.Screen name="micronutrients" options={{ tabBarButton: () => null }} />
    <Tabs.Screen name="moderation" options={{ tabBarButton: () => null }} />
    <Tabs.Screen name="_sitemap" options={{ tabBarButton: () => null }} />
  </Tabs>;
}
