"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp, X } from "lucide-react";

/* ==========================================================================
   1. SlideOverDrawer — Viewport-fixed slide-over drawer via document.body portal
      Compatible with native document scrolling on iOS Safari & foldables.
   ========================================================================== */

interface SlideOverDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string; // e.g., "max-w-lg" | "max-w-2xl" | "max-w-4xl"
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  widthClass = "max-w-lg",
  headerExtra,
  footer,
  children,
}: SlideOverDrawerProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  const drawerNode = (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 backdrop-blur-[1.5px] transition-opacity"
        style={{ backgroundColor: "var(--backdrop-overlay)" }}
        onClick={onClose}
      />

      {/* Drawer Panel */}
      <div
        className={`relative z-10 flex h-full w-full ${widthClass} flex-col border-l shadow-2xl`}
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-default)",
        }}
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-start justify-between gap-3 border-b px-4 pt-[calc(env(safe-area-inset-top,0px)+0.875rem)] pb-3.5 sm:px-6 sm:pt-[calc(env(safe-area-inset-top,0px)+1rem)] sm:pb-4"
          style={{
            borderColor: "var(--border-default)",
            backgroundColor: "var(--bg-elevated)",
          }}
        >
          <div className="min-w-0 flex-1">
            <h2
              className="truncate text-base font-semibold tracking-tight"
              style={{ color: "var(--text-primary)" }}
            >
              {title}
            </h2>
            {subtitle && (
              <p
                className="mt-0.5 text-xs leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                {subtitle}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {headerExtra}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors"
              style={{
                borderColor: "var(--border-default)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--text-secondary)",
              }}
              aria-label="关闭抽屉"
              title="关闭 (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 pt-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] sm:px-6 sm:pt-5 sm:pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]">
          {children}
        </div>

        {/* Optional Sticky Footer */}
        {footer && (
          <div
            className="shrink-0 border-t px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] sm:px-6"
            style={{
              borderColor: "var(--border-default)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(drawerNode, document.body);
}

/* ==========================================================================
   2. HelpTip — Viewport-clamped `?` Popover rendered via document.body portal
      Dynamically measures trigger rect, clamps horizontally within [12, vw-w-12],
      and flips above the trigger if space below is insufficient.
   ========================================================================== */

interface HelpTipProps {
  label?: string;
  align?: "left" | "right" | "center";
  children: React.ReactNode;
}

export function HelpTip({
  label = "口径说明",
  align = "left",
  children,
}: HelpTipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null
  );
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const btnRect = buttonRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 8;

    const popWidth =
      popoverRef.current?.offsetWidth ?? Math.min(320, vw - margin * 2);
    const popHeight = popoverRef.current?.offsetHeight ?? 120;

    let desiredLeft: number;
    if (align === "right") {
      desiredLeft = btnRect.right - popWidth;
    } else if (align === "center") {
      desiredLeft = btnRect.left + btnRect.width / 2 - popWidth / 2;
    } else {
      desiredLeft = btnRect.left;
    }

    const maxLeft = Math.max(margin, vw - popWidth - margin);
    const clampedLeft = Math.min(Math.max(margin, desiredLeft), maxLeft);

    const spaceBelow = vh - btnRect.bottom - gap - margin;
    const spaceAbove = btnRect.top - gap - margin;

    let top: number;
    if (spaceBelow >= popHeight || spaceBelow >= spaceAbove) {
      top = Math.min(
        btnRect.bottom + gap,
        Math.max(margin, vh - popHeight - margin)
      );
    } else {
      top = Math.max(margin, btnRect.top - gap - popHeight);
    }

    setCoords({ top, left: clampedLeft });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, updatePosition]);

  return (
    <span className="relative inline-flex items-center">
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={label}
        aria-expanded={open}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full transition-colors hover:opacity-90"
        style={{ color: "var(--text-muted)" }}
      >
        <CircleHelp className="h-3.5 w-3.5" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="tooltip"
            className="stoa-card-elevated fixed z-[60] rounded-lg p-3 text-left text-xs font-normal leading-relaxed"
            style={{
              top: coords ? `${coords.top}px` : "-9999px",
              left: coords ? `${coords.left}px` : "-9999px",
              width: "min(320px, calc(100vw - 24px))",
              maxWidth: "calc(100vw - 24px)",
              color: "var(--text-secondary)",
              visibility: coords ? "visible" : "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {children}
          </div>,
          document.body
        )}
    </span>
  );
}

/* ==========================================================================
   3. SegmentedTabs — Calm Linear-style sub-tab / mode pill bar
   ========================================================================== */

export interface SegmentedTabOption<T extends string> {
  id: T;
  label: string;
  shortLabel?: string;
  badge?: string | number | null;
}

interface SegmentedTabsProps<T extends string> {
  options: SegmentedTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  size?: "sm" | "md";
  fullWidthMobile?: boolean;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  fullWidthMobile = false,
}: SegmentedTabsProps<T>) {
  return (
    <div
      className={`${
        fullWidthMobile ? "flex w-full sm:inline-flex sm:w-auto" : "inline-flex"
      } items-center gap-0.5 rounded-lg border p-0.5`}
      style={{
        backgroundColor: "var(--bg-subtle)",
        borderColor: "var(--border-default)",
      }}
      role="tablist"
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`${
              fullWidthMobile ? "flex-1 sm:flex-none" : ""
            } inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-all ${
              size === "sm"
                ? "px-2.5 py-1 text-xs"
                : "px-3 py-1.5 text-xs sm:px-3.5"
            }`}
            style={
              active
                ? {
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-primary)",
                    boxShadow: "0 1px 2px rgba(0, 0, 0, 0.06)",
                  }
                : {
                    color: "var(--text-secondary)",
                  }
            }
          >
            {opt.shortLabel ? (
              <>
                <span className="sm:hidden">{opt.shortLabel}</span>
                <span className="hidden sm:inline">{opt.label}</span>
              </>
            ) : (
              <span>{opt.label}</span>
            )}
            {opt.badge !== undefined && opt.badge !== null && (
              <span
                className="rounded-full px-1.5 py-0.2 tabular-nums text-[10px] font-semibold"
                style={{
                  backgroundColor: active
                    ? "var(--bg-subtle)"
                    : "var(--bg-surface)",
                  color: "var(--text-secondary)",
                }}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ==========================================================================
   4. ChartTimeWindow — Responsive monthly chart timeframe selector
      Mobile (< 640px) defaults to "6m", Desktop defaults to "12m".
   ========================================================================== */

export type ChartTimeWindow = "6m" | "12m" | "all";

export const CHART_TIME_WINDOW_OPTIONS: SegmentedTabOption<ChartTimeWindow>[] =
  [
    { id: "6m", label: "近 6 个月" },
    { id: "12m", label: "近 12 个月" },
    { id: "all", label: "全部" },
  ];

export function sliceByChartTimeWindow<T>(
  items: T[],
  window: ChartTimeWindow
): T[] {
  if (window === "6m") return items.slice(-6);
  if (window === "12m") return items.slice(-12);
  return items;
}

export function useChartTimeWindow(): [
  ChartTimeWindow,
  (next: ChartTimeWindow) => void
] {
  const [timeWindow, setTimeWindowState] = useState<ChartTimeWindow>("12m");
  const manualOverrideRef = useRef(false);

  useEffect(() => {
    if (
      !manualOverrideRef.current &&
      typeof window !== "undefined" &&
      window.innerWidth < 640
    ) {
      setTimeWindowState("6m");
    }
  }, []);

  const setTimeWindow = (next: ChartTimeWindow) => {
    manualOverrideRef.current = true;
    setTimeWindowState(next);
  };

  return [timeWindow, setTimeWindow];
}
