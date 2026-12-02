export function AmbientBackdrop({
  variant = "default",
}: {
  variant?: "default" | "dense";
}) {
  const dotSize = variant === "dense" ? "24px 24px" : "36px 36px";

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-0">
      {/* Top architectural aurora beam */}
      <div
        className="absolute -top-[18%] left-1/2 -translate-x-1/2 w-[78vw] max-w-[1100px] h-[440px] rounded-full blur-3xl opacity-70"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(99,102,241,0.16) 0%, rgba(139,92,246,0.08) 42%, rgba(56,189,248,0.03) 68%, transparent 100%)",
        }}
      />
      {/* Secondary subtle cyan depth glow */}
      <div
        className="absolute bottom-[8%] right-[4%] w-[36vw] h-[36vw] rounded-full blur-3xl opacity-50"
        style={{
          background:
            "radial-gradient(circle, rgba(56,189,248,0.08) 0%, rgba(99,102,241,0.02) 50%, transparent 75%)",
        }}
      />
      {/* Subtle monochrome dot matrix */}
      <div
        className="absolute inset-0 [mask-image:radial-gradient(ellipse_75%_60%_at_50%_25%,#000_55%,transparent_100%)]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: dotSize,
        }}
      />
    </div>
  );
}
