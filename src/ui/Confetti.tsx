// A short burst of confetti when a student finishes a problem. Drawn on a canvas over the page that
// ignores clicks and removes itself when done. No library, so the one-file app still works offline.
// Skipped for people who have asked their computer to reduce motion.

import { useEffect, useRef, useState } from 'react';

const DURATION_MS = 3200;
const PIECES = 170;

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  angle: number;
  spin: number;
  wobble: number;
  shape: 'rect' | 'circle';
}

/** The app's own colors, so the confetti matches light or dark mode. */
function paletteColors(): string[] {
  const css = getComputedStyle(document.documentElement);
  const names = ['--accent', '--pivot', '--slack', '--temp', '--ok', '--error'];
  const colors = names.map((n) => css.getPropertyValue(n).trim()).filter(Boolean);
  return colors.length > 0 ? colors : ['#3550cc', '#e07800', '#0d7a6e', '#a05c00'];
}

export function Confetti() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Two cannons, from the lower left and lower right corners, aimed up and inward.
    const w = window.innerWidth;
    const h = window.innerHeight;
    const colors = paletteColors();
    const pieces: Piece[] = Array.from({ length: PIECES }, (_, k) => {
      const fromLeft = k % 2 === 0;
      const angle = (fromLeft ? -60 : -120) * (Math.PI / 180) + (Math.random() - 0.5) * 0.7;
      const speed = 11 + Math.random() * 9;
      return {
        x: fromLeft ? w * 0.08 : w * 0.92,
        y: h * 0.95,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 6 + Math.random() * 6,
        color: colors[k % colors.length],
        angle: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.35,
        wobble: Math.random() * Math.PI * 2,
        shape: Math.random() < 0.7 ? 'rect' : 'circle',
      };
    });

    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = now - start;
      // Redraw from scratch each frame. Clear the window's current size, which changes if it's resized
      // during the burst.
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      const fade = Math.max(0, 1 - Math.max(0, t - DURATION_MS * 0.65) / (DURATION_MS * 0.35));
      for (const p of pieces) {
        p.vy += 0.32; // gravity
        p.vx *= 0.985; // air drag
        p.vy *= 0.985;
        p.wobble += 0.12;
        p.x += p.vx + Math.sin(p.wobble) * 0.8;
        p.y += p.vy;
        p.angle += p.spin;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
          // Squash the width with the wobble so pieces look like they're flipping.
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size * Math.abs(Math.cos(p.wobble)), p.size / 2);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (t < DURATION_MS) frame = requestAnimationFrame(tick);
      else setDone(true);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, []);

  if (done) return null;
  return <canvas ref={canvasRef} className="confetti" aria-hidden="true" />;
}
