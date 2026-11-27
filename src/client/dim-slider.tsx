"use client";

import { useState, type ReactNode } from "react";
import type { Dimension } from "@/shared/framework";

/** Position of a score (1–5) along the track, in %. */
const pct = (k: number) => ((k - 1) / 4) * 100;

/** The pole a score leans to, for tips: 1–2 low, 3 balanced, 4–5 high. */
export function poleOf(dim: Dimension, k: number): string {
  if (k <= 2) return dim.low;
  if (k >= 4) return dim.high;
  return "balanced";
}

/**
 * The Manuscript Desk's dimension slider: a track with five points, the voice's range as a
 * shaded band, the voice's base as a ring and the value as the accent thumb. A native range
 * input sits on top (keyboard, screen readers); the drawing is decoration.
 */
export function DimSlider({
  dim,
  value,
  base,
  min,
  max,
  disabled,
  onChange,
  id,
  describedBy,
}: {
  dim: Dimension;
  value: number;
  base?: number | null;
  min?: number | null;
  max?: number | null;
  disabled?: boolean;
  onChange?: (k: number) => void;
  id?: string;
  describedBy?: string;
}): ReactNode {
  const [tip, setTip] = useState<number | null>(null);
  const hasRange = min != null && max != null;
  const outside = (k: number) => hasRange && (k < min || k > max);
  return (
    <div
      className={`dim-slider${disabled ? " locked" : ""}`}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setTip(Math.max(1, Math.min(5, Math.round(((e.clientX - r.left) / r.width) * 4) + 1)));
      }}
      onPointerLeave={() => setTip(null)}
    >
      <div className="dim-track" aria-hidden="true">
        {hasRange && (
          <span
            className="band"
            style={{ left: `${pct(min)}%`, width: `${pct(max) - pct(min)}%` }}
          />
        )}
        {[1, 2, 3, 4, 5].map((k) => (
          <span
            key={k}
            className={`dot${outside(k) ? " out" : ""}`}
            style={{ left: `${pct(k)}%` }}
          />
        ))}
        {base != null && <span className="ref" style={{ left: `${pct(base)}%` }} />}
      </div>
      <input
        id={id}
        type="range"
        min={1}
        max={5}
        step={1}
        value={value}
        disabled={disabled}
        aria-describedby={describedBy}
        aria-valuetext={`${value} · ${poleOf(dim, value)}`}
        onChange={(e) => onChange?.(Number(e.target.value))}
        onFocus={() => setTip(value)}
        onBlur={() => setTip(null)}
      />
      {tip !== null && !disabled && (
        <span
          className="dim-tip"
          style={{ left: `${pct(tip)}%`, transform: `translateX(-${(tip - 1) * 25}%)` }}
          aria-hidden="true"
        >
          {dim.name} · {tip} · {poleOf(dim, tip)}
        </span>
      )}
    </div>
  );
}
