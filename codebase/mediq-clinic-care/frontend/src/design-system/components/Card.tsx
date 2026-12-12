import React from 'react';
import { Platform, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radii, spacing } from '../tokens';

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
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing.md,
    ...(Platform.OS === 'web' ? ({ boxSizing: 'border-box' } as object) : {}),
  },
  fullHeight: {
    flex: 1,
  },
  elevated: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 1px 2px rgba(15, 39, 76, 0.035)' } as object)
      : { elevation: 1 }),
  },
  soft: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  tinted: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  warning: {
    backgroundColor: colors.warningContainer,
    borderColor: colors.warningBorder,
  },
  highlight: {
    backgroundColor: '#FFFFFF',
    borderColor: colors.primary,
    borderWidth: 1.5,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 6px 18px -4px rgba(30, 95, 214, 0.12)' } as object)
      : { elevation: 3 }),
  },
});
