"use client";

/** Short tactile feedback for key actions. Safe no-op where unsupported. */
export function haptic(pattern: number | number[] = 18): void {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    /* ignore */
  }
}

export const hapticSuccess = () => haptic([25, 40, 25]);
export const hapticCancel = () => haptic([45, 35, 45]);
export const hapticTap = () => haptic(12);
