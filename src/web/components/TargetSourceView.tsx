import { FileCode2, ShieldCheck } from 'lucide-react';

const QNX_FILES = [
  {
    name: 'qnx-target/radarfuser_qnx.c',
    role: 'QNX Neutrino 8.0 C11 100 Hz fusion voter, /dev/shmem ring, E2E Profile 5 CRC-16, and PTHREAD_PRIO_INHERIT / PROTECT',
    highlights: [
      'shm_open("/qnx_radarfuser_ring") + mmap64() lockless double-buffered slot swap via atomic_load_explicit(..., memory_order_acquire)',
      'ChannelCreate(_NTO_CHF_FIXED_PRIORITY) + SIGEV_PULSE_INIT + timer_create(CLOCK_MONOTONIC) + MsgReceivePulse()',
      'AUTOSAR E2E Profile 5 CRC-16-CCITT (0x1021, init 0xFFFF) + 25 ms staleness + alive-counter window check',
      '2-of-3 Radar/LiDAR/Vision TTC plausibility voter with fail-operational fallback and AEB 9.5 m/s^2 clamp',
    ],
  },
  {
    name: 'qnx-target/Makefile',
    role: 'QNX SDP 8.0 cross-compilation target for aarch64le & x86_64 with usemsg embedding',
    highlights: [
      'qcc -Vgcc_ntoaarch64le -O2 -Wall -Wextra -std=c11',
      'Embeds radarfuser.use into ELF via usemsg',
      'Clean targets: make aarch64 | make x86_64 | make clean',
    ],
  },
  {
    name: 'qnx-target/radarfuser.use',
    role: 'On-target QNX `use` utility manual documenting CLI flags, /dev/shmem layout, and PRI 24/30/32 scheduling',
    highlights: [
      '--prio-ceiling selects PTHREAD_PRIO_PROTECT (PRI 32 ceiling)',
      'Documents /dev/shmem/qnx_radarfuser_ring and thread priority assignments',
    ],
  },
];

export function TargetSourceView({ onOpenCodelab }: { onOpenCodelab: () => void }) {
  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[rgba(230,237,247,0.08)]">
        <div>
          <h1 className="text-xl font-semibold text-[#E6EDF7] tracking-tight">
            QNX SDP 8.0 C11 Target Bundle (qnx-target/)
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Native C11 Neutrino 8.0 implementation paired with the host TypeScript deterministic verifier.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCodelab}
          className="text-sm font-medium bg-[#212B3D] hover:bg-[#2A364B] text-[#E6EDF7] border border-[rgba(230,237,247,0.1)] px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0"
        >
          Open QNX #codelab
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {QNX_FILES.map((file) => (
          <div
            key={file.name}
            className="bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-mono text-[#38BDF8]">
              <FileCode2 className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span>{file.name}</span>
            </div>
            <p className="text-sm text-[#E6EDF7] leading-relaxed">{file.role}</p>
            <ul className="space-y-2 pt-2 border-t border-[rgba(230,237,247,0.06)]">
              {file.highlights.map((item, idx) => (
                <li key={idx} className="text-xs text-[#94A3B8] flex items-start gap-2">
                  <ShieldCheck
                    className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5"
                    strokeWidth={1.5}
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="bg-[#121826] border border-[rgba(230,237,247,0.08)] rounded-xl p-5">
        <div className="text-xs font-mono text-[#94A3B8] mb-2">
          Build &amp; run on QNX Neutrino 8.0 target
        </div>
        <pre className="bg-[#0B0F17] border border-[rgba(230,237,247,0.08)] rounded-lg p-4 text-xs font-mono text-[#E6EDF7] overflow-x-auto leading-relaxed">
          <code>{`source ~/qnx800/qnxsdp-env.sh
cd qnx-target
make aarch64
# Copy ./radarfuser_qnx to QNX target /tmp/ and execute with priority ceiling:
./radarfuser_qnx --prio-ceiling 500`}</code>
        </pre>
      </div>
    </div>
  );
}
