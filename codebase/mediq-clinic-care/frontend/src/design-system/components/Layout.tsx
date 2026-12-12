import React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radii, spacing, typography } from '../tokens';

export function PageHeader({
  title,
  subtitle,
  badge,
  actions,
}: {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const isWide = width >= 720;

  return (
    <View style={[styles.pageHeader, isWide && styles.pageHeaderWide]}>
      <View style={styles.pageHeaderText}>
        <View style={styles.titleRow}>
          <Text style={styles.pageTitle}>{title}</Text>
          {badge}
        </View>
        {subtitle ? <Text style={styles.pageSubtitle}>{subtitle}</Text> : null}
      </View>
      {actions ? <View style={styles.pageActions}>{actions}</View> : null}
    </View>
  );
}

export function SplitRow({
  left,
  right,
  leftWeight = 7,
  rightWeight = 5,
}: {
  left: React.ReactNode;
  right: React.ReactNode;
  leftWeight?: number;
  rightWeight?: number;
}) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;

  if (!isDesktop) {
    return (
      <View style={styles.stack}>
        {left}
        {right}
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <View style={{ flex: leftWeight, minWidth: 0, gap: spacing.lg }}>{left}</View>
      <View style={{ flex: rightWeight, minWidth: 0, gap: spacing.lg }}>{right}</View>
    </View>
  );
}

export function ResponsiveGrid({
  children,
  columnsDesktop = 2,
  columnsTablet = 2,
  columnsMobile = 1,
  gap = spacing.md,
}: {
  children: React.ReactNode;
  columnsDesktop?: number;
  columnsTablet?: number;
  columnsMobile?: number;
  gap?: number;
}) {
  const { width } = useWindowDimensions();
  const cols =
    width >= 1024 ? columnsDesktop : width >= 640 ? columnsTablet : columnsMobile;

  const items = React.Children.toArray(children);
  if (cols <= 1) {
    return <View style={{ gap }}>{items}</View>;
  }

  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < items.length; i += cols) {
    rows.push(items.slice(i, i + cols));
  }

  return (
    <View style={{ gap }}>
      {rows.map((rowItems, rowIndex) => (
        <View key={rowIndex} style={[styles.gridRow, { gap }]}>
          {rowItems.map((child, colIndex) => (
            <View key={colIndex} style={styles.gridCell}>
              {child}
            </View>
          ))}
          {rowItems.length < cols
            ? Array.from({ length: cols - rowItems.length }).map((_, fillerIdx) => (
                <View key={`filler-${fillerIdx}`} style={styles.gridCell} />
              ))
            : null}
        </View>
      ))}
    </View>
  );
}

export interface TabOption<T extends string> {
  id: T;
  label: string;
  badgeCount?: number;
  icon?: keyof typeof MaterialIcons.glyphMap;
}

export function SectionTabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: TabOption<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <View style={styles.tabBar}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <Pressable
            key={item.id}
            onPress={() => onChange(item.id)}
            style={({ pressed }) => [
              styles.tabItem,
              active && styles.tabItemActive,
              !active && pressed && { opacity: 0.75 },
              Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
            ]}
          >
            {item.icon ? (
              <MaterialIcons
                name={item.icon}
                size={16}
                color={active ? colors.primary : colors.textSecondary}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={[styles.tabLabel, active && styles.tabLabelActive]}
            >
              {item.label}
            </Text>
            {typeof item.badgeCount === 'number' && item.badgeCount > 0 ? (
              <View style={[styles.tabBadge, active && styles.tabBadgeActive]}>
                <Text
                  style={[styles.tabBadgeText, active && styles.tabBadgeTextActive]}
                >
                  {item.badgeCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function InfoBanner({
  tone = 'info',
  message,
  onDismiss,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error';
  message: string;
  onDismiss?: () => void;
}) {
  const palette = {
    info: {
      bg: colors.infoContainer,
      border: colors.infoBorder,
      fg: colors.onInfoContainer,
      icon: 'info-outline' as const,
    },
    success: {
      bg: colors.successContainer,
      border: colors.successBorder,
      fg: colors.onSuccessContainer,
      icon: 'check-circle-outline' as const,
    },
    warning: {
      bg: colors.warningContainer,
      border: colors.warningBorder,
      fg: colors.onWarningContainer,
      icon: 'warning-amber' as const,
    },
    error: {
      bg: colors.errorContainer,
      border: colors.errorBorder,
      fg: colors.onErrorContainer,
      icon: 'error-outline' as const,
    },
  }[tone];

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <MaterialIcons name={palette.icon} size={18} color={palette.fg} />
      <Text style={[styles.bannerText, { color: palette.fg }]}>{message}</Text>
      {onDismiss ? (
        <Pressable
          onPress={onDismiss}
          accessibilityLabel="Dismiss notification"
          style={styles.dismissBtn}
        >
          <MaterialIcons name="close" size={16} color={palette.fg} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pageHeader: {
    flexDirection: 'column',
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  pageHeaderWide: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  pageTitle: {
    ...typography.headlineLg,
    color: colors.textPrimary,
  },
  pageSubtitle: {
    ...typography.bodySm,
    color: colors.textSecondary,
  },
  pageActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stack: {
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.lg,
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  gridCell: {
    flex: 1,
    minWidth: 0,
  },
  tabBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: colors.surfaceHover,
    borderRadius: radii.md,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
    alignSelf: 'flex-start',
  },
  tabItem: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: radii.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tabItemActive: {
    backgroundColor: colors.surfaceLowest,
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  tabLabel: {
    ...typography.labelMd,
    color: colors.textSecondary,
  },
  tabLabelActive: {
    color: colors.primary,
  },
  tabBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: radii.full,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeActive: {
    backgroundColor: colors.primarySoft,
  },
  tabBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  tabBadgeTextActive: {
    color: colors.primary,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  bannerText: {
    ...typography.labelMd,
    flex: 1,
  },
  dismissBtn: {
    padding: 4,
  },
});
