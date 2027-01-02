import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { SkeletonBlock } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { useThemeColors } from '@/hooks/use-theme';
import { apiRequest } from '@/lib/api-client';
import {
  conversationActivityAt,
  fetchConversations,
  peerOf,
} from '@/lib/conversations';
import { formatRelativeTime } from '@picx/shared-utils';
import type { ConversationDTO, UserDTO } from '@picx/api-types';

export default function ChatsScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const [user, setUser] = useState<UserDTO | null>(null);
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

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

  const load = useCallback(async (signal?: AbortSignal): Promise<void> => {
    try {
      const list = await fetchConversations(signal);
      if (signal?.aborted) return;
      setConversations(list);
      setError(null);
    } catch (cause) {
      if (signal?.aborted) return;
      setError(
        cause instanceof Error ? cause.message : 'Could not load your conversations.',
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      void load(controller.signal);
      return () => controller.abort();
    }, [load]),
  );

  function handleRefresh(): void {
    setRefreshing(true);
    void load().finally(() => setRefreshing(false));
  }

  const needle = query.trim().toLowerCase();
  const visible = needle
    ? conversations.filter((conversation) => {
        const peer = peerOf(conversation, user?.id ?? null);
        return peer !== null && peer.username.toLowerCase().includes(needle);
      })
    : conversations;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {error ? (
          <ThemedText type="small" style={{ color: colors.danger }}>
            {error}
          </ThemedText>
        ) : null}

        {user ? (
          <View style={styles.userRow}>
            <Avatar name={user.username} />
            <ThemedText type="default" style={styles.username}>
              {user.username}
            </ThemedText>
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

        {loading && conversations.length === 0 ? (
          <View
            style={styles.list}
            accessible
            accessibilityLabel="Loading conversations"
          >
            {[0, 1, 2, 3].map((index) => (
              <View
                key={index}
                style={[
                  styles.row,
                  {
                    backgroundColor: colors.backgroundElement,
                    borderColor: colors.border,
                  },
                ]}
              >
                <SkeletonBlock width={44} height={44} radius={22} />
                <View style={styles.rowNames}>
                  <SkeletonBlock width="55%" height={14} />
                  <SkeletonBlock width="32%" height={12} />
                </View>
              </View>
            ))}
          </View>
        ) : conversations.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.backgroundElement, borderColor: colors.border },
            ]}
          >
            <ThemedText type="smallBold">No conversations yet</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.emptyBody}>
              Find Friends to start a chat — your conversations will show up
              here.
            </ThemedText>
            <Button
              label="Find Friends"
              variant="secondary"
              onPress={() => router.push('/(app)/friends')}
              style={styles.rowButton}
            />
          </View>
        ) : (
          <>
            <View style={styles.searchRow}>
              <TextInput
                style={[
                  styles.searchInput,
                  {
                    backgroundColor: colors.backgroundElement,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
                value={query}
                onChangeText={setQuery}
                placeholder="Search chats"
                placeholderTextColor={colors.textSecondary}
                accessibilityLabel="Search chats"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
              />
              {query.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => setQuery('')}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.clearButton,
                    { backgroundColor: colors.backgroundSelected },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <ThemedText type="smallBold">✕</ThemedText>
                </Pressable>
              ) : null}
            </View>

            {visible.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                No chats match “{query.trim()}”.
              </ThemedText>
            ) : (
              <View style={styles.list}>
                {visible.map((conversation) => {
                  const peer = peerOf(conversation, user?.id ?? null);
                  if (!peer) return null;
                  return (
                    <Pressable
                      key={conversation.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Chat with ${peer.username}`}
                      onPress={() =>
                        router.push({
                          pathname: '/chat',
                          params: { id: conversation.id, username: peer.username },
                        })
                      }
                      style={({ pressed }) => [
                        styles.row,
                        {
                          backgroundColor: pressed
                            ? colors.backgroundSelected
                            : colors.backgroundElement,
                          borderColor: colors.border,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Avatar name={peer.username} size={44} />
                      <View style={styles.rowNames}>
                        <ThemedText type="smallBold" numberOfLines={1}>
                          {peer.username}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {formatRelativeTime(conversationActivityAt(conversation))}
                        </ThemedText>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 20 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  username: { fontSize: 16, fontWeight: '700' },
  quickRow: { flexDirection: 'row', gap: 12 },
  quickButton: { flex: 1 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  clearButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: 12 },
  row: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 68,
  },
  rowNames: { flex: 1, gap: 2 },
  rowButton: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyBody: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
