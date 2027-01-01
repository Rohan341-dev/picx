import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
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
      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>ACCOUNT</Text>
      <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.border }]}>
        {error ? (
          <Text style={{ color: colors.danger }}>{error}</Text>
        ) : user ? (
          <View style={styles.userRow}>
            <Avatar name={user.username} size={52} />
            <View style={styles.userInfo}>
              <Text style={[styles.username, { color: colors.text }]}>{user.username}</Text>
              <Text style={[styles.email, { color: colors.textSecondary }]}>{user.email}</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                Joined {new Date(user.date_joined).toLocaleDateString()}
              </Text>
            </View>
          </View>
        ) : (
          <Text style={{ color: colors.textSecondary }}>Loading…</Text>
        )}
      </View>

      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>FRIENDS</Text>
      <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.border }]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(app)/friends')}
          style={styles.linkRow}
        >
          <Text style={[styles.body, { color: colors.text }]}>Find Friends</Text>
          <Text style={[styles.chevron, { color: colors.textSecondary }]}>›</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(app)/requests')}
          style={styles.linkRow}
        >
          <Text style={[styles.body, { color: colors.text }]}>Friend requests</Text>
          <Text style={[styles.chevron, { color: colors.textSecondary }]}>›</Text>
        </Pressable>
      </View>

      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>SESSION</Text>
      <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.border }]}>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Log out of this device. You will need your password to log back in.
        </Text>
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
  username: { fontSize: 17, fontWeight: '700' },
  email: { fontSize: 14 },
  meta: { fontSize: 12 },
  body: { fontSize: 14, lineHeight: 20 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
  chevron: { fontSize: 20, lineHeight: 20 },
  logoutButton: { alignSelf: 'flex-start', minWidth: 140 },
});
