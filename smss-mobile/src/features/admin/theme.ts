// The School Admin app's own look (the "School Admin" page of the Claude design). It is applied to (admin) only: the other roles keep
// src/theme/tokens.ts. White text on every gradient stop, and every tile colour, is >= 4.5:1.
import type { FontSet } from '../../components/Text';

export const adminColors = {
  background: '#F6F3FF',
  surface: '#FFFFFF',
  primary: '#6D28D9',
  ink: '#1E1B3A',
  muted: '#5F5A7A',
  divider: '#EDE4FF',
  tint: '#EDE4FF',
  onHeader: '#FFFFFF',
  onHeaderTint: 'rgba(255,255,255,0.17)',
  headerStart: '#4C1D95',

  violet: '#6D28D9',
  blue: '#1D4ED8',
  green: '#047857',
  orange: '#C2410C',
  pink: '#BE185D',
  grey: '#5F5A7A',
  amber: '#92400E',
  red: '#B91C1C',
} as const;

export const headerGradient = 'linear-gradient(135deg, #4C1D95 0%, #7E22CE 45%, #BE185D 100%)';

export const adminFonts: FontSet = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_600SemiBold',
  semibold: 'PlusJakartaSans_700Bold',
  bold: 'PlusJakartaSans_800ExtraBold',
};

export const adminShadow = {
  shadowColor: '#4C1D95',
  shadowOpacity: 0.07,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
} as const;
