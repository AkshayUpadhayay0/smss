import { createContext, useContext } from 'react';
import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';
import { colors, fonts } from '../theme/tokens';

export type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'small' | 'label' | 'tab';

type Weight = keyof typeof fonts;
export type FontSet = Record<Weight, string>;

/** The font family for each weight. Inter everywhere; the School Admin screens provide their own set. */
export const FontsContext = createContext<FontSet>(fonts);

const weights: Record<TextVariant, Weight> = { display: 'bold', title: 'bold', heading: 'semibold', body: 'regular', small: 'regular', label: 'semibold', tab: 'semibold' };

const variants: Record<TextVariant, TextStyle> = {
  display: { fontSize: 28, lineHeight: 34, color: colors.ink },
  title: { fontSize: 22, lineHeight: 28, color: colors.ink },
  heading: { fontSize: 17, lineHeight: 23, color: colors.ink },
  body: { fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  small: { fontSize: 13, lineHeight: 18, color: colors.muted },
  label: { fontSize: 13, lineHeight: 18, color: colors.inkSoft },
  tab: { fontSize: 11, lineHeight: 14, color: colors.muted },
};

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  color?: string;
  weight?: Weight;
}

/** Every piece of text in the app goes through this, so the app font and the contrast-checked colours apply everywhere. */
export function Text({ variant = 'body', color, weight, style, ...rest }: TextProps) {
  const set = useContext(FontsContext);
  return <RNText {...rest} style={[variants[variant], { fontFamily: set[weight ?? weights[variant]] }, color ? { color } : null, style]} />;
}
