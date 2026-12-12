import React, { useState } from 'react';
import {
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
  const [signingOut, setSigningOut] = useState(false);

  const navigateTopLevel = (href: string) => {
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
                  <View>
                    <Text style={styles.brandTitle}>MediQ</Text>
                    <Text style={styles.brandSub}>{portalLabel}</Text>
                  </View>
                </Pressable>

                <View style={styles.navList}>
                  {navItems.map((item) => {
                    const active = pathname === normalizeExpoPath(item.href);
                    return (
                      <Pressable
                        key={item.href}
                        onPress={() => navigateTopLevel(item.href)}
                        style={({ pressed }) => [
                          styles.navItem,
                          active && styles.navItemActive,
                          !active && pressed && styles.navItemHover,
                        ]}
                        accessibilityRole="link"
                      >
                        <View style={styles.navItemLeft}>
                          <MaterialIcons
                            name={item.icon}
                            size={20}
                            color={active ? colors.onPrimary : colors.textSecondary}
                          />
                          <Text style={[styles.navLabel, active && styles.navLabelActive]}>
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

              <View style={styles.sidebarBottom}>
                {sidebarFooter ? (
                  <View style={styles.sidebarFooter}>{sidebarFooter}</View>
                ) : null}
                {showSignOut ? (
                  <Button
                    label="Sign Out"
                    variant="secondary"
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
                <View style={styles.brandMarkSmall}>
                  <MaterialIcons name="medical-services" size={18} color={colors.onPrimary} />
                </View>
              ) : null}
              <Text numberOfLines={1} style={styles.topBarTitle}>
                {headerTitle}
              </Text>
            </View>

            <View style={styles.topBarRight}>
              {headerAction}
              {!isDesktop && showSignOut ? (
                <Pressable
                  onPress={() => setLogoutModalOpen(true)}
                  accessibilityLabel="Sign Out"
                  style={styles.iconActionBtn}
                >
                  <MaterialIcons name="logout" size={20} color={colors.textSecondary} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => navigateTopLevel('/(app)/profile')}
                style={styles.userPill}
                accessibilityLabel="Open Profile & Settings"
              >
                <View style={styles.avatarCircle}>
                  <Text style={styles.avatarInitial}>
                    {userName.trim().charAt(0).toUpperCase() || 'M'}
                  </Text>
                </View>
                {isDesktop ? (
                  <View>
                    <Text style={styles.userName}>{userName}</Text>
                    {userMeta ? <Text style={styles.userMeta}>{userMeta}</Text> : null}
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
            <View style={styles.innerMax}>{children}</View>
          </ScrollView>

          {!isDesktop ? (
            <View style={styles.bottomNav}>
              {navItems.slice(0, 5).map((item) => {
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
                      size={22}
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
            </View>
          ) : null}
        </View>
      </View>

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
  sidebarOuter: {
    width: 240,
    backgroundColor: colors.surfaceLowest,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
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
  sidebarInner: {
    flex: 1,
    width: 240,
    backgroundColor: colors.surfaceLowest,
    padding: spacing.md,
    justifyContent: 'space-between',
  },
  sidebarTop: {
    gap: spacing.lg,
  },
  sidebarBottom: {
    gap: spacing.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  brandMark: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkSmall: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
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
    color: colors.secondary,
  },
  navList: {
    gap: 4,
  },
  navItem: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navItemHover: {
    backgroundColor: colors.surfaceLow,
  },
  navItemActive: {
    backgroundColor: colors.primary,
  },
  navItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  navLabel: {
    ...typography.labelLg,
    color: colors.textSecondary,
  },
  navLabelActive: {
    color: colors.onPrimary,
  },
  badgeCount: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCountActive: {
    backgroundColor: colors.onPrimary,
  },
  badgeCountText: {
    ...typography.labelSm,
    color: colors.onPrimary,
  },
  badgeCountTextActive: {
    color: colors.primary,
  },
  sidebarFooter: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  workspace: {
    flex: 1,
    minWidth: 0,
  },
  topBar: {
    height: 64,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  topBarTitle: {
    ...typography.headlineMd,
    color: colors.textPrimary,
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconActionBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: radii.full,
    backgroundColor: colors.secondaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatarInitial: {
    ...typography.labelMd,
    color: colors.primary,
  },
  userName: {
    ...typography.labelMd,
    color: colors.textPrimary,
  },
  userMeta: {
    ...typography.bodySm,
    color: colors.textSecondary,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    alignItems: 'center',
  },
  contentMobilePadding: {
    padding: spacing.md,
    paddingBottom: 88,
  },
  innerMax: {
    width: '100%',
    maxWidth: 1280,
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
    fontSize: 12,
    color: colors.textSecondary,
  },
});
