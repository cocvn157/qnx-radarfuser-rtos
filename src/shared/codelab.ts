export interface CodelabModule {
  id: string;
  stepNumber: number;
  title: string;
  durationMinutes: number;
  qnxApiFocus: string;
  summary: string;
  concepts: string[];
  cliCommand: string;
  codeSnippet: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export const CODELAB_MODULES: CodelabModule[] = [
  {
    id: 'qcc-cross-build',
    stepNumber: 1,
    title: 'Cross-Compiling radarfuser_qnx with qcc & usemsg',
    durationMinutes: 6,
    qnxApiFocus: 'qcc -Vgcc_ntoaarch64le · usemsg',
    summary:
      'Source QNX SDP 8.0 and build the C11 sensor-fusion daemon for ARM64 automotive ECUs (aarch64le) or QEMU x86_64 targets, embedding the .use documentation directly into the ELF binary.',
    concepts: [
      'qcc abstracts GCC/Clang toolchains across QNX SDP 8.0 targets via -Vgcc_ntoaarch64le and -Vgcc_ntox86_64.',
      'usemsg embeds radarfuser.use inside the ELF section so engineers can inspect scheduling priorities on-target via `use radarfuser_qnx`.',
      'Linking -lm and -pthread with -std=c11 guarantees deterministic C11 atomics without dynamic C++ runtime overhead.',
    ],
    cliCommand:
      'source ~/qnx800/qnxsdp-env.sh && cd qnx-target && make aarch64 && use ./radarfuser_qnx',
    codeSnippet: `CC      ?= qcc
VARIANT ?= gcc_ntoaarch64le
CFLAGS  := -V$(VARIANT) -O2 -Wall -Wextra -std=c11
LDFLAGS := -V$(VARIANT) -lm -pthread

radarfuser_qnx: radarfuser_qnx.c radarfuser.use
\t$(CC) $(CFLAGS) radarfuser_qnx.c -o $@ $(LDFLAGS)
\t-usemsg $@ radarfuser.use`,
    question:
      'Why does the QnxRadarFuser Makefile invoke usemsg after linking radarfuser_qnx?',
    options: [
      'It enables dynamic shared-library loading at runtime',
      'It embeds the radarfuser.use help text into the ELF binary for on-target `use` inspection',
      'It strips symbol tables and disables POSIX shared memory',
    ],
    correctIndex: 1,
    explanation:
      'QNX `usemsg` attaches the `.use` usage specification into the ELF binary so field engineers on QNX targets can run `use radarfuser_qnx` without external documentation.',
  },
  {
    id: 'lockless-shmem-ring',
    stepNumber: 2,
    title: 'Lockless Double-Buffered /dev/shmem Sensor Ring',
    durationMinutes: 8,
    qnxApiFocus: 'shm_open · mmap64 · atomic_load_explicit',
    summary:
      'Eliminate producer blocking between PRI 24 sensor ingest threads and the PRI 30 fusion voter by double-buffering radar, LiDAR, and vision frames in /dev/shmem/qnx_radarfuser_ring.',
    concepts: [
      'QNX maps POSIX shared memory segments under /dev/shmem/, allowing zero-copy inspection from diagnostic tools.',
      'The producer writes into slots[active_index ^ 1] and publishes with memory_order_release so the voter never reads torn frames.',
      'On QNX Neutrino 8.0 (__QNXNTO__), mmap64 ensures 64-bit physical address compatibility on automotive SoCs.',
    ],
    cliCommand:
      'ls -lh /dev/shmem/qnx_radarfuser_ring && pidin -p radarfuser_qnx mem',
    codeSnippet: `typedef struct {
    atomic_uint_fast32_t active_index;
    atomic_uint_fast64_t publish_seq;
    fusion_slot_t        slots[2];
} qnx_sensor_ring_t;

uint32_t idx = atomic_load_explicit(&ring->active_index, memory_order_acquire) & 1U;
fusion_slot_t local_copy = ring->slots[idx];`,
    question:
      'What happens if the PRI 30 fusion voter reads ring->slots[idx] using memory_order_acquire?',
    options: [
      'It sees all sensor writes published before the producer flipped active_index without taking a mutex',
      'It blocks the PRI 24 producer until the next 10ms timer tick',
      'It forces a kernel page fault on every 100Hz cycle',
    ],
    correctIndex: 0,
    explanation:
      'Release-acquire pairing guarantees the PRI 30 consumer observes the complete fusion_slot_t written by the producer in the inactive slot with zero lock contention.',
  },
  {
    id: 'clock-monotonic-pulse',
    stepNumber: 3,
    title: '100 Hz Deterministic Cycle via CLOCK_MONOTONIC & SIGEV_PULSE',
    durationMinutes: 7,
    qnxApiFocus: 'ChannelCreate · SIGEV_PULSE_INIT · timer_create · MsgReceivePulse',
    summary:
      'Anchor the 10 ms (100 Hz) sensor-fusion deadline to CLOCK_MONOTONIC using QNX microkernel pulses instead of heavy POSIX signals.',
    concepts: [
      'ChannelCreate(_NTO_CHF_FIXED_PRIORITY) stops priority inheritance from altering channel queuing when non-critical loggers attach.',
      'SIGEV_PULSE_INIT delivers fixed-priority pulses directly into the voter thread MsgReceivePulse loop with sub-microsecond jitter.',
      'Comparing clock_gettime(CLOCK_MONOTONIC) across cycle boundaries detects any overrun past the 10,000 us hard deadline.',
    ],
    cliCommand: 'pidin -p radarfuser_qnx threads -F "%a %b %h %p %J"',
    codeSnippet: `int chid = ChannelCreate(_NTO_CHF_FIXED_PRIORITY);
int coid = ConnectAttach(0, 0, chid, _NTO_SIDE_CHANNEL, 0);

struct sigevent ev;
SIGEV_PULSE_INIT(&ev, coid, PRI_FUSION_VOTER, FUSION_PULSE_CODE, 0);
timer_create(CLOCK_MONOTONIC, &ev, &timer_id);

MsgReceivePulse(chid, &pulse, sizeof(pulse), NULL);`,
    question:
      'Why is SIGEV_PULSE preferred over SIGEV_SIGNAL for a 100 Hz QNX safety loop?',
    options: [
      'Pulses bypass the microkernel scheduler entirely',
      'Pulses queue deterministically with a priority and 64-bit payload without asynchronous signal-handler reentrancy hazards',
      'Signals are unsupported on aarch64le QNX kernels',
    ],
    correctIndex: 1,
    explanation:
      'QNX pulses arrive synchronously inside MsgReceivePulse at the configured priority, avoiding async signal-safety bugs and preserving deterministic execution.',
  },
  {
    id: 'msgsend-prio-ceiling',
    stepNumber: 4,
    title: 'Resource Manager MsgSend & Priority Ceiling Protection',
    durationMinutes: 8,
    qnxApiFocus: 'MsgSend · PTHREAD_PRIO_INHERIT · PTHREAD_PRIO_PROTECT',
    summary:
      'Prevent priority inversion across PRI 24 (Sensor), PRI 30 (Fusion), and PRI 32 (AEB Actuator) threads by comparing PTHREAD_PRIO_INHERIT against PTHREAD_PRIO_PROTECT priority ceiling.',
    concepts: [
      'When a PRI 24 thread holds the actuator command lock, a PRI 32 AEB bridge can wait unless priority inheritance or ceiling boosts the holder.',
      'PTHREAD_PRIO_PROTECT raises the thread priority immediately upon mutex lock to ceiling PRI 32, eliminating transitive blocking chains.',
      'QNX MsgSend() naturally propagates client priority to server worker threads across resource manager boundaries.',
    ],
    cliCommand: './radarfuser_qnx --prio-ceiling 500',
    codeSnippet: `pthread_mutexattr_t attr;
pthread_mutexattr_init(&attr);
pthread_mutexattr_setprotocol(&attr, PTHREAD_PRIO_PROTECT);
pthread_mutexattr_setprioceiling(&attr, PRI_AEB_ACTUATOR);
pthread_mutex_init(&g_actuator_lock, &attr);`,
    question:
      'What observable difference appears in the .kev trace when --prio-ceiling (PTHREAD_PRIO_PROTECT) is enabled?',
    options: [
      'The PRI 24 thread immediately locks at ceiling PRI 32, removing the PRIO_BOOST inversion wait window',
      'All threads drop to SCHED_OTHER priority 10',
      'The 10 ms timer interval doubles to 20 ms',
    ],
    correctIndex: 0,
    explanation:
      'Immediate Priority Ceiling Protocol (PTHREAD_PRIO_PROTECT) elevates the holder at lock acquisition time, preventing lower-priority preemption and eliminating inversion delay.',
  },
  {
    id: 'kev-e2e-debugging',
    stepNumber: 5,
    title: 'Debugging E2E Faults & 2-of-3 Fallback in .kev Traces',
    durationMinutes: 8,
    qnxApiFocus: 'tracelogger · traceprinter · e2e_crc16_ccitt',
    summary:
      'Capture microsecond-level kernel traces with QNX tracelogger, validate AUTOSAR E2E Profile 5 CRC-16 frames, and verify fail-operational 2-of-3 TTC voting during radar spoofing or rain occlusion.',
    concepts: [
      'tracelogger records thread state transitions (RUNNING, READY, MUTEX, REPLY) into a .kev buffer for post-mortem timing proof.',
      'A frame failing CRC-16, DataID, alive-counter (1..3 delta), or 25 ms staleness is quarantined before entering the TTC average.',
      'If Radar + LiDAR agree within 0.35 s TTC during Vision rain occlusion, the voter stays fail-operational instead of false-braking.',
    ],
    cliCommand:
      'tracelogger -w -n 10000 -f /tmp/radarfuser.kev && traceprinter -f /tmp/radarfuser.kev | head -n 40',
    codeSnippet: `if (s->crc16 != compute_sample_crc(s)) {
    return false; /* Quarantine corrupted E2E Profile 5 frame */
}
if ((now_ns - s->timestamp_ns) > MAX_SENSOR_STALENESS_NS) {
    return false; /* Reject stale sensor sample (> 25 ms) */
}`,
    question:
      'In the Pedestrian Occlusion Rain scenario where Vision confidence drops to 0.24, how does QnxRadarFuser preserve ASIL-D safety?',
    options: [
      'It averages Vision anyway and halts the fusion daemon',
      'It quarantines Vision and continues fail-operational 2-of-3 TTC plausibility voting with Radar + LiDAR',
      'It disables the E2E CRC-16 check until weather clears',
    ],
    correctIndex: 1,
    explanation:
      'The 2-of-3 voter rejects low-confidence/occluded Vision frames while Radar and LiDAR maintain cross-checked TTC plausibility within 0.35 s.',
  },
];

export function verifyCodelabAnswer(moduleId: string, optionIndex: number): boolean {
  const mod = CODELAB_MODULES.find((m) => m.id === moduleId);
  if (!mod) return false;
  return mod.correctIndex === optionIndex;
}
