"use client";

import { useEffect, useState } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";

export function CustomCursor() {
  const prefersReduced = useReducedMotion();
  const [enabled, setEnabled] = useState(false);
  const [label, setLabel] = useState<string | null>(null);

  const rawX = useMotionValue(-100);
  const rawY = useMotionValue(-100);
  const springConfig = { damping: 34, stiffness: 460, mass: 0.35 };
  const x = useSpring(rawX, springConfig);
  const y = useSpring(rawY, springConfig);

  useEffect(() => {
    if (prefersReduced || window.matchMedia("(pointer: coarse)").matches) {
      return;
    }
    setEnabled(true);

    const onMove = (e: MouseEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
    };
    const onOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const cursorHost = target?.closest("[data-cursor]");
      setLabel(cursorHost ? cursorHost.getAttribute("data-cursor") : null);
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("mouseover", onOver, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseover", onOver);
    };
  }, [prefersReduced, rawX, rawY]);

  if (!enabled) return null;

  return (
    <>
      <motion.div
        aria-hidden="true"
        className="fixed top-0 left-0 w-2 h-2 bg-emerald-400 rounded-full pointer-events-none z-[9999] mix-blend-difference will-change-transform"
        style={{ x, y, translateX: "-50%", translateY: "-50%" }}
      />
      <motion.div
        aria-hidden="true"
        className="fixed top-0 left-0 w-20 h-20 rounded-full pointer-events-none z-[9998] flex items-center justify-center border will-change-transform"
        style={{ x, y, translateX: "-50%", translateY: "-50%" }}
        animate={{
          scale: label ? 1 : 0.45,
          borderColor: label ? "rgba(245, 158, 11, 0.6)" : "rgba(16, 185, 129, 0.35)",
          backgroundColor: label ? "rgba(245, 158, 11, 0.08)" : "rgba(16, 185, 129, 0.03)",
        }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
      >
        {label && (
          <motion.span
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-[9px] font-display font-bold tracking-widest text-gold-400 uppercase select-none text-center px-1"
          >
            {label}
          </motion.span>
        )}
      </motion.div>
    </>
  );
}
