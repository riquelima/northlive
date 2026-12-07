"use client";

import React, { useEffect, useState } from "react";
import { BrandSparkleIcon } from "./BrandLogo";

interface SplashLaunchScreenProps {
  durationMs?: number;
  onComplete: () => void;
}

const STATUS_STEPS = [
  "Autenticando painel North Live…",
  "Conectando agenda, cleaners e alertas…",
  "Tudo pronto!",
] as const;

export function SplashLaunchScreen({
  durationMs = 3000,
  onComplete,
}: SplashLaunchScreenProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const fadeLeadMs = 320;
    const t1 = window.setTimeout(() => setStepIdx(1), Math.round(durationMs * 0.34));
    const t2 = window.setTimeout(() => setStepIdx(2), Math.round(durationMs * 0.74));
    const tExit = window.setTimeout(
      () => setExiting(true),
      Math.max(200, durationMs - fadeLeadMs),
    );
    const tDone = window.setTimeout(() => onComplete(), durationMs);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(tExit);
      window.clearTimeout(tDone);
    };
  }, [durationMs, onComplete]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Carregando North Live"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#06212C] text-white px-6 pt-[max(32px,env(safe-area-inset-top))] pb-[max(32px,env(safe-area-inset-bottom))] overflow-hidden transition-all duration-300 ease-out ${
        exiting ? "opacity-0 scale-[1.03] pointer-events-none" : "opacity-100 scale-100"
      }`}
    >
      {/* Subtle radial atmosphere */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 42%, rgba(14, 192, 224, 0.22) 0%, rgba(10, 46, 60, 0.45) 42%, rgba(6, 33, 44, 1) 78%)",
        }}
      />

      <div className="relative z-10 w-full flex justify-center pt-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/8 border border-white/12 text-[11px] font-semibold tracking-wider uppercase text-[#8DDDF0]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#0EC0E0] nl-live-dot" />
          Atlanta · Operação Ao Vivo
        </span>
      </div>

      {/* Center animated icon + brand lockup */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-[300px] w-full">
        <div className="relative mb-6 flex items-center justify-center">
          {/* Breathing cyan aura */}
          <div
            aria-hidden="true"
            className="nl-splash-halo absolute -inset-6 rounded-full bg-[#0EC0E0]/25 blur-2xl"
          />

          {/* Subtle orbital ring */}
          <div
            aria-hidden="true"
            className="nl-splash-ring absolute -inset-2.5 rounded-[34px] border border-dashed border-[#0EC0E0]/40"
          />

          {/* Official North Cleaning icon card with glass shimmer */}
          <div className="nl-splash-icon-enter relative w-24 h-24 rounded-[26px] p-1 bg-gradient-to-br from-[#46D3EC]/50 via-[#0EC0E0]/20 to-[#0A2E3C] shadow-[0_20px_50px_rgba(14,192,224,0.35)] overflow-hidden">
            <BrandSparkleIcon className="w-full h-full rounded-[22px]" />
            <div
              aria-hidden="true"
              className="nl-splash-shimmer pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent"
            />
          </div>
        </div>

        <img
          src="/brand/north-cleaning-atl-logo.webp"
          alt="North Cleaning ATL"
          className="h-12 w-auto object-contain brightness-110 nl-screen-enter"
        />

        <p className="mt-2 text-lg font-extrabold tracking-tight text-white">
          North Live
        </p>

        {/* Evolving status label */}
        <p
          key={stepIdx}
          className="mt-3 text-xs font-medium text-[#B3C8D1] nl-screen-enter"
        >
          {STATUS_STEPS[stepIdx]}
        </p>

        {/* Sleek 3-second progress pill */}
        <div className="mt-4 w-48 h-1.5 rounded-full bg-white/10 overflow-hidden p-[1px]">
          <div className="nl-splash-progress-bar h-full w-full rounded-full bg-gradient-to-r from-[#0A7A92] via-[#0EC0E0] to-[#8EEBFF]" />
        </div>
      </div>

      <p className="relative z-10 text-[11px] font-medium text-[#7DA0AF]">
        North Cleaning Services LLC
      </p>
    </div>
  );
}
