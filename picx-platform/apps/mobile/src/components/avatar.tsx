import { StyleSheet, Text, View } from 'react-native';

import { initialsOf } from '@picx/shared-utils';

const PALETTE = [
  { background: '#dbeafe', color: '#1e40af' },
  { background: '#e0f2fe', color: '#075985' },
  { background: '#e0e7ff', color: '#3730a3' },
] as const;

function colorFor(seed: string) {
  let hash = 0;
  for (const char of seed) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length]!;
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const palette = colorFor(name);
  return (
    <View
      accessibilityLabel={`${name} avatar`}
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: palette.background },
      ]}
    >
      <Text style={[styles.text, { color: palette.color, fontSize: size * 0.36 }]}>
        {initialsOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  text: { fontWeight: '700' },
});
