// Plain CSS recreation of the WebGL gradient's color wash — no canvas, no
// JS, renders on the server. Same three brand colors as the ShaderGradient
// variant (blue/pink/orange); only the blob positions change between the
// ten presets, everything else (colors, count, softness) is fixed so they
// read as one family.
const BLUE = "#3b82f6";
const PINK = "#ec4899";
const ORANGE = "#f97316";

type Blob = { color: string; x: number; y: number; size: number };
type Position = [Blob, Blob, Blob];

const POSITIONS: Record<number, Position> = {
  1: [
    { color: BLUE, x: 20, y: 20, size: 45 },
    { color: PINK, x: 80, y: 70, size: 42 },
    { color: ORANGE, x: 60, y: 95, size: 35 },
  ],
  2: [
    { color: PINK, x: 15, y: 25, size: 42 },
    { color: BLUE, x: 55, y: 10, size: 40 },
    { color: ORANGE, x: 85, y: 60, size: 38 },
  ],
  3: [
    { color: ORANGE, x: 20, y: 80, size: 40 },
    { color: BLUE, x: 30, y: 20, size: 42 },
    { color: PINK, x: 75, y: 25, size: 38 },
  ],
  4: [
    { color: BLUE, x: 50, y: 0, size: 48 },
    { color: PINK, x: 10, y: 90, size: 35 },
    { color: ORANGE, x: 90, y: 90, size: 35 },
  ],
  5: [
    { color: BLUE, x: 42, y: 45, size: 40 },
    { color: PINK, x: 55, y: 50, size: 38 },
    { color: ORANGE, x: 50, y: 60, size: 35 },
  ],
  6: [
    { color: BLUE, x: 5, y: 50, size: 38 },
    { color: PINK, x: 40, y: 50, size: 38 },
    { color: ORANGE, x: 75, y: 50, size: 38 },
  ],
  7: [
    { color: BLUE, x: 50, y: 30, size: 52 },
    { color: PINK, x: 85, y: 85, size: 25 },
    { color: ORANGE, x: 10, y: 85, size: 25 },
  ],
  8: [
    { color: PINK, x: 50, y: 30, size: 52 },
    { color: BLUE, x: 85, y: 85, size: 25 },
    { color: ORANGE, x: 10, y: 20, size: 25 },
  ],
  9: [
    { color: ORANGE, x: 50, y: 30, size: 52 },
    { color: BLUE, x: 10, y: 80, size: 25 },
    { color: PINK, x: 85, y: 15, size: 25 },
  ],
  10: [
    { color: BLUE, x: 15, y: 50, size: 42 },
    { color: PINK, x: 85, y: 50, size: 42 },
    { color: ORANGE, x: 50, y: 15, size: 30 },
  ],
};

export function GradientMeshBg({ position }: { position: number }) {
  const blobs = POSITIONS[position] ?? POSITIONS[1];
  const backgroundImage = blobs
    .map(
      (b) =>
        `radial-gradient(circle at ${b.x}% ${b.y}%, ${b.color} 0%, transparent ${b.size}%)`,
    )
    .join(", ");

  return (
    <div className="absolute inset-0" style={{ backgroundImage }} />
  );
}
