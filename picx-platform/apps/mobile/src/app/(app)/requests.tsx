import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useThemeColors } from '@/hooks/use-theme';
import {
  acceptFriendRequest,
  cancelFriendRequest,
  fetchFriends,
  fetchReceivedFriendRequests,
  fetchSentFriendRequests,
  friendErrorMessage,
  rejectFriendRequest,
  removeFriend,
  startDirectConversation,
} from '@/lib/friends';
import type { FriendDTO, FriendRequestDTO } from '@picx/api-types';

type Segment = 'received' | 'sent' | 'friends';

const SEGMENTS: { key: Segment; label: string }[] = [
  { key: 'received', label: 'Received' },
  { key: 'sent', label: 'Sent' },
  { key: 'friends', label: 'Friends' },
];

/** react-native-web's Alert is a no-op — fall back to window.confirm. */
function confirmRemove(name: string): Promise<boolean> {
  const message = `Remove ${name} from your friends?`;
  if (Platform.OS === 'web') {
    return Promise.resolve(
      typeof window !== 'undefined' ? window.confirm(message) : false,
    );
  }
  return new Promise<boolean>((resolve) => {
    Alert.alert('Remove friend?', message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Remove', style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

export default function RequestsScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const [segment, setSegment] = useState<Segment>('received');
  const [received, setReceived] = useState<FriendRequestDTO[]>([]);
  const [sent, setSent] = useState<FriendRequestDTO[]>([]);
  const [friends, setFriends] = useState<FriendDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(
    async (target: Segment, signal?: AbortSignal): Promise<void> => {
      setLoading(true);
      setError(null);
      try {
        if (target === 'received') {
          setReceived(await fetchReceivedFriendRequests(signal));
        } else if (target === 'sent') {
          setSent(await fetchSentFriendRequests(signal));
        } else {
          setFriends(await fetchFriends(signal));
        }
      } catch (cause) {
        if (!signal?.aborted) setError(friendErrorMessage(cause));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      void refresh(segment, controller.signal);
      return () => controller.abort();
    }, [segment, refresh]),
  );

  async function runAction(
    id: string,
    action: () => Promise<unknown>,
  ): Promise<void> {
    setBusyId(id);
    setError(null);
    try {
      await action();
      await refresh(segment);
    } catch (cause) {
      setError(friendErrorMessage(cause));
    } finally {
      setBusyId(null);
    }
  }

  async function handleChat(friend: FriendDTO): Promise<void> {
    setBusyId(friend.user.id);
    setError(null);
    try {
      const conversation = await startDirectConversation(friend.user.username);
      router.push({
        pathname: '/chat',
        params: { id: conversation.id, username: friend.user.username },
      });
    } catch (cause) {
      setError(friendErrorMessage(cause));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(friend: FriendDTO): Promise<void> {
    const name = friend.user.display_name || friend.user.username;
    const confirmed = await confirmRemove(name);
    if (!confirmed) return;
    await runAction(friend.user.id, () => removeFriend(friend.user.id));
  }

  function rowCard(children: ReactNode, key: string) {
    return (
      <View
        key={key}
        style={[
          styles.row,
          { backgroundColor: colors.backgroundElement, borderColor: colors.border },
        ]}
      >
        {children}
      </View>
    );
  }

  function requestRow(
    request: FriendRequestDTO,
    other: FriendRequestDTO['sender'],
    meta: string,
    actions: ReactNode,
  ) {
    return rowCard(
      <>
        <View style={styles.rowHeader}>
          <Avatar name={other.display_name || other.username} size={44} />
          <View style={styles.rowNames}>
            <ThemedText type="smallBold" numberOfLines={1}>
              {other.display_name}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              @{other.username}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {meta}
            </ThemedText>
          </View>
        </View>
        <View style={styles.rowActions}>{actions}</View>
      </>,
      request.id,
    );
  }

  function renderList(): ReactNode {
    if (segment === 'received') {
      if (received.length === 0) {
        return (
          <ThemedText type="small" themeColor="textSecondary">
            No pending friend requests.
          </ThemedText>
        );
      }
      return received.map((request) => {
        const busy = busyId === request.id;
        return requestRow(
          request,
          request.sender,
          `Sent ${new Date(request.created_at).toLocaleDateString()}`,
          <>
            <Button
              label="Reject"
              variant="secondary"
              disabled={busy}
              onPress={() => void runAction(request.id, () => rejectFriendRequest(request.id))}
              style={styles.rowButton}
            />
            <Button
              label="Accept"
              loading={busy}
              onPress={() => void runAction(request.id, () => acceptFriendRequest(request.id))}
              style={styles.rowButton}
            />
          </>,
        );
      });
    }

    if (segment === 'sent') {
      if (sent.length === 0) {
        return (
          <ThemedText type="small" themeColor="textSecondary">
            No sent requests yet.
          </ThemedText>
        );
      }
      return sent.map((request) => {
        const busy = busyId === request.id;
        return requestRow(
          request,
          request.recipient,
          `Sent ${new Date(request.created_at).toLocaleDateString()}`,
          <Button
            label="Cancel"
            variant="secondary"
            loading={busy}
            onPress={() => void runAction(request.id, () => cancelFriendRequest(request.id))}
            style={styles.rowButton}
          />,
        );
      });
    }

    if (friends.length === 0) {
      return (
        <View style={styles.empty}>
          <ThemedText type="small" themeColor="textSecondary">
            No friends yet.
          </ThemedText>
          <Button
            label="Find Friends"
            variant="secondary"
            onPress={() => router.push('/(app)/friends')}
            style={styles.rowButton}
          />
        </View>
      );
    }

    return friends.map((friend) => {
      const busy = busyId === friend.user.id;
      const name = friend.user.display_name || friend.user.username;
      return rowCard(
        <>
          <View style={styles.rowHeader}>
            <Avatar name={name} size={44} />
            <View style={styles.rowNames}>
              <ThemedText type="smallBold" numberOfLines={1}>
                {name}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                @{friend.user.username}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Friends since {new Date(friend.since).toLocaleDateString()}
              </ThemedText>
            </View>
          </View>
          <View style={styles.rowActions}>
            <Button
              label="Chat"
              loading={busy}
              onPress={() => void handleChat(friend)}
              style={styles.rowButton}
            />
            <Button
              label="Remove"
              variant="secondary"
              disabled={busy}
              onPress={() => void handleRemove(friend)}
              style={styles.rowButton}
            />
          </View>
        </>,
        friend.user.id,
      );
    });
  }

  return (
    <Screen>
      <View
        style={[
          styles.segments,
          { backgroundColor: colors.backgroundElement, borderColor: colors.border },
        ]}
      >
        {SEGMENTS.map((item) => {
          const active = item.key === segment;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setSegment(item.key)}
              style={[
                styles.segment,
                active && { backgroundColor: colors.backgroundSelected },
              ]}
            >
              <ThemedText
                type="smallBold"
                style={{ color: active ? colors.primary : colors.textSecondary }}
              >
                {item.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {error ? (
        <ThemedText type="small" style={{ color: colors.danger }}>
          {error}
        </ThemedText>
      ) : null}

      {loading ? (
        <ThemedText type="small" themeColor="textSecondary">
          Loading…
        </ThemedText>
      ) : (
        <View style={styles.list}>{renderList()}</View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  segments: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderWidth: 1,
    borderRadius: 12,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingVertical: 10,
    borderRadius: 8,
  },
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
  rowButton: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 16 },
});
