import React, { useState } from 'react';
import { formatCurrency, formatNumber } from '../../utils/formatters';

export interface MovementBarPoint {
  label: string;
  inward: number;
  outward: number;
}

export const StockMovementChart: React.FC<{ data: MovementBarPoint[] }> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(
    10,
    ...data.map((d) => Math.max(d.inward, d.outward))
  );

  return (
    <div className="w-full">
      <div className="flex items-center justify-end gap-5 text-xs text-[#64748B] mb-4">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#0D9488]" />
          Stock Inward
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#133A3A]" />
          Stock Outward
        </span>
      </div>

      <div className="relative h-48 flex items-end gap-3 border-b border-[#E2E8F0] pb-2 px-1">
        {/* Horizontal reference lines */}
        <div className="absolute inset-0 bottom-2 pointer-events-none flex flex-col justify-between">
          {[1, 0.5, 0].map((ratio) => (
            <div key={ratio} className="w-full border-t border-dashed border-[#E2E8F0]/80 relative">
              <span className="absolute -top-2.5 left-0 text-[10px] font-mono text-[#64748B] bg-white pr-1 tabular-nums">
                {Math.round(maxVal * ratio)}
              </span>
            </div>
          ))}
        </div>

        <div className="relative z-10 flex-1 grid grid-cols-6 gap-3 items-end h-full pl-8">
          {data.map((point, idx) => {
            const inHeight = Math.max(4, Math.round((point.inward / maxVal) * 145));
            const outHeight = Math.max(4, Math.round((point.outward / maxVal) * 145));
            const isHovered = hoveredIdx === idx;
            return (
              <div
                key={point.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="flex flex-col items-center justify-end h-full group relative"
              >
                {isHovered && (
                  <div className="absolute -top-11 z-20 bg-[#133A3A] text-white text-[11px] rounded px-2.5 py-1 whitespace-nowrap shadow-md tabular-nums">
                    {point.label}: +{formatNumber(point.inward)} in / -{formatNumber(point.outward)} out
                  </div>
                )}
                <div className="flex items-end gap-1.5 w-full justify-center">
                  <div
                    style={{ height: `${point.inward === 0 ? 2 : inHeight}px` }}
                    className="w-3.5 sm:w-4 bg-[#0D9488] rounded-t transition-opacity group-hover:opacity-90"
                  />
                  <div
                    style={{ height: `${point.outward === 0 ? 2 : outHeight}px` }}
                    className="w-3.5 sm:w-4 bg-[#133A3A] rounded-t transition-opacity group-hover:opacity-90"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-6 gap-3 pl-8 pt-2 text-center">
        {data.map((point) => (
          <span key={point.label} className="text-[11px] text-[#64748B] truncate">
            {point.label}
          </span>
        ))}
      </div>
    </div>
  );
};

export interface ValueSlice {
  label: string;
  value: number;
  color: string;
}

export const InventoryValueChart: React.FC<{ slices: ValueSlice[]; currency?: string }> = ({
  slices,
  currency = 'INR',
}) => {
  const total = Math.max(
    1,
    slices.reduce((sum, s) => sum + s.value, 0)
  );

  return (
    <div className="space-y-3.5">
      {/* Stacked horizontal proportion bar */}
      <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
        {slices.map((s) => {
          const pct = (s.value / total) * 100;
          if (pct <= 0) return null;
          return (
            <div
              key={s.label}
              style={{ width: `${pct}%`, backgroundColor: s.color }}
              title={`${s.label}: ${formatCurrency(s.value, currency)}`}
            />
          );
        })}
      </div>

      <div className="space-y-2.5">
        {slices.map((s) => {
          const pct = Math.round((s.value / total) * 100);
          return (
            <div key={s.label} className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span className="text-[#1E293B] truncate font-medium">{s.label}</span>
              </div>
              <div className="flex items-center gap-3 shrink-0 tabular-nums">
                <span className="text-[#64748B]">{pct}%</span>
                <span className="font-mono font-medium text-[#1E293B]">
                  {formatCurrency(s.value, currency)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
