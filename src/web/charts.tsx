// Small dependency-free SVG charts with numbered axes and interactive hover readouts.
import { useLayoutEffect, useRef, useState } from 'react';
import { axisLabelIndexes, barLabelLayout, lineAreaPath, niceTicks, rowPriceSpread } from '../shared/insights.ts';
import { useI18n } from './i18n.tsx';

const HEIGHT = 192;
const PAD = { top: 20, bottom: 26, left: 56, right: 20 };
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

/** Draws at the real width, so every chart has the same height and the same axis text size. */
export function useChartWidth() {
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(620);
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const measure = () => setWidth(Math.max(260, Math.round(svg.getBoundingClientRect().width)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  return { ref, width, plotW: width - PAD.left - PAD.right };
}

/** "#250K", "1.2M", "12" — short axis labels. */
function shortNumber(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${+(n / 1_000).toFixed(0)}K`;
  if (abs >= 1_000) return `${+(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function YAxis({
  ticks,
  y,
  format,
  width,
}: {
  ticks: number[];
  y: (v: number) => number;
  format: (v: number) => string;
  width: number;
}) {
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="grid" />
          <text x={PAD.left - 7} y={y(t) + 4} textAnchor="end" className="tick">
            {format(t)}
          </text>
        </g>
      ))}
      <line x1={PAD.left} x2={width - PAD.right} y1={PAD.top + PLOT_H} y2={PAD.top + PLOT_H} className="axis" />
    </g>
  );
}

/** Floating SVG pill positioned inside plot bounds above or near the hovered anchor x. */
function SvgTooltip({ anchorX, text, width }: { anchorX: number; text: string; width: number }) {
  const pillW = Math.max(82, text.length * 6.8 + 18);
  const pillH = 22;
  const clampedX = Math.max(PAD.left + pillW / 2, Math.min(width - PAD.right - pillW / 2, anchorX));
  const y = 3;
  return (
    <g className="chart-tooltip" pointerEvents="none">
      <rect x={clampedX - pillW / 2} y={y} width={pillW} height={pillH} rx={6} className="chart-tooltip-bg" />
      <text x={clampedX} y={y + 15} textAnchor="middle" className="chart-tooltip-text">
        {text}
      </text>
    </g>
  );
}

export interface BarDatum {
  label: string;
  value: number;
}

export function BarChart({ data, ariaLabel }: { data: BarDatum[]; ariaLabel: string }) {
  const { ref, width, plotW } = useChartWidth();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const maxVal = Math.max(0, ...data.map((d) => d.value));
  const ticks = niceTicks(0, Math.max(1, maxVal), 4);
  const top = ticks[ticks.length - 1];
  const y = (v: number) => PAD.top + PLOT_H - (v / top) * PLOT_H;
  const slot = plotW / Math.max(1, data.length);
  const barWidth = Math.min(40, Math.max(6, slot * 0.58));
  const { indexes, rows: labelRows } = barLabelLayout(data.map((d) => d.label), plotW);
  const labelled = new Set(indexes);
  const staggered = labelRows === 2;
  const chartHeight = staggered ? HEIGHT + 18 : HEIGHT;

  return (
    <svg
      ref={ref}
      className={staggered ? 'chart chart-staggered' : 'chart'}
      style={{ direction: 'ltr' }}
      viewBox={`0 0 ${width} ${chartHeight}`}
      role="img"
      aria-label={ariaLabel}
      onMouseLeave={() => setHoverIdx(null)}
    >
      <YAxis ticks={ticks} y={y} format={shortNumber} width={width} />
      {data.map((d, i) => {
        const slotX = PAD.left + i * slot;
        const x = slotX + (slot - barWidth) / 2;
        const h = PAD.top + PLOT_H - y(d.value);
        const isPeak = d.value === maxVal && maxVal > 0;
        const isActive = hoverIdx === i;
        return (
          <g key={d.label + i} onMouseEnter={() => setHoverIdx(i)}>
            <title>{`${d.label}: ${d.value}`}</title>
            <rect x={slotX} y={PAD.top} width={slot} height={PLOT_H} fill="transparent" className="chart-hit-col" />
            <rect
              x={x}
              y={y(d.value)}
              width={barWidth}
              height={Math.max(h, d.value ? 3 : 0)}
              rx={4}
              className={`bar ${isActive ? 'bar-active' : ''}`}
            />
            {d.value > 0 && (isPeak || isActive || data.length <= 12) && (
              <text x={x + barWidth / 2} y={Math.max(PAD.top + 10, y(d.value) - 5)} textAnchor="middle" className="value">
                {d.value}
              </text>
            )}
            {labelled.has(i) && (
              <text x={x + barWidth / 2} y={staggered && i % 2 === 1 ? HEIGHT + 11 : HEIGHT - 7} textAnchor="middle" className="label">
                {d.label}
              </text>
            )}
          </g>
        );
      })}
      {hoverIdx !== null && data[hoverIdx] && (
        <SvgTooltip
          width={width}
          anchorX={PAD.left + hoverIdx * slot + slot / 2}
          text={`${data[hoverIdx].label}: ${data[hoverIdx].value.toLocaleString('en')}`}
        />
      )}
    </svg>
  );
}

export interface LinePoint {
  label: string;
  value: number;
}

/** Line chart. With `invert`, smaller values plot higher (rank #1 is the top) and labels get a "#". */
export function LineChart({ data, invert, ariaLabel }: { data: LinePoint[]; invert?: boolean; ariaLabel: string }) {
  const { ref, width, plotW } = useChartWidth();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (data.length === 0) return null;

  const values = data.map((d) => d.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const yOf = (v: number) => {
    const t = (v - lo) / (hi - lo || 1);
    return PAD.top + (invert ? t : 1 - t) * PLOT_H;
  };
  const xOf = (i: number) => PAD.left + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
  const coords = data.map((d, i) => ({ x: xOf(i), y: yOf(d.value), label: d.label, value: d.value }));
  const { line, area } = lineAreaPath(coords, PAD.top + PLOT_H);
  const longest = Math.max(...data.map((d) => d.label.length));
  const labelled = new Set(axisLabelIndexes(data.length, plotW, longest * 7 + 24));
  const fmt = (v: number) => `${invert ? '#' : ''}${v.toLocaleString('en')}`;
  const stepW = data.length > 1 ? plotW / (data.length - 1) : plotW;

  return (
    <svg
      ref={ref}
      className="chart"
      style={{ direction: 'ltr' }}
      viewBox={`0 0 ${width} ${HEIGHT}`}
      role="img"
      aria-label={ariaLabel}
      onMouseLeave={() => setHoverIdx(null)}
    >
      <YAxis ticks={ticks} y={yOf} format={(v) => (invert ? `#${shortNumber(v)}` : shortNumber(v))} width={width} />
      {area && <path d={area} className="line-area" />}
      {line && <path d={line} className="line" />}
      {hoverIdx !== null && coords[hoverIdx] && (
        <line
          x1={coords[hoverIdx].x}
          x2={coords[hoverIdx].x}
          y1={PAD.top}
          y2={PAD.top + PLOT_H}
          className="chart-crosshair"
        />
      )}
      {coords.map((c, i) => {
        const isLast = i === coords.length - 1;
        const isActive = hoverIdx === i;
        const baseR = data.length > 40 ? (isLast ? 3.5 : 0) : 3;
        const hitX = i === 0 ? PAD.left : c.x - stepW / 2;
        const hitW = i === 0 || isLast ? (data.length === 1 ? plotW : stepW / 2) : stepW;
        return (
          <g key={c.label + i} onMouseEnter={() => setHoverIdx(i)}>
            {isLast && <circle cx={c.x} cy={c.y} r={6.5} className="point-halo" />}
            {isActive && <circle cx={c.x} cy={c.y} r={7.5} className="point-halo" />}
            <circle cx={c.x} cy={c.y} r={isActive ? 5 : baseR} className={`dot ${isActive ? 'dot-active' : ''}`}>
              <title>{`${c.label}: ${fmt(c.value)}`}</title>
            </circle>
            {labelled.has(i) && (
              <text
                x={c.x}
                y={HEIGHT - 7}
                textAnchor={i === 0 ? 'start' : isLast ? 'end' : 'middle'}
                className="label"
              >
                {c.label}
              </text>
            )}
            <rect x={hitX} y={PAD.top} width={Math.max(4, hitW)} height={PLOT_H} fill="transparent" className="chart-hit-col" />
          </g>
        );
      })}
      {hoverIdx !== null && coords[hoverIdx] && (
        <SvgTooltip width={width} anchorX={coords[hoverIdx].x} text={`${coords[hoverIdx].label} · ${fmt(coords[hoverIdx].value)}`} />
      )}
    </svg>
  );
}

export interface DotRow {
  label: string;
  points: { value: number; filled: boolean; title: string }[];
}

/**
 * One row per store, one dot per product along a price axis (price map). Filled dots are best sellers.
 * Shows price range spread + median tick per store and a top legend.
 */
export function DotChart({ rows, format, ariaLabel }: { rows: DotRow[]; format: (v: number) => string; ariaLabel: string }) {
  const { lang } = useI18n();
  const { ref, width } = useChartWidth();
  const values = rows.flatMap((r) => r.points.map((p) => p.value));
  if (values.length === 0) return null;
  const ticks = niceTicks(Math.min(...values), Math.max(...values), 5);
  const [lo, hi] = [ticks[0], ticks[ticks.length - 1]];
  // A narrow window gets a shorter name column, so the dots keep room.
  const LABEL_W = width < 480 ? 96 : 152;
  const maxName = width < 480 ? 13 : 22;
  const TOP_PAD = 26;
  const ROW_H = 32;
  const height = TOP_PAD + rows.length * ROW_H + 26;
  const xOf = (v: number) => LABEL_W + ((v - lo) / (hi - lo || 1)) * (width - LABEL_W - PAD.right - 8);

  return (
    <svg ref={ref} className="chart dot-chart" style={{ direction: 'ltr' }} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel}>
      {/* Compact top-right legend */}
      {lang === 'ar' ? (
        <g className="dot-legend" transform={`translate(${width - PAD.right}, 14)`}>
          <circle cx={-292} cy={-3} r={4.5} className="dot-best" />
          <text x={-283} y={0} className="tick">الأكثر مبيعًا</text>
          <circle cx={-186} cy={-3} r={4.5} className="dot-plain" />
          <text x={-177} y={0} className="tick">منتج</text>
          <line x1={-128} x2={-108} y1={-3} y2={-3} className="dot-range-bar" />
          <line x1={-118} x2={-118} y1={-7} y2={1} className="dot-median-tick" />
          <text x={-102} y={0} className="tick">النطاق والوسيط</text>
        </g>
      ) : (
        <g className="dot-legend" transform={`translate(${width - PAD.right}, 14)`}>
          <circle cx={-268} cy={-3} r={4.5} className="dot-best" />
          <text x={-259} y={0} className="tick">Best seller</text>
          <circle cx={-186} cy={-3} r={4.5} className="dot-plain" />
          <text x={-177} y={0} className="tick">Product</text>
          <line x1={-118} x2={-98} y1={-3} y2={-3} className="dot-range-bar" />
          <line x1={-108} x2={-108} y1={-7} y2={1} className="dot-median-tick" />
          <text x={-92} y={0} className="tick">Spread & median</text>
        </g>
      )}

      {ticks.map((t) => (
        <g key={t}>
          <line x1={xOf(t)} x2={xOf(t)} y1={TOP_PAD - 2} y2={height - 22} className="grid" />
          <text x={xOf(t)} y={height - 7} textAnchor="middle" className="tick">
            {format(t)}
          </text>
        </g>
      ))}
      <line x1={LABEL_W} x2={width - PAD.right} y1={height - 22} y2={height - 22} className="axis" />

      {rows.map((r, i) => {
        const yTop = TOP_PAD + i * ROW_H;
        const cy = yTop + ROW_H / 2;
        const spread = rowPriceSpread(r.points.map((p) => p.value));
        return (
          <g key={r.label + i}>
            {i % 2 === 0 && (
              <rect x={0} y={yTop} width={width} height={ROW_H} rx={4} className="dot-row-band" />
            )}
            <text x={LABEL_W - 10} y={cy + 4} textAnchor="end" className="label">
              {r.label.length > maxName ? `${r.label.slice(0, maxName - 1)}…` : r.label}
            </text>
            <line x1={LABEL_W} x2={width - PAD.right} y1={cy} y2={cy} className="grid" />
            {spread && spread.hasSpread && (
              <>
                <line x1={xOf(spread.min)} x2={xOf(spread.max)} y1={cy} y2={cy} className="dot-range-bar" />
                <line x1={xOf(spread.median)} x2={xOf(spread.median)} y1={cy - 5} y2={cy + 5} className="dot-median-tick" />
              </>
            )}
            {/* Best sellers last, so they stay visible when dots overlap. */}
            {[...r.points].sort((a, b) => Number(a.filled) - Number(b.filled)).map((p, j) => (
              <g key={j}>
                {p.filled && <circle cx={xOf(p.value)} cy={cy} r={7.5} className="dot-best-halo" />}
                <circle cx={xOf(p.value)} cy={cy} r={5} className={p.filled ? 'dot-best' : 'dot-plain'}>
                  <title>{p.title}</title>
                </circle>
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}
