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
import { usePathname, useRouter } from 'expo-router';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '../tokens';
import { ConfirmModal } from './ConfirmModal';
import { Button } from './Button';
import { useAuth } from '@/features/auth/AuthContext';
import { normalizeExpoPath } from '@/lib/dateUtils';

export interface NavItem {
  label: string;
  href: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  badgeCount?: number;
}

interface AppShellProps {
  portalLabel: string;
  userName: string;
  userMeta?: string;
  navItems: NavItem[];
  headerTitle: string;
  headerAction?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  showSignOut?: boolean;
  children: React.ReactNode;
}

export function AppShell({
  portalLabel,
  userName,
  userMeta,
  navItems,
  headerTitle,
  headerAction,
  sidebarFooter,
  showSignOut = true,
  children,
}: AppShellProps) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const router = useRouter();
  const pathname = usePathname();
  const { signOut } = useAuth();

  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const navigateTopLevel = (href: string) => {
    setMobileMenuOpen(false);
    const target = normalizeExpoPath(href);
    if (pathname === target) return;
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

  const renderNavLinks = () => (
    <View style={styles.navList}>
      {navItems.map((item) => {
        const active = pathname === normalizeExpoPath(item.href);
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
                size={19}
                color={active ? colors.primary : colors.textSecondary}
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
  );

  return (
    <SafeAreaView style={styles.root}>
      <View style={[styles.container, isDesktop && styles.containerDesktop]}>
        {isDesktop ? (
          <View style={styles.sidebarOuter}>
            <View style={styles.sidebarInner}>
              <View style={styles.sidebarTop}>
                <Pressable
                  onPress={() => navigateTopLevel(navItems[0]?.href ?? '/')}
                  style={styles.brandRow}
                >
                  <View style={styles.brandMark}>
                    <MaterialIcons name="medical-services" size={20} color={colors.onPrimary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.brandTitle}>MediQ</Text>
                    <Text numberOfLines={1} style={styles.brandSub}>
                      {portalLabel}
                    </Text>
                  </View>
                </Pressable>

                <ScrollView
                  style={styles.sidebarScroll}
                  showsVerticalScrollIndicator={false}
                >
                  {renderNavLinks()}
                </ScrollView>
              </View>

              <View style={styles.sidebarBottom}>
                {sidebarFooter ? (
                  <View style={styles.sidebarFooter}>{sidebarFooter}</View>
                ) : null}
                {showSignOut ? (
                  <Button
                    label="Sign Out"
                    variant="secondary"
                    size="sm"
                    icon="logout"
                    onPress={() => setLogoutModalOpen(true)}
                  />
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
                  <MaterialIcons name="menu" size={22} color={colors.textPrimary} />
                </Pressable>
              ) : null}
              <View style={styles.titleStack}>
                <Text numberOfLines={1} style={styles.topBarTitle}>
                  {headerTitle}
                </Text>
                {isDesktop ? (
                  <Text numberOfLines={1} style={styles.topBarCrumb}>
                    MediQ Clinical Platform • {portalLabel}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.topBarRight}>
              {isDesktop ? headerAction : null}
              {!isDesktop && showSignOut ? (
                <Pressable
                  onPress={() => setLogoutModalOpen(true)}
                  accessibilityLabel="Sign Out"
                  style={styles.iconActionBtn}
                >
                  <MaterialIcons name="logout" size={19} color={colors.textSecondary} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => navigateTopLevel('/(app)/profile')}
                style={({ pressed }) => [
                  styles.userPill,
                  pressed && { backgroundColor: colors.surfaceHover },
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
                const active = pathname === normalizeExpoPath(item.href);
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
                      color={active ? colors.primary : colors.textSecondary}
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
                  <MaterialIcons name="apps" size={21} color={colors.textSecondary} />
                  <Text numberOfLines={1} style={styles.bottomNavLabel}>
                    More
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      {/* Mobile Full Navigation Drawer */}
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
              <Button
                label="Sign Out"
                variant="secondary"
                icon="logout"
                onPress={() => {
                  setMobileMenuOpen(false);
                  setLogoutModalOpen(true);
                }}
              />
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmModal
        visible={logoutModalOpen}
        title="Sign out of MediQ?"
        message="Do you want to log out of your current clinic session? Click Cancel to stay on this page."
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
    backgroundColor: colors.surface,
  },
  container: {
    flex: 1,
    flexDirection: 'column',
  },
  containerDesktop: {
    flexDirection: 'row',
  },
  sidebarOuter: {
    width: 256,
    backgroundColor: colors.surfaceLowest,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  sidebarInner: {
    flex: 1,
    width: 256,
    backgroundColor: colors.surfaceLowest,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md + 4,
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  sidebarTop: {
    flex: 1,
    minHeight: 0,
    gap: spacing.md + 4,
  },
  sidebarScroll: {
    flex: 1,
  },
  sidebarBottom: {
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    paddingHorizontal: spacing.xs,
  },
  brandMark: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    ...typography.headlineSm,
    color: colors.textPrimary,
  },
  brandSub: {
    ...typography.labelSm,
    color: colors.primary,
  },
  navList: {
    gap: 4,
  },
  navItem: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: radii.default,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navItemHover: {
    backgroundColor: colors.surfaceHover,
  },
  navItemActive: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  navItemLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  navLabel: {
    ...typography.labelMd,
    color: colors.textSecondary,
  },
  navLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  badgeCount: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCountActive: {
    backgroundColor: colors.primary,
  },
  badgeCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  badgeCountTextActive: {
    color: colors.onPrimary,
  },
  sidebarFooter: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  workspace: {
    flex: 1,
    minWidth: 0,
  },
  topBar: {
    height: 68,
    backgroundColor: colors.surfaceLowest,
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
    ...typography.headlineSm,
    color: colors.textPrimary,
  },
  topBarCrumb: {
    fontSize: 12,
    color: colors.outline,
    fontWeight: '500',
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 0,
  },
  iconActionBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: 6,
    paddingRight: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  userTextCol: {
    maxWidth: 180,
  },
  avatarCircle: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  avatarInitial: {
    ...typography.labelMd,
    color: colors.primary,
  },
  userName: {
    ...typography.labelSm,
    color: colors.textPrimary,
  },
  userMeta: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  scroll: {
    flex: 1,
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
    maxWidth: 1220,
    gap: spacing.lg,
  },
  bottomNav: {
    height: 64,
    backgroundColor: colors.surfaceLowest,
    borderTopWidth: 1,
    borderTopColor: colors.border,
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
    color: colors.textSecondary,
  },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    flexDirection: 'row',
  },
  drawerPanel: {
    width: 280,
    height: '100%',
    backgroundColor: colors.surfaceLowest,
    padding: spacing.md,
    gap: spacing.md,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
