import { motion, useScroll, useSpring } from "framer-motion";

export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 34,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 h-[2px] origin-left bg-gradient-to-r from-[#2055FF] via-[#3B82F6] to-[#60A5FA] z-[60] pointer-events-none will-change-transform no-print"
      style={{ scaleX }}
    />
  );
}
