import React, { useEffect, useRef, useState } from 'react';
import { Camera, Pause } from 'lucide-react';
import { InputManager } from '../game/InputManager';

interface MobileControlsProps {
  input: InputManager;
  throttlePct: number;
  gearDown: boolean;
  onToggleGear: () => void;
  onCycleCamera: () => void;
  onPause: () => void;
}

/** A two-axis, spring-centred flight stick for touch screens. */
export const MobileControls: React.FC<MobileControlsProps> = ({
  input,
  throttlePct,
  gearDown,
  onToggleGear,
  onCycleCamera,
  onPause,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const activePointer = useRef<number | null>(null);
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);
  const [sliderVal, setSliderVal] = useState<number>(Math.round(throttlePct));
  const maxRadius = 52;

  useEffect(() => setSliderVal(Math.round(throttlePct)), [throttlePct]);

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const distance = Math.hypot(dx, dy);
    if (distance > maxRadius) {
      dx = (dx / distance) * maxRadius;
      dy = (dy / distance) * maxRadius;
    }
    setKnobPos({ x: dx, y: dy });
    // Pulling the stick back raises the nose; pushing it forward lowers it.
    input.setTouchStick(dx / maxRadius, dy / maxRadius);
  };

  const releaseStick = () => {
    activePointer.current = null;
    setStickActive(false);
    setKnobPos({ x: 0, y: 0 });
    input.setTouchStick(0, 0);
  };

  const handleThrottleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setSliderVal(val);
    input.setTouchThrottle(val / 100);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-30 flex items-end justify-between px-4 pb-2 select-none">
      {/* Left: aviation-style cyclic / flight stick */}
      <div className="pointer-events-auto flex flex-col items-center gap-2">
        <div className="mb-0.5 flex w-full items-center justify-center gap-2 text-[9px] font-bold tracking-[0.24em] text-sky-200/80">
          <span className="h-px w-5 bg-sky-300/40" /> FLIGHT CONTROL <span className="h-px w-5 bg-sky-300/40" />
        </div>
        <div
          ref={stickRef}
          onPointerDown={(e) => {
            if (activePointer.current !== null) return;
            activePointer.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            setStickActive(true);
            updateStick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (activePointer.current === e.pointerId) updateStick(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (activePointer.current === e.pointerId) releaseStick();
          }}
          onPointerCancel={releaseStick}
          onLostPointerCapture={releaseStick}
          className="relative flex h-36 w-36 touch-none items-center justify-center rounded-full border border-sky-300/30 bg-[radial-gradient(circle_at_50%_45%,rgba(30,58,85,.96),rgba(5,12,23,.98)_72%)] shadow-[0_8px_28px_rgba(0,0,0,.48),inset_0_0_22px_rgba(56,189,248,.10)]"
          style={{ touchAction: 'none' }}
          aria-label="Two-axis aircraft flight control"
        >
          {/* Instrument rings and axis markings */}
          <div className="pointer-events-none absolute inset-2 rounded-full border border-sky-200/15" />
          <div className="pointer-events-none absolute inset-[25px] rounded-full border border-dashed border-sky-200/20" />
          <div className="pointer-events-none absolute left-1/2 top-2 bottom-2 w-px -translate-x-1/2 bg-sky-100/10" />
          <div className="pointer-events-none absolute left-2 right-2 top-1/2 h-px -translate-y-1/2 bg-sky-100/10" />
          <span className="pointer-events-none absolute top-2.5 text-[8px] font-black tracking-widest text-sky-200/70">NOSE DOWN</span>
          <span className="pointer-events-none absolute bottom-2.5 text-[8px] font-black tracking-widest text-sky-200/70">PULL UP</span>
          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[8px] font-bold text-sky-200/60">L</span>
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[8px] font-bold text-sky-200/60">R</span>
          <div className="pointer-events-none absolute h-2 w-2 rounded-full bg-sky-300/50 shadow-[0_0_9px_rgba(56,189,248,.8)]" />
          {/* Physical-looking grip with a subtle active glow */}
          <div
            className={`absolute z-10 flex h-[58px] w-[58px] items-center justify-center rounded-full border transition-[box-shadow,border-color] duration-100 ${
              stickActive
                ? 'border-sky-200/90 bg-[radial-gradient(circle_at_35%_30%,#7dd3fc,#075985_55%,#082f49)] shadow-[0_0_20px_rgba(56,189,248,.65),inset_0_2px_7px_rgba(255,255,255,.35)]'
                : 'border-sky-300/55 bg-[radial-gradient(circle_at_35%_30%,#47718b,#15334a_58%,#071827)] shadow-[0_4px_12px_rgba(0,0,0,.65),inset_0_2px_6px_rgba(255,255,255,.22)]'
            }`}
            style={{ transform: `translate(${knobPos.x}px, ${knobPos.y}px)` }}
          >
            <div className="h-7 w-7 rounded-full border border-sky-100/25 bg-[radial-gradient(circle_at_35%_30%,rgba(255,255,255,.28),rgba(7,24,39,.75)_70%)]" />
            <div className="absolute -top-1 h-2 w-3 rounded-full bg-sky-100/70 shadow-[0_0_6px_rgba(125,211,252,.7)]" />
          </div>
        </div>
        <div className="flex items-center gap-2 text-[9px] font-semibold tracking-wider text-slate-300/70">
          <span className="rounded border border-white/10 bg-slate-950/70 px-2 py-1">ROLL</span>
          <span className="h-px w-5 bg-sky-300/30" />
          <span className="rounded border border-white/10 bg-slate-950/70 px-2 py-1">PITCH</span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onPointerDown={() => input.setTouchYaw(-1)} onPointerUp={() => input.setTouchYaw(0)} onPointerCancel={() => input.setTouchYaw(0)} onPointerLeave={() => input.setTouchYaw(0)} className="flex h-9 w-14 items-center justify-center rounded-lg border border-white/15 bg-[#090f1a]/90 text-[10px] font-bold tracking-wide text-slate-200 active:bg-sky-500/30">RUD ◀</button>
          <button type="button" onPointerDown={() => input.setTouchYaw(1)} onPointerUp={() => input.setTouchYaw(0)} onPointerCancel={() => input.setTouchYaw(0)} onPointerLeave={() => input.setTouchYaw(0)} className="flex h-9 w-14 items-center justify-center rounded-lg border border-white/15 bg-[#090f1a]/90 text-[10px] font-bold tracking-wide text-slate-200 active:bg-sky-500/30">RUD ▶</button>
        </div>
      </div>

      {/* Right: throttle and aircraft quick controls */}
      <div className="pointer-events-auto flex items-end gap-3">
        <div className="flex flex-col gap-2">
          <button type="button" onClick={onPause} className="flex h-11 w-14 items-center justify-center rounded-lg border border-white/15 bg-[#090f1a]/90 text-slate-200 active:bg-sky-500/30" aria-label="Pause"><Pause className="h-4 w-4" /></button>
          <button type="button" onClick={onCycleCamera} className="flex h-11 w-14 items-center justify-center rounded-lg border border-white/15 bg-[#090f1a]/90 text-slate-200 active:bg-sky-500/30" aria-label="Switch Camera"><Camera className="h-4 w-4" /></button>
          <button type="button" onClick={onToggleGear} className={`flex h-11 w-14 items-center justify-center rounded-lg border text-[11px] font-bold tracking-wide ${gearDown ? 'border-emerald-400/50 bg-emerald-950/80 text-emerald-300' : 'border-white/15 bg-[#090f1a]/90 text-slate-200'}`}>GEAR</button>
          <button type="button" onPointerDown={() => input.setTouchBrakes(true)} onPointerUp={() => input.setTouchBrakes(false)} onPointerCancel={() => input.setTouchBrakes(false)} onPointerLeave={() => input.setTouchBrakes(false)} className="flex h-11 w-14 items-center justify-center rounded-lg border border-amber-300/20 bg-[#090f1a]/90 text-[10px] font-bold tracking-wide text-amber-300 active:bg-amber-500/30">BRAKE</button>
        </div>
        <div className="flex flex-col items-center gap-1.5 rounded-xl border border-sky-200/20 bg-[#090f1a]/90 px-2.5 py-3 shadow-lg">
          <span className="font-mono text-[11px] font-bold text-sky-300">{Math.round(throttlePct)}%</span>
          <input type="range" min={0} max={100} value={sliderVal} onChange={handleThrottleChange} onPointerUp={() => input.setTouchThrottle(null)} onPointerCancel={() => input.setTouchThrottle(null)} aria-label="Throttle" className="h-32 w-6 cursor-pointer accent-sky-400" style={{ writingMode: 'vertical-lr', direction: 'rtl', touchAction: 'pan-x' }} />
          <span className="text-[10px] font-bold tracking-widest text-slate-400">THR</span>
        </div>
      </div>
    </div>
  );
};
