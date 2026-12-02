"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { OpportunityType } from "@/lib/discovery/types";

const STORAGE_KEY = "internops.platformMode";

interface PlatformModeContextValue {
  mode: OpportunityType;
  setMode: (next: OpportunityType) => void;
  toggleMode: () => void;
  isJobsMode: boolean;
  singular: string;
  plural: string;
}

const PlatformModeContext = createContext<PlatformModeContextValue | null>(null);

export function PlatformModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<OpportunityType>("internship");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "job" || saved === "internship") {
        setModeState(saved);
      }
    } catch {
      // ignore storage unavailability
    }
  }, []);

  const setMode = useCallback((next: OpportunityType) => {
    setModeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage unavailability
    }
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: OpportunityType = prev === "internship" ? "job" : "internship";
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore storage unavailability
      }
      return next;
    });
  }, []);

  const value = useMemo<PlatformModeContextValue>(
    () => ({
      mode,
      setMode,
      toggleMode,
      isJobsMode: mode === "job",
      singular: mode === "job" ? "Job" : "Internship",
      plural: mode === "job" ? "Jobs" : "Internships",
    }),
    [mode, setMode, toggleMode]
  );

  return (
    <PlatformModeContext.Provider value={value}>
      {children}
    </PlatformModeContext.Provider>
  );
}

export function usePlatformMode(): PlatformModeContextValue {
  const ctx = useContext(PlatformModeContext);
  if (!ctx) {
    throw new Error("usePlatformMode must be used inside PlatformModeProvider");
  }
  return ctx;
}
