import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radii, spacing, typography } from '../tokens';
import { Card } from './Card';
import { Button } from './Button';

export function LoadingState({ message = 'Syncing clinic data...' }: { message?: string }) {
  return (
    <Card>
      <View style={styles.skeletonGroup}>
        <View style={[styles.skeletonLine, { width: '65%', height: 20 }]} />
        <View style={[styles.skeletonLine, { width: '35%', height: 34, backgroundColor: colors.surfaceLow }]} />
        <View style={[styles.skeletonLine, { width: '100%', height: 10 }]} />
      </View>
      <Text style={styles.subtitle}>{message}</Text>
    </Card>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <Card style={styles.centered}>
      <MaterialIcons name={icon} size={36} color={colors.primary} />
      <Text style={styles.title}>{title}</Text>
      <Text style={[styles.subtitle, styles.textCenter]}>{description}</Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="primary" />
      ) : null}
    </Card>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  description,
  onRetry,
}: {
  title?: string;
  description: string;
  onRetry?: () => void;
}) {
  return (
    <Card style={styles.errorCard}>
      <View style={styles.row}>
        <MaterialIcons name="error-outline" size={24} color={colors.error} />
        <View style={styles.flexOne}>
          <Text style={[styles.title, { color: colors.onErrorContainer }]}>{title}</Text>
          <Text style={[styles.subtitle, { color: colors.onErrorContainer }]}>{description}</Text>
        </View>
      </View>
      {onRetry ? <Button label="Try Again" onPress={onRetry} variant="secondary" /> : null}
    </Card>
  );
}

export function OfflineBanner({ onRetry }: { onRetry?: () => void }) {
  return (
    <Card variant="warning">
      <View style={styles.row}>
        <MaterialIcons name="wifi-off" size={24} color={colors.onWarningContainer} />
        <View style={styles.flexOne}>
          <Text style={[styles.title, { color: colors.onWarningContainer }]}>
            Connection lost, reconnecting...
          </Text>
          <Text style={[styles.subtitle, { color: colors.onWarningContainer }]}>
            Live queue updates will resume automatically. Medicine reminders stay active.
          </Text>
        </View>
      </View>
      {onRetry ? <Button label="Retry Connection" onPress={onRetry} variant="secondary" /> : null}
    </Card>
  );
}

export function PermissionDeniedView({
  requiredRole,
  onBack,
}: {
  requiredRole: string;
  onBack: () => void;
}) {
  return (
    <Card>
      <View style={styles.row}>
        <MaterialIcons name="lock" size={26} color={colors.error} />
        <View style={styles.flexOne}>
          <Text style={styles.title}>Permission required</Text>
          <Text style={styles.subtitle}>
            This MediQ console is restricted to {requiredRole} accounts.
          </Text>
        </View>
      </View>
      <Button label="Return to Dashboard" onPress={onBack} variant="primary" />
    </Card>
  );
}

const styles = StyleSheet.create({
  skeletonGroup: {
    gap: spacing.sm,
  },
  skeletonLine: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.sm,
  },
  centered: {
    alignItems: 'center',
  },
  title: {
    ...typography.headlineSm,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.bodyMd,
    color: colors.textSecondary,
  },
  textCenter: {
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  flexOne: {
    flex: 1,
    gap: 4,
  },
  errorCard: {
    backgroundColor: colors.errorContainer,
    borderColor: colors.error,
  },
});
