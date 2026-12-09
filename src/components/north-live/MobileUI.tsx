"use client";

import React from "react";

/** Fixed chip text colors for the brand status palette. */
const CHIP_TEXT: Record<string, string> = {
  "#E2701A": "#292929",
  "#C99700": "#031E29",
  "#1F9D5A": "#232323",
};

export function chipTextColor(hex: string): string {
  return CHIP_TEXT[hex.toUpperCase()] || "#FFFFFF";
}

export function ScreenTitle({
  title,
  meta,
}: {
  title: string;
  meta?: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h1 className="nl-display text-[var(--nl-ink)] min-w-0 truncate">{title}</h1>
      {meta ? (
        <span className="nl-label-lg text-[var(--nl-soft)] tabular-nums whitespace-nowrap">
          {meta}
        </span>
      ) : null}
    </div>
  );
}

export function GlassHero({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`nl-glass-hero p-4 flex flex-col gap-3 ${className}`}>
      {children}
    </section>
  );
}

export function HeroStat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: React.ReactNode;
  tone?: "default" | "primary" | "ink";
}) {
  const color =
    tone === "primary"
      ? "text-[var(--nl-bright)]"
      : tone === "ink"
        ? "text-[var(--nl-ink)]"
        : "text-[var(--nl-ink)]";
  return (
    <div className="nl-kpi-tile">
      <p className="nl-label text-[var(--nl-muted)]">{label}</p>
      <p className={`nl-title tabular-nums mt-0.5 ${color}`}>{value}</p>
    </div>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="nl-label uppercase tracking-wider text-[var(--nl-muted)] px-1">
      {children}
    </h2>
  );
}

export interface SegmentOption<T extends string> {
  id: T;
  label: string;
  badge?: number;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = "grid-cols-3",
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className={`nl-seg ${className}`}>
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className="nl-seg-btn"
          >
            <span>{opt.label}</span>
            {opt.badge ? (
              <span className="min-w-[16px] h-4 px-1 rounded-full bg-[#d93636] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {opt.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function SolidChip({
  hex,
  children,
  className = "",
}: {
  hex: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      style={{ backgroundColor: hex, color: chipTextColor(hex) }}
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full nl-label whitespace-nowrap ${className}`}
    >
      {children}
    </span>
  );
}

export function EmptyCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="nl-card p-8 text-center">
      <p className="nl-body-sm text-[var(--nl-muted)]">{children}</p>
    </div>
  );
}
