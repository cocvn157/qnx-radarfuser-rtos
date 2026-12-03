import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  Cpu,
  Download,
  FileCode2,
  Radar,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type { SensorChannelId, VoterState } from '@shared/fusionEngine';
import {
  DEFAULT_FAULT_CONFIG,
  FUSION_SCENARIOS,
  exportKevTraceJson,
  exportSafetyAuditMarkdown,
  getScenarioById,
  runScenarioWithFaults,
  type FaultInjectionConfig,
  type ScenarioId,
} from '@shared/scenarios';
import { SensorConeSvg } from './components/SensorConeSvg';
import { KevTraceGantt } from './components/KevTraceGantt';
import { CodelabView } from './components/CodelabView';
import { TargetSourceView } from './components/TargetSourceView';

type AppTab = 'workbench' | 'codelab' | 'target';

const VOTER_META: Record<
  VoterState,
  { label: string; color: string; desc: string }
> = {
  NOMINAL_3OF3: {
    label: 'Nominal 3-of-3',
    color: '#10B981',
    desc: 'Radar, LiDAR, and Vision agree within 0.35 s TTC plausibility window',
  },
  FAIL_OP_RADAR_LIDAR: {
    label: 'Fail-Op Radar + LiDAR',
    color: '#F59E0B',
    desc: 'Vision occluded; 77 GHz Radar + 128-beam LiDAR sustain ASIL-D track',
  },
  DEGRADED_2OF3: {
    label: 'Degraded 2-of-3',
    color: '#F59E0B',
    desc: 'One channel quarantined; remaining pair meets 0.35 s TTC consensus',
  },
  AEB_ACTUATED: {
    label: 'AEB Actuated',
    color: '#EF4444',
    desc: 'Fused TTC <= 1.40 s; PRI 32 actuator requests 9.5 m/s^2 emergency braking',
  },
  SAFE_STOP_FAULT: {
    label: 'Safe-Stop Fault',
    color: '#EF4444',
    desc: 'Insufficient consensus or divergent channels; fail-safe deceleration active',
  },
};

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getInitialTab(): AppTab {
  if (typeof window === 'undefined') return 'workbench';
  if (window.location.hash === '#codelab') return 'codelab';
  if (window.location.hash === '#target') return 'target';
  return 'workbench';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(getInitialTab);
  const [scenarioId, setScenarioId] = useState<ScenarioId>('highway-cut-in-110');
  const [faults, setFaults] = useState<FaultInjectionConfig>(DEFAULT_FAULT_CONFIG);
  const [selectedChannel, setSelectedChannel] = useState<SensorChannelId>('RADAR');

  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(getInitialTab());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateTab = (tab: AppTab) => {
    setActiveTab(tab);
    const nextHash =
      tab === 'codelab' ? '#codelab' : tab === 'target' ? '#target' : '#';
    window.history.replaceState(null, '', nextHash);
  };

  const scenario = useMemo(() => getScenarioById(scenarioId), [scenarioId]);
  const result = useMemo(
    () => runScenarioWithFaults(scenario, faults),
    [scenario, faults],
  );
  const voterMeta = VOTER_META[result.voterState];

  const selectedDiag = useMemo(
    () =>
      result.diagnostics.find((d) => d.channel === selectedChannel) ??
      result.diagnostics[0],
    [result.diagnostics, selectedChannel],
  );

  const toggleFault = (key: keyof FaultInjectionConfig) => {
    setFaults((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="min-h-screen bg-[#0B0F17] text-[#E6EDF7] flex flex-col">
      {/* Top quiet engineering header */}
      <header className="border-b border-[rgba(230,237,247,0.08)] bg-[#121826]/90">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-7 h-7 rounded-md bg-[#192131] border border-[rgba(230,237,247,0.12)] flex items-center justify-center shrink-0">
              <Radar className="w-4 h-4 text-[#38BDF8]" strokeWidth={1.5} />
            </div>
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-semibold text-sm sm:text-base text-[#E6EDF7] tracking-tight truncate">
                QnxRadarFuser
              </span>
              <span className="hidden md:inline text-xs font-mono text-[#64748B] truncate">
                QNX 8.0 · 100 Hz Sensor Fusion &amp; ASIL-D Voter
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 shrink-0" aria-label="Primary views">
            <button
              type="button"
              onClick={() => navigateTab('workbench')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'workbench'
                  ? 'bg-[#212B3D] text-[#E6EDF7] border border-[rgba(230,237,247,0.14)]'
                  : 'text-[#94A3B8] hover:text-[#E6EDF7]'
              }`}
            >
              <Activity className="w-4 h-4" strokeWidth={1.5} />
              <span>Workbench</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTab('codelab')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'codelab'
                  ? 'bg-[#212B3D] text-[#E6EDF7] border border-[rgba(230,237,247,0.14)]'
                  : 'text-[#94A3B8] hover:text-[#E6EDF7]'
              }`}
            >
              <BookOpen className="w-4 h-4" strokeWidth={1.5} />
              <span>Codelab</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTab('target')}
              className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'target'
                  ? 'bg-[#212B3D] text-[#E6EDF7] border border-[rgba(230,237,247,0.14)]'
                  : 'text-[#94A3B8] hover:text-[#E6EDF7]'
              }`}
            >
              <FileCode2 className="w-4 h-4" strokeWidth={1.5} />
              <span>C11 Target</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {activeTab === 'codelab' ? (
          <CodelabView onBackToWorkbench={() => navigateTab('workbench')} />
        ) : activeTab === 'target' ? (
          <TargetSourceView onOpenCodelab={() => navigateTab('codelab')} />
        ) : (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
            {/* Top summary strip: 4 clean stat cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-4">
                <div className="text-xs text-[#94A3B8]">2-of-3 voter state</div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: voterMeta.color }}
                  />
                  <span className="text-base font-semibold text-[#E6EDF7]">
                    {voterMeta.label}
                  </span>
                </div>
                <div className="mt-1 text-xs font-mono text-[#64748B] tabular-nums">
                  Mask 0b{result.consensusMask.toString(2).padStart(3, '0')} · {result.acceptedChannels.length}/3 active
                </div>
              </div>

              <div className="bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-4">
                <div className="text-xs text-[#94A3B8]">Fused Time-To-Collision</div>
                <div className="mt-1.5 text-xl font-semibold font-mono text-[#E6EDF7] tabular-nums">
                  {result.fusedTtcSeconds < 90
                    ? `${result.fusedTtcSeconds.toFixed(2)} s`
                    : 'No track'}
                </div>
                <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                  AEB clamp threshold 1.40 s
                </div>
              </div>

              <div className="bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-4">
                <div className="text-xs text-[#94A3B8]">AEB brake demand</div>
                <div className="mt-1.5 text-xl font-semibold font-mono text-[#E6EDF7] tabular-nums">
                  {result.brakeRequestMps2.toFixed(1)} m/s²
                </div>
                <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                  PRI 32 actuator · MsgSend bridge
                </div>
              </div>

              <div className="bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-4">
                <div className="text-xs text-[#94A3B8]">100 Hz cycle headroom</div>
                <div className="mt-1.5 text-xl font-semibold font-mono text-[#E6EDF7] tabular-nums">
                  {result.headroomPct.toFixed(1)}%
                </div>
                <div className="mt-1 text-xs font-mono text-[#64748B] tabular-nums">
                  {result.cycleExecUs} us / 10000 us budget
                </div>
              </div>
            </section>

            {/* Scenario selector + fault injection + visual cone */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-5">
                <SensorConeSvg
                  diagnostics={result.diagnostics}
                  voterState={result.voterState}
                  fusedTtcSeconds={result.fusedTtcSeconds}
                  brakeRequestMps2={result.brakeRequestMps2}
                  egoSpeedKmh={scenario.egoSpeedKmh}
                  selectedChannel={selectedChannel}
                  onSelectChannel={setSelectedChannel}
                />
              </div>

              <div className="lg:col-span-5 space-y-4">
                {/* Scenario switcher */}
                <div className="bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-medium text-[#E6EDF7]">
                      Proving ground scenario
                    </h2>
                    <span className="text-xs font-mono text-[#64748B] tabular-nums">
                      Cycle #{result.cycleSeq}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {FUSION_SCENARIOS.map((sc) => {
                      const active = sc.id === scenario.id;
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => setScenarioId(sc.id)}
                          className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#192131] border-[#38BDF8]/50'
                              : 'bg-[#0B0F17] border-[rgba(230,237,247,0.08)] hover:bg-[#192131]/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-[#E6EDF7]">
                              {sc.title}
                            </span>
                            <span className="text-xs font-mono text-[#38BDF8] tabular-nums">
                              {sc.egoSpeedKmh} km/h
                            </span>
                          </div>
                          <div className="text-xs text-[#64748B] mt-0.5">
                            {sc.environment}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-xs text-[#94A3B8] leading-relaxed pt-1">
                    {scenario.summary}
                  </p>
                </div>

                {/* Fault Injection & Priority Ceiling controls */}
                <div className="bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal
                        className="w-4 h-4 text-[#38BDF8]"
                        strokeWidth={1.5}
                      />
                      <h2 className="text-sm font-medium text-[#E6EDF7]">
                        Fault injection &amp; mutex protocol
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFaults(DEFAULT_FAULT_CONFIG)}
                      className="flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#E6EDF7] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Reset</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => toggleFault('injectRadarStaleness')}
                      className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                        faults.injectRadarStaleness
                          ? 'bg-[#EF4444]/12 border-[#EF4444]/50 text-[#E6EDF7]'
                          : 'bg-[#0B0F17] border-[rgba(230,237,247,0.08)] text-[#94A3B8] hover:text-[#E6EDF7]'
                      }`}
                    >
                      <div className="font-medium text-[#E6EDF7]">
                        Inject Radar Staleness
                      </div>
                      <div className="font-mono text-[11px] text-[#64748B] mt-0.5">
                        Age +41,500 us (&gt; 25 ms)
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleFault('injectCrcMismatch')}
                      className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                        faults.injectCrcMismatch
                          ? 'bg-[#EF4444]/12 border-[#EF4444]/50 text-[#E6EDF7]'
                          : 'bg-[#0B0F17] border-[rgba(230,237,247,0.08)] text-[#94A3B8] hover:text-[#E6EDF7]'
                      }`}
                    >
                      <div className="font-medium text-[#E6EDF7]">
                        Inject CRC Mismatch
                      </div>
                      <div className="font-mono text-[11px] text-[#64748B] mt-0.5">
                        Corrupt E2E Profile 5
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleFault('injectLidarDrop')}
                      className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                        faults.injectLidarDrop
                          ? 'bg-[#F59E0B]/12 border-[#F59E0B]/50 text-[#E6EDF7]'
                          : 'bg-[#0B0F17] border-[rgba(230,237,247,0.08)] text-[#94A3B8] hover:text-[#E6EDF7]'
                      }`}
                    >
                      <div className="font-medium text-[#E6EDF7]">
                        Simulate LiDAR Drop
                      </div>
                      <div className="font-mono text-[11px] text-[#64748B] mt-0.5">
                        Freeze alive counter
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleFault('enablePriorityCeiling')}
                      className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                        faults.enablePriorityCeiling
                          ? 'bg-[#10B981]/12 border-[#10B981]/50 text-[#E6EDF7]'
                          : 'bg-[#0B0F17] border-[rgba(230,237,247,0.08)] text-[#94A3B8] hover:text-[#E6EDF7]'
                      }`}
                    >
                      <div className="font-medium text-[#E6EDF7]">
                        Enable Priority Ceiling
                      </div>
                      <div className="font-mono text-[11px] text-[#64748B] mt-0.5">
                        PTHREAD_PRIO_PROTECT 32
                      </div>
                    </button>
                  </div>

                  {/* Selected channel E2E inspector */}
                  {selectedDiag && (
                    <div className="bg-[#0B0F17] border border-[rgba(230,237,247,0.08)] rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#E6EDF7] flex items-center gap-1.5">
                          {selectedDiag.accepted ? (
                            <ShieldCheck
                              className="w-4 h-4 text-[#10B981]"
                              strokeWidth={1.5}
                            />
                          ) : (
                            <ShieldAlert
                              className="w-4 h-4 text-[#EF4444]"
                              strokeWidth={1.5}
                            />
                          )}
                          <span>{selectedDiag.channel} E2E inspection</span>
                        </span>
                        <span className="font-mono text-[#64748B]">
                          DataID {selectedDiag.dataIdHex}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
                        <div className="text-[#94A3B8]">
                          Rx CRC: <span className="text-[#E6EDF7]">{selectedDiag.crc16Hex}</span>
                        </div>
                        <div className="text-[#94A3B8]">
                          Calc CRC: <span className="text-[#E6EDF7]">{selectedDiag.computedCrcHex}</span>
                        </div>
                        <div className="text-[#94A3B8]">
                          Frame age: <span className="text-[#E6EDF7]">{selectedDiag.ageUs} us</span>
                        </div>
                        <div className="text-[#94A3B8]">
                          Confidence: <span className="text-[#E6EDF7]">{(selectedDiag.confidence * 100).toFixed(0)}%</span>
                        </div>
                      </div>

                      {selectedDiag.rejectionReason && (
                        <div className="text-xs text-[#EF4444] pt-1 border-t border-[rgba(230,237,247,0.06)]">
                          Quarantined: {selectedDiag.rejectionReason}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Exports + Codelab shortcut */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        downloadFile(
                          `${scenario.id}-kev-trace.json`,
                          exportKevTraceJson(scenario, result),
                          'application/json',
                        )
                      }
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#212B3D] hover:bg-[#2A364B] text-[#E6EDF7] border border-[rgba(230,237,247,0.1)] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Export .kev JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadFile(
                          `${scenario.id}-asil-d-audit.md`,
                          exportSafetyAuditMarkdown(scenario, result),
                          'text/markdown',
                        )
                      }
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#212B3D] hover:bg-[#2A364B] text-[#E6EDF7] border border-[rgba(230,237,247,0.1)] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Export ASIL-D Audit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTab('codelab')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#E6EDF7] hover:bg-[#CBD5E1] text-[#0B0F17] cursor-pointer ml-auto"
                    >
                      <Cpu className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Open #codelab</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Priority-Inheritance .kev Gantt Trace */}
            <KevTraceGantt
              events={result.kevEvents}
              cycleExecUs={result.cycleExecUs}
              priorityInversionUs={result.priorityInversionUs}
              mutexProtocol={result.mutexProtocol}
              deadlineMet={result.deadlineMet}
            />
          </div>
        )}
      </main>
    </div>
  );
}
