import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '../tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger' | 'warning';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  icon?: keyof typeof MaterialIcons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  accessibilityLabel,
}: ButtonProps) {
  const isDisabled = disabled || loading;

  const variantColors = {
    primary: {
      bg: colors.primary,
      hoverBg: colors.primaryHover,
      fg: colors.onPrimary,
      border: colors.primary,
    },
    secondary: {
      bg: colors.surfaceLowest,
      hoverBg: colors.surfaceHover,
      fg: colors.textPrimary,
      border: colors.borderStrong,
    },
    tertiary: {
      bg: 'transparent',
      hoverBg: colors.surfaceHover,
      fg: colors.primary,
      border: 'transparent',
    },
    danger: {
      bg: colors.error,
      hoverBg: '#A61F24',
      fg: colors.onError,
      border: colors.error,
    },
    warning: {
      bg: colors.warningContainer,
      hoverBg: '#FEF3C7',
      fg: colors.onWarningContainer,
      border: colors.warningBorder,
    },
  }[variant];

  const isSmall = size === 'sm';

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={(state) => {
        const hovered = (state as { hovered?: boolean }).hovered;
        return [
          styles.base,
          isSmall ? styles.sizeSm : styles.sizeMd,
          {
            backgroundColor: hovered && !isDisabled ? variantColors.hoverBg : variantColors.bg,
            borderColor: variantColors.border,
            opacity: isDisabled ? 0.52 : state.pressed ? 0.9 : 1,
          },
          Platform.OS === 'web'
            ? ({ cursor: isDisabled ? 'not-allowed' : 'pointer' } as object)
            : null,
          fullWidth && styles.fullWidth,
          style,
        ];
      }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={variantColors.fg} />
      ) : (
        <View style={styles.content}>
          {icon ? (
            <MaterialIcons name={icon} size={isSmall ? 16 : 18} color={variantColors.fg} />
          ) : null}
          <Text
            numberOfLines={1}
            style={[isSmall ? styles.labelSm : styles.labelMd, { color: variantColors.fg }]}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.default,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    flexShrink: 0,
  },
  sizeMd: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: 10,
  },
  sizeSm: {
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  fullWidth: {
    width: '100%',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  labelMd: {
    ...typography.labelLg,
  },
  labelSm: {
    ...typography.labelMd,
  },
});
