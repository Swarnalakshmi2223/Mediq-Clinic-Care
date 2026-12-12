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
        <View style={[styles.skeletonLine, { width: '58%', height: 18 }]} />
        <View
          style={[
            styles.skeletonLine,
            { width: '32%', height: 32, backgroundColor: colors.primarySoft },
          ]}
        />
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
      <View style={styles.iconCircle}>
        <MaterialIcons name={icon} size={28} color={colors.primary} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={[styles.subtitle, styles.textCenter]}>{description}</Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="primary" size="sm" />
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
    <Card style={styles.errorCard} padding="md">
      <View style={styles.row}>
        <MaterialIcons name="error-outline" size={22} color={colors.error} />
        <View style={styles.flexOne}>
          <Text style={[styles.title, { color: colors.onErrorContainer }]}>{title}</Text>
          <Text style={[styles.subtitle, { color: colors.onErrorContainer }]}>
            {description}
          </Text>
        </View>
        {onRetry ? (
          <Button label="Retry" onPress={onRetry} variant="secondary" size="sm" />
        ) : null}
      </View>
    </Card>
  );
}

export function OfflineBanner({ onRetry }: { onRetry?: () => void }) {
  return (
    <Card variant="warning" padding="md">
      <View style={styles.row}>
        <MaterialIcons name="wifi-off" size={22} color={colors.onWarningContainer} />
        <View style={styles.flexOne}>
          <Text style={[styles.title, { color: colors.onWarningContainer }]}>
            Connection lost — reconnecting live sync
          </Text>
          <Text style={[styles.subtitle, { color: colors.onWarningContainer }]}>
            Queue updates will resume automatically. Medicine schedules stay available.
          </Text>
        </View>
        {onRetry ? (
          <Button label="Retry" onPress={onRetry} variant="secondary" size="sm" />
        ) : null}
      </View>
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
            This MediQ workspace is restricted to {requiredRole} accounts.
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
    backgroundColor: colors.surfaceHover,
    borderRadius: radii.sm,
  },
  centered: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typography.headlineSm,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.bodySm,
    color: colors.textSecondary,
    maxWidth: 480,
  },
  textCenter: {
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  flexOne: {
    flex: 1,
    minWidth: 200,
    gap: 2,
  },
  errorCard: {
    backgroundColor: colors.errorContainer,
    borderColor: colors.errorBorder,
  },
});
