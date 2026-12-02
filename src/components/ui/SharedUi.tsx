"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { motion } from "framer-motion";

export function SectionHeader({
  eyebrow,
  title,
  subtitle,
  accent = "emerald",
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  accent?: "emerald" | "gold";
}) {
  return (
    <div className="mb-8">
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] mb-3.5">
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            accent === "gold" ? "bg-amber-400" : "bg-indigo-400"
          }`}
        />
        <span className="font-mono text-[11px] font-medium tracking-wide text-zinc-300">
          {eyebrow}
        </span>
      </div>
      <h1 className="text-3xl sm:text-4xl font-display font-bold text-white tracking-tight">
        {title}
      </h1>
      {subtitle && (
        <p className="mt-2.5 text-sm text-zinc-400 font-sans max-w-2xl leading-relaxed">
          {subtitle}
        </p>
      )}
    </div>
  );
}

export function ScoreRing({ score }: { score: number | null | undefined }) {
  if (score === null || score === undefined) {
    return (
      <div className="w-12 h-12 rounded-full border border-white/10 bg-white/[0.03] flex items-center justify-center text-[11px] font-mono text-zinc-500 shrink-0">
        —
      </div>
    );
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const r = 20;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);

  const strokeColor =
    clamped >= 75 ? "#34D399" : clamped >= 55 ? "#818CF8" : "#94A3B8";
  const textColor =
    clamped >= 75
      ? "text-emerald-300"
      : clamped >= 55
      ? "text-indigo-300"
      : "text-zinc-300";

  return (
    <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
      <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="3.2"
        />
        <motion.circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-xs font-display font-bold leading-none tabular-nums ${textColor}`}>
          {clamped}
        </span>
        <span className="text-[8px] font-mono uppercase text-zinc-500 mt-0.5">fit</span>
      </div>
    </div>
  );
}

export function GateBadge({
  label,
  verdict,
}: {
  label: string;
  verdict: "PASS" | "FAIL" | "FLAG" | string;
}) {
  const styles =
    verdict === "PASS"
      ? {
          wrap: "bg-emerald-500/10 border-emerald-500/25 text-emerald-300",
          dot: "bg-emerald-400",
        }
      : verdict === "FAIL"
      ? {
          wrap: "bg-rose-500/10 border-rose-500/25 text-rose-300",
          dot: "bg-rose-400",
        }
      : {
          wrap: "bg-amber-500/10 border-amber-500/25 text-amber-300",
          dot: "bg-amber-400",
        };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-mono tracking-wide ${styles.wrap}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${styles.dot}`} />
      <span className="text-zinc-400">{label}</span>
      <span className="font-semibold">{verdict}</span>
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
}) {
  return (
    <div className="glass-card p-12 text-center flex flex-col items-center justify-center border border-white/[0.08]">
      <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-300 mb-4">
        {icon}
      </div>
      <h3 className="text-lg font-display font-semibold text-white mb-2">{title}</h3>
      <p className="text-sm text-zinc-400 max-w-md mb-6 leading-relaxed">
        {description}
      </p>
      {actionHref && actionLabel && (
        <Link href={actionHref} className="btn-primary px-5 py-2.5">
          {actionLabel}
        </Link>
      )}
      {onAction && actionLabel && (
        <button onClick={onAction} className="btn-primary px-5 py-2.5">
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="glass-card shimmer p-6 border border-white/[0.06] flex flex-col gap-3"
        >
          <div className="h-4 w-1/3 bg-white/[0.08] rounded-md" />
          <div className="h-3 w-2/3 bg-white/[0.05] rounded-md" />
          <div className="h-3 w-1/2 bg-white/[0.04] rounded-md" />
        </div>
      ))}
    </div>
  );
}
