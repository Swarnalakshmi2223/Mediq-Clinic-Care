import React, { useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '../tokens';

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
  leftIcon?: keyof typeof MaterialIcons.glyphMap;
  rightElement?: React.ReactNode;
}

export function TextField({
  label,
  error,
  helperText,
  leftIcon,
  rightElement,
  style,
  multiline,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputBox,
          multiline && styles.inputBoxMultiline,
          focused && styles.inputFocused,
          error ? styles.inputError : undefined,
        ]}
      >
        {leftIcon ? (
          <MaterialIcons
            name={leftIcon}
            size={18}
            color={focused ? colors.primary : colors.outline}
            style={styles.leftIcon}
          />
        ) : null}
        <TextInput
          placeholderTextColor={colors.outline}
          multiline={multiline}
          style={[
            styles.input,
            multiline && styles.inputMultiline,
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
            style,
          ]}
          accessibilityLabel={label}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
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
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    overflow: 'hidden',
  },
  inputBoxMultiline: {
    minHeight: 92,
    alignItems: 'flex-start',
    paddingVertical: 10,
  },
  inputFocused: {
    borderColor: colors.primary,
    borderWidth: 1.5,
    backgroundColor: colors.surfaceLowest,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 0 0 3px rgba(30, 95, 214, 0.12)' } as object)
      : {}),
  },
  inputError: {
    borderColor: colors.error,
    backgroundColor: colors.errorContainer,
  },
  leftIcon: {
    marginRight: spacing.sm,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_TARGET_MIN - 2,
    backgroundColor: 'transparent',
    ...typography.bodyMd,
    color: colors.textPrimary,
  },
  inputMultiline: {
    minHeight: 72,
    textAlignVertical: 'top',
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
