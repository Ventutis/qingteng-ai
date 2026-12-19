import type { ReportTheme } from '../types';
export const THEME_STYLES: Record<
  ReportTheme,
  {
    name: string;
    dot: string;
    headerBg: string;
    headerAccent: string;
    cardBg: string;
    badgeBg: string;
    badgeText: string;
    border: string;
    accentText: string;
    softBg: string;
  }
> = {
  emerald: {
    name: '书院雅致绿',
    dot: '#0F5132',
    headerBg: 'linear-gradient(135deg, #0F5132 0%, #196F47 100%)',
    headerAccent: '#D1FAE5',
    cardBg: '#FAF9F5',
    badgeBg: '#ECFDF5',
    badgeText: '#065F46',
    border: '#D6D3C9',
    accentText: '#0F5132',
    softBg: '#F0F7F4',
  },
  navy: {
    name: '教研专业蓝',
    dot: '#1E3A5F',
    headerBg: 'linear-gradient(135deg, #1E3A5F 0%, #2B547E 100%)',
    headerAccent: '#DBEAFE',
    cardBg: '#F8FAFC',
    badgeBg: '#EFF6FF',
    badgeText: '#1E40AF',
    border: '#CBD5E1',
    accentText: '#1E3A5F',
    softBg: '#F1F5F9',
  },
  amber: {
    name: '暖纸手账风',
    dot: '#92400E',
    headerBg: 'linear-gradient(135deg, #78350F 0%, #B45309 100%)',
    headerAccent: '#FEF3C7',
    cardBg: '#FFFDF7',
    badgeBg: '#FEF3C7',
    badgeText: '#92400E',
    border: '#E7DCC6',
    accentText: '#92400E',
    softBg: '#FDF8EC',
  },
};

