import React, { useEffect } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radii, spacing, typography } from '../tokens';

interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  loading = false,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, loading, onCancel]);

  const isDanger = tone === 'danger';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <Pressable style={styles.backdrop} onPress={loading ? undefined : onCancel}>
        <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
          <View style={styles.topSection}>
            <View
              style={[
                styles.iconOuterRing,
                {
                  backgroundColor: isDanger ? '#FEF2F2' : '#EFF6FF',
                  borderColor: isDanger ? '#FEE2E2' : '#DBEAFE',
                },
              ]}
            >
              <View
                style={[
                  styles.iconInnerCircle,
                  { backgroundColor: isDanger ? '#FEE2E2' : '#DBEAFE' },
                ]}
              >
                <MaterialIcons
                  name={isDanger ? 'logout' : 'help-outline'}
                  size={22}
                  color={isDanger ? '#DC2626' : colors.primary}
                />
              </View>
            </View>

            <View style={styles.copyWrap}>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.message}>{message}</Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.actions}>
            <Pressable
              disabled={loading}
              onPress={onCancel}
              accessibilityRole="button"
              style={(state) => {
                const hovered = (state as { hovered?: boolean }).hovered;
                return [
                  styles.btnBase,
                  styles.btnCancel,
                  hovered && !loading && styles.btnCancelHover,
                  loading && { opacity: 0.55 },
                  Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                ];
              }}
            >
              <Text style={styles.btnCancelText}>{cancelLabel}</Text>
            </Pressable>

            <Pressable
              disabled={loading}
              onPress={onConfirm}
              accessibilityRole="button"
              style={(state) => {
                const hovered = (state as { hovered?: boolean }).hovered;
                return [
                  styles.btnBase,
                  isDanger ? styles.btnDanger : styles.btnPrimary,
                  hovered && !loading && (isDanger ? styles.btnDangerHover : styles.btnPrimaryHover),
                  loading && { opacity: 0.65 },
                  Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                ];
              }}
            >
              <Text style={styles.btnConfirmText}>
                {loading ? 'Please wait...' : confirmLabel}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(4px)' } as object) : {}),
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surfaceLowest,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.22)' } as object)
      : { elevation: 8 }),
  },
  topSection: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg + 4,
    paddingBottom: spacing.md + 4,
    alignItems: 'center',
    gap: spacing.md,
  },
  iconOuterRing: {
    width: 58,
    height: 58,
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconInnerCircle: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyWrap: {
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
    textAlign: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: '#F8FAFC',
  },
  btnBase: {
    flex: 1,
    height: 42,
    borderRadius: radii.default,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  btnCancel: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
  },
  btnCancelHover: {
    backgroundColor: '#F1F5F9',
  },
  btnCancelText: {
    ...typography.labelMd,
    color: '#334155',
  },
  btnDanger: {
    backgroundColor: '#DC2626',
    borderColor: '#DC2626',
  },
  btnDangerHover: {
    backgroundColor: '#B91C1C',
    borderColor: '#B91C1C',
  },
  btnPrimary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  btnPrimaryHover: {
    backgroundColor: colors.primaryHover,
    borderColor: colors.primaryHover,
  },
  btnConfirmText: {
    ...typography.labelMd,
    color: '#FFFFFF',
  },
});
