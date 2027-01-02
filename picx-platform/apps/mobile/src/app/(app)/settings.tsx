import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { useThemeColors } from '@/hooks/use-theme';
import { apiRequest } from '@/lib/api-client';
import { clearToken } from '@/lib/auth';
import type { UserDTO } from '@picx/api-types';

export default function SettingsScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const [user, setUser] = useState<UserDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<UserDTO>('/auth/me/', { signal: controller.signal })
      .then(setUser)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'Could not load your account.');
        }
      });
    return () => controller.abort();
  }, []);

  async function handleLogout() {
    try {
      await apiRequest<void>('/auth/logout/', { method: 'POST' });
    } catch {
      // Token may already be invalid; clear locally regardless.
    }
    await clearToken();
    router.replace('/(auth)/login');
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ThemedText
        type="small"
        themeColor="textSecondary"
        accessibilityRole="header"
        style={styles.sectionTitle}
      >
        ACCOUNT
      </ThemedText>
      <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.border }]}>
        {error ? (
          <ThemedText type="small" style={{ color: colors.danger }}>
            {error}
          </ThemedText>
        ) : user ? (
          <View style={styles.userRow}>
            <Avatar name={user.username} size={52} />
            <View style={styles.userInfo}>
              <ThemedText type="smallBold" style={styles.username}>
                {user.username}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {user.email}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.meta}>
                Joined {new Date(user.date_joined).toLocaleDateString()}
              </ThemedText>
            </View>
          </View>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Loading…
          </ThemedText>
        )}
      </View>

      <ThemedText
        type="small"
        themeColor="textSecondary"
        accessibilityRole="header"
        style={styles.sectionTitle}
      >
        FRIENDS
      </ThemedText>
      <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Find Friends"
          onPress={() => router.push('/(app)/friends')}
          style={({ pressed }) => [
            styles.linkRow,
            pressed && { opacity: 0.7 },
          ]}
        >
          <ThemedText type="small">Find Friends</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.chevron}>
            ›
          </ThemedText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Friend requests"
          onPress={() => router.push('/(app)/requests')}
          style={({ pressed }) => [
            styles.linkRow,
            pressed && { opacity: 0.7 },
          ]}
        >
          <ThemedText type="small">Friend requests</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.chevron}>
            ›
          </ThemedText>
        </Pressable>
      </View>

      <ThemedText
        type="small"
        themeColor="textSecondary"
        accessibilityRole="header"
        style={styles.sectionTitle}
      >
        SESSION
      </ThemedText>
      <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.border }]}>
        <ThemedText type="small" themeColor="textSecondary">
          Log out of this device. You will need your password to log back in.
        </ThemedText>
        <Button label="Log out" variant="danger" onPress={handleLogout} style={styles.logoutButton} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 8 },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 1, marginTop: 8 },
  card: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 12 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  userInfo: { gap: 2 },
  username: { fontSize: 17, lineHeight: 24, fontWeight: '700' },
  meta: { fontSize: 12, lineHeight: 18 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingVertical: 4,
  },
  chevron: { fontSize: 20, lineHeight: 20 },
  logoutButton: { alignSelf: 'flex-start', minWidth: 140 },
});
