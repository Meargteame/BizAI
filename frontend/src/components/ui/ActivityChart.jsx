import React, { useEffect, useRef, useState } from 'react';
import { chartDay, dayLabel } from '../../lib/format';

const PAD = { top: 10, right: 12, bottom: 26, left: 34 };
const SERIES = [
  { key: 'conversations', label: 'Chats', color: 'var(--series-chats)' },
  { key: 'leads', label: 'New leads', color: 'var(--series-leads)', dash: '6 5' },
];

/** Whole numbers only: nobody has half a chat. */
function yTicks(max) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => max / s <= 4) || Math.ceil(max / 4);
  const top = Math.max(Math.ceil(max / step), 1) * step;
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}

/** `days` is a list of { date, conversations, leads }, oldest first. */
export default function ActivityChart({ days, stale }) {
  const box = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [active, setActive] = useState(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const { width, height } = size;
  const ticks = yTicks(Math.max(...days.flatMap((d) => [d.conversations, d.leads])));
  const bottom = height - PAD.bottom;
  const x = (i) => PAD.left + (i / (days.length - 1)) * (width - PAD.left - PAD.right);
  const y = (v) => bottom - (v / ticks.at(-1)) * (bottom - PAD.top);
  const line = (key) => days.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d[key])}`).join('');
  const labelEvery = Math.ceil(days.length / Math.max(2, Math.floor(width / 70)));

  const onPointer = (e) => {
    const at = e.clientX - box.current.getBoundingClientRect().left - PAD.left;
    const i = Math.round((at / (width - PAD.left - PAD.right)) * (days.length - 1));
    setActive(Math.min(Math.max(i, 0), days.length - 1));
  };
  const onKey = (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    setActive((i) => Math.min(Math.max((i ?? days.length) + move, 0), days.length - 1));
  };
  const day = days[active]; // a shorter range may no longer have it

  return (
    <>
      <div className="bz-legend">
        {SERIES.map((s) => <span key={s.key}><i className={`bz-key${s.dash ? ' bz-key--leads' : ''}`} />{s.label}</span>)}
      </div>
      <div
        ref={box} className="bz-chart" style={{ opacity: stale ? 0.5 : 1 }}
        tabIndex={0} role="group" aria-label="Chats and new leads per day. Use the arrow keys to read each day."
        onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setActive(null)}
        onKeyDown={onKey} onFocus={() => setActive((i) => i ?? days.length - 1)} onBlur={() => setActive(null)}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            <defs>
              <linearGradient id="bz-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--series-chats)" stopOpacity="0.26" />
                <stop offset="1" stopColor="var(--series-chats)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--border)" />
                <text x={PAD.left - 12} y={y(t) + 4} textAnchor="end">{t.toLocaleString()}</text>
              </g>
            ))}
            {days.map((d, i) => (days.length - 1 - i) % labelEvery === 0 && (
              <text key={d.date} x={x(i)} y={height - 6} textAnchor={i === days.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}>
                {chartDay(d.date, days.length <= 7)}
              </text>
            ))}
            <path d={`${line('conversations')}L${x(days.length - 1)},${bottom}L${x(0)},${bottom}Z`} fill="url(#bz-area)" />
            {[...SERIES].reverse().map((s) => (
              <path key={s.key} d={line(s.key)} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {day && (
              <>
                <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={bottom} stroke="var(--text-secondary)" />
                {[...SERIES].reverse().map((s) => (
                  <circle key={s.key} cx={x(active)} cy={y(day[s.key])} r="5" fill={s.color} stroke="var(--bg-card)" strokeWidth="2" />
                ))}
              </>
            )}
          </svg>
        )}
        {day && (
          <div className="bz-tip" role="status" style={x(active) > width / 2 ? { right: width - x(active) + 12 } : { left: x(active) + 12 }}>
            <div className="bz-tip-date">{dayLabel(day.date)[0] || dayLabel(day.date)[1]}</div>
            {SERIES.map((s) => (
              <div className="bz-tip-row" key={s.key}><span><i className={`bz-key${s.dash ? ' bz-key--leads' : ''}`} />{s.label}</span><b>{day[s.key]}</b></div>
            ))}
          </div>
        )}
      </div>
      <table className="bz-sr-only">
        <caption>Chats and new leads per day</caption>
        <thead><tr><th>Day</th><th>Chats</th><th>New leads</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.date}><td>{dayLabel(d.date)[1]}</td><td>{d.conversations}</td><td>{d.leads}</td></tr>)}</tbody>
      </table>
    </>
  );
}
