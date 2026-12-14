import React from 'react';

export type BadgeTone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

const TONE_MAP: Record<BadgeTone, string> = {
  success: 'bg-[#16A34A]/10 text-[#15803D] border-[#16A34A]/20',
  warning: 'bg-[#F59E0B]/12 text-[#B45309] border-[#F59E0B]/25',
  error: 'bg-[#DC2626]/10 text-[#B91C1C] border-[#DC2626]/20',
  info: 'bg-[#0D9488]/10 text-[#0F766E] border-[#0D9488]/25',
  neutral: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
};

export function resolveStatusTone(status: string): BadgeTone {
  const s = status.toLowerCase();
  if (
    s.includes('active') && !s.includes('inactive') ||
    s === 'in stock' ||
    s === 'received' ||
    s === 'fulfilled' ||
    s === 'dispatched' ||
    s === 'delivered' ||
    s === 'approved' ||
    s === 'processed' ||
    s === 'completed'
  ) {
    return 'success';
  }
  if (
    s.includes('low stock') ||
    s.includes('pending') ||
    s.includes('partial') ||
    s.includes('in transit') ||
    s === 'picking' ||
    s === 'packed' ||
    s.includes('confirmed')
  ) {
    return 'warning';
  }
  if (
    s.includes('out of stock') ||
    s.includes('cancelled') ||
    s.includes('inactive') ||
    s.includes('damaged') ||
    s.includes('expired')
  ) {
    return 'error';
  }
  if (s === 'draft' || s === 'non-tracked') {
    return 'neutral';
  }
  return 'info';
}

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ label, tone }) => {
  const resolved = tone ?? resolveStatusTone(label);
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${TONE_MAP[resolved]}`}
    >
      {label}
    </span>
  );
};
