import { useId, useState } from 'react';
import useSize from '../../lib/useSize';
import './charts.css';

/* Shared chart chrome (dark surface). Series colours come from the validated palette:
   CNN #338ced, MobileNetV2 #e76624, neutral #8b93ad. Text always uses text tokens. */
const INK = { grid: '#1d2540', axis: '#3a4566', text: '#e9edfb', text2: '#98a2c3' };

function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) || step0;
  const start = Math.ceil(min / step - 1e-9) * step;
  const ticks = [];
  for (let v = start; v <= max + 1e-9; v += step) ticks.push(+v.toFixed(10));
  return ticks;
}

export function Legend({ items }) {
  return (
    <div className="chart-legend" role="list">
      {items.map((it) => (
        <span key={it.name} className="chart-legend-item" role="listitem">
          <i className={`chart-key ${it.kind === 'line' ? 'is-line' : ''} ${it.kind === 'ref' ? 'is-ref' : ''}`} style={{ '--c': it.color }} />
          {it.name}
        </span>
      ))}
    </div>
  );
}

function Tooltip({ x, y, width, children }) {
  if (x == null) return null;
  const left = Math.min(Math.max(8, x + 14), width - 190);
  return (
    <div className="chart-tooltip" style={{ left, top: Math.max(0, y - 10) }}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ LineChart */

export function LineChart({
  series,
  height = 230,
  xLabel = 'Epoch',
  yFormat = (v) => v,
  xFormat = (v) => v,
  yDomain,
  xDomain,
  refLines = [],
  diagonal = null,
  legend = true,
  ariaLabel,
}) {
  const [ref, width] = useSize();
  const [hover, setHover] = useState(null);
  const m = { t: 14, r: 16, b: 38, l: 50 };
  const w = width - m.l - m.r;
  const h = height - m.t - m.b;

  const all = series.flatMap((s) => s.data);
  const xs = all.map((d) => d.x);
  const ys = all.map((d) => d.y);
  const [x0, x1] = xDomain || [Math.min(...xs), Math.max(...xs)];
  let [y0, y1] = yDomain || [Math.min(...ys), Math.max(...ys)];
  if (!yDomain) {
    const pad = (y1 - y0) * 0.12 || 0.05;
    y0 -= pad;
    y1 += pad;
  }
  const sx = (v) => m.l + ((v - x0) / (x1 - x0 || 1)) * w;
  const sy = (v) => m.t + h - ((v - y0) / (y1 - y0 || 1)) * h;
  const yTicks = niceTicks(y0, y1, 4).filter((t) => t >= y0 && t <= y1);
  const integerX = xs.every((v) => Number.isInteger(v));
  const xTicks = niceTicks(x0, x1, Math.min(8, Math.max(3, Math.floor(w / 70)))).filter((t) => t >= x0 && t <= x1 && (!integerX || Number.isInteger(t)));

  const path = (data) => data.map((d, i) => `${i ? 'L' : 'M'}${sx(d.x).toFixed(1)},${sy(d.y).toFixed(1)}`).join('');

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const xv = x0 + ((px - m.l) / w) * (x1 - x0);
    const rows = series
      .map((s) => {
        let best = null;
        for (const d of s.data) if (!best || Math.abs(d.x - xv) < Math.abs(best.x - xv)) best = d;
        return best && { s, d: best };
      })
      .filter(Boolean);
    if (!rows.length) return;
    const nx = rows[0].d.x;
    setHover({ px: sx(nx), py: Math.min(...rows.map((r) => sy(r.d.y))), x: nx, rows });
  };

  return (
    <figure className="chart" ref={ref} aria-label={ariaLabel}>
      {legend && (
        <Legend
          items={[
            ...series.map((s) => ({ name: s.name, color: s.color, kind: 'line' })),
            ...(diagonal ? [{ name: diagonal, color: INK.text2, kind: 'ref' }] : []),
          ]}
        />
      )}
      <div className="chart-plot">
        <svg width={width} height={height} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img">
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={m.l} x2={m.l + w} y1={sy(t)} y2={sy(t)} stroke={INK.grid} strokeWidth="1" />
              <text x={m.l - 8} y={sy(t)} dy="0.32em" textAnchor="end" className="chart-tick">
                {yFormat(t)}
              </text>
            </g>
          ))}
          <line x1={m.l} x2={m.l + w} y1={m.t + h} y2={m.t + h} stroke={INK.axis} strokeWidth="1" />
          {xTicks.map((t) => (
            <text key={t} x={sx(t)} y={m.t + h + 16} textAnchor="middle" className="chart-tick">
              {xFormat(t)}
            </text>
          ))}
          <text x={m.l + w / 2} y={height - 4} textAnchor="middle" className="chart-axis-title">
            {xLabel}
          </text>

          {diagonal && (
            <line x1={sx(Math.max(x0, y0))} y1={sy(Math.max(x0, y0))} x2={sx(Math.min(x1, y1))} y2={sy(Math.min(x1, y1))} stroke={INK.text2} strokeWidth="1.5" strokeDasharray="6 4" />
          )}
          {refLines.map((r) => (
            <g key={r.label}>
              <line x1={sx(r.x)} x2={sx(r.x)} y1={m.t} y2={m.t + h} stroke={INK.text2} strokeWidth="1.5" strokeDasharray="6 4" />
              <text x={sx(r.x) + (r.align === 'left' ? -6 : 6)} y={m.t + 10} textAnchor={r.align === 'left' ? 'end' : 'start'} className="chart-ref-label">
                {r.label}
              </text>
            </g>
          ))}

          {series.map((s) => (
            <g key={s.name}>
              {s.area && <path d={`${path(s.data)}L${sx(s.data.at(-1).x)},${m.t + h}L${sx(s.data[0].x)},${m.t + h}Z`} fill={s.color} opacity="0.1" />}
              <path d={path(s.data)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" opacity={s.muted ? 0.75 : 1} />
              {s.dots && s.data.map((d) => <circle key={d.x} cx={sx(d.x)} cy={sy(d.y)} r="4" fill={s.color} stroke="var(--chart-surface)" strokeWidth="2" />)}
              {!s.dots && <circle cx={sx(s.data.at(-1).x)} cy={sy(s.data.at(-1).y)} r="4" fill={s.color} stroke="var(--chart-surface)" strokeWidth="2" />}
            </g>
          ))}

          {hover && (
            <g pointerEvents="none">
              <line x1={hover.px} x2={hover.px} y1={m.t} y2={m.t + h} stroke={INK.text2} strokeWidth="1" />
              {hover.rows.map(({ s, d }) => (
                <circle key={s.name} cx={sx(d.x)} cy={sy(d.y)} r="5" fill={s.color} stroke="var(--chart-surface)" strokeWidth="2" />
              ))}
            </g>
          )}
        </svg>
        {hover && (
          <Tooltip x={hover.px} y={hover.py} width={width}>
            <div className="tt-title">
              {xLabel} {xFormat(hover.x)}
              {hover.rows[0]?.d.note ? ` · ${hover.rows[0].d.note}` : ''}
            </div>
            {hover.rows.map(({ s, d }) => (
              <div className="tt-row" key={s.name}>
                <i className="chart-key is-line" style={{ '--c': s.color }} />
                <span>{s.name}</span>
                <b>{yFormat(d.y)}</b>
              </div>
            ))}
          </Tooltip>
        )}
      </div>
    </figure>
  );
}

