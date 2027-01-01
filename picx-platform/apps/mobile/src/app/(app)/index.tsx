import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { useThemeColors } from '@/hooks/use-theme';
import { apiRequest } from '@/lib/api-client';
import type { UserDTO } from '@picx/api-types';

export default function ChatsScreen() {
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

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {error ? (
        <Text style={[styles.error, { color: colors.danger }]}>{error}</Text>
      ) : user ? (
        <View style={styles.userRow}>
          <Avatar name={user.username} />
          <View>
            <Text style={[styles.username, { color: colors.text }]}>{user.username}</Text>
            <Text style={[styles.email, { color: colors.textSecondary }]}>{user.email}</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.quickRow}>
        <Button
          label="Find Friends"
          variant="secondary"
          onPress={() => router.push('/(app)/friends')}
          style={styles.quickButton}
        />
        <Button
          label="Requests"
          variant="secondary"
          onPress={() => router.push('/(app)/requests')}
          style={styles.quickButton}
        />
      </View>

      <View style={[styles.emptyCard, { backgroundColor: colors.backgroundElement, borderColor: colors.border }]}>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>No conversations yet</Text>
        <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>
          Real-time messaging and end-to-end encrypted private chats ship in the next
          phase. Your account is ready for them.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 20 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  username: { fontSize: 16, fontWeight: '700' },
  email: { fontSize: 14 },
  quickRow: { flexDirection: 'row', gap: 12 },
  quickButton: { flex: 1 },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    marginTop: 24,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyBody: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  error: { fontSize: 14 },
});
