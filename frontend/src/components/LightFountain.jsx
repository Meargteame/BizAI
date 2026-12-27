import React, { useEffect, useRef } from 'react';

const TAU = Math.PI * 2;

/** Where a dash is after rising `t` (0 to 1) in lane `lane` (-1 to 1). */
function position(t, lane, w, h) {
  const spread = t ** 3.2;
  const x = w / 2 + lane * (Math.min(w * 0.09, 90) + spread * w * 0.5);
  const y = h - h * 0.86 * (1 - Math.max(1 - t, 0) ** 1.7) + lane * lane * spread * h * 0.42;
  return [x, y];
}

/** Decorative dashes of light that rise from the product preview and fan out. */
export default function LightFountain() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, frame = 0, dashes = [];

    // Dashes that look alike are drawn in one stroke, which keeps cheap phones smooth.
    const draw = (time) => {
      const groups = new Map();
      for (const d of dashes) {
        const t = 1 - (1 - (d.start + time * d.speed) % 1) ** 1.6; // slows down as it fans out
        const fade = Math.min(t * 6, 1) * Math.min((1 - t) * 6, 1);
        const flicker = 0.7 + 0.3 * Math.sin(time * 0.002 + d.start * TAU * 5);
        const alpha = Math.ceil(fade * flicker * d.glow * 5) / 5;
        if (alpha <= 0) continue;
        const [x, y] = position(t, d.lane, w, h);
        const [x2, y2] = position(t + 0.012, d.lane, w, h);
        const scale = d.length / (Math.hypot(x2 - x, y2 - y) || 1);
        const key = `${d.color}|${alpha}`;
        if (!groups.has(key)) groups.set(key, { color: d.color, alpha, path: new Path2D() });
        const { path } = groups.get(key);
        path.moveTo(x, y);
        path.lineTo(x + (x2 - x) * scale, y + (y2 - y) * scale);
      }
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = 'round';
      ctx.lineWidth = 2;
      for (const { color, alpha, path } of groups.values()) {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.stroke(path);
      }
    };

    let last = 0;
    const loop = (time) => {
      frame = requestAnimationFrame(loop);
      if (time - last < 32) return; // 30 frames a second is enough for a slow drift
      last = time;
      draw(time);
    };
    const stop = () => { cancelAnimationFrame(frame); frame = 0; };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      dashes = Array.from({ length: w < 700 ? 450 : 1500 }, () => ({
        start: Math.random(),
        lane: Math.random() * 2 - 1,
        speed: 0.00003 + Math.random() * 0.00003,
        length: 3 + Math.random() * 7,
        glow: 0.5 + Math.random() * 0.5,
        color: ['#7dd3fc', '#38bdf8', '#bae6fd', '#3b82f6'][Math.floor(Math.random() * 4)],
      }));
      if (still) draw(0);
    };

    const sized = new ResizeObserver(resize);
    sized.observe(canvas);
    // Do not animate while the hero is scrolled away.
    const visible = new IntersectionObserver(([entry]) => {
      stop();
      if (entry.isIntersecting && !still) frame = requestAnimationFrame(loop);
    });
    visible.observe(canvas);

    return () => { stop(); sized.disconnect(); visible.disconnect(); };
  }, []);

  return <canvas ref={ref} className="lp-fountain" aria-hidden="true" />;
}
