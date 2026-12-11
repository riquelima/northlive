"use client";

import React, { useEffect, useRef } from "react";

/**
 * Horizontal swipe anywhere on a tab screen (outside scrollers and controls)
 * moves to the adjacent tab. The left edge stays reserved for swipe-back.
 */
export function useTabSwipe(
  enabled: boolean,
  onNext: () => void,
  onPrev: () => void,
) {
  const nextRef = useRef(onNext);
  nextRef.current = onNext;
  const prevRef = useRef(onPrev);
  prevRef.current = onPrev;

  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;

    let startX = 0;
    let startY = 0;
    let tracking = false;
    let fired = false;

    const blocked = (target: EventTarget | null): boolean => {
      let node = target instanceof Element ? target : null;
      while (node) {
        const style = getComputedStyle(node);
        if (style.overflowX === "auto" || style.overflowX === "scroll") return true;
        if (
          node.closest(
            "input, textarea, select, [role='dialog'], [data-no-tab-swipe]",
          )
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (touch.clientX <= 28) return; // edge belongs to swipe-back
      if (blocked(event.target)) return;
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
      fired = false;
    };

    const onMove = (event: TouchEvent) => {
      if (!tracking || fired) return;
      const touch = event.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (Math.abs(dx) < 80 || Math.abs(dy) > Math.abs(dx) * 0.5) return;
      fired = true;
      if (dx < 0) nextRef.current();
      else prevRef.current();
    };

    const onEnd = () => {
      tracking = false;
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [enabled]);
}
