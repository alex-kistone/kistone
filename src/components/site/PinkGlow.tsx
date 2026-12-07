/** Lueur vert pastel discrète en coin (charte sales.kistone.fr). */
export function PinkGlow({ className, strength = 0.35 }: { className: string; strength?: number }) {
  return (
    <div
      className={`pointer-events-none absolute rounded-full ${className}`}
      style={{ background: `radial-gradient(circle, rgba(168,216,185,${strength * 0.6}), rgba(168,216,185,${strength / 5}) 45%, rgba(168,216,185,0) 72%)` }}
      aria-hidden="true"
    />
  );
}
