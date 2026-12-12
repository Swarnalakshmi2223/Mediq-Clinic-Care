import React from 'react';
import { Platform, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radii, shadows, spacing } from '../tokens';

interface CardProps {
  children: React.ReactNode;
  variant?: 'elevated' | 'soft' | 'warning' | 'highlight' | 'tinted';
  padding?: 'sm' | 'md' | 'lg';
  fullHeight?: boolean;
  style?: ViewStyle;
}

export function Card({
  children,
  variant = 'elevated',
  padding = 'lg',
  fullHeight = false,
  style,
}: CardProps) {
  const variantStyle =
    variant === 'soft'
      ? styles.soft
      : variant === 'tinted'
        ? styles.tinted
        : variant === 'warning'
          ? styles.warning
          : variant === 'highlight'
            ? styles.highlight
            : styles.elevated;

  const padValue =
    padding === 'sm' ? spacing.md : padding === 'md' ? spacing.md + 4 : spacing.lg;

  return (
    <View
      style={[
        styles.base,
        variantStyle,
        { padding: padValue },
        fullHeight && styles.fullHeight,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.lg,
    borderWidth: 1,
    gap: spacing.md,
    ...(Platform.OS === 'web' ? ({ boxSizing: 'border-box' } as object) : {}),
  },
  fullHeight: {
    flex: 1,
  },
  elevated: {
    backgroundColor: colors.surfaceLowest,
    borderColor: colors.border,
    ...shadows.card,
  },
  soft: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
  },
  tinted: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.infoBorder,
  },
  warning: {
    backgroundColor: colors.warningContainer,
    borderColor: colors.warningBorder,
  },
  highlight: {
    backgroundColor: colors.surfaceLowest,
    borderColor: colors.primary,
    borderWidth: 1.5,
    ...shadows.elevated,
  },
});
