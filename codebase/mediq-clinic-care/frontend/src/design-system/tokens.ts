/**
 * MediQ Design System Tokens — Executive Clinical Theme
 */
export const colors = {
  primary: '#1E5FD6',
  primaryHover: '#174AAE',
  primarySoft: '#EFF4FF',
  onPrimary: '#FFFFFF',
  secondary: '#174AAE',
  secondaryContainer: '#EAF1FC',
  onSecondaryContainer: '#174AAE',
  tertiary: '#0FA3A3',
  tertiaryContainer: '#E6F7F7',
  onTertiaryContainer: '#085C5C',

  // Clean clinical navigation palette
  brandInk: '#123B74',
  brandInkSoft: '#EAF2FF',
  sidebarBg: '#FFFFFF',
  sidebarSurface: '#F3F7FE',
  sidebarHover: '#F3F7FE',
  sidebarBorder: '#E4EAF2',
  sidebarText: '#52647A',
  sidebarMuted: '#718197',
  sidebarActiveBg: '#E8F1FF',

  // Canvas & surfaces
  background: '#F4F8FD',
  surface: '#F4F8FD',
  canvas: '#F7F9FC',
  surfaceLowest: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  surfaceHover: '#F1F5F9',
  surfaceLow: '#EFF4FA',
  surfaceContainer: '#E3ECFA',
  surfaceHigh: '#DAE5F7',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',

  textPrimary: '#1F2937',
  textInk: '#0F172A',
  textSecondary: '#475569',
  outline: '#64748B',

  success: '#157A50',
  onSuccess: '#FFFFFF',
  successContainer: '#ECFDF5',
  successBorder: '#A7F3D0',
  onSuccessContainer: '#065F46',

  warning: '#B45309',
  onWarning: '#FFFFFF',
  warningContainer: '#FFFBEB',
  warningBorder: '#FDE68A',
  onWarningContainer: '#92400E',

  error: '#C5282E',
  onError: '#FFFFFF',
  errorContainer: '#FEF2F2',
  errorBorder: '#FECACA',
  onErrorContainer: '#991B1B',

  info: '#1A5FB4',
  onInfo: '#FFFFFF',
  infoContainer: '#EFF6FF',
  infoBorder: '#BFDBFE',
  onInfoContainer: '#1E40AF',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  section: 40,
} as const;

export const radii = {
  sm: 6,
  default: 8,
  md: 10,
  lg: 12,
  xl: 16,
  full: 9999,
} as const;

export const typography = {
  displayLg: { fontSize: 36, lineHeight: 44, fontWeight: '700' as const, letterSpacing: -0.5 },
  displayLgMobile: { fontSize: 28, lineHeight: 36, fontWeight: '700' as const, letterSpacing: -0.4 },
  headlineLg: { fontSize: 24, lineHeight: 32, fontWeight: '700' as const, letterSpacing: -0.3 },
  headlineMd: { fontSize: 19, lineHeight: 26, fontWeight: '600' as const, letterSpacing: -0.2 },
  headlineSm: { fontSize: 16, lineHeight: 24, fontWeight: '600' as const },
  titleMd: { fontSize: 15, lineHeight: 22, fontWeight: '600' as const },
  bodyLg: { fontSize: 17, lineHeight: 26, fontWeight: '400' as const },
  bodyMd: { fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
  bodySm: { fontSize: 14, lineHeight: 20, fontWeight: '400' as const },
  labelLg: { fontSize: 15, lineHeight: 20, fontWeight: '600' as const },
  labelMd: { fontSize: 14, lineHeight: 20, fontWeight: '600' as const },
  labelSm: { fontSize: 13, lineHeight: 18, fontWeight: '600' as const },
  monoLg: { fontSize: 30, lineHeight: 36, fontWeight: '700' as const },
  monoMd: { fontSize: 14, lineHeight: 20, fontWeight: '600' as const },
} as const;

export const shadows = {
  card: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  elevated: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
} as const;

export const TOUCH_TARGET_MIN = 48;
