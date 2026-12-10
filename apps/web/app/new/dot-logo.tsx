"use client";

import { useEffect, useRef } from "react";

/**
 * A logo drawn as a dot matrix that morphs between the Tael and Stellar marks.
 *
 * The dots never move: they sit on a fixed grid. Each mark is stored as a
 * signed distance field (how far every point is from the mark's edge), and the
 * two fields are blended while hovered. A dot is lit where the blended field
 * says "inside", so the outline flows from one mark into the other.
 *
 * A soft glint crosses the mark every few seconds, thinning the fill and
 * tinting the rim, and a mouse press makes the mark swell and flush with colour.
 */

type Shape = { viewBox: [number, number]; d: string };

const TAEL: Shape = {
  viewBox: [208, 198],
  d: "M200.597 0.194215C202.465 0.0577291 204.918 -0.276766 206.588 0.466176C207.707 2.54305 207.223 34.8701 207.276 39.3412C201.427 39.475 194.793 39.6024 188.997 40.1917C152.794 43.7424 118.9 58.7909 92.7667 82.9146C81.0716 93.5592 72.1757 103.3 64.1909 116.782C60.4566 123.088 56.8924 128.161 54.119 135.254C52.1555 139.543 51.0897 144.24 49.4097 148.598C43.1025 164.961 41.325 180.191 40.9257 197.63C27.4093 197.388 13.8895 197.395 0.373456 197.654C-0.934863 178.736 4.86502 154.574 9.91084 136.408C11.7483 130.935 14.216 126.099 16.4796 120.819C21.0637 110.123 25.5288 101.641 32.1717 92.0233C43.9229 75.0082 57.1088 59.2904 73.95 46.5044C76.1254 44.8528 80.2388 41.6669 82.0322 39.7709L81.8063 39.4969C79.5575 39.1227 75.479 39.3409 73.0367 39.3439L56.3671 39.3473C38.1742 39.3453 18.0125 38.9203 0.0218507 39.3903C-0.0480487 26.3596 0.0497294 13.3285 0.315559 0.300439C5.17639 -0.0192616 13.4824 0.237913 18.7094 0.241274L54.6214 0.24901L149.825 0.230851C166.336 0.236566 184.188 0.594598 200.597 0.194215Z",
};

const STELLAR: Shape = {
  viewBox: [39, 34],
  d: "M19.3511 0C21.5582 0 23.6947 0.434738 25.7151 1.28765C26.7875 1.74102 27.8163 2.3186 28.7726 2.99348L28.5693 3.10113L25.9453 4.44261C23.9415 3.32264 21.664 2.73678 19.3511 2.73678H19.2453C17.4635 2.75541 15.7252 3.10941 14.0866 3.79464C12.4458 4.48815 10.9751 5.47356 9.71601 6.73637C7.14595 9.32202 5.72713 12.7523 5.72713 16.3938C5.72713 16.99 5.7624 17.5841 5.84329 18.1803L5.87026 18.3666L6.03828 18.2776L28.6875 6.70117L33.3775 4.30184L38.6877 1.58369V4.65791L33.2178 7.45679L30.5316 8.82518L6.65849 21.0434L6.5527 21.1055L5.32887 21.7286L4.08844 22.36V22.3517L3.97228 22.4056L0 24.4343V21.3601L1.34829 20.677C2.47464 20.0994 3.14878 18.909 3.05129 17.6379C3.02432 17.2198 3.00773 16.8037 3.00773 16.3855C3.00773 14.1725 3.44126 12.0236 4.29379 9.9969C5.11729 8.04265 6.29757 6.29128 7.79521 4.78212C9.29285 3.28124 11.0394 2.09088 12.9892 1.26281C14.9992 0.434738 17.1441 0 19.3511 0Z M38.6877 8.82031V11.8904L37.3396 12.5726C36.2135 13.1494 35.5394 14.3381 35.6369 15.6075C35.6722 16.0251 35.6805 16.451 35.6805 16.8665C35.6805 19.0766 35.247 21.2225 34.3946 23.2465C33.5712 25.1981 32.3912 26.9471 30.8938 28.4542C29.3964 29.9634 27.6418 31.1439 25.7006 31.9687C23.6888 32.8205 21.5443 33.2547 19.3376 33.2547C17.1309 33.2547 14.9948 32.8205 12.9747 31.9687C11.8942 31.5077 10.8655 30.9309 9.90732 30.257L12.6201 28.8718L12.7258 28.8181C14.7293 29.9365 17.0148 30.5299 19.3376 30.5299H19.4351C21.2166 30.5216 22.9546 30.166 24.5931 29.4734C26.2336 28.7808 27.704 27.7968 28.9629 26.5357C31.5325 23.9618 32.9511 20.5279 32.9511 16.8914C32.9511 16.296 32.9159 15.6943 32.835 15.0989L32.808 14.9129L32.64 15.0018L9.97784 26.546L5.28861 28.9421L0 31.6421V28.572L5.45038 25.7852L8.13616 24.4187L38.6877 8.82031Z",
};

