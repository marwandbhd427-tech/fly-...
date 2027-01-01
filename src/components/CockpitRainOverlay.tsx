import React, { useEffect, useRef } from 'react';

interface CockpitRainOverlayProps {
  active: boolean;
  rainIntensity: number; // 0..1
  airspeedKts: number;
  rollDeg: number;
  windSpeedKts: number;
}

interface Drop {
  x: number; // -1..1 normalized from screen center
  y: number; // -1..1 normalized from screen center
  r: number;
  speed: number;
  alpha: number;
  len: number;
}

/**
 * Lightweight HTML5 canvas overlay rendering realistic rain droplets and airspeed-streaked
 * water beading across the cockpit canopy glass when inside cockpit view during precipitation.
 */
export const CockpitRainOverlay: React.FC<CockpitRainOverlayProps> = ({
  active,
  rainIntensity,
  airspeedKts,
  rollDeg,
  windSpeedKts,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ active, rainIntensity, airspeedKts, rollDeg, windSpeedKts });
  propsRef.current = { active, rainIntensity, airspeedKts, rollDeg, windSpeedKts };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drops: Drop[] = [];
    const MAX_DROPS = 90;
    for (let i = 0; i < MAX_DROPS; i++) {
      drops.push({
        x: (Math.random() - 0.5) * 2,
        y: (Math.random() - 0.5) * 2,
        r: 1.8 + Math.random() * 2.8,
        speed: 0.4 + Math.random() * 0.85,
        alpha: 0.25 + Math.random() * 0.45,
        len: 4 + Math.random() * 14,
      });
    }

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastMs = performance.now();

    const loop = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const { active: isOn, rainIntensity: rain, airspeedKts: ias, rollDeg: roll, windSpeedKts: wind } = propsRef.current;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (isOn && rain > 0.03) {
        const count = Math.floor(MAX_DROPS * Math.min(1, rain));
        const flowSpeed = Math.min(2.6, 0.22 + (ias / 190) * 1.6 + wind * 0.02);
        const bankDrift = Math.sin((roll * Math.PI) / 180) * 0.35;

        for (let i = 0; i < count; i++) {
          const d = drops[i];
          const rad = Math.hypot(d.x, d.y) + 0.08;
          // At higher airspeed droplets stream radially outward from canopy center; slowly slide downward when parked
          const airBlend = Math.min(1, ias / 120);
          const vx = (d.x / rad) * flowSpeed * airBlend + bankDrift * (1 - airBlend * 0.5);
          const vy = (d.y / rad) * flowSpeed * airBlend + 0.42 * (1 - airBlend * 0.6);

          d.x += vx * d.speed * dt;
          d.y += vy * d.speed * dt;

          if (Math.abs(d.x) > 1.05 || Math.abs(d.y) > 1.05) {
            d.x = (Math.random() - 0.5) * 1.4;
            d.y = (Math.random() - 0.5) * 1.4;
          }

          const px = (d.x * 0.5 + 0.5) * w;
          const py = (d.y * 0.5 + 0.5) * h;
          const streak = d.len * (0.5 + airBlend * 2.1);
          const tx = px - vx * streak;
          const ty = py - vy * streak;

          // Subtle rain streak tail
          ctx.strokeStyle = `rgba(210, 232, 255, ${d.alpha * rain * 0.65})`;
          ctx.lineWidth = Math.max(1, d.r * 0.65);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(px, py);
          ctx.stroke();

          // Glossy droplet bead head
          ctx.fillStyle = `rgba(235, 245, 255, ${d.alpha * rain * 0.9})`;
          ctx.beginPath();
          ctx.arc(px, py, d.r * (0.8 + (1 - airBlend) * 0.45), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  if (!active || rainIntensity <= 0.03) return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-[5]"
      aria-hidden="true"
    />
  );
};
