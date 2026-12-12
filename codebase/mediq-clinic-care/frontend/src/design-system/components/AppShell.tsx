import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { colors, radii, spacing, TOUCH_TARGET_MIN } from '../tokens';
import { ConfirmModal } from './ConfirmModal';
import { useAuth } from '@/features/auth/AuthContext';
import { normalizeExpoPath } from '@/lib/dateUtils';

export interface NavItem {
  label: string;
  href: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  badgeCount?: number;
  section?: string;
}

interface AppShellProps {
  portalLabel: string;
  userName: string;
  userMeta?: string;
  navItems: NavItem[];
  headerTitle: string;
  headerAction?: React.ReactNode;
  notificationCount?: number;
  sidebarFooter?: React.ReactNode;
  showSignOut?: boolean;
  children: React.ReactNode;
}

function isNavItemActive(
  itemHref: string,
  pathname: string,
  searchParams: Record<string, string | string[] | undefined>
): boolean {
  const [rawPath, rawQuery] = itemHref.split('?');
  const normalizedTarget = normalizeExpoPath(rawPath);
  if (pathname !== normalizedTarget) return false;

  if (!rawQuery) {
    const currentSection = typeof searchParams.section === 'string' ? searchParams.section : '';
    return !currentSection;
  }

  const targetParams = new URLSearchParams(rawQuery);
  for (const [key, val] of targetParams.entries()) {
    const current = searchParams[key];
    if (current !== val) return false;
  }
  return true;
}

