"use client";

import React, { useRef, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";

interface PullToRefreshProps {
  onRefresh: () => Promise<void> | void;
  disabled?: boolean;
  children: React.ReactNode;
}

const TRIGGER_THRESHOLD_PX = 58;
const MAX_PULL_PX = 88;

export function PullToRefresh({
  onRefresh,
  disabled = false,
  children,
}: PullToRefreshProps) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (disabled || refreshing) return;
    if (typeof window !== "undefined" && window.scrollY > 4) return;
    if (e.touches.length !== 1) return;
    startYRef.current = e.touches[0].clientY;
    pullingRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (disabled || refreshing || startYRef.current === null) return;
    if (typeof window !== "undefined" && window.scrollY > 4) {
      startYRef.current = null;
      pullingRef.current = false;
      setPullDistance(0);
      return;
    }

    const delta = e.touches[0].clientY - startYRef.current;
    if (delta > 10) {
      pullingRef.current = true;
      const damped = Math.min(MAX_PULL_PX, Math.round((delta - 10) * 0.48));
      setPullDistance(damped);
    } else if (pullingRef.current) {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = async () => {
    if (startYRef.current === null) return;
    startYRef.current = null;

    if (!pullingRef.current) {
      setPullDistance(0);
      return;
    }
    pullingRef.current = false;

    if (pullDistance >= TRIGGER_THRESHOLD_PX && !refreshing && !disabled) {
      setRefreshing(true);
      setPullDistance(48);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
        setPullDistance(0);
      }
    } else {
      setPullDistance(0);
    }
  };

  const readyToTrigger = pullDistance >= TRIGGER_THRESHOLD_PX;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={() => void handleTouchEnd()}
      onTouchCancel={() => {
        startYRef.current = null;
        pullingRef.current = false;
        setPullDistance(0);
      }}
      className="relative"
    >
      {(pullDistance > 0 || refreshing) && (
        <div
          className="flex items-center justify-center overflow-hidden transition-all duration-150"
          style={{ height: `${refreshing ? 44 : pullDistance}px` }}
        >
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#BFDBFE] dark:border-[#3B82F6]/30 bg-white dark:bg-[#131C31] text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6]">
            {refreshing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>جارٍ التحديث...</span>
              </>
            ) : (
              <>
                <RefreshCw
                  className={`w-3.5 h-3.5 transition-transform ${
                    readyToTrigger ? "rotate-180 text-emerald-500" : ""
                  }`}
                />
                <span>
                  {readyToTrigger ? "أفلت للتحديث" : "اسحب للأسفل للتحديث"}
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {children}
    </div>
  );
}
