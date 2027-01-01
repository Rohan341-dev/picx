import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useThemeColors } from '@/hooks/use-theme';

export default function ChatScreen() {
  const colors = useThemeColors();
  const { id, username } = useLocalSearchParams<{ id?: string; username?: string }>();

  return (
    <Screen>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.backgroundElement, borderColor: colors.border },
        ]}
      >
        <ThemedText type="smallBold">
          {username ? `Chat with @${username}` : 'Conversation'}
        </ThemedText>
        {id ? (
          <ThemedText type="small" themeColor="textSecondary">
            Conversation {id}
          </ThemedText>
        ) : null}
        <ThemedText type="small" themeColor="textSecondary">
          Messaging and end-to-end encryption ship in the next phase — this
          conversation is ready for them.
        </ThemedText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 8 },
});
