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

export function FocusBanner({
  icon,
  eyebrow,
  title,
  detail,
  action,
  tone = 'primary',
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  eyebrow: string;
  title: string;
  detail?: string;
  action?: React.ReactNode;
  tone?: 'primary' | 'teal' | 'warning' | 'success';
}) {
  const palette = {
    primary: { bg: '#EAF1FF', border: '#BFD2FF', iconBg: colors.primary, fg: colors.primary },
    teal: { bg: '#E8FAF7', border: '#B5EEE5', iconBg: colors.tertiary, fg: colors.onTertiaryContainer },
    warning: { bg: '#FFF8E8', border: '#F5D48A', iconBg: colors.warning, fg: colors.onWarningContainer },
    success: { bg: '#ECFDF5', border: '#AFE8CC', iconBg: colors.success, fg: colors.onSuccessContainer },
  }[tone];

  return (
    <View style={[styles.focusBanner, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <View style={[styles.focusIcon, { backgroundColor: palette.iconBg }]}>
        <MaterialIcons name={icon} size={22} color={colors.onPrimary} />
      </View>
      <View style={styles.focusCopy}>
        <Text style={[styles.focusEyebrow, { color: palette.fg }]}>{eyebrow}</Text>
        <Text numberOfLines={2} style={styles.focusTitle}>{title}</Text>
        {detail ? <Text numberOfLines={2} style={styles.focusDetail}>{detail}</Text> : null}
      </View>
      {action ? <View style={styles.focusAction}>{action}</View> : null}
    </View>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  icon,
  tone = 'primary',
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  tone?: 'primary' | 'teal' | 'success' | 'warning' | 'error';
}) {
  const palette = {
    primary: { bg: colors.primarySoft, border: colors.infoBorder, fg: colors.primary },
    teal: { bg: colors.tertiaryContainer, border: '#99E2E2', fg: colors.onTertiaryContainer },
    success: { bg: colors.successContainer, border: colors.successBorder, fg: colors.success },
    warning: { bg: colors.warningContainer, border: colors.warningBorder, fg: colors.warning },
    error: { bg: colors.errorContainer, border: colors.errorBorder, fg: colors.error },
  }[tone];

  return (
    <View style={styles.statCard}>
      <View style={styles.statTop}>
        <Text numberOfLines={1} style={styles.statLabel}>
          {label}
        </Text>
        <View
          style={[
            styles.statIconWrap,
            { backgroundColor: palette.bg, borderColor: palette.border },
          ]}
        >
          <MaterialIcons name={icon} size={17} color={palette.fg} />
        </View>
      </View>
      <Text style={styles.statValue}>{value}</Text>
      {sublabel ? (
        <Text numberOfLines={1} style={styles.statSub}>
          {sublabel}
        </Text>
      ) : null}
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
    paddingBottom: spacing.sm,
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
    color: colors.textInk,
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
  focusBanner: {
    minHeight: 86,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 8px 24px rgba(15, 23, 42, 0.06)' } as object)
      : { elevation: 2 }),
  },
  focusIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  focusCopy: {
    flex: 1,
    minWidth: 180,
    gap: 2,
  },
  focusEyebrow: {
    ...typography.labelSm,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  focusTitle: {
    ...typography.headlineSm,
    color: colors.textInk,
  },
  focusDetail: {
    ...typography.bodySm,
    color: colors.textSecondary,
  },
  focusAction: {
    flexShrink: 0,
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
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 1px 2px rgba(15, 23, 42, 0.06)' } as object)
      : { elevation: 1 }),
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
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: spacing.md + 2,
    gap: 8,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)' } as object)
      : { elevation: 2 }),
  },
  statTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  statLabel: {
    ...typography.labelSm,
    color: colors.textSecondary,
    flex: 1,
  },
  statIconWrap: {
    width: 34,
    height: 34,
    borderRadius: radii.default,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    color: colors.textInk,
  },
  statSub: {
    fontSize: 12,
    color: colors.outline,
  },
});
