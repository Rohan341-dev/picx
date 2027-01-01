import { Tabs } from 'expo-router';
import { Text } from 'react-native';

import { useThemeColors } from '@/hooks/use-theme';

export default function AppTabsLayout() {
  const colors = useThemeColors();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTitleStyle: { color: colors.text, fontWeight: '700' },
        headerShadowVisible: false,
        tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'picX',
          tabBarLabel: 'Chats',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>💬</Text>,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>⚙️</Text>,
        }}
      />
      {/* Auxiliary screens — reachable from the Chats/Settings entry points. */}
      <Tabs.Screen name="friends" options={{ href: null, title: 'Find Friends' }} />
      <Tabs.Screen name="requests" options={{ href: null, title: 'Requests' }} />
    </Tabs>
  );
}