const FIELD = 192; // resolution each mark's distance field is computed at
const SPAN = 32; // the mark's box in "units"; the tuning numbers below are in these units
const INK = "#1F1F1F";
const ACCENT = "#F27923";

const MORPH_S = 0.2; // hover morph, seconds
const GLINT_PERIOD_S = 4.6; // the glint crosses twice per period: one pass every 2.3 seconds
const GLINT_WIDTH = 5;
const REST_GLINT = 0.2; // where the glint parks when motion is reduced
const SWELL_S = 0.25;
const SWELL = 0.09;
const RIM = 0.42; // rim thickness in units

// 8x8 ordered-dither tile: a dot lights when its tone beats its slot.
const BAYER = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** One pass of the squared Euclidean distance transform along a row or column. */
function transform1d(
  f: Float64Array,
  n: number,
  out: Float64Array,
  v: Int32Array,
  z: Float64Array,
) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = 0;
    for (;;) {
      const p = v[k]!;
      s = (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
      if (s > z[k]!) break;
      k--;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    const p = v[k]!;
    out[q] = (q - p) * (q - p) + f[p]!;
  }
}

/** Distance from every pixel to the nearest pixel where `on` is true. */
function distances(on: (i: number) => boolean): Float32Array {
  const n = FIELD;
  const grid = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) grid[i] = on(i) ? 0 : 1e12;
  const f = new Float64Array(n);
  const out = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = grid[y * n + x]!;
    transform1d(f, n, out, v, z);
    for (let y = 0; y < n; y++) grid[y * n + x] = out[y]!;
  }
  const result = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) f[x] = grid[y * n + x]!;
    transform1d(f, n, out, v, z);
    for (let x = 0; x < n; x++) result[y * n + x] = Math.sqrt(out[x]!);
  }
  return result;
}

/** A mark's signed distance field in units: negative inside, positive outside. */
function field(shape: Shape): Float32Array {
  const scratch = document.createElement("canvas");
  scratch.width = scratch.height = FIELD;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  const sdf = new Float32Array(FIELD * FIELD).fill(SPAN);
  if (!ctx) return sdf;

  const [w, h] = shape.viewBox;
  const scale = (FIELD * 0.8) / Math.max(w, h);
  ctx.translate((FIELD - w * scale) / 2, (FIELD - h * scale) / 2);
  ctx.scale(scale, scale);
  ctx.fill(new Path2D(shape.d));

  const alpha = ctx.getImageData(0, 0, FIELD, FIELD).data;
  const inside = (i: number) => alpha[i * 4 + 3]! > 127;
  const toInside = distances(inside);
  const toOutside = distances((i) => !inside(i));
  const units = SPAN / FIELD;
  for (let i = 0; i < sdf.length; i++) sdf[i] = (toInside[i]! - toOutside[i]!) * units;
  return sdf;
}

/** Reads a field at a point given in units, smoothly between pixels. */
function sample(sdf: Float32Array, ux: number, uy: number): number {
  const x = Math.min(FIELD - 1.001, Math.max(0, (ux / SPAN) * FIELD - 0.5));
  const y = Math.min(FIELD - 1.001, Math.max(0, (uy / SPAN) * FIELD - 0.5));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const i = y0 * FIELD + x0;
  const top = sdf[i]! * (1 - fx) + sdf[i + 1]! * fx;
  const bottom = sdf[i + FIELD]! * (1 - fx) + sdf[i + FIELD + 1]! * fx;
  return top * (1 - fy) + bottom * fy;
}

