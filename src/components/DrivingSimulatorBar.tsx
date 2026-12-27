import React from 'react';
import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { UserLocationState } from '../types/masjid';

interface DrivingSimulatorBarProps {
  progress: number;
  isPlaying: boolean;
  userLocation: UserLocationState;
  onTogglePlay: () => void;
  onStepForward: () => void;
  onReset: () => void;
  onSeek: (progress: number) => void;
}

export const DrivingSimulatorBar: React.FC<DrivingSimulatorBarProps> = ({
  progress,
  isPlaying,
  userLocation,
  onTogglePlay,
  onStepForward,
  onReset,
  onSeek,
}) => {
  return (
    <div
      className="pointer-events-auto w-full max-w-[460px] rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3.5 py-2.5 shadow-lg shadow-slate-900/10 backdrop-blur-md"
      aria-label="Simulate Driving controls"
    >
      {/* Top row: Label + Current road locality + distance */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
            Live Travel Simulator
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span className="truncate font-medium text-emerald-700 dark:text-emerald-400">
            {userLocation.locality}
          </span>
        </div>
        <span className="font-mono-tabular text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
          {userLocation.distanceFromStartKm.toFixed(1)} / {userLocation.totalRouteKm.toFixed(1)} km
        </span>
      </div>

      {/* Controls row: Play/Pause, Step Forward, Slider, Reset */}
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pause driving simulation' : 'Start driving simulation'}
          className={`flex h-9 min-w-[78px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            isPlaying
              ? 'bg-slate-900 dark:bg-slate-700 text-white hover:bg-slate-800'
              : 'bg-emerald-600 text-white hover:bg-emerald-700'
          }`}
        >
          {isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Drive</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onStepForward}
          disabled={progress >= 1}
          title="Step forward along route"
          aria-label="Step forward along Hyderabad route"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-40 cursor-pointer"
        >
          <SkipForward className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex flex-1 flex-col">
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(progress * 1000)}
            onChange={(e) => onSeek(Number(e.target.value) / 1000)}
            aria-label="Route position along Hyderabad NH-65"
            className="nr-slider w-full"
          />
          <div className="mt-0.5 flex justify-between text-[10px] font-medium text-slate-400">
            <span>Dilsukhnagar</span>
            <span>LB Nagar</span>
            <span>Highway</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onReset}
          title="Reset to Dilsukhnagar start"
          aria-label="Reset route to Dilsukhnagar"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
