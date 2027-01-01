import { StyleSheet, Text, View } from 'react-native';

export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const boxSize = size === 'sm' ? 28 : size === 'lg' ? 44 : 36;
  const fontSize = size === 'sm' ? 12 : size === 'lg' ? 18 : 15;

  return (
    <View style={styles.row}>
      <View
        style={[
          styles.badge,
          { width: boxSize, height: boxSize, borderRadius: boxSize * 0.28 },
        ]}
      >
        <Text style={[styles.badgeText, { fontSize }]}>pX</Text>
      </View>
      <Text style={[styles.wordmark, fontSize === 12 && styles.wordmarkSm]}>
        pic<Text style={styles.accent}>X</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: {
    backgroundColor: '#2563eb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#ffffff', fontWeight: '700' },
  wordmark: { fontSize: 20, fontWeight: '700', color: '#0f172a' },
  wordmarkSm: { fontSize: 16 },
  accent: { color: '#2563eb' },
});
