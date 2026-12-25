import React, { useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Activity, TrendingUp, Thermometer, Gauge, Fuel } from 'lucide-react';
import { useSimulation } from '../../context/SimulationContext';

type FocusChannel = 'all' | 'temperature' | 'pressure' | 'vibration' | 'rpm' | 'fuel';

interface ChartPoint {
  time: number;
  // Normalized 0-100% for Overview mode
  temperaturePct: number;
  pressurePct: number;
  vibrationPct: number;
  rpmPct: number;
  // Actual engineering units for single-channel focus & tooltips
  temperature: number;
  temperatureRef: number;
  pressure: number;
  pressureRef: number;
  vibration: number;
  vibrationRef: number;
  rpm: number;
  rpmRef: number;
  fuel: number;
  fuelRef: number;
}

const CHANNEL_META: Record<
  Exclude<FocusChannel, 'all'>,
  { label: string; unit: string; color: string; domain: [number, number] }
> = {
  temperature: { label: 'Oil / Engine Temp', unit: '°C', color: '#f97316', domain: [40, 150] },
  pressure: { label: 'Oil Pressure', unit: 'bar', color: '#38bdf8', domain: [0, 8] },
  vibration: { label: 'Vibration RMS', unit: 'mm/s', color: '#c084fc', domain: [0, 8] },
  rpm: { label: 'Engine Speed', unit: 'RPM', color: '#10b981', domain: [500, 5800] },
  fuel: { label: 'Fuel Flow', unit: 'kg/h', color: '#60a5fa', domain: [0, 30] },
};

