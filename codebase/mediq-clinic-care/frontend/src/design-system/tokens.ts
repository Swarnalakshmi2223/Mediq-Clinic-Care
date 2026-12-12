/**
 * MediQ Design System Tokens — derived directly from mediq_design_system.md
 */
export const colors = {
  primary: '#1E5FD6',
  primaryHover: '#174AAE',
  onPrimary: '#FFFFFF',
  secondary: '#174AAE',
  secondaryContainer: '#EAF1FC',
  onSecondaryContainer: '#174AAE',
  tertiary: '#0FA3A3', // Small accent only (e.g. "Live" dot)
  tertiaryContainer: '#E6F7F7',
  onTertiaryContainer: '#085C5C',

  background: '#F4F8FD',
  surface: '#F4F8FD',
  surfaceLowest: '#FFFFFF',
  surfaceLow: '#EAF1FC',
  surfaceContainer: '#E3ECFA',
  surfaceHigh: '#DAE5F7',
  border: '#E3E8EE',

  textPrimary: '#1F2937',
  textSecondary: '#5B6472',
  outline: '#6B7280',

  success: '#157A50',
  onSuccess: '#FFFFFF',
  successContainer: '#E6F6EE',
  onSuccessContainer: '#115E3B',

  warning: '#B45309',
  onWarning: '#FFFFFF',
  warningContainer: '#FEF3C7',
  onWarningContainer: '#78350F',

  error: '#C5282E',
  onError: '#FFFFFF',
  errorContainer: '#FEECEE',
  onErrorContainer: '#8E1B20',

  info: '#1A5FB4',
  onInfo: '#FFFFFF',
  infoContainer: '#EBF3FE',
  onInfoContainer: '#164E96',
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
  default: 10,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;

export const typography = {
  displayLg: { fontSize: 40, lineHeight: 48, fontWeight: '700' as const },
  displayLgMobile: { fontSize: 32, lineHeight: 40, fontWeight: '700' as const },
  headlineLg: { fontSize: 28, lineHeight: 36, fontWeight: '700' as const },
  headlineMd: { fontSize: 22, lineHeight: 28, fontWeight: '600' as const },
  headlineSm: { fontSize: 18, lineHeight: 26, fontWeight: '600' as const },
  titleMd: { fontSize: 18, lineHeight: 24, fontWeight: '600' as const },
  bodyLg: { fontSize: 18, lineHeight: 26, fontWeight: '400' as const },
  bodyMd: { fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
  bodySm: { fontSize: 14, lineHeight: 20, fontWeight: '400' as const },
  labelLg: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  labelMd: { fontSize: 14, lineHeight: 20, fontWeight: '600' as const },
  labelSm: { fontSize: 14, lineHeight: 18, fontWeight: '600' as const },
  monoLg: { fontSize: 34, lineHeight: 40, fontWeight: '700' as const },
  monoMd: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
} as const;

export const TOUCH_TARGET_MIN = 48;
