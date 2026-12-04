export function AmbientBackdrop({
  variant = "default",
}: {
  variant?: "default" | "dense";
}) {
  const dotSize = variant === "dense" ? "20px 20px" : "28px 28px";

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-0">
      <div
        className="absolute -top-[16%] left-1/2 -translate-x-1/2 w-[78vw] max-w-[1100px] h-[420px] rounded-full blur-3xl opacity-75"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(32,85,255,0.10) 0%, rgba(59,130,246,0.04) 45%, transparent 75%)",
        }}
      />
      <div
        className="absolute bottom-[6%] right-[4%] w-[34vw] h-[34vw] rounded-full blur-3xl opacity-45"
        style={{
          background:
            "radial-gradient(circle, rgba(32,85,255,0.06) 0%, transparent 70%)",
        }}
      />
      <div
        className="absolute inset-0 [mask-image:radial-gradient(ellipse_75%_60%_at_50%_22%,#000_55%,transparent_100%)]"
        style={{
          backgroundImage: "radial-gradient(rgba(255,255,255,0.055) 1px, transparent 1px)",
          backgroundSize: dotSize,
        }}
      />
    </div>
  );
}
