import { cn } from "@/lib/utils";

/**
 * Deterministic project cover (docs/08 §5): a tile grid of simple geometric shapes (quarter and half
 * circles, triangles, dots) seeded by the slug, painted only with design tokens so it follows light
 * and dark mode. Same slug, same cover, every time, so the showcase never looks broken. An uploaded
 * cover URL wins when there is one.
 */

type Paint = { bg: string; inks: [string, string, string] };

// Each palette is one brand colour plus neutrals: never more than one accent competing (docs/08 §2).
const PALETTES: Paint[] = [
  { bg: "var(--accent)", inks: ["var(--bg)", "var(--fg)", "var(--accent-soft)"] },
  { bg: "var(--fg)", inks: ["var(--accent)", "var(--bg)", "var(--border-strong)"] },
  { bg: "var(--surface-sunken)", inks: ["var(--accent)", "var(--fg)", "var(--border-strong)"] },
  { bg: "var(--accent-soft)", inks: ["var(--accent)", "var(--accent-ink)", "var(--fg)"] },
];

const COLS = 8;
const ROWS = 4;
const S = 30; // tile size in viewBox units

function seedFrom(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32: tiny, fast, good enough for picking shapes. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(r: () => number, weighted: readonly (readonly [T, number])[]): T {
  const total = weighted.reduce((n, [, w]) => n + w, 0);
  let x = r() * total;
  for (const [v, w] of weighted) {
    if ((x -= w) < 0) return v;
  }
  return weighted[weighted.length - 1]![0];
}

type Shape = "empty" | "quarter" | "half" | "circle" | "triangle" | "dots" | "square";

function tilePath(shape: Shape, x: number, y: number, turn: number): string | null {
  const s = S;
  switch (shape) {
    case "quarter": {
      // Quarter circle anchored in one corner.
      const corners = [
        `M${x} ${y}H${x + s}A${s} ${s} 0 0 1 ${x} ${y + s}Z`,
        `M${x + s} ${y}V${y + s}A${s} ${s} 0 0 1 ${x} ${y}Z`,
        `M${x + s} ${y + s}H${x}A${s} ${s} 0 0 1 ${x + s} ${y}Z`,
        `M${x} ${y + s}V${y}A${s} ${s} 0 0 1 ${x + s} ${y + s}Z`,
      ];
      return corners[turn]!;
    }
    case "half": {
      const h = s / 2;
      const edges = [
        `M${x} ${y}A${h} ${h} 0 0 0 ${x + s} ${y}Z`,
        `M${x + s} ${y}A${h} ${h} 0 0 0 ${x + s} ${y + s}Z`,
        `M${x + s} ${y + s}A${h} ${h} 0 0 0 ${x} ${y + s}Z`,
        `M${x} ${y + s}A${h} ${h} 0 0 0 ${x} ${y}Z`,
      ];
      return edges[turn]!;
    }
    case "triangle": {
      const tris = [
        `M${x} ${y}H${x + s}L${x} ${y + s}Z`,
        `M${x} ${y}H${x + s}V${y + s}Z`,
        `M${x + s} ${y}V${y + s}H${x}Z`,
        `M${x} ${y}L${x + s} ${y + s}H${x}Z`,
      ];
      return tris[turn]!;
    }
    case "square": {
      const i = s * 0.22;
      return `M${x + i} ${y + i}H${x + s - i}V${y + s - i}H${x + i}Z`;
    }
    default:
      return null;
  }
}

export function ProjectCover({
  slug,
  coverUrl,
  className,
  title,
}: {
  slug: string;
  coverUrl?: string | null;
  className?: string;
  /** Alt text when an uploaded image is shown; generated covers are decorative. */
  title?: string;
}) {
  if (coverUrl) {
    return (
      <div className={cn("relative overflow-hidden bg-surface-sunken", className)}>
        {/* Covers are arbitrary member-supplied URLs, which next/image can't optimise without allowlisting every host. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={coverUrl}
          alt={title ? `${title} cover` : ""}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full object-cover"
        />
      </div>
    );
  }

  const r = rng(seedFrom(slug));
  const paint = PALETTES[Math.floor(r() * PALETTES.length)]!;
  const emptiness = 0.14 + r() * 0.26;
  const tiles: {
    d?: string;
    dots?: { cx: number; cy: number }[];
    circle?: { cx: number; cy: number; r: number };
    fill: string;
  }[] = [];

  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const x = col * S;
      const y = row * S;
      const shape: Shape =
        r() < emptiness
          ? "empty"
          : pick<Shape>(r, [
              ["quarter", 30],
              ["half", 18],
              ["circle", 14],
              ["triangle", 16],
              ["dots", 10],
              ["square", 6],
            ]);
      const turn = Math.floor(r() * 4);
      const fill = pick(r, [
        [paint.inks[0], 5],
        [paint.inks[1], 3],
        [paint.inks[2], 2],
      ] as const);
      if (shape === "empty") continue;
      if (shape === "circle") tiles.push({ circle: { cx: x + S / 2, cy: y + S / 2, r: S * 0.36 }, fill });
      else if (shape === "dots") {
        const q = S / 4;
        tiles.push({
          dots: [
            { cx: x + q, cy: y + q },
            { cx: x + 3 * q, cy: y + q },
            { cx: x + q, cy: y + 3 * q },
            { cx: x + 3 * q, cy: y + 3 * q },
          ],
          fill,
        });
      } else {
        const d = tilePath(shape, x, y, turn);
        if (d) tiles.push({ d, fill });
      }
    }
  }

  return (
    <div className={cn("relative overflow-hidden", className)} aria-hidden>
      <svg
        viewBox={`0 0 ${COLS * S} ${ROWS * S}`}
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 size-full"
        role="presentation"
        focusable="false"
      >
        <rect width={COLS * S} height={ROWS * S} style={{ fill: paint.bg }} />
        {tiles.map((t, i) =>
          t.d ? (
            <path key={i} d={t.d} style={{ fill: t.fill }} />
          ) : t.circle ? (
            <circle key={i} cx={t.circle.cx} cy={t.circle.cy} r={t.circle.r} style={{ fill: t.fill }} />
          ) : (
            <g key={i} style={{ fill: t.fill }}>
              {t.dots?.map((d, j) => (
                <circle key={j} cx={d.cx} cy={d.cy} r={S * 0.09} />
              ))}
            </g>
          ),
        )}
      </svg>
    </div>
  );
}
