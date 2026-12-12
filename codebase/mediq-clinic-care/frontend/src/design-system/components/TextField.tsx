import React from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '../tokens';

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
  rightElement?: React.ReactNode;
}

export function TextField({
  label,
  error,
  helperText,
  rightElement,
  style,
  ...rest
}: TextFieldProps) {
  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputBox, error ? styles.inputError : undefined]}>
        <TextInput
          placeholderTextColor={colors.outline}
          style={[styles.input, style]}
          accessibilityLabel={label}
          {...rest}
        />
        {rightElement ? <View style={styles.rightSlot}>{rightElement}</View> : null}
      </View>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  label: {
    ...typography.labelMd,
    color: colors.textPrimary,
  },
  inputBox: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  inputError: {
    borderColor: colors.error,
    backgroundColor: colors.errorContainer,
  },
  input: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN - 4,
    ...typography.bodyMd,
    color: colors.textPrimary,
  },
  rightSlot: {
    marginLeft: spacing.sm,
  },
  errorText: {
    ...typography.bodySm,
    color: colors.error,
  },
  helperText: {
    ...typography.bodySm,
    color: colors.textSecondary,
  },
});
