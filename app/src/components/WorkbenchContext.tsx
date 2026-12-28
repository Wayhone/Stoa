"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { formatMoney, formatShares } from "@/lib/format";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export interface ChartPalette {
  income: string;
  spend: string;
  grid: string;
  axis: string;
  cushion: string;
  etf: string;
  stock: string;
  cash: string;
  unvested: string;
}

const LIGHT_CHART_PALETTE: ChartPalette = {
  income: "#2a755d",
  spend: "#524e46",
  grid: "#e2ddd3",
  axis: "#7d776d",
  cushion: "#2a755d",
  etf: "#4a5f75",
  stock: "#7d6852",
  cash: "#9c9487",
  unvested: "#b5afa4",
};

const DARK_CHART_PALETTE: ChartPalette = {
  income: "#52ad8d",
  spend: "#8e887d",
  grid: "#282622",
  axis: "#857f75",
  cushion: "#52ad8d",
  etf: "#6e89a8",
  stock: "#b0967a",
  cash: "#706b61",
  unvested: "#56524a",
};

const STORAGE_THEME_KEY = "stoa_theme";
const STORAGE_PRIVACY_ALWAYS_DEFAULT_KEY = "stoa_privacy_always_default_on";
const STORAGE_PRIVACY_LAST_KEY = "stoa_privacy_hidden";

interface WorkbenchContextValue {
  themePref: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setThemePref: (pref: ThemePreference) => void;
  cycleTheme: () => void;
  chartPalette: ChartPalette;

  privacyHidden: boolean;
  setPrivacyHidden: (hidden: boolean) => void;
  togglePrivacy: () => void;
  alwaysHideOnOpen: boolean;
  setAlwaysHideOnOpen: (val: boolean) => void;

  money: (
    value: number | null | undefined,
    options?: { showPlus?: boolean; compact?: boolean }
  ) => string;
  shares: (value: number | null | undefined) => string;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

export function WorkbenchProvider({ children }: { children: React.ReactNode }) {
  const [themePref, setThemePrefState] = useState<ThemePreference>("system");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");

  // Default ON when opening to avoid jarring large dollar numbers on first paint
  const [privacyHidden, setPrivacyHiddenState] = useState<boolean>(true);
  const [alwaysHideOnOpen, setAlwaysHideOnOpenState] = useState<boolean>(true);

  // Hydrate theme & privacy preferences from localStorage
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem(
        STORAGE_THEME_KEY
      ) as ThemePreference | null;
      if (
        savedTheme === "light" ||
        savedTheme === "dark" ||
        savedTheme === "system"
      ) {
        setThemePrefState(savedTheme);
      }

      const savedAlways = localStorage.getItem(
        STORAGE_PRIVACY_ALWAYS_DEFAULT_KEY
      );
      const shouldAlwaysHide = savedAlways === null ? true : savedAlways === "1";
      setAlwaysHideOnOpenState(shouldAlwaysHide);

      if (shouldAlwaysHide) {
        setPrivacyHiddenState(true);
      } else {
        const lastHidden = localStorage.getItem(STORAGE_PRIVACY_LAST_KEY);
        setPrivacyHiddenState(lastHidden === null ? true : lastHidden === "1");
      }
    } catch {
      // Ignore storage access errors in restricted modes
    }
  }, []);

  // Apply resolved theme to <html data-theme="..."> and listen to OS changes
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");

    const apply = () => {
      const nextResolved: ResolvedTheme =
        themePref === "dark"
          ? "dark"
          : themePref === "light"
          ? "light"
          : mql.matches
          ? "dark"
          : "light";
      setResolvedTheme(nextResolved);
      document.documentElement.setAttribute("data-theme", nextResolved);

      // Keep mobile/PWA status bar theme-color synchronized
      const color = nextResolved === "dark" ? "#141412" : "#efece6";
      const metas = document.querySelectorAll('meta[name="theme-color"]');
      metas.forEach((m) => m.setAttribute("content", color));
    };

    apply();
    mql.addEventListener("change", apply);
    return () => mql.removeEventListener("change", apply);
  }, [themePref]);

  const setThemePref = useCallback((pref: ThemePreference) => {
    setThemePrefState(pref);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, pref);
    } catch {}
  }, []);

  const cycleTheme = useCallback(() => {
    setThemePrefState((prev) => {
      const next: ThemePreference =
        prev === "system" ? "light" : prev === "light" ? "dark" : "system";
      try {
        localStorage.setItem(STORAGE_THEME_KEY, next);
      } catch {}
      return next;
    });
  }, []);

  const setPrivacyHidden = useCallback((hidden: boolean) => {
    setPrivacyHiddenState(hidden);
    try {
      localStorage.setItem(STORAGE_PRIVACY_LAST_KEY, hidden ? "1" : "0");
    } catch {}
  }, []);

  const togglePrivacy = useCallback(() => {
    setPrivacyHiddenState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_PRIVACY_LAST_KEY, next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  const setAlwaysHideOnOpen = useCallback(
    (val: boolean) => {
      setAlwaysHideOnOpenState(val);
      try {
        localStorage.setItem(
          STORAGE_PRIVACY_ALWAYS_DEFAULT_KEY,
          val ? "1" : "0"
        );
        localStorage.setItem(
          STORAGE_PRIVACY_LAST_KEY,
          privacyHidden ? "1" : "0"
        );
      } catch {}
    },
    [privacyHidden]
  );

  // Global keyboard shortcut `H` to toggle Privacy Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== "h" && e.key !== "H") return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable
        ) {
          return;
        }
      }
      e.preventDefault();
      togglePrivacy();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePrivacy]);

  const money = useCallback(
    (
      value: number | null | undefined,
      options?: { showPlus?: boolean; compact?: boolean }
    ) => formatMoney(value, privacyHidden, options),
    [privacyHidden]
  );

  const shares = useCallback(
    (value: number | null | undefined) => formatShares(value, privacyHidden),
    [privacyHidden]
  );

  const chartPalette =
    resolvedTheme === "dark" ? DARK_CHART_PALETTE : LIGHT_CHART_PALETTE;

  const ctxValue = useMemo<WorkbenchContextValue>(
    () => ({
      themePref,
      resolvedTheme,
      setThemePref,
      cycleTheme,
      chartPalette,
      privacyHidden,
      setPrivacyHidden,
      togglePrivacy,
      alwaysHideOnOpen,
      setAlwaysHideOnOpen,
      money,
      shares,
    }),
    [
      themePref,
      resolvedTheme,
      setThemePref,
      cycleTheme,
      chartPalette,
      privacyHidden,
      setPrivacyHidden,
      togglePrivacy,
      alwaysHideOnOpen,
      setAlwaysHideOnOpen,
      money,
      shares,
    ]
  );

  return (
    <WorkbenchContext.Provider value={ctxValue}>
      {children}
    </WorkbenchContext.Provider>
  );
}

export function useWorkbench(): WorkbenchContextValue {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) {
    throw new Error("useWorkbench must be used inside WorkbenchProvider");
  }
  return ctx;
}