export function DotLogo({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const tael = field(TAEL);
    const stellar = field(STELLAR);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const abort = new AbortController();
    const { signal } = abort;

    // Grid: 3 CSS pixels per cell with a 2-pixel dot, at the screen's pixel ratio.
    let cell = 3;
    let dot = 2;
    let cols = 0;
    let rows = 0;

    // Per lit-able cell, rebuilt whenever the shape changes.
    let count = 0;
    let column = new Uint16Array(0);
    let row = new Uint16Array(0);
    let density = new Float32Array(0);
    let rim = new Uint8Array(0);
    let glintAt = new Float32Array(0);
    let threshold = new Float32Array(0);
    let flushAt = new Float32Array(0);
    let builtMorph = -1;
    let builtSwell = -1;

    const fit = () => {
      const size = canvas.offsetWidth;
      if (!size) return;
      const ratio = window.devicePixelRatio || 1;
      const pixels = Math.round(size * ratio);
      if (pixels === canvas.width && cols) return;
      canvas.width = canvas.height = pixels;
      cell = Math.max(1, Math.round(3 * ratio));
      dot = Math.max(1, Math.min(Math.round(2 * ratio), cell - 1));
      cols = rows = Math.floor(pixels / cell);
      const total = cols * rows;
      column = new Uint16Array(total);
      row = new Uint16Array(total);
      density = new Float32Array(total);
      rim = new Uint8Array(total);
      glintAt = new Float32Array(total);
      threshold = new Float32Array(total);
      flushAt = new Float32Array(total);
      builtMorph = -1;
    };

    /** Works out which cells are inside the blended shape. */
    const build = (morph: number, swell: number) => {
      const unitsPerCell = SPAN / cols;
      const grow = 1 + swell;
      const mid = SPAN / 2;
      count = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const ux = mid + ((c + 0.5) * unitsPerCell - mid) / grow;
          const uy = mid + ((r + 0.5) * unitsPerCell - mid) / grow;
          const d = sample(tael, ux, uy) * (1 - morph) + sample(stellar, ux, uy) * morph;
          if (d >= 0) continue;
          column[count] = c;
          row[count] = r;
          density[count] = 0.3 + 0.5 * clamp01(uy / SPAN);
          rim[count] = d > -RIM ? 1 : 0;
          glintAt[count] = ux + 0.6 * uy;
          threshold[count] = (BAYER[r % 8]![c % 8]! + 0.5) / 64;
          flushAt[count] = (BAYER[(r + 3) % 8]![(c + 5) % 8]! + 0.5) / 64;
          count++;
        }
      }
      builtMorph = morph;
      builtSwell = swell;
    };

    const paint = (morph: number, swell: number, time: number) => {
      if (!cols) return;
      if (morph !== builtMorph || swell !== builtSwell) build(morph, swell);
      const flush = swell / SWELL;
      const glint = -14 + ((2 * time) % 1) * 90;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const pass of [INK, ACCENT]) {
        ctx.fillStyle = pass;
        for (let i = 0; i < count; i++) {
          const band = clamp01(1 - Math.abs(glintAt[i]! - glint) / GLINT_WIDTH);
          const onRim = rim[i] === 1;
          const tone = onRim ? 1 : density[i]! - 0.45 * band;
          if (tone <= threshold[i]!) continue;
          const tinted = flushAt[i]! < flush || (onRim && band > 0.05);
          if (tinted !== (pass === ACCENT)) continue;
          ctx.fillRect(column[i]! * cell, row[i]! * cell, dot, dot);
        }
      }
    };

    let hovered = false;
    let onScreen = false;
    let morph = 0;
    let pressedAt = -Infinity;
    let frame = 0;
    let previous = 0;

    const rest = () => paint(hovered ? 1 : 0, 0, REST_GLINT);

    const tick = (now: number) => {
      const step = previous ? (now - previous) / 1000 / MORPH_S : 0;
      previous = now;
      morph = clamp01(morph + (hovered ? step : -step));
      const pressed = (now - pressedAt) / 1000 / SWELL_S;
      const swell = pressed < 0 || pressed > 1 ? 0 : SWELL * Math.sin(Math.PI * Math.sqrt(pressed));
      paint(morph * morph * (3 - 2 * morph), swell, (now / 1000 / GLINT_PERIOD_S) % 1);
      frame = requestAnimationFrame(tick);
    };

    // Animate only while it can be seen; otherwise show the settled state.
    const run = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      previous = 0;
      if (reduce.matches || document.hidden || !onScreen) {
        morph = hovered ? 1 : 0;
        rest();
      } else {
        frame = requestAnimationFrame(tick);
      }
    };

    const setHovered = (next: boolean) => {
      hovered = next;
      if (!frame) run();
    };

    const refit = () => {
      fit();
      if (!frame) rest();
    };
    const resize = new ResizeObserver(refit);
    resize.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? false;
      run();
    });
    seen.observe(canvas);
    document.addEventListener("visibilitychange", run, { signal });
    reduce.addEventListener("change", run, { signal });

    canvas.addEventListener(
      "pointerenter",
      (event) => {
        if (event.pointerType !== "touch") setHovered(true);
      },
      { signal },
    );
    canvas.addEventListener(
      "pointerleave",
      (event) => {
        if (event.pointerType !== "touch") setHovered(false);
      },
      { signal },
    );
    canvas.addEventListener(
      "pointerdown",
      (event) => {
        // Touch has no hover, so a tap flips it; a mouse press makes it swell.
        if (event.pointerType === "touch") setHovered(!hovered);
        else pressedAt = performance.now();
      },
      { signal },
    );

    fit();
    rest();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      abort.abort();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="Tael, built on Stellar"
      className={`block aspect-square [image-rendering:pixelated] ${className ?? ""}`}
    />
  );
}
