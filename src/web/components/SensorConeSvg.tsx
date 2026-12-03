import type { ChannelDiagnostic, VoterState } from '@shared/fusionEngine';

interface SensorConeSvgProps {
  diagnostics: ChannelDiagnostic[];
  voterState: VoterState;
  fusedTtcSeconds: number;
  brakeRequestMps2: number;
  egoSpeedKmh: number;
  selectedChannel: string | null;
  onSelectChannel: (channel: 'RADAR' | 'LIDAR' | 'VISION') => void;
}

const CHANNEL_STYLE: Record<
  'RADAR' | 'LIDAR' | 'VISION',
  { label: string; color: string; halfAngleDeg: number; maxRangeM: number }
> = {
  RADAR: {
    label: '77 GHz Radar',
    color: '#38BDF8',
    halfAngleDeg: 18,
    maxRangeM: 90,
  },
  LIDAR: {
    label: '128-beam LiDAR',
    color: '#10B981',
    halfAngleDeg: 32,
    maxRangeM: 70,
  },
  VISION: {
    label: 'Mono Vision',
    color: '#94A3B8',
    halfAngleDeg: 24,
    maxRangeM: 58,
  },
};

function polarArcPath(
  cx: number,
  cy: number,
  radius: number,
  halfAngleDeg: number,
): string {
  const startRad = ((-90 - halfAngleDeg) * Math.PI) / 180;
  const endRad = ((-90 + halfAngleDeg) * Math.PI) / 180;
  const x1 = cx + radius * Math.cos(startRad);
  const y1 = cy + radius * Math.sin(startRad);
  const x2 = cx + radius * Math.cos(endRad);
  const y2 = cy + radius * Math.sin(endRad);
  return `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${radius} ${radius} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
}

export function SensorConeSvg({
  diagnostics,
  voterState,
  fusedTtcSeconds,
  brakeRequestMps2,
  egoSpeedKmh,
  selectedChannel,
  onSelectChannel,
}: SensorConeSvgProps) {
  const cx = 250;
  const cy = 278;
  const maxPx = 236;
  const maxMeters = 90;
  const toPx = (meters: number) => Math.min(maxPx, Math.max(18, (meters / maxMeters) * maxPx));

  const acceptedDiags = diagnostics.filter((d) => d.accepted);
  const targetRangeM =
    acceptedDiags.length > 0
      ? acceptedDiags.reduce((acc, d) => acc + d.rangeMeters, 0) / acceptedDiags.length
      : diagnostics[0]?.rangeMeters ?? 40;
  const targetAzimuthDeg =
    acceptedDiags.length > 0
      ? acceptedDiags.reduce((acc, d) => acc + d.azimuthDeg, 0) / acceptedDiags.length
      : 0;

  const targetRadiusPx = toPx(targetRangeM);
  const targetAngleRad = ((-90 + targetAzimuthDeg * 2.2) * Math.PI) / 180;
  const targetX = cx + targetRadiusPx * Math.cos(targetAngleRad);
  const targetY = cy + targetRadiusPx * Math.sin(targetAngleRad);

  const isCritical = voterState === 'AEB_ACTUATED' || voterState === 'SAFE_STOP_FAULT';
  const targetStroke = isCritical ? '#EF4444' : '#38BDF8';

  return (
    <div className="bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-medium text-[#E6EDF7]">
            Top-down sensor fusion &amp; TTC schematic
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Click any cone or channel pill to inspect E2E Profile 5 CRC-16 and staleness
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
          <span className="px-2.5 py-1 rounded-md bg-[#192131] border border-[rgba(230,237,247,0.08)] text-[#94A3B8]">
            Ego {egoSpeedKmh} km/h
          </span>
          <span
            className={`px-2.5 py-1 rounded-md border ${
              isCritical
                ? 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#EF4444]'
                : 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
            }`}
          >
            TTC {fusedTtcSeconds < 90 ? `${fusedTtcSeconds.toFixed(2)} s` : 'No track'}
          </span>
        </div>
      </div>

      <div className="bg-[#0B0F17] border border-[rgba(230,237,247,0.08)] rounded-lg overflow-hidden">
        <svg
          viewBox="0 0 500 315"
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Top-down radar, LiDAR, and vision sensor cone fusion diagram"
        >
          {/* Range arcs */}
          {[25, 50, 75].map((m) => {
            const r = toPx(m);
            return (
              <g key={m}>
                <path
                  d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
                  fill="none"
                  stroke="rgba(230,237,247,0.07)"
                  strokeDasharray="3 4"
                  strokeWidth="1"
                />
                <text
                  x={cx + r - 18}
                  y={cy - 5}
                  fill="#64748B"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {m}m
                </text>
              </g>
            );
          })}

          {/* Center lane axis */}
          <line
            x1={cx}
            y1={22}
            x2={cx}
            y2={cy}
            stroke="rgba(230,237,247,0.1)"
            strokeDasharray="4 4"
            strokeWidth="1"
          />

          {/* Sensor Cones (LIDAR -> VISION -> RADAR) */}
          {(['LIDAR', 'VISION', 'RADAR'] as const).map((channel) => {
            const diag = diagnostics.find((d) => d.channel === channel);
            const meta = CHANNEL_STYLE[channel];
            const accepted = diag?.accepted ?? false;
            const isSelected = selectedChannel === channel;
            const radiusPx = toPx(meta.maxRangeM);
            const strokeColor = accepted ? meta.color : '#EF4444';
            const fillOpacity = accepted ? (isSelected ? 0.16 : 0.08) : 0.04;

            return (
              <g
                key={channel}
                onClick={() => onSelectChannel(channel)}
                className="cursor-pointer"
              >
                <path
                  d={polarArcPath(cx, cy, radiusPx, meta.halfAngleDeg)}
                  fill={strokeColor}
                  fillOpacity={fillOpacity}
                  stroke={strokeColor}
                  strokeOpacity={accepted ? (isSelected ? 0.95 : 0.5) : 0.45}
                  strokeDasharray={accepted ? undefined : '5 4'}
                  strokeWidth={isSelected ? 1.8 : 1.1}
                />
              </g>
            );
          })}

          {/* AEB Braking Envelope */}
          {brakeRequestMps2 > 0 && (
            <path
              d={polarArcPath(cx, cy, toPx(32), 11)}
              fill={isCritical ? '#EF4444' : '#F59E0B'}
              fillOpacity={0.14}
              stroke={isCritical ? '#EF4444' : '#F59E0B'}
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
          )}

          {/* Individual sensor detections */}
          {diagnostics.map((d) => {
            const rPx = toPx(d.rangeMeters);
            const rad = ((-90 + d.azimuthDeg * 2.2) * Math.PI) / 180;
            const dx = cx + rPx * Math.cos(rad);
            const dy = cy + rPx * Math.sin(rad);
            const color = d.accepted ? CHANNEL_STYLE[d.channel].color : '#EF4444';
            return (
              <g
                key={d.channel}
                onClick={() => onSelectChannel(d.channel)}
                className="cursor-pointer"
              >
                <circle
                  cx={dx}
                  cy={dy}
                  r={d.accepted ? 4 : 5}
                  fill={d.accepted ? color : 'none'}
                  stroke={color}
                  strokeWidth="1.5"
                />
                {!d.accepted && (
                  <line
                    x1={dx - 4}
                    y1={dy - 4}
                    x2={dx + 4}
                    y2={dy + 4}
                    stroke="#EF4444"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            );
          })}

          {/* Fused Track Target Box */}
          <g>
            <rect
              x={targetX - 13}
              y={targetY - 9}
              width={26}
              height={18}
              rx={3}
              fill="#121826"
              stroke={targetStroke}
              strokeWidth="1.8"
            />
            <text
              x={targetX + 19}
              y={targetY + 3}
              fill="#E6EDF7"
              fontSize="10"
              fontFamily="IBM Plex Mono, monospace"
            >
              {targetRangeM.toFixed(1)}m · {brakeRequestMps2.toFixed(1)} m/s²
            </text>
          </g>

          {/* Ego Vehicle */}
          <g>
            <rect
              x={cx - 12}
              y={cy - 10}
              width={24}
              height={32}
              rx={4}
              fill="#192131"
              stroke="#E6EDF7"
              strokeOpacity="0.65"
              strokeWidth="1.5"
            />
            <line
              x1={cx - 7}
              y1={cy - 4}
              x2={cx + 7}
              y2={cy - 4}
              stroke="#38BDF8"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <text
              x={cx}
              y={cy + 32}
              textAnchor="middle"
              fill="#94A3B8"
              fontSize="10"
              fontFamily="IBM Plex Mono, monospace"
            >
              EGO · QNX 8.0
            </text>
          </g>
        </svg>
      </div>

      {/* Sensor legend / selector pills */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3">
        {diagnostics.map((d) => {
          const meta = CHANNEL_STYLE[d.channel];
          const isSelected = selectedChannel === d.channel;
          return (
            <button
              key={d.channel}
              type="button"
              onClick={() => onSelectChannel(d.channel)}
              className={`text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#192131] border-[#38BDF8]/50'
                  : 'bg-[#0B0F17] border-[rgba(230,237,247,0.08)] hover:bg-[#192131]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-medium text-[#E6EDF7]">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: d.accepted ? meta.color : '#EF4444' }}
                  />
                  {meta.label}
                </span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    d.accepted ? 'text-[#10B981]' : 'text-[#EF4444]'
                  }`}
                >
                  {d.accepted ? 'PASS' : 'QUAR'}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-[#94A3B8] tabular-nums">
                <span>{d.rangeMeters.toFixed(1)}m</span>
                <span>{d.ttcSeconds !== null ? `TTC ${d.ttcSeconds.toFixed(2)}s` : 'Rejected'}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
