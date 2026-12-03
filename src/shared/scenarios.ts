import {
  FUSION_CONSTANTS,
  buildSignedSample,
  evaluateFusionCycle,
  type FusionCycleResult,
  type SensorSample,
} from './fusionEngine';

export type ScenarioId =
  | 'highway-cut-in-110'
  | 'pedestrian-occlusion-rain'
  | 'radar-spoof-stale-fault';

export interface FaultInjectionConfig {
  injectRadarStaleness: boolean;
  injectCrcMismatch: boolean;
  injectLidarDrop: boolean;
  enablePriorityCeiling: boolean;
}

export interface FusionScenario {
  id: ScenarioId;
  title: string;
  egoSpeedKmh: number;
  environment: string;
  summary: string;
  nowUs: number;
  cycleSeq: number;
  baseSamples: [SensorSample, SensorSample, SensorSample];
}

const BASE_NOW_US = 1_420_000;

export const FUSION_SCENARIOS: FusionScenario[] = [
  {
    id: 'highway-cut-in-110',
    title: 'Highway Cut-In 110 km/h',
    egoSpeedKmh: 110,
    environment: 'Dry asphalt · Multi-lane expressway',
    summary:
      'Adjacent vehicle cuts into ego lane at 36.4 m with 30.5 m/s closing rate (TTC 1.19 s). All three sensors agree within 0.04 s and trigger deterministic AEB.',
    nowUs: BASE_NOW_US,
    cycleSeq: 412,
    baseSamples: [
      buildSignedSample({
        channel: 'RADAR',
        dataId: FUSION_CONSTANTS.DATA_IDS.RADAR,
        aliveCounter: 118,
        prevAliveCounter: 117,
        validFlag: true,
        timestampUs: BASE_NOW_US - 2_400,
        rangeMeters: 36.4,
        relVelocityMps: 30.5,
        azimuthDeg: -1.8,
        confidence: 0.97,
      }),
      buildSignedSample({
        channel: 'LIDAR',
        dataId: FUSION_CONSTANTS.DATA_IDS.LIDAR,
        aliveCounter: 42,
        prevAliveCounter: 41,
        validFlag: true,
        timestampUs: BASE_NOW_US - 3_100,
        rangeMeters: 36.2,
        relVelocityMps: 30.2,
        azimuthDeg: -1.6,
        confidence: 0.96,
      }),
      buildSignedSample({
        channel: 'VISION',
        dataId: FUSION_CONSTANTS.DATA_IDS.VISION,
        aliveCounter: 88,
        prevAliveCounter: 87,
        validFlag: true,
        timestampUs: BASE_NOW_US - 5_200,
        rangeMeters: 36.8,
        relVelocityMps: 29.8,
        azimuthDeg: -2.0,
        confidence: 0.91,
      }),
    ],
  },
  {
    id: 'pedestrian-occlusion-rain',
    title: 'Pedestrian Occlusion Rain',
    egoSpeedKmh: 48,
    environment: 'Heavy rain · Urban crosswalk',
    summary:
      'Torrential rain drops Mono Vision confidence to 0.24 while 77 GHz Radar and 128-beam LiDAR track a crossing pedestrian at 24.8 m (TTC 1.88 s) in fail-operational mode.',
    nowUs: BASE_NOW_US,
    cycleSeq: 785,
    baseSamples: [
      buildSignedSample({
        channel: 'RADAR',
        dataId: FUSION_CONSTANTS.DATA_IDS.RADAR,
        aliveCounter: 205,
        prevAliveCounter: 204,
        validFlag: true,
        timestampUs: BASE_NOW_US - 1_900,
        rangeMeters: 24.8,
        relVelocityMps: 13.2,
        azimuthDeg: 4.5,
        confidence: 0.94,
      }),
      buildSignedSample({
        channel: 'LIDAR',
        dataId: FUSION_CONSTANTS.DATA_IDS.LIDAR,
        aliveCounter: 91,
        prevAliveCounter: 90,
        validFlag: true,
        timestampUs: BASE_NOW_US - 2_800,
        rangeMeters: 24.5,
        relVelocityMps: 13.0,
        azimuthDeg: 4.2,
        confidence: 0.89,
      }),
      buildSignedSample({
        channel: 'VISION',
        dataId: FUSION_CONSTANTS.DATA_IDS.VISION,
        aliveCounter: 14,
        prevAliveCounter: 13,
        validFlag: true,
        timestampUs: BASE_NOW_US - 7_500,
        rangeMeters: 27.1,
        relVelocityMps: 12.1,
        azimuthDeg: 5.1,
        confidence: 0.24,
      }),
    ],
  },
  {
    id: 'radar-spoof-stale-fault',
    title: 'Radar Spoof / Stale Frame Fault',
    egoSpeedKmh: 76,
    environment: 'Tunnel exit · EMI & multipath interference',
    summary:
      '77 GHz Radar delivers a stale / spoofed frame (> 25 ms age + implausible range). E2E Profile 5 guard isolates Radar while LiDAR + Vision sustain 2-of-3 consensus at TTC 2.15 s.',
    nowUs: BASE_NOW_US,
    cycleSeq: 903,
    baseSamples: [
      buildSignedSample(
        {
          channel: 'RADAR',
          dataId: FUSION_CONSTANTS.DATA_IDS.RADAR,
          aliveCounter: 64,
          prevAliveCounter: 64,
          validFlag: true,
          timestampUs: BASE_NOW_US - 38_000,
          rangeMeters: 11.2,
          relVelocityMps: 21.0,
          azimuthDeg: 0.4,
          confidence: 0.82,
        },
        true,
      ),
      buildSignedSample({
        channel: 'LIDAR',
        dataId: FUSION_CONSTANTS.DATA_IDS.LIDAR,
        aliveCounter: 152,
        prevAliveCounter: 151,
        validFlag: true,
        timestampUs: BASE_NOW_US - 2_200,
        rangeMeters: 45.2,
        relVelocityMps: 21.0,
        azimuthDeg: 0.2,
        confidence: 0.95,
      }),
      buildSignedSample({
        channel: 'VISION',
        dataId: FUSION_CONSTANTS.DATA_IDS.VISION,
        aliveCounter: 201,
        prevAliveCounter: 200,
        validFlag: true,
        timestampUs: BASE_NOW_US - 4_600,
        rangeMeters: 44.8,
        relVelocityMps: 20.8,
        azimuthDeg: 0.3,
        confidence: 0.9,
      }),
    ],
  },
];

