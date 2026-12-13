import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '../tokens';

export interface SelectOption {
  label: string;
  value: string;
}

interface SelectFieldProps {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder = 'Select an option',
}: SelectFieldProps) {
  const [open, setOpen] = useState(false);
  const selectedLabel = options.find((option) => option.value === value)?.label;

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((prev) => !prev)}
        style={(state) => {
          const hovered = (state as { hovered?: boolean }).hovered;
          return [
            styles.field,
            open && styles.fieldOpen,
            hovered && !open && styles.fieldHover,
            Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
          ];
        }}
      >
        <Text numberOfLines={1} style={[styles.value, !selectedLabel && styles.placeholder]}>
          {selectedLabel ?? placeholder}
        </Text>
        <MaterialIcons
          name={open ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
          size={20}
          color={open ? colors.primary : colors.outline}
        />
      </Pressable>

      {open ? (
        <View style={styles.dropdownMenu}>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="menuitem"
                accessibilityState={{ selected }}
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                style={(state) => {
                  const hovered = (state as { hovered?: boolean }).hovered;
                  return [
                    styles.option,
                    selected && styles.optionSelected,
                    !selected && hovered && styles.optionHover,
                    Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                  ];
                }}
              >
                <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                  {option.label}
                </Text>
                {selected ? (
                  <MaterialIcons name="check" size={17} color={colors.primary} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 6 },
  label: { ...typography.labelMd, color: colors.textPrimary },
  field: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  fieldHover: {
    borderColor: colors.outline,
  },
  fieldOpen: {
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  value: { ...typography.bodyMd, color: colors.textPrimary, flex: 1 },
  placeholder: { color: colors.outline },
  dropdownMenu: {
    backgroundColor: colors.surfaceLowest,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 4,
    gap: 2,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 10px 24px -6px rgba(15, 23, 42, 0.14)' } as object)
      : { elevation: 4 }),
  },
  option: {
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: radii.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  optionHover: {
    backgroundColor: colors.surfaceHover,
  },
  optionSelected: {
    backgroundColor: colors.primarySoft,
  },
  optionText: {
    ...typography.bodySm,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  optionTextSelected: {
    color: colors.primary,
    fontWeight: '600',
  },
});
