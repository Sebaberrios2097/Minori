import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { logoXml } from './logo';
import { brand, useTheme } from './theme';

export type Glyph = 'home' | 'wallet' | 'movements' | 'calendar' | 'commitments' | 'settings' | 'back' | 'refresh' | 'plus';
const strokes: Record<Glyph, string> = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3Z', wallet: 'M3 6h18v14H3Z M3 10h18 M16 15h2', movements: 'M5 7h14m-4-4 4 4-4 4M19 17H5m4-4-4 4 4 4', calendar: 'M3 6h18v15H3Z M7 3v6M17 3v6M3 11h18M7 15h3m4 0h3m-10 3h3', commitments: 'M6 4h12v17l-6-4-6 4Z M9 9h6m-6 4h6', settings: 'M4 7h16M4 12h16M4 17h16M9 5v4m6 1v4m-6 1v4', back: 'M16 5l-7 7 7 7', refresh: 'M20 10a8 8 0 1 0-2 8M20 4v6h-6', plus: 'M12 5v14M5 12h14',
};
export function Icon({name, color, size = 24}: {name: Glyph; color: string; size?: number}) {
  return <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={strokes[name]} fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"/></Svg>;
}
export function Logo({size = 42}: {size?: number}) { return <SvgXml xml={logoXml} width={size} height={size * 691 / 998} />; }
export function Label({children, muted = false, size = 15, bold = false, color}: {children: ReactNode; muted?: boolean; size?: number; bold?: boolean; color?: string}) {
  const t = useTheme();
  return <Text style={{color: color ?? (muted ? t.muted : t.text), fontSize: size, fontWeight: bold ? '700' : '400', flexShrink: 1}}>{children}</Text>;
}
export function Panel({children, style}: {children: ReactNode; style?: ViewStyle}) {
  const t = useTheme();
  return <View style={[{backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 18, padding: 16, gap: 12}, style]}>{children}</View>;
}
export function Section({children}: {children: ReactNode}) { return <Label size={19} bold>{children}</Label>; }
export function Button({title, onPress, disabled = false, secondary = false}: {title: string; onPress: () => void; disabled?: boolean; secondary?: boolean}) {
  const t = useTheme();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({pressed}) => ({backgroundColor: secondary ? t.tint : brand, paddingHorizontal: 18, paddingVertical: 12, minHeight: 48, justifyContent: 'center', borderRadius: 14, opacity: disabled ? .5 : pressed ? .82 : 1})}><Text style={{color: secondary ? t.accent : '#FFF', fontSize: 16, fontWeight: '700', textAlign: 'center'}}>{title}</Text></Pressable>;
}
export function Field({label, ...props}: TextInputProps & {label: string}) {
  const t = useTheme();
  return <View style={{gap: 7}}><Label bold size={14}>{label}</Label><TextInput {...props} accessibilityLabel={label} placeholderTextColor={t.muted} style={{color: t.text, backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: 12, minHeight: 52, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16}}/></View>;
}
export function IconButton({name, label, onPress, disabled}: {name: Glyph; label: string; onPress: () => void; disabled?: boolean}) {
  const t = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} style={{height: 48, width: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: t.tint, borderRadius: 24, opacity: disabled ? .5 : 1}}><Icon name={name} color={t.accent}/></Pressable>;
}
export function Loading() { const t = useTheme(); return <ActivityIndicator color={t.accent} size="large" accessibilityLabel="Cargando"/>; }
export function ErrorNotice({message}: {message: string}) { const t = useTheme(); return message ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{fontSize: 14, color: t.expense}}>{message}</Text> : null; }
export function Empty({message}: {message: string}) { return <Panel><Label muted>{message}</Label></Panel>; }