export const LiveTelemetryChart: React.FC = () => {
  const { currentFrame, telemetryHistory } = useSimulation();
  const [chartMode, setChartMode] = useState<'live' | 'predicted'>('live');
  const [focusChannel, setFocusChannel] = useState<FocusChannel>('all');

  const raw = currentFrame?.raw_measurements;

  // Real-time formatted values
  const tempVal = raw?.oil_temp ? Math.round(raw.oil_temp) : 82;
  const pressNum = raw?.oil_pressure ? raw.oil_pressure / 56.25 : 4.8;
  const vibNum = raw?.vibration ? raw.vibration * 4.12 : 2.1;
  const rpmVal = raw?.rpm ? Math.round(raw.rpm) : 2400;
  const fuelNum = raw?.fuel_flow ? raw.fuel_flow * 3600 : 12.6;

  const historySlice = telemetryHistory.slice(-25);
  const frames = historySlice.length > 0 ? historySlice : [currentFrame];

  const chartData: ChartPoint[] = frames.map((f) => {
    const r = f.raw_measurements;
    const ref = f.dynamic_reference;

    const t = r?.oil_temp ?? 82;
    const tRef = ref?.oil_temp ?? t;
    const p = (r?.oil_pressure ?? 270) / 56.25;
    const pRef = (ref?.oil_pressure ?? 270) / 56.25;
    const v = (r?.vibration ?? 0.51) * 4.12;
    const vRef = (ref?.vibration ?? 0.51) * 4.12;
    const rpm = r?.rpm ?? 2400;
    const rpmRef = ref?.rpm ?? rpm;
    const fuel = (r?.fuel_flow ?? 0.0035) * 3600;
    const fuelRef = (ref?.fuel_flow ?? 0.0035) * 3600;

    return {
      time: Math.round(f.time_s),
      temperaturePct: Math.min(100, Math.max(0, ((t - 40) / 100) * 100)),
      pressurePct: Math.min(100, Math.max(0, (p / 8) * 100)),
      vibrationPct: Math.min(100, Math.max(0, (v / 8) * 100)),
      rpmPct: Math.min(100, Math.max(0, (rpm / 5800) * 100)),
      temperature: Number(t.toFixed(1)),
      temperatureRef: Number(tRef.toFixed(1)),
      pressure: Number(p.toFixed(2)),
      pressureRef: Number(pRef.toFixed(2)),
      vibration: Number(v.toFixed(2)),
      vibrationRef: Number(vRef.toFixed(2)),
      rpm: Math.round(rpm),
      rpmRef: Math.round(rpmRef),
      fuel: Number(fuel.toFixed(2)),
      fuelRef: Number(fuelRef.toFixed(2)),
    };
  });

  const activeMeta = focusChannel === 'all' ? null : CHANNEL_META[focusChannel];

  const renderTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const pt: ChartPoint = payload[0].payload;
    return (
      <div className="bg-[#091322]/95 border border-cyan-500/50 rounded-xl px-3 py-2 text-[11px] shadow-2xl space-y-1">
        <div className="font-mono font-bold text-cyan-300 border-b border-slate-800 pb-1">
          t = {label}s {chartMode === 'predicted' ? '• Live vs Baseline' : ''}
        </div>
        {focusChannel === 'all' ? (
          <div className="space-y-0.5 font-mono">
            <div className="flex justify-between gap-4">
              <span className="text-orange-400">Temp:</span>
              <span className="text-white font-semibold">{pt.temperature} °C</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-sky-400">Pressure:</span>
              <span className="text-white font-semibold">{pt.pressure} bar</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-purple-400">Vibration:</span>
              <span className="text-white font-semibold">{pt.vibration} mm/s</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-emerald-400">Speed:</span>
              <span className="text-white font-semibold">{pt.rpm.toLocaleString()} RPM</span>
            </div>
          </div>
        ) : (
          <div className="space-y-0.5 font-mono">
            <div className="flex justify-between gap-4">
              <span style={{ color: activeMeta?.color }}>{activeMeta?.label}:</span>
              <span className="text-white font-semibold">
                {pt[focusChannel]} {activeMeta?.unit}
              </span>
            </div>
            {chartMode === 'predicted' && (
              <div className="flex justify-between gap-4">
                <span className="text-slate-400">Expected Baseline:</span>
                <span className="text-cyan-300 font-semibold">
                  {pt[`${focusChannel}Ref` as keyof ChartPoint]} {activeMeta?.unit}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const sensorCards: Array<{
    id: Exclude<FocusChannel, 'all'>;
    label: string;
    value: string;
    unit: string;
    barClass: string;
    icon: React.ReactNode;
    isWarn?: boolean;
  }> = [
    {
      id: 'temperature',
      label: 'Temperature',
      value: String(tempVal),
      unit: '°C',
      barClass: 'bg-orange-500',
      icon: <Thermometer className="w-3.5 h-3.5 text-orange-400" />,
      isWarn: tempVal > 115,
    },
    {
      id: 'pressure',
      label: 'Pressure',
      value: pressNum.toFixed(1),
      unit: 'bar',
      barClass: 'bg-cyan-400',
      icon: <Gauge className="w-3.5 h-3.5 text-cyan-400" />,
      isWarn: pressNum < 2.2,
    },
    {
      id: 'vibration',
      label: 'Vibration',
      value: vibNum.toFixed(1),
      unit: 'mm/s',
      barClass: 'bg-purple-400',
      icon: <Activity className="w-3.5 h-3.5 text-purple-400" />,
      isWarn: vibNum > 3.5,
    },
    {
      id: 'rpm',
      label: 'RPM',
      value: rpmVal.toLocaleString(),
      unit: '',
      barClass: 'bg-emerald-400',
      icon: <Gauge className="w-3.5 h-3.5 text-emerald-400" />,
    },
    {
      id: 'fuel',
      label: 'Fuel Flow',
      value: fuelNum.toFixed(1),
      unit: 'kg/h',
      barClass: 'bg-blue-400',
      icon: <Fuel className="w-3.5 h-3.5 text-blue-400" />,
    },
  ];

  return (
    <div className="bg-[#0c1626]/90 border border-slate-800 rounded-2xl p-4 shadow-xl flex flex-col justify-between">
      {/* 1. Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80 mb-2">
        <div className="flex items-center space-x-2.5">
          <Activity className="w-4 h-4 text-cyan-400" />
          <div>
            <h3 className="text-sm font-bold text-white tracking-wide">
              Real-Time Sensor Data
            </h3>
            <p className="text-[10px] text-slate-400">
              {focusChannel === 'all'
                ? 'Normalized overview (% of range) — click any sensor card to inspect exact units'
                : `Focused: ${activeMeta?.label} (${activeMeta?.unit})`}
            </p>
          </div>
        </div>

        {/* View toggles */}
        <div className="flex items-center space-x-1.5 bg-[#080e1c] p-1 rounded-xl border border-slate-800">
          {focusChannel !== 'all' && (
            <button
              onClick={() => setFocusChannel('all')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:text-white bg-slate-800/70 transition"
            >
              All Channels
            </button>
          )}
          <button
            onClick={() => setChartMode('live')}
            className={`flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition ${
              chartMode === 'live'
                ? 'bg-gradient-to-r from-cyan-500 to-sky-500 text-slate-950 shadow-[0_0_12px_rgba(6,182,212,0.5)] font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Live Data</span>
          </button>

          <button
            onClick={() => setChartMode('predicted')}
            className={`flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-medium transition ${
              chartMode === 'predicted'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Predicted Trend</span>
          </button>
        </div>
      </div>

      {/* 2. Chart Grid: Left Recharts Multi-line + Right Interactive Sensor Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
        <div className="lg:col-span-8 h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" opacity={0.6} />
              <XAxis dataKey="time" stroke="#64748b" fontSize={10} tickLine={false} unit="s" />
              <YAxis
                stroke="#64748b"
                fontSize={10}
                domain={activeMeta ? activeMeta.domain : [0, 100]}
                unit={activeMeta ? ` ${activeMeta.unit}` : '%'}
                tickLine={false}
              />
              <Tooltip content={renderTooltip} />

              {focusChannel === 'all' ? (
                <>
                  <Line type="monotone" dataKey="temperaturePct" stroke="#f97316" strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="pressurePct" stroke="#38bdf8" strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="vibrationPct" stroke="#c084fc" strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="rpmPct" stroke="#10b981" strokeWidth={1.75} strokeDasharray={chartMode === 'predicted' ? '4 3' : undefined} dot={false} isAnimationActive={false} />
                </>
              ) : (
                <>
                  <Line
                    type="monotone"
                    dataKey={focusChannel}
                    stroke={activeMeta?.color}
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                  {chartMode === 'predicted' && (
                    <Line
                      type="monotone"
                      dataKey={`${focusChannel}Ref`}
                      stroke="#94a3b8"
                      strokeWidth={1.75}
                      strokeDasharray="5 4"
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                </>
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Right (4 Cols): Interactive Sensor Cards */}
        <div className="lg:col-span-4 space-y-1.5 text-xs font-mono">
          {sensorCards.map((card) => {
            const isSelected = focusChannel === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setFocusChannel(isSelected ? 'all' : card.id)}
                className={`w-full flex items-center justify-between p-1.5 rounded-lg border transition text-left ${
                  isSelected
                    ? 'bg-cyan-950/50 border-cyan-500/70 shadow-[0_0_10px_rgba(6,182,212,0.2)]'
                    : card.isWarn
                    ? 'bg-rose-950/30 border-rose-500/50 hover:border-rose-400'
                    : 'bg-[#080e1c] border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center space-x-2">
                  <span className={`w-1.5 h-5 rounded-full ${card.barClass}`} />
                  {card.icon}
                  <span className="text-slate-300 font-sans text-[11px]">{card.label}</span>
                </div>
                <span className={`font-bold tabular-nums ${card.isWarn ? 'text-rose-300' : 'text-white'}`}>
                  {card.value}
                  {card.unit ? ` ${card.unit}` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
