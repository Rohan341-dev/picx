import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { useThemeColors } from '@/hooks/use-theme';
import {
  acceptFriendRequest,
  fetchReceivedFriendRequests,
  friendErrorMessage,
  rejectFriendRequest,
  searchUsers,
  sendFriendRequest,
  startDirectConversation,
} from '@/lib/friends';
import type { FriendshipStatus, PublicUserDTO } from '@picx/api-types';

const SEARCH_DEBOUNCE_MS = 300;

export default function FindFriendsScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PublicUserDTO[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyUsername, setBusyUsername] = useState<string | null>(null);
  // username (lowercased) → pending received friend-request id.
  const [receivedIds, setReceivedIds] = useState<Record<string, string>>({});

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      fetchReceivedFriendRequests(controller.signal)
        .then((requests) => {
          if (controller.signal.aborted) return;
          const map: Record<string, string> = {};
          for (const request of requests) {
            map[request.sender.username.toLowerCase()] = request.id;
          }
          setReceivedIds(map);
        })
        .catch(() => {
          // Missing ids fall back to the "open the Requests tab" hint.
        });
      return () => controller.abort();
    }, []),
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setError(null);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      searchUsers(trimmed, controller.signal)
        .then((users) => {
          if (controller.signal.aborted) return;
          setResults(users);
          setError(null);
        })
        .catch((cause: unknown) => {
          if (controller.signal.aborted) return;
          setResults([]);
          setError(friendErrorMessage(cause));
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function updateStatus(
    username: string,
    friendship_status: FriendshipStatus,
  ): void {
    setResults((prev) =>
      prev.map((user) =>
        user.username === username ? { ...user, friendship_status } : user,
      ),
    );
  }

  async function handleAdd(user: PublicUserDTO): Promise<void> {
    setBusyUsername(user.username);
    setError(null);
    try {
      await sendFriendRequest(user.username);
      updateStatus(user.username, 'request_sent');
    } catch (cause) {
      setError(friendErrorMessage(cause));
    } finally {
      setBusyUsername(null);
    }
  }

  async function handleRespond(
    user: PublicUserDTO,
    action: 'accept' | 'reject',
  ): Promise<void> {
    const key = user.username.toLowerCase();
    const requestId = receivedIds[key];
    if (!requestId) return;
    setBusyUsername(user.username);
    setError(null);
    try {
      if (action === 'accept') {
        await acceptFriendRequest(requestId);
        updateStatus(user.username, 'friends');
      } else {
        await rejectFriendRequest(requestId);
        updateStatus(user.username, 'none');
      }
      setReceivedIds((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } catch (cause) {
      setError(friendErrorMessage(cause));
    } finally {
      setBusyUsername(null);
    }
  }

  async function handleAddChat(user: PublicUserDTO): Promise<void> {
    setBusyUsername(user.username);
    setError(null);
    try {
      const conversation = await startDirectConversation(user.username);
      router.push({
        pathname: '/chat',
        params: { id: conversation.id, username: user.username },
      });
    } catch (cause) {
      setError(friendErrorMessage(cause));
    } finally {
      setBusyUsername(null);
    }
  }

  function renderActions(user: PublicUserDTO) {
    const busy = busyUsername === user.username;
    const requestId = receivedIds[user.username.toLowerCase()];

    switch (user.friendship_status) {
      case 'none':
        return (
          <Button
            label="Add Friend"
            loading={busy}
            onPress={() => void handleAdd(user)}
            style={styles.rowButton}
          />
        );
      case 'request_sent':
        return (
          <Button
            label="Request Sent"
            disabled
            onPress={() => undefined}
            style={styles.rowButton}
          />
        );
      case 'request_received':
        if (!requestId) {
          return (
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push('/(app)/requests')}
            >
              <ThemedText type="smallBold" themeColor="textSecondary">
                Open the Requests tab to respond.
              </ThemedText>
            </Pressable>
          );
        }
        return (
          <View style={styles.respondRow}>
            <Button
              label="Reject"
              variant="secondary"
              loading={busy}
              onPress={() => void handleRespond(user, 'reject')}
              style={styles.rowButton}
            />
            <Button
              label="Accept"
              loading={busy}
              onPress={() => void handleRespond(user, 'accept')}
              style={styles.rowButton}
            />
          </View>
        );
      case 'friends':
        return (
          <Button
            label="Add Chat"
            variant="secondary"
            loading={busy}
            onPress={() => void handleAddChat(user)}
            style={styles.rowButton}
          />
        );
      default:
        // blocked / blocked_by_them / self
        return (
          <Button
            label="Unavailable"
            disabled
            onPress={() => undefined}
            style={styles.rowButton}
          />
        );
    }
  }

  const trimmed = query.trim();
  const showEmpty = Boolean(trimmed) && !searching && !error && results.length === 0;

  return (
    <Screen>
      <TextField
        label="Search people"
        value={query}
        onChangeText={setQuery}
        placeholder="Username or name"
        hint={
          trimmed
            ? undefined
            : 'Find people by username or display name.'
        }
      />

      {error ? (
        <ThemedText type="small" style={{ color: colors.danger }}>
          {error}
        </ThemedText>
      ) : null}
      {searching ? (
        <ThemedText type="small" themeColor="textSecondary">
          Searching…
        </ThemedText>
      ) : null}
      {showEmpty ? (
        <ThemedText type="small" themeColor="textSecondary">
          No users found for “{trimmed}”.
        </ThemedText>
      ) : null}

      <View style={styles.list}>
        {results.map((user) => (
          <View
            key={user.id}
            style={[
              styles.row,
              { backgroundColor: colors.backgroundElement, borderColor: colors.border },
            ]}
          >
            <View style={styles.rowHeader}>
              <Avatar name={user.display_name || user.username} size={44} />
              <View style={styles.rowNames}>
                <ThemedText type="smallBold" numberOfLines={1}>
                  {user.display_name}
                </ThemedText>
                <ThemedText
                  type="small"
                  themeColor="textSecondary"
                  numberOfLines={1}
                >
                  @{user.username}
                </ThemedText>
              </View>
            </View>
            <View style={styles.rowActions}>{renderActions(user)}</View>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  row: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowNames: { flex: 1, gap: 2 },
  rowActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  respondRow: { flexDirection: 'row', gap: 8 },
  rowButton: { minHeight: 40, paddingHorizontal: 14, paddingVertical: 8 },
});
