import { useColorScheme } from 'react-native';
export const brand = '#5720B3';
export const orange = '#FC7A26';
export const magenta = '#B92A8B';
export const light = { dark: false, background: '#FAF8FE', surface: '#FFFFFF', subtle: '#F5F0FC', text: '#1F1533', muted: '#71667F', border: '#E7E0EF', tint: '#F1E9FE', accent: '#5720B3', income: '#117047', expense: '#B51E31' };
export const dark = { dark: true, background: '#140B26', surface: '#201432', subtle: '#2B1C41', text: '#F5EFFD', muted: '#BCAFCC', border: '#39274E', tint: '#392251', accent: '#C9A6FF', income: '#69D7A5', expense: '#FF9BA8' };
export type Theme = typeof light;
export function useTheme(): Theme { return useColorScheme() === 'dark' ? dark : light; }
