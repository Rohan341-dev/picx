import { StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/hooks/use-theme';

export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const colors = useThemeColors();
  const boxSize = size === 'sm' ? 28 : size === 'lg' ? 44 : 36;
  const fontSize = size === 'sm' ? 12 : size === 'lg' ? 18 : 15;

  return (
    <View style={styles.row}>
      <View
        style={[
          styles.badge,
          {
            width: boxSize,
            height: boxSize,
            borderRadius: boxSize * 0.28,
            backgroundColor: colors.primary,
          },
        ]}
      >
        <Text style={[styles.badgeText, { fontSize, color: colors.primaryText }]}>
          pX
        </Text>
      </View>
      <Text style={[styles.wordmark, { color: colors.text }, fontSize === 12 && styles.wordmarkSm]}>
        pic<Text style={{ color: colors.primary }}>X</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontWeight: '700' },
  wordmark: { fontSize: 20, fontWeight: '700' },
  wordmarkSm: { fontSize: 16 },
});
