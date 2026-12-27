"use client";

import { useId } from "react";

export const CORNER = 8;
const OVERLAP = 0.5;
const EDGE = 2;

// One category's thickness in px, month by month. Bottom layer first.
export interface Layer {
  key: string;
  color: string;
  heights: number[];
}

interface Point {
  x: number;
  y: number;
}

// Flat for `flat` px around each point, so a month reads as a level and the curve never overshoots.
function curve(points: Point[], flat: number): string {
  return points
    .slice(1)
    .map((to, i) => {
      const from = points[i];
      const dir = Math.sign(to.x - from.x);
      const middle = (from.x + to.x) / 2;
      return `H${from.x + dir * flat}C${middle},${from.y} ${middle},${to.y} ${to.x - dir * flat},${to.y}`;
    })
    .join("");
}

export const stackHeight = (layers: Layer[], month: number) => layers.reduce((sum, l) => sum + l.heights[month], 0);
// Bands overlap a little, or hairlines show between them; an empty one must not, or its color does.
// A darker edge parts a band from the one on it: less on a thin band, none on the outline.
export function seamOf(layers: Layer[], layer: number, month: number): { overlap: number; edge: number } {
  const thickness = layers[layer].heights[month];
  const above = stackHeight(layers.slice(layer + 1), month);
  return { overlap: Math.min(OVERLAP, thickness), edge: EDGE * Math.min(1, thickness / 8, above / 4) };
}
export const edgeColor = (color: string) => `color-mix(in oklab, ${color} 72%, black)`;

// A stretch of river over the months from `from` up to `to`.
export function Bands({ layers, from, to, width, step, height }: { layers: Layer[]; from: number; to: number; width: number; step: number; height: number }) {
  const clip = useId();
  const months = Array.from({ length: to - from }, (_, i) => from + i);
  const flat = step * 0.2;
  const xOf = (i: number) => (months.length === 1 ? width / 2 : (i + 0.5) * step);
  const topsAfter = (count: number): Point[] => months.map((m, i) => ({ x: xOf(i), y: height - stackHeight(layers.slice(0, count), m) }));
  const outline = topsAfter(layers.length);
  const [first, last] = [outline[0], outline[outline.length - 1]];

  if (outline.every((p) => p.y === height)) {
    return (
      <svg width={width} height={height} className="shrink-0" aria-hidden>
        <rect y={height - 4} width={width} height={4} rx={2} className="fill-raised" />
      </svg>
    );
  }
  return (
    <svg width={width} height={height} className="shrink-0" aria-hidden>
      <clipPath id={clip}>
        <path
          d={`M0,${height - CORNER}V${first.y + CORNER}Q0,${first.y} ${CORNER},${first.y}${curve(outline, flat)}H${width - CORNER}Q${width},${last.y} ${width},${last.y + CORNER}V${height - CORNER}Q${width},${height} ${width - CORNER},${height}H${CORNER}Q0,${height} 0,${height - CORNER}Z`}
        />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        {layers.map((layer, i) => {
          const top = topsAfter(i + 1);
          const down = (points: Point[], by: (month: number) => number) => points.map((p, at) => ({ x: p.x, y: p.y + by(months[at]) })).reverse();
          const between = (bottom: Point[]) => `M0,${top[0].y}${curve(top, flat)}H${width}V${bottom[0].y}${curve(bottom, flat)}H0Z`;
          return (
            <g key={layer.key} className="[&>path]:transition-[fill] [&>path]:duration-300">
              <path d={between(down(topsAfter(i), (m) => seamOf(layers, i, m).overlap))} style={{ fill: layer.color }} />
              <path d={between(down(top, (m) => seamOf(layers, i, m).edge))} style={{ fill: edgeColor(layer.color) }} />
            </g>
          );
        })}
      </g>
    </svg>
  );
}