/* ------------------------------------------------------------------ Bars */

function barPath(x, y, len, thick, r = 4) {
  // square at the baseline (x), 4px rounded at the data end (x + len)
  const rr = Math.min(r, len, thick / 2);
  if (len <= 0) return '';
  return `M${x},${y}H${x + len - rr}Q${x + len},${y} ${x + len},${y + rr}V${y + thick - rr}Q${x + len},${y + thick} ${x + len - rr},${y + thick}H${x}Z`;
}

/**
 * Horizontal bars, one row per category, one bar per series (grouped).
 * series: [{ name, color, values: [] }]
 */
export function HBars({ categories, series, format = (v) => v, max, labelWidth = 150, thick, legend = true, highlight = null, ariaLabel, valueWidth = 54 }) {
  const [ref, width] = useSize();
  const [hover, setHover] = useState(null);
  const n = series.length;
  const bar = thick || (n === 1 ? 14 : 10);
  const gap = 2;
  const group = n * bar + (n - 1) * gap;
  const rowGap = n === 1 ? 10 : 14;
  const top = 4;
  const height = top + categories.length * (group + rowGap);
  const x0 = labelWidth;
  const w = Math.max(40, width - labelWidth - valueWidth);
  const vmax = max ?? Math.max(...series.flatMap((s) => s.values)) * 1.05;

  return (
    <figure className="chart" ref={ref} aria-label={ariaLabel}>
      {legend && n > 1 && <Legend items={series.map((s) => ({ name: s.name, color: s.color }))} />}
      <div className="chart-plot">
        <svg width={width} height={height} role="img" onMouseLeave={() => setHover(null)}>
          <line x1={x0} x2={x0} y1={0} y2={height - rowGap + 4} stroke={INK.axis} strokeWidth="1" />
          {categories.map((cat, ci) => {
            const gy = top + ci * (group + rowGap);
            const dim = highlight != null && highlight !== ci;
            return (
              <g key={cat} opacity={dim ? 0.55 : 1}>
                <text x={x0 - 10} y={gy + group / 2} dy="0.32em" textAnchor="end" className={`chart-cat ${highlight === ci ? 'is-strong' : ''}`}>
                  {cat}
                </text>
                {series.map((s, si) => {
                  const v = s.values[ci];
                  const len = Math.max(0, (v / vmax) * w);
                  const y = gy + si * (bar + gap);
                  return (
                    <g
                      key={s.name}
                      onMouseMove={(e) => {
                        const rect = e.currentTarget.ownerSVGElement.getBoundingClientRect();
                        setHover({ x: e.clientX - rect.left, y: e.clientY - rect.top, cat, s, v });
                      }}
                    >
                      <rect x={x0} y={y - 2} width={w + valueWidth} height={bar + 4} fill="transparent" />
                      <path d={barPath(x0, y, len, bar)} fill={s.color} />
                      <text x={x0 + len + 6} y={y + bar / 2} dy="0.32em" className="chart-value">
                        {format(v)}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
        {hover && (
          <Tooltip x={hover.x} y={hover.y} width={width}>
            <div className="tt-title">{hover.cat}</div>
            <div className="tt-row">
              <i className="chart-key" style={{ '--c': hover.s.color }} />
              <span>{hover.s.name}</span>
              <b>{format(hover.v)}</b>
            </div>
          </Tooltip>
        )}
      </div>
    </figure>
  );
}

/* ------------------------------------------------------------------ Confusion matrix */

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixRgb(a, b, t) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t));
}
function rampColor(stops, t) {
  const seg = Math.min(stops.length - 2, Math.floor(t * (stops.length - 1)));
  const local = t * (stops.length - 1) - seg;
  const c = mixRgb(hexToRgb(stops[seg]), hexToRgb(stops[seg + 1]), local);
  return { css: `rgb(${c.join(',')})`, lum: (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255 };
}

export const RAMPS = {
  cnn: ['#0e1630', '#1b3f78', '#257de0', '#84b9f3', '#dcebfe'],
  mobilenetv2: ['#1a120f', '#6b2e12', '#e76624', '#f6a77b', '#fde3d3'],
  diverging: ['#e76624', '#8a4a2e', '#383838', '#2a5c96', '#338ced'],
};

/**
 * mode 'recall': each row normalised by its true-class total (diagonal = recall).
 * Pass `diff` = { values, a, b } (recall-normalised matrices; values = a - b) for a diverging comparison.
 */
export function ConfusionMatrix({ matrix, labels, fullLabels = labels, ramp = RAMPS.cnn, diff = null, diffNames = ['A', 'B'], compact = false }) {
  const [ref, width] = useSize();
  const [hover, setHover] = useState(null);
  const n = labels.length;
  const rowTotals = matrix.map((r) => r.reduce((a, b) => a + b, 0));
  const labelW = compact ? 74 : 104;
  const topH = compact ? 62 : 74;
  const cell = Math.max(20, Math.floor((Math.min(width, 640) - labelW - 6) / n));
  const size = cell * n;
  const height = topH + size + 24;

  const value = (r, c) => (diff ? diff.values[r][c] : matrix[r][c] / (rowTotals[r] || 1));
  const color = (r, c) => {
    const v = value(r, c);
    if (diff) return rampColor(ramp, Math.min(1, Math.max(0, 0.5 + v * 2.5)));
    return rampColor(ramp, Math.pow(v, 0.55));
  };

  return (
    <figure className="chart cm" ref={ref}>
      <div className="chart-plot">
        <svg width={Math.min(width, labelW + size + 6)} height={height} role="img" aria-label="Confusion matrix" onMouseLeave={() => setHover(null)}>
          <text x={labelW + size / 2} y={12} textAnchor="middle" className="chart-axis-title">
            Predicted class
          </text>
          <text transform={`translate(10 ${topH + size / 2}) rotate(-90)`} textAnchor="middle" className="chart-axis-title">
            True class
          </text>
          {labels.map((l, i) => (
            <g key={l}>
              <text transform={`translate(${labelW + i * cell + cell / 2} ${topH - 8}) rotate(-40)`} className="chart-tick" textAnchor="start">
                {l}
              </text>
              <text x={labelW - 6} y={topH + i * cell + cell / 2} dy="0.32em" textAnchor="end" className="chart-tick">
                {l}
              </text>
            </g>
          ))}
          {matrix.map((row, r) =>
            row.map((count, c) => {
              const col = color(r, c);
              const v = value(r, c);
              const pts = Math.round(v * 100);
              const txt = diff ? (pts === 0 ? '0' : `${pts > 0 ? '+' : ''}${pts}`) : `${pts}`;
              const isHover = hover && hover.r === r && hover.c === c;
              return (
                <g
                  key={`${r}-${c}`}
                  onMouseEnter={() => setHover({ r, c, x: labelW + c * cell + cell, y: topH + r * cell })}
                >
                  <rect x={labelW + c * cell + 1} y={topH + r * cell + 1} width={cell - 2} height={cell - 2} rx="3" fill={col.css} stroke={isHover ? '#ffffff' : r === c ? 'rgba(255,255,255,0.35)' : 'none'} strokeWidth={isHover ? 2 : 1} />
                  {cell >= 30 && (
                    <text x={labelW + c * cell + cell / 2} y={topH + r * cell + cell / 2} dy="0.32em" textAnchor="middle" className="cm-cell-text" fill={col.lum > 0.55 ? '#0b0b0b' : '#ffffff'} opacity={Math.abs(v) < 0.005 ? 0.35 : 1}>
                      {txt}
                    </text>
                  )}
                </g>
              );
            }),
          )}
        </svg>
        {hover && (
          <Tooltip x={hover.x} y={hover.y} width={width}>
            <div className="tt-title">
              True {fullLabels[hover.r]} → predicted {fullLabels[hover.c]}
            </div>
            {diff ? (
              <>
                <div className="tt-row"><span>{diffNames[0]}</span><b>{(diff.a[hover.r][hover.c] * 100).toFixed(1)}%</b></div>
                <div className="tt-row"><span>{diffNames[1]}</span><b>{(diff.b[hover.r][hover.c] * 100).toFixed(1)}%</b></div>
                <div className="tt-row"><span>Difference</span><b>{(diff.values[hover.r][hover.c] * 100).toFixed(1)} pts</b></div>
              </>
            ) : (
              <>
                <div className="tt-row"><span>Galaxies</span><b>{matrix[hover.r][hover.c].toLocaleString('en-US')}</b></div>
                <div className="tt-row"><span>Share of true {labels[hover.r]}</span><b>{((matrix[hover.r][hover.c] / rowTotals[hover.r]) * 100).toFixed(1)}%</b></div>
              </>
            )}
          </Tooltip>
        )}
      </div>
      <figcaption className="cm-caption">
        {diff
          ? `Cells show recall-normalised difference in points (${diffNames[0]} minus ${diffNames[1]}).`
          : 'Each row sums to 100%: the share of galaxies of that true class sent to each prediction. The diagonal is recall.'}
      </figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ Figures */

export function RingGauge({ value, color, size = 132, stroke = 10, label, sub }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  // The SVG is drawn larger than the gauge (pad on every side) so the arc's glow has room to fade
  // out instead of being clipped into a square at the SVG's edge.
  const pad = 18;
  const full = size + pad * 2;
  const mid = full / 2;
  const glowId = `ring-glow-${useId().replace(/:/g, '')}`;
  return (
    <div className="ring-gauge" style={{ width: size, height: size }}>
      <svg width={full} height={full} style={{ margin: -pad }} role="img" aria-label={`${label}: ${(value * 100).toFixed(1)}%`}>
        <defs>
          <filter id={glowId} filterUnits="userSpaceOnUse" x="0" y="0" width={full} height={full}>
            <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
            <feComponentTransfer in="blur" result="soft">
              <feFuncA type="linear" slope="0.75" />
            </feComponentTransfer>
            <feMerge>
              <feMergeNode in="soft" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <circle cx={mid} cy={mid} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        <circle
          cx={mid}
          cy={mid}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * value} ${c}`}
          transform={`rotate(-90 ${mid} ${mid})`}
          filter={`url(#${glowId})`}
          className="ring-gauge-arc"
        />
      </svg>
      <div className="ring-gauge-text">
        <b>{(value * 100).toFixed(1)}%</b>
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );
}

/** Tall segmented bar: one whole split into parts, shares printed inside. */
export function SegmentedBar({ parts }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div className="segbar-wrap">
      <div className="segbar" role="img" aria-label={parts.map((p) => `${p.name} ${p.value}`).join(', ')}>
        {parts.map((p) => {
          const share = p.value / total;
          return (
            <div key={p.name} className="segbar-part" style={{ flexGrow: share, background: p.color }} title={`${p.name}: ${p.value.toLocaleString('en-US')} (${(share * 100).toFixed(1)}%)`}>
              {share > 0.1 && <span style={{ color: p.ink || '#ffffff' }}>{(share * 100).toFixed(0)}%</span>}
            </div>
          );
        })}
      </div>
      <Legend items={parts.map((p) => ({ name: `${p.name} · ${p.value.toLocaleString('en-US')}`, color: p.color }))} />
    </div>
  );
}

/** A compact per-class metric table with inline meters (also the table view for the charts). */
export function ClassTable({ rows, color, columns }) {
  return (
    <div className="class-table" role="table" style={{ '--cols': columns.length }}>
      <div className="ct-row ct-head" role="row">
        <span role="columnheader">Class</span>
        {columns.map((c) => (
          <span key={c.key} role="columnheader">{c.label}</span>
        ))}
      </div>
      {rows.map((r) => (
        <div className="ct-row" role="row" key={r.name}>
          <span role="cell" className="ct-name">{r.name}</span>
          {columns.map((c) => (
            <span role="cell" key={c.key} className="ct-cell">
              {c.meter ? (
                <>
                  <i className="ct-meter" style={{ '--v': r[c.key], '--c': color }} />
                  <b>{c.format(r[c.key])}</b>
                </>
              ) : (
                <b>{c.format(r[c.key])}</b>
              )}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
