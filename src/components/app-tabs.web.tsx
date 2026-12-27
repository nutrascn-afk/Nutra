import { Tabs } from 'expo-router';
import { Animated, Pressable, Text, View } from 'react-native';
import { useEffect, useRef } from 'react';
import { useAppLanguage } from './locale';

function HomeGlyph({ color }: { color: string }) {
  return <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ position: 'absolute', top: 3, width: 13, height: 13, borderLeftWidth: 2, borderTopWidth: 2, borderColor: color, transform: [{ rotate: '45deg' }] }} />
    <View style={{ position: 'absolute', bottom: 3, width: 15, height: 11, borderWidth: 2, borderBottomWidth: 0, borderColor: color, borderTopLeftRadius: 2, borderTopRightRadius: 2 }} />
  </View>;
}
function PeopleGlyph({ color }: { color: string }) {
  return <View style={{ width: 24, height: 24, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 2 }}>
    <View style={{ alignItems: 'center', width: 11 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} /><View style={{ width: 11, height: 8, marginTop: 2, borderTopLeftRadius: 7, borderTopRightRadius: 7, backgroundColor: color }} /></View>
    <View style={{ alignItems: 'center', width: 11, marginTop: 3 }}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} /><View style={{ width: 10, height: 7, marginTop: 2, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: color }} /></View>
  </View>;
}
function ProgressGlyph({ color }: { color: string }) {
  return <View style={{ width: 24, height: 24, justifyContent: 'flex-end', paddingBottom: 3 }}>
    <View style={{ position: 'absolute', left: 3, top: 3, width: 17, height: 14, borderLeftWidth: 1.5, borderBottomWidth: 1.5, borderColor: color }} />
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 14, marginHorizontal: 6 }}>
      <View style={{ width: 3, height: 6, borderRadius: 1, backgroundColor: color }} /><View style={{ width: 3, height: 10, borderRadius: 1, backgroundColor: color }} /><View style={{ width: 3, height: 13, borderRadius: 1, backgroundColor: color }} />
    </View>
  </View>;
}
function ProfileGlyph({ color }: { color: string }) {
  return <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.7, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color, marginTop: 1 }} /><View style={{ width: 11, height: 6, marginTop: 2, borderTopLeftRadius: 7, borderTopRightRadius: 7, backgroundColor: color }} />
  </View>;
}

function TabItem({ route, state, descriptors, navigation }: any) {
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
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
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
      {routes.map((route: any) => <TabItem key={route.key} route={route} state={props.state} descriptors={props.descriptors} navigation={props.navigation} />)}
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
