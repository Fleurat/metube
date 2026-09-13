/** YouTube dark-mode palette */
export const colors = {
  bg: '#0F0F0F',
  surface: '#212121',
  surfaceHigh: '#272727',
  surfaceHigher: '#3F3F3F',
  border: '#303030',
  text: '#F1F1F1',
  textSecondary: '#AAAAAA',
  textTertiary: '#717171',
  red: '#FF0033',
  redDark: '#CC0000',
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(0,0,0,0.55)',
  chip: '#272727',
  chipActive: '#F1F1F1',
  chipActiveText: '#0F0F0F',
  progressTrack: 'rgba(255,255,255,0.3)',
  progressBuffer: 'rgba(255,255,255,0.5)',
  like: '#3EA6FF',
} as const;

export const radius = {
  sm: 6,
  md: 12,
  lg: 18,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const font = {
  title: { fontSize: 16, fontWeight: '500' as const, color: colors.text },
  body: { fontSize: 14, color: colors.text },
  meta: { fontSize: 12, color: colors.textSecondary },
  header: { fontSize: 20, fontWeight: '700' as const, color: colors.text },
};

/** Spread into a style to cover the parent (RN 0.86 dropped `StyleSheet.absoluteFillObject` from the types). */
export const absoluteFill = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };
