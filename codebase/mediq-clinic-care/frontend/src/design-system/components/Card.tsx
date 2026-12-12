import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radii, spacing } from '../tokens';

interface CardProps {
  children: React.ReactNode;
  variant?: 'elevated' | 'soft' | 'warning' | 'highlight';
  style?: ViewStyle;
}

export function Card({ children, variant = 'elevated', style }: CardProps) {
  const variantStyle =
    variant === 'soft'
      ? styles.soft
      : variant === 'warning'
        ? styles.warning
        : variant === 'highlight'
          ? styles.highlight
          : styles.elevated;

  return <View style={[styles.base, variantStyle, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    gap: spacing.md,
  },
  elevated: {
    backgroundColor: colors.surfaceLowest,
    borderColor: colors.border,
    shadowColor: '#001945',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  soft: {
    backgroundColor: colors.surfaceLow,
    borderColor: colors.border,
  },
  warning: {
    backgroundColor: colors.warningContainer,
    borderColor: colors.warning,
  },
  highlight: {
    backgroundColor: colors.surfaceLowest,
    borderColor: colors.primary,
    shadowColor: '#001945',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
});
