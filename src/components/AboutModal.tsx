import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface AboutModalProps {
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#040811]/75 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-white/12 bg-[#090f1b] p-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <h2 className="font-display text-xl font-bold tracking-wide text-white">About PROJECT SKYFORCE</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-white/30"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-300">
          <p>
            <strong className="text-white">PROJECT SKYFORCE</strong> is a real-time 3D open-world civilian aviation
            simulator powered by WebGL 2, Three.js, procedural atmospheric shaders, Web Audio synthesis, and a
            quaternion-based 6-DOF aerodynamic flight physics model.
          </p>
          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3.5">
            <div className="font-display text-xs font-semibold text-sky-400">PC Flight Controls</div>
            <div className="mt-2 grid grid-cols-2 gap-y-1.5 font-mono-tabular text-[11px] text-slate-200">
              <span>W / S or Up / Down</span>
              <span className="text-slate-400">Pitch Nose Down / Up</span>
              <span>A / D or Left / Right</span>
              <span className="text-slate-400">Roll Left / Right</span>
              <span>Q / E</span>
              <span className="text-slate-400">Rudder Yaw / Taxi Steer</span>
              <span>Shift / Ctrl</span>
              <span className="text-slate-400">Increase / Decrease Throttle</span>
              <span>G / F / B</span>
              <span className="text-slate-400">Gear / Flaps / Wheel Brakes</span>
              <span>I / C / Space</span>
              <span className="text-slate-400">Engine / Camera / Pause</span>
            </div>
          </div>
          <p className="text-slate-400">
            Mobile & tablet browsers feature a responsive virtual flight stick, rudder pedals, throttle slider, and
            quick-action gear/camera controls.
          </p>
        </div>
      </div>
    </div>
  );
};
