import React, { useRef, useState } from 'react';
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

export const MobileControls: React.FC<MobileControlsProps> = ({
  input,
  throttlePct,
  gearDown,
  onToggleGear,
  onCycleCamera,
  onPause,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);
  const [sliderVal, setSliderVal] = useState<number>(Math.round(throttlePct));

  const maxRadius = 42;

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnobPos({ x: dx, y: dy });
    // Roll = x/maxRadius, Pitch = y/maxRadius (pulling down pitches nose up)
    input.setTouchStick(dx / maxRadius, dy / maxRadius);
  };

  const resetStick = () => {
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
    <div className="pointer-events-none fixed inset-x-0 bottom-16 z-20 flex items-end justify-between px-4 pb-2">
      {/* Left: Virtual Flight Stick + Rudder Pedals */}
      <div className="pointer-events-auto flex flex-col items-center gap-2">
        <div
          ref={stickRef}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setStickActive(true);
            updateStick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (stickActive) updateStick(e.clientX, e.clientY);
          }}
          onPointerUp={resetStick}
          onPointerCancel={resetStick}
          className="relative flex h-28 w-28 touch-none items-center justify-center rounded-full border border-white/20 bg-[#090f1a]/80"
        >
          <div className="h-14 w-14 rounded-full border border-white/10" />
          <div
            className="absolute h-11 w-11 rounded-full border border-sky-400/70 bg-sky-500/35"
            style={{ transform: `translate(${knobPos.x}px, ${knobPos.y}px)` }}
          />
        </div>

        {/* Rudder Left / Right Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={() => input.setTouchYaw(-1)}
            onPointerUp={() => input.setTouchYaw(0)}
            onPointerCancel={() => input.setTouchYaw(0)}
            className="flex h-10 w-14 items-center justify-center rounded-lg border border-white/15 bg-[#090f1a]/85 text-xs font-semibold text-slate-200 active:bg-sky-500/30"
          >
            RUD L
          </button>
          <button
            type="button"
            onPointerDown={() => input.setTouchYaw(1)}
            onPointerUp={() => input.setTouchYaw(0)}
            onPointerCancel={() => input.setTouchYaw(0)}
            className="flex h-10 w-14 items-center justify-center rounded-lg border border-white/15 bg-[#090f1a]/85 text-xs font-semibold text-slate-200 active:bg-sky-500/30"
          >
            RUD R
          </button>
        </div>
      </div>

      {/* Right: Quick Action Buttons + Throttle Slider */}
      <div className="pointer-events-auto flex items-end gap-3">
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onPause}
            className="flex h-11 w-14 items-center justify-center rounded-lg border border-white/15 bg-[#090f1a]/85 text-slate-200 active:bg-sky-500/30"
            aria-label="Pause"
          >
            <Pause className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onCycleCamera}
            className="flex h-11 w-14 items-center justify-center rounded-lg border border-white/15 bg-[#090f1a]/85 text-slate-200 active:bg-sky-500/30"
            aria-label="Switch Camera"
          >
            <Camera className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleGear}
            className={`flex h-11 w-14 items-center justify-center rounded-lg border text-[11px] font-semibold ${
              gearDown
                ? 'border-emerald-400/50 bg-emerald-950/80 text-emerald-300'
                : 'border-white/15 bg-[#090f1a]/85 text-slate-200'
            }`}
          >
            GEAR
          </button>
          <button
            type="button"
            onPointerDown={() => input.setTouchBrakes(true)}
            onPointerUp={() => input.setTouchBrakes(false)}
            onPointerCancel={() => input.setTouchBrakes(false)}
            className="flex h-11 w-14 items-center justify-center rounded-lg border border-white/15 bg-[#090f1a]/85 text-[11px] font-semibold text-amber-300 active:bg-amber-500/30"
          >
            BRAKE
          </button>
        </div>

        {/* Vertical Throttle Control */}
        <div className="flex flex-col items-center gap-1.5 rounded-xl border border-white/15 bg-[#090f1a]/85 px-2.5 py-3">
          <span className="font-mono-tabular text-[11px] font-semibold text-sky-300">
            {Math.round(throttlePct)}%
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={sliderVal}
            onChange={handleThrottleChange}
            onPointerUp={() => input.setTouchThrottle(null)}
            aria-label="Throttle"
            className="h-32 w-6 cursor-pointer accent-sky-400"
            style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
          />
          <span className="text-[10px] font-medium text-slate-400">THR</span>
        </div>
      </div>
    </div>
  );
};
