"use client";

import { useId } from "react";
import { CORNER, edgeColor, type Layer, seamOf, stackHeight } from "./bands";

// How far each layer's top sits from this month's at its left and right edge, where the river was cut.
export interface Cut {
  left: number[] | null;
  right: number[] | null;
}

export function cutAt(layers: Layer[], month: number): Cut {
  // The running month is a block of its own, so nothing flows into it.
  const lastFull = (layers[0]?.heights.length ?? 0) - 2;
  const toward = (other: number) =>
    month <= lastFull && other >= 0 && other <= lastFull ? layers.map((_, i) => (stackHeight(layers.slice(0, i + 1), month) - stackHeight(layers.slice(0, i + 1), other)) / 2) : null;
  return { left: toward(month - 1), right: toward(month + 1) };
}

// One month cut out of the river. As `loose` goes to 1 its cut edges settle into a rounded block.
export function LooseMonth({ layers, cut, loose, width, height }: { layers: Layer[]; cut: Cut; loose: number; width: number; height: number }) {
  const clip = useId();
  const [near, far] = [width * 0.3, width * 0.7];
  const [leftCorner, rightCorner] = [cut.left, cut.right].map((edge) => (edge ? CORNER * loose : CORNER));
  const offset = (edge: number[] | null, count: number) => (count === 0 ? 0 : (edge?.[count - 1] ?? 0) * (1 - loose));
  const levelOf = (count: number) => ({ y: height - stackHeight(layers.slice(0, count), 0), left: offset(cut.left, count), right: offset(cut.right, count) });
  type Level = ReturnType<typeof levelOf>;
  const intoMiddle = ({ y, left }: Level) => `C${near / 4},${y + left / 2} ${near / 2},${y} ${near},${y}`;
  const outOfMiddle = ({ y, right }: Level) => `H${far}C${(width + far) / 2},${y} ${(3 * width + far) / 4},${y + right / 2} ${width},${y + right}`;
  const backwards = ({ y, left, right }: Level) =>
    `V${y + right}C${(3 * width + far) / 4},${y + right / 2} ${(width + far) / 2},${y} ${far},${y}H${near}C${near / 2},${y} ${near / 4},${y + left / 2} 0,${y + left}Z`;

  const top = levelOf(layers.length);
  if (top.y === height) {
    return (
      <svg width={width} height={height} className="block" aria-hidden>
        <rect y={height - 4} width={width} height={4} rx={2} className="fill-raised" />
      </svg>
    );
  }
  const [startY, endY] = [top.y + top.left, top.y + top.right];
  return (
    <svg width={width} height={height} className="block" aria-hidden>
      <clipPath id={clip}>
        <path d={`M0,${startY}${intoMiddle(top)}${outOfMiddle(top)}V${height}H0Z`} />
      </clipPath>
      <clipPath id={`${clip}-corners`}>
        <path
          d={`M0,${startY + leftCorner}Q0,${startY} ${leftCorner},${startY}V0H${width - rightCorner}V${endY}Q${width},${endY} ${width},${endY + rightCorner}V${height - rightCorner}Q${width},${height} ${width - rightCorner},${height}H${leftCorner}Q0,${height} 0,${height - leftCorner}Z`}
        />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <g clipPath={`url(#${clip}-corners)`}>
          {layers.map((layer, i) => {
            const upper = levelOf(i + 1);
            const lower = levelOf(i);
            const { overlap, edge } = seamOf(layers, i, 0);
            const between = (bottom: Level) => `M0,${upper.y + upper.left}${intoMiddle(upper)}${outOfMiddle(upper)}${backwards(bottom)}`;
            return (
              <g key={layer.key}>
                <path d={between({ ...lower, y: lower.y + overlap })} style={{ fill: layer.color }} />
                <path d={between({ ...upper, y: upper.y + edge })} style={{ fill: edgeColor(layer.color) }} />
              </g>
            );
          })}
        </g>
      </g>
    </svg>
  );
}
