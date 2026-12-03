import type { KevTraceEvent, MutexProtocol } from '@shared/fusionEngine';

interface KevTraceGanttProps {
  events: KevTraceEvent[];
  cycleExecUs: number;
  priorityInversionUs: number;
  mutexProtocol: MutexProtocol;
  deadlineMet: boolean;
}

const THREAD_LANES = [
  { name: 'aeb_actuator', priority: 32, role: 'AEB hydraulic bridge' },
  { name: 'fusion_voter', priority: 30, role: '2-of-3 ASIL-D voter' },
  { name: 'sensor_ingest', priority: 24, role: 'devc-can / io-sock ring' },
] as const;

const TONE_COLOR: Record<KevTraceEvent['tone'], string> = {
  accent: '#38BDF8',
  safe: '#10B981',
  warn: '#F59E0B',
  crit: '#EF4444',
};

export function KevTraceGantt({
  events,
  cycleExecUs,
  priorityInversionUs,
  mutexProtocol,
  deadlineMet,
}: KevTraceGanttProps) {
  const scaleWindowUs = 4_000;

  return (
    <div className="bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-medium text-[#E6EDF7]">
            QNX .kev priority-inheritance kernel trace (100 Hz cycle)
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Microsecond execution window against 10,000 us CLOCK_MONOTONIC deadline
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
          <span className="px-2.5 py-1 rounded-md bg-[#192131] border border-[rgba(230,237,247,0.08)] text-[#94A3B8]">
            {mutexProtocol}
          </span>
          <span
            className={`px-2.5 py-1 rounded-md border ${
              priorityInversionUs === 0
                ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                : 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[#F59E0B]'
            }`}
          >
            Inversion {priorityInversionUs} us
          </span>
          <span
            className={`px-2.5 py-1 rounded-md border ${
              deadlineMet
                ? 'bg-[#38BDF8]/10 border-[#38BDF8]/30 text-[#38BDF8]'
                : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#EF4444]'
            }`}
          >
            Exec {cycleExecUs} / 10000 us
          </span>
        </div>
      </div>

      <div className="space-y-3 bg-[#0B0F17] border border-[rgba(230,237,247,0.08)] rounded-lg p-3 sm:p-4">
        {/* Time ruler */}
        <div className="flex items-center text-[11px] font-mono text-[#64748B] tabular-nums pl-0 sm:pl-44">
          <div className="flex-1 flex justify-between border-b border-[rgba(230,237,247,0.08)] pb-1.5">
            <span>0 us</span>
            <span>1,000 us</span>
            <span>2,000 us</span>
            <span>3,000 us</span>
            <span>4,000 us</span>
          </div>
        </div>

        {/* Thread lanes */}
        {THREAD_LANES.map((lane) => {
          const laneEvents = events.filter((e) => e.threadName === lane.name);
          return (
            <div
              key={lane.name}
              className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4"
            >
              <div className="sm:w-40 shrink-0">
                <div className="flex items-center justify-between sm:justify-start gap-2">
                  <span className="font-mono text-xs text-[#E6EDF7]">
                    PRI {lane.priority}
                  </span>
                  <span className="text-xs text-[#94A3B8] truncate">{lane.name}</span>
                </div>
                <div className="text-[11px] text-[#64748B] truncate">{lane.role}</div>
              </div>

              <div className="flex-1 h-8 bg-[#121826] border border-[rgba(230,237,247,0.06)] rounded-md relative overflow-hidden">
                {laneEvents.map((ev) => {
                  const leftPct = Math.min(96, (ev.startUs / scaleWindowUs) * 100);
                  const widthPct = Math.max(
                    2.5,
                    Math.min(100 - leftPct, (ev.durationUs / scaleWindowUs) * 100),
                  );
                  const color = TONE_COLOR[ev.tone];

                  return (
                    <div
                      key={ev.id}
                      title={`${ev.eventType} (${ev.startUs}..${ev.startUs + ev.durationUs} us): ${ev.detail}`}
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        backgroundColor: color,
                      }}
                      className="absolute top-1.5 bottom-1.5 rounded-sm opacity-90 flex items-center px-1.5 overflow-hidden"
                    >
                      <span className="text-[10px] font-mono font-medium text-[#0B0F17] truncate">
                        {ev.eventType === 'PRIO_BOOST'
                          ? 'PRIO 24->32'
                          : ev.eventType === 'MUTEX_LOCK'
                            ? 'CEIL 32'
                            : ev.eventType}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Event log strip */}
      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
        {events.map((ev) => (
          <div
            key={ev.id}
            className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0B0F17] border border-[rgba(230,237,247,0.06)] text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: TONE_COLOR[ev.tone] }}
              />
              <span className="font-mono text-[#E6EDF7] shrink-0">{ev.eventType}</span>
              <span className="text-[#94A3B8] truncate">{ev.detail}</span>
            </div>
            <span className="font-mono text-[#64748B] tabular-nums shrink-0">
              +{ev.durationUs} us
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
