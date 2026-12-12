import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { spacing } from '../tokens';

export function SplitRow({
  left,
  right,
  leftWeight = 7,
  rightWeight = 5,
}: {
  left: React.ReactNode;
  right: React.ReactNode;
  leftWeight?: number;
  rightWeight?: number;
}) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;

  if (!isDesktop) {
    return (
      <View style={styles.stack}>
        {left}
        {right}
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <View style={{ flex: leftWeight, minWidth: 0, gap: spacing.lg }}>{left}</View>
      <View style={{ flex: rightWeight, minWidth: 0, gap: spacing.lg }}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.lg,
  },
});
