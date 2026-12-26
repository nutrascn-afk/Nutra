import { Tabs } from 'expo-router';
import { Text, View } from 'react-native';
import { useAppLanguage } from './locale';

const titles = {
  today: { es: 'Hoy', en: 'Today', fr: 'Aujourd’hui', de: 'Heute', it: 'Oggi', pt: 'Hoje' },
  progress: { es: 'Progreso', en: 'Progress', fr: 'Progrès', de: 'Fortschritt', it: 'Progressi', pt: 'Progresso' },
  profile: { es: 'Perfil', en: 'Profile', fr: 'Profil', de: 'Profil', it: 'Profilo', pt: 'Perfil' },
};

function HomeGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 2 }}>
      <View style={{ position: 'absolute', top: 3, width: 14, height: 14, borderLeftWidth: 2, borderTopWidth: 2, borderColor: color, transform: [{ rotate: '45deg' }] }} />
      <View style={{ width: 15, height: 12, borderWidth: 2, borderBottomWidth: 0, borderColor: color, borderTopLeftRadius: 2, borderTopRightRadius: 2, alignItems: 'center', justifyContent: 'flex-end' }}>
        <View style={{ width: 4, height: 7, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: color }} />
      </View>
    </View>
  );
}

function PeopleGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 24, height: 24, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 2 }}>
      <View style={{ alignItems: 'center', width: 11 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
        <View style={{ width: 11, height: 8, marginTop: 2, borderTopLeftRadius: 7, borderTopRightRadius: 7, backgroundColor: color }} />
      </View>
      <View style={{ alignItems: 'center', width: 11, marginTop: 3 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
        <View style={{ width: 10, height: 7, marginTop: 2, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: color }} />
      </View>
    </View>
  );
}

function ProgressGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 24, height: 24, justifyContent: 'flex-end', paddingBottom: 3 }}>
      <View style={{ position: 'absolute', left: 3, top: 3, width: 17, height: 14, borderLeftWidth: 1.5, borderBottomWidth: 1.5, borderColor: color }} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 14, marginHorizontal: 6 }}>
        <View style={{ width: 3, height: 6, borderRadius: 1, backgroundColor: color }} />
        <View style={{ width: 3, height: 10, borderRadius: 1, backgroundColor: color }} />
        <View style={{ width: 3, height: 13, borderRadius: 1, backgroundColor: color }} />
      </View>
      <View style={{ position: 'absolute', left: 6, top: 7, width: 13, height: 2, borderRadius: 2, backgroundColor: color, transform: [{ rotate: '-25deg' }] }} />
    </View>
  );
}

function ProfileGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.7, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color, marginTop: 1 }} />
      <View style={{ width: 11, height: 6, marginTop: 2, borderTopLeftRadius: 7, borderTopRightRadius: 7, backgroundColor: color }} />
    </View>
  );
}

export default function AppTabsWeb() {
  const language = useAppLanguage();

  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: ['friends', 'explore'].includes(route.name) ? { display: 'none' } : {
        tabBarActiveTintColor: '#B7F36B',
        tabBarInactiveTintColor: '#A1A1AA',
        tabBarShowLabel: true,
        tabBarLabelStyle: { fontSize: 10, lineHeight: 13, fontWeight: '600', marginBottom: 2 },
        tabBarItemStyle: { minWidth: 0, paddingTop: 5, flex: 1 },
        tabBarStyle: {
          position: 'absolute',
          left: 12,
          right: 12,
          bottom: 8,
          maxWidth: 420,
          alignSelf: 'center',
          height: 66,
          paddingTop: 4,
          paddingBottom: 4,
          paddingHorizontal: 5,
          borderRadius: 33,
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.16)',
          backgroundColor: 'rgba(23,25,27,0.98)',
          elevation: 12,
          shadowColor: '#000000',
          shadowOpacity: 0.32,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 5 },
        },
      })}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: titles.today[language],
          tabBarIcon: ({ color }) => <HomeGlyph color={color} />,
        }}
      />
      <Tabs.Screen
        name="social"
        options={{
          title: 'Social',
          tabBarIcon: ({ color }) => <PeopleGlyph color={color} />,
        }}
      />
      <Tabs.Screen
        name="analysis"
        options={{
          title: titles.progress[language],
          tabBarIcon: ({ color }) => <ProgressGlyph color={color} />,
        }}
      />
      {/* Hide these routes from the bar without disabling their hrefs.
          They remain reachable from the Social and Progress screens. */}
      <Tabs.Screen name="explore" options={{ tabBarButton: () => null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="friends" options={{ tabBarButton: () => null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen
        name="profile"
        options={{
          title: titles.profile[language],
          tabBarIcon: ({ color }) => <ProfileGlyph color={color} />,
        }}
      />
      <Tabs.Screen name="privacy" options={{ tabBarButton: () => null }} />
      <Tabs.Screen name="micronutrients" options={{ tabBarButton: () => null }} />
      <Tabs.Screen name="moderation" options={{ tabBarButton: () => null }} />
      <Tabs.Screen name="_sitemap" options={{ tabBarButton: () => null }} />
    </Tabs>
  );
}
