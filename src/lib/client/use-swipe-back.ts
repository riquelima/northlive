"use client";

import { useEffect, useRef } from "react";

/**
 * Nested swipe-back handlers form a stack: the most recently enabled screen
 * handles the gesture, so a subpage goes back to its parent instead of
 * skipping it. Listeners sit on the document because an edge touch often
 * starts in the page padding, outside the subpage's own element.
 */
const handlers: Array<{ id: number; back: () => void }> = [];
let handlerSeq = 0;

const EDGE_PX = 28;
const START_PX = 12;
const THRESHOLD_PX = 70;

interface SwipeBackOptions {
  enabled?: boolean;
  edge?: number;
  threshold?: number;
}

/** iOS-style edge swipe: dragging from the left edge to the right goes back. */
export function useSwipeBack(
  onBack: () => void,
  { enabled = true, edge = EDGE_PX, threshold = THRESHOLD_PX }: SwipeBackOptions = {},
) {
  const backRef = useRef(onBack);
  backRef.current = onBack;
  const idRef = useRef(0);
  if (idRef.current === 0) idRef.current = ++handlerSeq;

  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;

    const id = idRef.current;
    const handler = { id, back: () => backRef.current() };
    handlers.push(handler);

    let startX = 0;
    let startY = 0;
    let tracking = false;
    let claimed = false;
    let inScroller = false;

    const isTopHandler = () => handlers[handlers.length - 1]?.id === id;

    const isHorizontalScroller = (target: EventTarget | null): boolean => {
      let node = target instanceof Element ? target : null;
      while (node) {
        const overflowX = getComputedStyle(node).overflowX;
        if (overflowX === "auto" || overflowX === "scroll") return true;
        node = node.parentElement;
      }
      return false;
    };

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || !isTopHandler()) return;
      const touch = event.touches[0];
      if (touch.clientX > edge) return;
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
      claimed = false;
      inScroller = isHorizontalScroller(event.target);
    };

    const onMove = (event: TouchEvent) => {
      if (!tracking || !isTopHandler()) return;
      const touch = event.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (!claimed) {
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > START_PX) {
          tracking = false;
          return;
        }
        if (dx < START_PX || dx < Math.abs(dy) * 1.4) return;
        if (inScroller) {
          tracking = false;
          return;
        }
        claimed = true;
      }

      if (dx > 0 && event.cancelable) {
        event.preventDefault();
      }
    };

    const finish = (event: TouchEvent) => {
      if (!tracking) return;
      const touch = event.changedTouches[0];
      const dx = touch ? touch.clientX - startX : 0;
      const shouldGoBack = claimed && dx >= threshold && isTopHandler();
      tracking = false;
      claimed = false;
      if (shouldGoBack) handler.back();
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", finish, { passive: true });
    document.addEventListener("touchcancel", finish, { passive: true });

    return () => {
      const index = handlers.indexOf(handler);
      if (index >= 0) handlers.splice(index, 1);
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", finish);
      document.removeEventListener("touchcancel", finish);
    };
  }, [edge, enabled, threshold]);
}