export const DEFAULT_FAULT_CONFIG: FaultInjectionConfig = {
  injectRadarStaleness: false,
  injectCrcMismatch: false,
  injectLidarDrop: false,
  enablePriorityCeiling: false,
};

export function getScenarioById(id: ScenarioId): FusionScenario {
  return FUSION_SCENARIOS.find((s) => s.id === id) ?? FUSION_SCENARIOS[0];
}

export function runScenarioWithFaults(
  scenario: FusionScenario,
  faults: FaultInjectionConfig,
): FusionCycleResult {
  const mutatedSamples = scenario.baseSamples.map((sample) => {
    if (sample.channel === 'RADAR') {
      let nextTimestamp = sample.timestampUs;
      let shouldCorruptCrc = false;

      if (faults.injectRadarStaleness) {
        nextTimestamp = scenario.nowUs - 41_500;
      }
      if (faults.injectCrcMismatch) {
        shouldCorruptCrc = true;
      }

      if (faults.injectRadarStaleness || faults.injectCrcMismatch) {
        const base = {
          channel: sample.channel,
          dataId: sample.dataId,
          aliveCounter: sample.aliveCounter,
          prevAliveCounter: sample.prevAliveCounter,
          validFlag: sample.validFlag,
          timestampUs: nextTimestamp,
          rangeMeters: sample.rangeMeters,
          relVelocityMps: sample.relVelocityMps,
          azimuthDeg: sample.azimuthDeg,
          confidence: sample.confidence,
        };
        return buildSignedSample(base, shouldCorruptCrc);
      }
    }

    if (sample.channel === 'LIDAR' && faults.injectLidarDrop) {
      return buildSignedSample({
        channel: sample.channel,
        dataId: sample.dataId,
        aliveCounter: sample.prevAliveCounter ?? sample.aliveCounter,
        prevAliveCounter: sample.prevAliveCounter,
        validFlag: false,
        timestampUs: sample.timestampUs,
        rangeMeters: sample.rangeMeters,
        relVelocityMps: sample.relVelocityMps,
        azimuthDeg: sample.azimuthDeg,
        confidence: 0.12,
      });
    }

    return sample;
  }) as [SensorSample, SensorSample, SensorSample];

  return evaluateFusionCycle({
    cycleSeq: scenario.cycleSeq,
    nowUs: scenario.nowUs,
    samples: mutatedSamples,
    usePriorityCeiling: faults.enablePriorityCeiling,
  });
}

export function exportKevTraceJson(
  scenario: FusionScenario,
  result: FusionCycleResult,
): string {
  return JSON.stringify(
    {
      tool: 'QnxRadarFuser',
      qnxTarget: 'QNX Neutrino 8.0 (aarch64le)',
      scenario: {
        id: scenario.id,
        title: scenario.title,
        egoSpeedKmh: scenario.egoSpeedKmh,
      },
      summary: {
        cycleSeq: result.cycleSeq,
        voterState: result.voterState,
        fusedTtcSeconds: result.fusedTtcSeconds,
        brakeRequestMps2: result.brakeRequestMps2,
        consensusMask: `0b${result.consensusMask.toString(2).padStart(3, '0')}`,
        mutexProtocol: result.mutexProtocol,
        priorityInversionUs: result.priorityInversionUs,
        cycleExecUs: result.cycleExecUs,
        deadlineMet: result.deadlineMet,
      },
      diagnostics: result.diagnostics,
      kevEvents: result.kevEvents,
    },
    null,
    2,
  );
}

export function exportSafetyAuditMarkdown(
  scenario: FusionScenario,
  result: FusionCycleResult,
): string {
  const rows = result.diagnostics
    .map(
      (d) =>
        `| ${d.channel} | ${d.dataIdHex} | ${d.crc16Hex} | ${d.ageUs} us | ${
          d.ttcSeconds !== null ? `${d.ttcSeconds.toFixed(2)} s` : 'QUARANTINED'
        } | ${d.accepted ? 'PASS' : d.rejectionReason ?? 'FAIL'} |`,
    )
    .join('\n');

  return `# QnxRadarFuser — ISO 26262 ASIL-D Fusion Verification Report

- **Scenario:** ${scenario.title} (\`${scenario.id}\`)
- **Environment:** ${scenario.environment}
- **Ego Speed:** ${scenario.egoSpeedKmh} km/h
- **Voter State:** \`${result.voterState}\`
- **Fused TTC:** ${result.fusedTtcSeconds.toFixed(2)} s
- **Brake Request:** ${result.brakeRequestMps2.toFixed(1)} m/s^2
- **Mutex Protocol:** \`${result.mutexProtocol}\` (Inversion wait: ${result.priorityInversionUs} us)
- **100 Hz Deadline Budget:** ${result.cycleExecUs} us / 10000 us (${result.deadlineMet ? 'MET' : 'OVERRUN'})

## Channel Diagnostics

| Channel | DataID | CRC-16 | Age | TTC | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- |
${rows}
`;
}
