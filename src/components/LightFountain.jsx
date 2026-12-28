'use client';

import { useEffect, useRef } from 'react';

// Dashes of light sit in rings on a 3D shape like a fountain: a narrow column
// that opens into a wide canopy. They flow up the column and out to the edge.
// The graphics card moves them, so even thousands stay smooth.
const VERTEX = `
precision highp float;
attribute vec4 dash;   // place along the flow (0 to 1), angle, two random numbers
attribute vec2 corner; // side (-1 or 1), end (0 or 1)
uniform float time, thickness, glow;
uniform vec2 size, scale;
varying vec2 at, from, to;
varying float light, width, tint;

// "layer" (-0.5 to 0.5) gives the shape its thickness, most of all in the canopy.
vec3 surface(float s, float angle, float layer) {
  float k = pow(s, 1.7);
  float r = 0.13 + 0.87 * k + layer * 0.07 * (1.0 - k);
  float y = 1.12 * sqrt(k) - 0.6 * pow(k, 5.0) + layer * 0.36 * smoothstep(0.02, 0.5, k) * (1.0 - 0.45 * k);
  return vec3(r * sin(angle), y, r * cos(angle));
}
float near(vec3 p) { return 1.0 / (1.0 - 0.22 * p.z); }
vec2 project(vec3 p) {
  float y = (p.y - 0.6) * near(p) + 0.6 - 0.15 * p.z;
  return vec2(size.x * 0.5 + p.x * near(p) * scale.x, size.y - y * scale.y);
}
void main() {
  float s = fract(dash.x + time * 0.02);
  float angle = dash.y + time * 0.015;
  float layer = floor(fract(dash.w * 7.3) * 7.0) / 6.0 - 0.5;
  vec3 start = surface(s, angle, layer);
  vec3 way = normalize(surface(s + 0.01, angle, layer) - start);
  from = project(start);
  to = project(start + way * (0.014 + 0.021 * dash.z));
  vec2 line = to - from;
  vec2 dir = length(line) > 0.01 ? normalize(line) : vec2(1.0, 0.0);
  at = mix(from, to, corner.y) + (dir * (corner.y * 2.0 - 1.0) + vec2(-dir.y, dir.x) * corner.x) * glow;
  width = thickness * near(start) * (0.7 + 0.6 * dash.w);
  tint = dash.z;
  light = smoothstep(0.0, 0.05, s) * smoothstep(1.0, 0.95, s) * mix(0.45, 1.0, start.z * 0.5 + 0.5)
    * (0.72 + 0.28 * sin(time * 1.4 + dash.w * 40.0));
  gl_Position = vec4(at.x / size.x * 2.0 - 1.0, 1.0 - at.y / size.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT = `
precision highp float;
uniform float glow;
varying vec2 at, from, to;
varying float light, width, tint;
void main() {
  vec2 line = to - from;
  float d = distance(at, from + line * clamp(dot(at - from, line) / max(dot(line, line), 0.0001), 0.0, 1.0));
  float core = smoothstep(width + 0.7, width - 0.7, d);
  float halo = exp(-d * d / (glow * glow * 0.16)) - 0.002;
  vec3 color = mix(vec3(0.30, 0.74, 1.0), vec3(0.74, 0.95, 1.0), tint) * core + vec3(0.0, 0.42, 0.92) * max(halo, 0.0) * 0.17;
  gl_FragColor = vec4(color * light, 0.0); // no opacity: it only adds light to the page
}`;

function setUp(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); // overlapping lights get brighter, but never burn out
  return program;
}

/** Fills the buffers with rings of dashes and returns how many points to draw. */
function addDashes(gl, program, rings, perRing) {
  const points = [];
  const order = [];
  for (let ring = 0; ring < rings; ring++) {
    for (let i = 0; i < perRing; i++) {
      const place = (ring + Math.random() * 0.3) / rings;
      const angle = ((i + (ring % 2) / 2 + Math.random() * 0.5) / perRing) * Math.PI * 2;
      const [a, b] = [Math.random(), Math.random()];
      const first = points.length / 6;
      for (const [side, end] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) points.push(place, angle, a, b, side, end);
      order.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(order), gl.STATIC_DRAW);
  [['dash', 4, 0], ['corner', 2, 16]].forEach(([name, count, offset]) => {
    const place = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, count, gl.FLOAT, false, 24, offset);
  });
  return order.length;
}

/** Decorative fountain of light. Its column starts at the bottom edge, so place that behind a card. */
export default function LightFountain() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const options = { antialias: false, depth: false };
    // Without a working graphics card the browser refuses the first request.
    // Moving it would then slow the whole computer down, so it stays a picture.
    const fast = canvas.getContext('webgl', { ...options, failIfMajorPerformanceCaveat: true });
    const gl = fast || canvas.getContext('webgl', options);
    const program = gl && setUp(gl);
    if (!program) return undefined; // the page still has its glow from CSS

    const small = canvas.clientWidth < 700;
    const count = addDashes(gl, program, small ? 22 : 28, small ? 120 : 215);
    const uniform = (name) => gl.getUniformLocation(program, name);
    const [time, size, scale, thickness, glow] = ['time', 'size', 'scale', 'thickness', 'glow'].map(uniform);

    const still = !fast || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0, last = 0;
    const draw = (now) => {
      gl.uniform1f(time, now / 1000);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    };
    const loop = (now) => {
      frame = requestAnimationFrame(loop);
      if (now - last < 30) return; // about 30 pictures a second is enough for a slow drift, and saves battery
      last = now;
      draw(now);
    };
    const stop = () => { cancelAnimationFrame(frame); frame = 0; };

    const sized = new ResizeObserver(() => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const [w, h] = [canvas.clientWidth, canvas.clientHeight];
      if (!w || !h) return;
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(size, w, h);
      const reach = Math.min(Math.max(w * 0.5, 290), 900);
      gl.uniform2f(scale, reach, h - 50);
      gl.uniform1f(thickness, Math.min(0.55 + reach / 760, 1.5));
      gl.uniform1f(glow, Math.min(6 + reach / 90, 14));
      draw(performance.now());
    });
    sized.observe(canvas);
    // Do not animate while it is scrolled away.
    const visible = new IntersectionObserver(([entry]) => {
      stop();
      if (entry.isIntersecting && !still) frame = requestAnimationFrame(loop);
    });
    visible.observe(canvas);

    return () => { stop(); sized.disconnect(); visible.disconnect(); };
  }, []);

  return <canvas ref={ref} className="lp-fountain" aria-hidden="true" />;
}