export function AppShell({
  portalLabel,
  userName,
  userMeta,
  navItems,
  headerTitle,
  headerAction,
  notificationCount = 0,
  sidebarFooter,
  showSignOut = true,
  children,
}: AppShellProps) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useGlobalSearchParams();
  const { signOut } = useAuth();

  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const navigateTopLevel = (href: string) => {
    setMobileMenuOpen(false);
    const [rawPath, rawQuery] = href.split('?');
    const targetPath = normalizeExpoPath(rawPath);
    const currentSection = typeof searchParams.section === 'string' ? searchParams.section : '';
    const targetSection = rawQuery ? new URLSearchParams(rawQuery).get('section') ?? '' : '';

    if (pathname === targetPath && currentSection === targetSection) return;
    router.replace(href as never);
  };

  const handleConfirmLogout = async () => {
    setSigningOut(true);
    try {
      await signOut();
      setLogoutModalOpen(false);
      router.replace('/(auth)/login' as never);
    } finally {
      setSigningOut(false);
    }
  };

  const groupedSections: Array<{ title: string | null; items: NavItem[] }> = [];
  navItems.forEach((item) => {
    const sec = item.section ?? null;
    const existing = groupedSections.find((g) => g.title === sec);
    if (existing) {
      existing.items.push(item);
    } else {
      groupedSections.push({ title: sec, items: [item] });
    }
  });

  const notificationsItem = navItems.find((item) =>
    item.label.toLowerCase().includes('notification')
  );

  const renderNavLinks = () => (
    <View style={styles.navGroupsWrap}>
      {groupedSections.map((group, gIdx) => (
        <View key={group.title ?? `grp-${gIdx}`} style={styles.navGroup}>
          {group.title ? <Text style={styles.navGroupTitle}>{group.title}</Text> : null}
          <View style={styles.navList}>
            {group.items.map((item) => {
              const active = isNavItemActive(item.href, pathname, searchParams);
              return (
                <Pressable
                  key={item.href}
                  onPress={() => navigateTopLevel(item.href)}
                  style={(state) => {
                    const hovered = (state as { hovered?: boolean }).hovered;
                    return [
                      styles.navItem,
                      active && styles.navItemActive,
                      !active && (hovered || state.pressed) && styles.navItemHover,
                      Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                    ];
                  }}
                  accessibilityRole="link"
                >
                  <View style={styles.navItemLeft}>
                    <MaterialIcons
                      name={item.icon}
                      size={18}
                      color={active ? colors.primary : colors.sidebarMuted}
                    />
                    <Text
                      numberOfLines={1}
                      style={[styles.navLabel, active && styles.navLabelActive]}
                    >
                      {item.label}
                    </Text>
                  </View>
                  {item.badgeCount && item.badgeCount > 0 ? (
                    <View style={[styles.badgeCount, active && styles.badgeCountActive]}>
                      <Text
                        style={[
                          styles.badgeCountText,
                          active && styles.badgeCountTextActive,
                        ]}
                      >
                        {item.badgeCount}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );

  return (
    <SafeAreaView style={styles.root}>
      <View style={[styles.container, isDesktop && styles.containerDesktop]}>
        {isDesktop ? (
          <View style={styles.sidebarOuter}>
            <View style={styles.sidebarInner}>
              <Pressable
                onPress={() => navigateTopLevel(navItems[0]?.href ?? '/')}
                style={styles.brandRow}
              >
                <View style={styles.brandMark}>
                  <MaterialIcons name="medical-services" size={20} color={colors.onPrimary} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.brandTitle}>MediQ</Text>
                  <Text numberOfLines={1} style={styles.brandSub}>
                    {portalLabel}
                  </Text>
                </View>
              </Pressable>

              <ScrollView
                style={styles.sidebarScroll}
                contentContainerStyle={styles.sidebarScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {renderNavLinks()}
              </ScrollView>

              <View style={styles.sidebarBottom}>
                <Pressable
                  onPress={() => navigateTopLevel('/(app)/profile')}
                  style={({ pressed }) => [
                    styles.sidebarUserCard,
                    pressed && styles.sidebarUserCardPressed,
                    Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Open profile and settings"
                >
                  <View style={styles.sidebarAvatar}>
                    <Text style={styles.sidebarAvatarText}>
                      {userName.trim().charAt(0).toUpperCase() || 'M'}
                    </Text>
                  </View>
                  <View style={styles.sidebarUserCopy}>
                    <Text numberOfLines={1} style={styles.sidebarUserName}>{userName}</Text>
                    <Text numberOfLines={1} style={styles.sidebarUserMeta}>{userMeta ?? portalLabel}</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={18} color={colors.sidebarMuted} />
                </Pressable>
                {sidebarFooter ? (
                  <View style={styles.sidebarFooter}>{sidebarFooter}</View>
                ) : null}
                {showSignOut ? (
                  <Pressable
                    onPress={() => setLogoutModalOpen(true)}
                    style={(state) => {
                      const hovered = (state as { hovered?: boolean }).hovered;
                      return [
                        styles.signOutBtn,
                        (hovered || state.pressed) && styles.signOutBtnHover,
                        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                      ];
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Sign Out"
                  >
                  <MaterialIcons name="logout" size={18} color={colors.error} />
                    <Text style={styles.signOutText}>Log Out</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        ) : null}

        <View style={styles.workspace}>
          <View style={styles.topBar}>
            <View style={styles.topBarLeft}>
              {!isDesktop ? (
                <Pressable
                  onPress={() => setMobileMenuOpen(true)}
                  accessibilityLabel="Open Navigation Menu"
                  style={styles.iconActionBtn}
                >
                  <MaterialIcons name="menu" size={22} color="#0F172A" />
                </Pressable>
              ) : null}
              <View style={styles.titleStack}>
                <Text numberOfLines={1} style={styles.topBarTitle}>
                  {headerTitle}
                </Text>
                {isDesktop ? (
                  <Text numberOfLines={1} style={styles.topBarCrumb}>
                    MediQ Care • {portalLabel}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.topBarRight}>
              {notificationsItem ? (
                <Pressable
                  onPress={() => navigateTopLevel(notificationsItem.href)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    notificationCount > 0
                      ? `Open notifications, ${notificationCount} unread`
                      : 'Open notifications'
                  }
                  style={({ pressed }) => [
                    styles.notificationAction,
                    pressed && styles.notificationActionPressed,
                    Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                  ]}
                >
                  <MaterialIcons
                    name={notificationCount > 0 ? 'notifications-active' : 'notifications-none'}
                    size={20}
                    color={notificationCount > 0 ? colors.primary : colors.textSecondary}
                  />
                  {notificationCount > 0 ? (
                    <View style={styles.notificationCount}>
                      <Text style={styles.notificationCountText}>
                        {notificationCount > 99 ? '99+' : notificationCount}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              ) : null}
              {isDesktop ? (
                <Pressable
                  onPress={() => navigateTopLevel('/(app)/profile')}
                  accessibilityRole="button"
                  accessibilityLabel="Open settings"
                  style={({ pressed }) => [
                    styles.iconActionBtn,
                    pressed && styles.iconActionBtnPressed,
                    Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                  ]}
                >
                  <MaterialIcons name="settings" size={19} color={colors.textSecondary} />
                </Pressable>
              ) : null}
              {isDesktop ? headerAction : null}
              {!isDesktop && showSignOut ? (
                <Pressable
                  onPress={() => setLogoutModalOpen(true)}
                  accessibilityLabel="Log Out"
                  style={styles.iconActionBtn}
                >
                <MaterialIcons name="logout" size={19} color={colors.error} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => navigateTopLevel('/(app)/profile')}
                style={({ pressed }) => [
                  styles.userPill,
                  pressed && { backgroundColor: '#F1F5F9' },
                  Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                ]}
                accessibilityLabel="Open Profile & Settings"
              >
                <View style={styles.avatarCircle}>
                  <Text style={styles.avatarInitial}>
                    {userName.trim().charAt(0).toUpperCase() || 'M'}
                  </Text>
                </View>
                {isDesktop ? (
                  <View style={styles.userTextCol}>
                    <Text numberOfLines={1} style={styles.userName}>
                      {userName}
                    </Text>
                    {userMeta ? (
                      <Text numberOfLines={1} style={styles.userMeta}>
                        {userMeta}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {isDesktop ? (
                  <MaterialIcons name="keyboard-arrow-down" size={18} color="#64748B" />
                ) : null}
              </Pressable>
            </View>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.content,
              !isDesktop && styles.contentMobilePadding,
            ]}
          >
            <View style={styles.innerMax}>
              {!isDesktop && headerAction ? (
                <View style={styles.mobileHeaderAction}>{headerAction}</View>
              ) : null}
              {children}
            </View>
          </ScrollView>

          {!isDesktop ? (
            <View style={styles.bottomNav}>
              {navItems.slice(0, 4).map((item) => {
                const active = isNavItemActive(item.href, pathname, searchParams);
                return (
                  <Pressable
                    key={item.href}
                    onPress={() => navigateTopLevel(item.href)}
                    style={styles.bottomNavItem}
                    accessibilityRole="tab"
                  >
                    <MaterialIcons
                      name={item.icon}
                      size={21}
                      color={active ? colors.primary : '#64748B'}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.bottomNavLabel,
                        active && { color: colors.primary, fontWeight: '700' },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
              {navItems.length > 4 ? (
                <Pressable
                  onPress={() => setMobileMenuOpen(true)}
                  style={styles.bottomNavItem}
                  accessibilityRole="button"
                >
                  <MaterialIcons name="apps" size={21} color="#64748B" />
                  <Text numberOfLines={1} style={styles.bottomNavLabel}>
                    More
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      {/* Mobile Drawer */}
      <Modal
        visible={mobileMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMobileMenuOpen(false)}
      >
        <Pressable style={styles.drawerBackdrop} onPress={() => setMobileMenuOpen(false)}>
          <Pressable style={styles.drawerPanel} onPress={(e) => e.stopPropagation()}>
            <View style={styles.drawerHeader}>
              <View style={styles.brandRow}>
                <View style={styles.brandMark}>
                  <MaterialIcons name="medical-services" size={20} color={colors.onPrimary} />
                </View>
                <View>
                  <Text style={styles.brandTitle}>MediQ</Text>
                  <Text style={styles.brandSub}>{portalLabel}</Text>
                </View>
              </View>
              <Pressable
                onPress={() => setMobileMenuOpen(false)}
                accessibilityLabel="Close menu"
                style={styles.iconActionBtn}
              >
                <MaterialIcons name="close" size={20} color={colors.textPrimary} />
              </Pressable>
            </View>

            <ScrollView style={{ flex: 1 }}>{renderNavLinks()}</ScrollView>

            {showSignOut ? (
              <Pressable
                onPress={() => {
                  setMobileMenuOpen(false);
                  setLogoutModalOpen(true);
                }}
                style={styles.signOutBtn}
              >
                <MaterialIcons name="logout" size={18} color="#DC2626" />
                <Text style={styles.signOutText}>Log Out</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmModal
        visible={logoutModalOpen}
        title="Sign out of MediQ?"
        message="Do you want to end your current clinic session? Click Cancel to stay right where you are."
        confirmLabel="Log Out"
        cancelLabel="Cancel"
        tone="danger"
        loading={signingOut}
        onCancel={() => setLogoutModalOpen(false)}
        onConfirm={() => void handleConfirmLogout()}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
    ...(Platform.OS === 'web'
      ? ({ height: '100vh', maxHeight: '100vh', overflow: 'hidden' } as object)
      : {}),
  },
  container: {
    flex: 1,
    minHeight: 0,
    flexDirection: 'column',
  },
  containerDesktop: {
    flexDirection: 'row',
  },
  sidebarOuter: {
    width: 268,
    backgroundColor: colors.sidebarBg,
    borderRightWidth: 1,
    borderRightColor: colors.sidebarBorder,
    ...(Platform.OS === 'web'
      ? ({ height: '100vh', maxHeight: '100vh', flexShrink: 0 } as object)
      : {}),
  },
  sidebarInner: {
    flex: 1,
    minHeight: 0,
    width: 268,
    backgroundColor: colors.sidebarBg,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md + 4,
    paddingBottom: spacing.md,
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 6,
    paddingBottom: spacing.sm,
    flexShrink: 0,
  },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: radii.default,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.primary,
  },
  brandSub: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.sidebarMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.35,
  },
  sidebarScroll: {
    flex: 1,
    minHeight: 0,
  },
  sidebarScrollContent: {
    paddingVertical: spacing.xs,
  },
  navGroupsWrap: {
    gap: spacing.md,
  },
  navGroup: {
    gap: 4,
  },
  navGroupTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.sidebarMuted,
    paddingHorizontal: 10,
    marginBottom: 2,
  },
  navList: {
    gap: 2,
  },
  navItem: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: radii.default,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
  },
  navItemHover: {
    backgroundColor: colors.sidebarHover,
  },
  navItemActive: {
    backgroundColor: colors.sidebarActiveBg,
    borderLeftColor: colors.primary,
  },
  navItemLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  navLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.sidebarText,
  },
  navLabelActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  badgeCount: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: radii.full,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCountActive: {
    backgroundColor: colors.primary,
  },
  badgeCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  badgeCountTextActive: {
    color: '#FFFFFF',
  },
  sidebarBottom: {
    flexShrink: 0,
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.sidebarBorder,
    paddingTop: spacing.sm + 4,
  },
  sidebarUserCard: {
    minHeight: 58,
    borderRadius: radii.md,
    backgroundColor: '#F1F6FF',
    borderWidth: 1,
    borderColor: '#DCE8FA',
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  sidebarUserCardPressed: {
    backgroundColor: '#E7F0FF',
  },
  sidebarAvatar: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    backgroundColor: '#DCEBFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidebarAvatarText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primary,
  },
  sidebarUserCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  sidebarUserName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textInk,
  },
  sidebarUserMeta: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.sidebarMuted,
    textTransform: 'uppercase',
  },
  sidebarFooter: {
    backgroundColor: colors.sidebarSurface,
    borderRadius: radii.default,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.sidebarBorder,
  },
  signOutBtn: {
    minHeight: 40,
    borderRadius: radii.default,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  signOutBtnHover: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  signOutText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#DC2626',
  },
  workspace: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    backgroundColor: colors.canvas,
  },
  topBar: {
    height: 68,
    flexShrink: 0,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  topBarLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  titleStack: {
    flex: 1,
    minWidth: 0,
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
  },
  topBarCrumb: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 0,
  },
  notificationAction: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notificationActionPressed: {
    backgroundColor: colors.surfaceHover,
  },
  notificationCount: {
    position: 'absolute',
    right: -2,
    top: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radii.full,
    backgroundColor: colors.error,
    borderWidth: 2,
    borderColor: colors.surfaceLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notificationCountText: {
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '800',
    color: colors.onError,
  },
  iconActionBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.default,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconActionBtnPressed: {
    backgroundColor: '#EAF2FF',
    borderColor: '#C9DCF8',
  },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 5,
    paddingRight: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  userTextCol: {
    maxWidth: 170,
  },
  avatarCircle: {
    width: 30,
    height: 30,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  userName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  userMeta: {
    fontSize: 11,
    color: '#64748B',
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  content: {
    paddingHorizontal: spacing.lg + 4,
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  contentMobilePadding: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    paddingBottom: 92,
  },
  mobileHeaderAction: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  innerMax: {
    width: '100%',
    maxWidth: 1240,
    gap: spacing.lg,
  },
  bottomNav: {
    height: 62,
    flexShrink: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: spacing.xs,
  },
  bottomNavItem: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  bottomNavLabel: {
    fontSize: 11,
    color: '#64748B',
  },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    flexDirection: 'row',
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(3px)' } as object) : {}),
  },
  drawerPanel: {
    width: 280,
    height: '100%',
    backgroundColor: colors.sidebarBg,
    padding: spacing.md,
    gap: spacing.md,
    borderRightWidth: 1,
    borderRightColor: colors.sidebarBorder,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.sidebarBorder,
  },
});
