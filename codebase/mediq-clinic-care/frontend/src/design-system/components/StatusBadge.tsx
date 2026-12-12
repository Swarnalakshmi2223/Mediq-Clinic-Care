import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radii, spacing, typography } from '../tokens';

export type BadgeTone = 'success' | 'warning' | 'error' | 'info' | 'teal' | 'neutral';

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  icon: keyof typeof MaterialIcons.glyphMap;
}

export function StatusBadge({ label, tone = 'info', icon }: StatusBadgeProps) {
  const palette = {
    success: {
      bg: colors.successContainer,
      border: colors.successBorder,
      fg: colors.onSuccessContainer,
    },
    warning: {
      bg: colors.warningContainer,
      border: colors.warningBorder,
      fg: colors.onWarningContainer,
    },
    error: {
      bg: colors.errorContainer,
      border: colors.errorBorder,
      fg: colors.onErrorContainer,
    },
    info: {
      bg: colors.infoContainer,
      border: colors.infoBorder,
      fg: colors.onInfoContainer,
    },
    teal: {
      bg: colors.tertiaryContainer,
      border: '#99E2E2',
      fg: colors.onTertiaryContainer,
    },
    neutral: {
      bg: colors.surfaceMuted,
      border: colors.border,
      fg: colors.textSecondary,
    },
  }[tone];

  return (
    <View
      accessibilityRole="text"
      style={[
        styles.badge,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <MaterialIcons name={icon} size={14} color={palette.fg} />
      <Text numberOfLines={1} style={[styles.text, { color: palette.fg }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 0,
    gap: 5,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  text: {
    ...typography.labelSm,
  },
});
