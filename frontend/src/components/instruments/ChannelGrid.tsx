import React from 'react';
import { useSimulation } from '../../context/SimulationContext';
import { PhysicalSensorChannels } from '../../types/telemetry';
import { CHANNEL_CONFIGS, ORDERED_CHANNELS } from '../../services/simulationPhysics';

interface ChannelGridProps {
  measurements: PhysicalSensorChannels;
  reference: PhysicalSensorChannels;
  qualities: Record<keyof PhysicalSensorChannels, number>;
}

export const ChannelGrid: React.FC<ChannelGridProps> = ({
  measurements,
  reference,
  qualities,
}) => {
  const { telemetryHistory } = useSimulation();

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-3 shadow-sm">
      <div className="text-xs font-bold text-slate-300 tracking-wider mb-2 uppercase flex justify-between items-center">
        <span>Physical Telemetry Matrix (Live vs Digital Twin Baseline)</span>
        <span className="text-[10px] text-slate-400 font-mono">10 Monitored Telemetry Channels</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs font-mono">
          <thead>
            <tr className="border-b border-slate-800 text-[10px] text-slate-400 uppercase">
              <th className="py-1.5 px-2">Sensor Channel</th>
              <th className="py-1.5 px-2">Live Reading</th>
              <th className="py-1.5 px-2">Baseline</th>
              <th className="py-1.5 px-2">Deviation</th>
              <th className="py-1.5 px-2 text-center">15s Trend</th>
              <th className="py-1.5 px-2 text-center">Signal Quality</th>
              <th className="py-1.5 px-2">Safe Range</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {ORDERED_CHANNELS.map((ch) => {
              const cfg = CHANNEL_CONFIGS[ch];
              const isMap = ch === 'manifold_pressure';
              const isFuel = ch === 'fuel_flow';
              const scale = isMap ? 1 / 1000.0 : isFuel ? 3600.0 : 1.0;
              const unitLabel = isFuel ? 'kg/h' : cfg.unit;

              // Convert manifold pressure (Pa -> kPa) and fuel flow (kg/s -> kg/h) for readable display
              const rawMeas = measurements[ch];
              const rawRef = reference[ch];
              const meas = rawMeas !== undefined ? rawMeas * scale : undefined;
              const ref = rawRef !== undefined ? rawRef * scale : undefined;
              const diff = meas !== undefined && ref !== undefined ? meas - ref : 0;

              const q = qualities[ch] ?? 1.0;
              const isCompromised = q < 0.8;

              // Compute mini SVG sparkline from telemetry history (last 16 frames)
              const histWindow = telemetryHistory.slice(-16);
              let sparklinePath = '';
              if (histWindow.length > 2) {
                const vals = histWindow.map((f) => f.raw_measurements[ch] * scale);
                const minV = Math.min(...vals);
                const maxV = Math.max(...vals);
                const span = maxV - minV || 1.0;
                const w = 56;
                const h = 16;

                const pts = vals.map((v, i) => {
                  const x = (i / (vals.length - 1)) * w;
                  const y = h - ((v - minV) / span) * (h - 4) - 2;
                  return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                });
                sparklinePath = pts.join(' ');
              }

              const sparkColor = q >= 0.85 ? '#10b981' : q >= 0.5 ? '#f59e0b' : '#f43f5e';

              // Plausible range limits string in standardized units
              const rangeStr = isMap
                ? `${(cfg.plausibleRange[0] / 1000).toFixed(0)} - ${(cfg.plausibleRange[1] / 1000).toFixed(0)} kPa`
                : isFuel
                ? `${(cfg.plausibleRange[0] * 3600).toFixed(1)} - ${(cfg.plausibleRange[1] * 3600).toFixed(1)} kg/h`
                : `${cfg.plausibleRange[0]} - ${cfg.plausibleRange[1]} ${cfg.unit}`;

              const fmtVal = (v: number) => (isFuel ? v.toFixed(2) : v.toFixed(1));
              const tol = cfg.nominalToleranceSigma * cfg.noiseStd * scale;

              return (
                <tr key={ch} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-1.5 px-2 font-medium text-slate-300">
                    <span className="text-sky-400 font-semibold">{cfg.name}</span>{' '}
                    <span className="text-[10px] text-slate-500">[{unitLabel}]</span>
                  </td>
                  <td className={`py-1.5 px-2 font-bold tabular-nums ${isCompromised ? 'text-rose-400' : 'text-slate-100'}`}>
                    {meas !== undefined ? (typeof meas === 'number' ? fmtVal(meas) : meas) : '---'}
                  </td>
                  <td className="py-1.5 px-2 text-slate-400 tabular-nums">
                    {ref !== undefined ? fmtVal(ref) : '---'}
                  </td>
                  <td className={`py-1.5 px-2 tabular-nums ${Math.abs(diff) > tol ? 'text-amber-400 font-semibold' : 'text-slate-400'}`}>
                    {diff > 0 ? `+${fmtVal(diff)}` : fmtVal(diff)}
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    {sparklinePath ? (
                      <svg viewBox="0 0 56 16" className="w-14 h-4 mx-auto overflow-visible">
                        <path d={sparklinePath} fill="none" stroke={sparkColor} strokeWidth="1.5" strokeLinecap="round" />
                      </svg>
                    ) : (
                      <span className="text-[9px] text-slate-600">---</span>
                    )}
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    <div className="inline-flex flex-col items-center">
                      <span
                        className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold border ${
                          q >= 0.8
                            ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                            : q >= 0.4
                            ? 'bg-amber-950/60 border-amber-800 text-amber-300'
                            : 'bg-red-950/80 border-red-800 text-red-300'
                        }`}
                      >
                        {q >= 0.8 ? 'OK' : q >= 0.4 ? 'WARN' : 'FAULT'} ({Math.round(q * 100)}%)
                      </span>
                      <div className="w-10 h-1 bg-slate-800 rounded mt-0.5 overflow-hidden">
                        <div
                          className="h-full rounded"
                          style={{
                            width: `${Math.round(q * 100)}%`,
                            backgroundColor: q >= 0.8 ? '#10b981' : q >= 0.5 ? '#f59e0b' : '#ef4444',
                          }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="py-1.5 px-2 text-[10px] text-slate-500 tabular-nums">
                    {rangeStr}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
