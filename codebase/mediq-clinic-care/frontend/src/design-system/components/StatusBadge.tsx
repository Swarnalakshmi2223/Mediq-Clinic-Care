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
    success: { bg: colors.successContainer, fg: colors.onSuccessContainer },
    warning: { bg: colors.warningContainer, fg: colors.onWarningContainer },
    error: { bg: colors.errorContainer, fg: colors.onErrorContainer },
    info: { bg: colors.infoContainer, fg: colors.onInfoContainer },
    teal: { bg: colors.tertiaryContainer, fg: colors.onTertiaryContainer },
    neutral: { bg: colors.surfaceContainer, fg: colors.textPrimary },
  }[tone];

  return (
    <View
      accessibilityRole="text"
      style={[styles.badge, { backgroundColor: palette.bg }]}
    >
      <MaterialIcons name={icon} size={14} color={palette.fg} />
      <Text style={[styles.text, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  text: {
    ...typography.labelSm,
  },
});
