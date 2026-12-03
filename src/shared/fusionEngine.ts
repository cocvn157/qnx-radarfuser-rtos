export type SensorChannelId = 'RADAR' | 'LIDAR' | 'VISION';

export type VoterState =
  | 'NOMINAL_3OF3'
  | 'DEGRADED_2OF3'
  | 'FAIL_OP_RADAR_LIDAR'
  | 'AEB_ACTUATED'
  | 'SAFE_STOP_FAULT';

export type MutexProtocol = 'PTHREAD_PRIO_INHERIT' | 'PTHREAD_PRIO_PROTECT';

export const FUSION_CONSTANTS = {
  CYCLE_BUDGET_US: 10_000,
  CYCLE_HZ: 100,
  MAX_STALENESS_US: 25_000,
  TTC_PLAUSIBILITY_DELTA_S: 0.35,
  TTC_AEB_THRESHOLD_S: 1.4,
  TTC_FCW_THRESHOLD_S: 2.6,
  PRI_SENSOR_INGEST: 24,
  PRI_FUSION_VOTER: 30,
  PRI_AEB_ACTUATOR: 32,
  DATA_IDS: {
    RADAR: 0x10a1,
    LIDAR: 0x10b2,
    VISION: 0x10c3,
  } as const satisfies Record<SensorChannelId, number>,
};

export interface SensorSample {
  channel: SensorChannelId;
  dataId: number;
  aliveCounter: number;
  prevAliveCounter: number | null;
  validFlag: boolean;
  timestampUs: number;
  rangeMeters: number;
  relVelocityMps: number;
  azimuthDeg: number;
  confidence: number;
  crc16: number;
}

export interface ChannelDiagnostic {
  channel: SensorChannelId;
  dataIdHex: string;
  crc16Hex: string;
  computedCrcHex: string;
  crcValid: boolean;
  aliveValid: boolean;
  freshnessValid: boolean;
  ageUs: number;
  kinematicsValid: boolean;
  accepted: boolean;
  ttcSeconds: number | null;
  rejectionReason: string | null;
  rangeMeters: number;
  relVelocityMps: number;
  azimuthDeg: number;
  confidence: number;
}

export interface KevTraceEvent {
  id: string;
  threadName: string;
  basePriority: number;
  effectivePriority: number;
  eventType:
    | 'SIGEV_PULSE'
    | 'SHMEM_RING_FLIP'
    | 'E2E_CRC_VERIFY'
    | 'MUTEX_LOCK'
    | 'PRIO_BOOST'
    | 'VOTER_EVAL'
    | 'MSGSEND_ACTUATOR'
    | 'CYCLE_COMPLETE';
  startUs: number;
  durationUs: number;
  detail: string;
  tone: 'accent' | 'safe' | 'warn' | 'crit';
}

export interface FusionCycleResult {
  cycleSeq: number;
  nowUs: number;
  voterState: VoterState;
  fusedTtcSeconds: number;
  brakeRequestMps2: number;
  consensusMask: number;
  acceptedChannels: SensorChannelId[];
  quarantinedChannels: SensorChannelId[];
  diagnostics: ChannelDiagnostic[];
  mutexProtocol: MutexProtocol;
  priorityInversionUs: number;
  cycleExecUs: number;
  headroomPct: number;
  deadlineMet: boolean;
  kevEvents: KevTraceEvent[];
}

export function formatHex16(value: number): string {
  return `0x${(value & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * AUTOSAR E2E Profile 5 CRC-16-CCITT (poly 0x1021, init 0xFFFF)
 * Mirrors e2e_crc16_ccitt() in qnx-target/radarfuser_qnx.c
 */
export function computeE2ECrc16(sample: Omit<SensorSample, 'crc16'>): number {
  const bytes: number[] = [
    sample.aliveCounter & 0xff,
    sample.validFlag ? 1 : 0,
    Math.round(sample.timestampUs) & 0xff,
    (Math.round(sample.timestampUs) >> 8) & 0xff,
    (Math.round(sample.timestampUs) >> 16) & 0xff,
    (Math.round(sample.timestampUs) >> 24) & 0xff,
    Math.round(sample.rangeMeters * 100) & 0xff,
    (Math.round(sample.rangeMeters * 100) >> 8) & 0xff,
    Math.round(sample.relVelocityMps * 100) & 0xff,
    (Math.round(sample.relVelocityMps * 100) >> 8) & 0xff,
    Math.round((sample.azimuthDeg + 90) * 10) & 0xff,
    (Math.round((sample.azimuthDeg + 90) * 10) >> 8) & 0xff,
    Math.round(sample.confidence * 1000) & 0xff,
    (Math.round(sample.confidence * 1000) >> 8) & 0xff,
    sample.dataId & 0xff,
    (sample.dataId >> 8) & 0xff,
  ];

  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= (byte & 0xff) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

export function buildSignedSample(
  input: Omit<SensorSample, 'crc16'>,
  corruptCrc = false,
): SensorSample {
  const validCrc = computeE2ECrc16(input);
  return {
    ...input,
    crc16: corruptCrc ? validCrc ^ 0x00ff : validCrc,
  };
}

export function computeTtcSeconds(rangeMeters: number, relVelocityMps: number): number {
  if (relVelocityMps <= 0.1) {
    return 99.0;
  }
  return Number((rangeMeters / relVelocityMps).toFixed(3));
}

export function validateSensorChannel(
  sample: SensorSample,
  nowUs: number,
): ChannelDiagnostic {
  const expectedDataId = FUSION_CONSTANTS.DATA_IDS[sample.channel];
  const computedCrc = computeE2ECrc16(sample);
  const crcValid = sample.dataId === expectedDataId && sample.crc16 === computedCrc;

  const ageUs = Math.max(0, nowUs - sample.timestampUs);
  const freshnessValid = ageUs <= FUSION_CONSTANTS.MAX_STALENESS_US;

  let aliveValid = true;
  if (sample.prevAliveCounter !== null) {
    const delta = (sample.aliveCounter - sample.prevAliveCounter + 256) % 256;
    aliveValid = delta >= 1 && delta <= 3;
  }

  const kinematicsValid =
    sample.validFlag && sample.rangeMeters > 0.2 && sample.relVelocityMps > 0.25 && sample.confidence >= 0.35;

  const accepted = crcValid && freshnessValid && aliveValid && kinematicsValid;

  let rejectionReason: string | null = null;
  if (!crcValid) {
    rejectionReason = 'E2E Profile 5 CRC-16 mismatch';
  } else if (!freshnessValid) {
    rejectionReason = `Stale frame (${ageUs} us > ${FUSION_CONSTANTS.MAX_STALENESS_US} us)`;
  } else if (!aliveValid) {
    rejectionReason = 'Alive counter sequence freeze/skip';
  } else if (!kinematicsValid) {
    rejectionReason = 'Sensor occluded or low confidence';
  }

  const ttcSeconds = accepted
    ? computeTtcSeconds(sample.rangeMeters, sample.relVelocityMps)
    : null;

  return {
    channel: sample.channel,
    dataIdHex: formatHex16(sample.dataId),
    crc16Hex: formatHex16(sample.crc16),
    computedCrcHex: formatHex16(computedCrc),
    crcValid,
    aliveValid,
    freshnessValid,
    ageUs,
    kinematicsValid,
    accepted,
    ttcSeconds,
    rejectionReason,
    rangeMeters: sample.rangeMeters,
    relVelocityMps: sample.relVelocityMps,
    azimuthDeg: sample.azimuthDeg,
    confidence: sample.confidence,
  };
}

export function generateKevTraceCycle(params: {
  voterState: VoterState;
  usePriorityCeiling: boolean;
  hasFault: boolean;
  aebTriggered: boolean;
}): {
  events: KevTraceEvent[];
  priorityInversionUs: number;
  cycleExecUs: number;
} {
  const { usePriorityCeiling, hasFault, aebTriggered } = params;
  const events: KevTraceEvent[] = [];

  events.push({
    id: 'ev-ingest',
    threadName: 'sensor_ingest',
    basePriority: FUSION_CONSTANTS.PRI_SENSOR_INGEST,
    effectivePriority: FUSION_CONSTANTS.PRI_SENSOR_INGEST,
    eventType: 'SHMEM_RING_FLIP',
    startUs: 120,
    durationUs: 540,
    detail: 'Lockless /dev/shmem/qnx_radarfuser_ring slot swap',
    tone: 'accent',
  });

  events.push({
    id: 'ev-pulse',
    threadName: 'fusion_voter',
    basePriority: FUSION_CONSTANTS.PRI_FUSION_VOTER,
    effectivePriority: FUSION_CONSTANTS.PRI_FUSION_VOTER,
    eventType: 'SIGEV_PULSE',
    startUs: 680,
    durationUs: 180,
    detail: 'CLOCK_MONOTONIC timer_create pulse -> MsgReceivePulse',
    tone: 'accent',
  });

  events.push({
    id: 'ev-e2e',
    threadName: 'fusion_voter',
    basePriority: FUSION_CONSTANTS.PRI_FUSION_VOTER,
    effectivePriority: FUSION_CONSTANTS.PRI_FUSION_VOTER,
    eventType: 'E2E_CRC_VERIFY',
    startUs: 860,
    durationUs: hasFault ? 460 : 380,
    detail: hasFault
      ? 'E2E CRC-16 + staleness quarantine triggered'
      : '3x AUTOSAR E2E Profile 5 CRC-16 verified',
    tone: hasFault ? 'warn' : 'safe',
  });

  const inversionDelay = usePriorityCeiling ? 0 : 420;
  let cursorUs = 1240 + (hasFault ? 80 : 0);

  if (!usePriorityCeiling) {
    events.push({
      id: 'ev-boost',
      threadName: 'sensor_ingest',
      basePriority: FUSION_CONSTANTS.PRI_SENSOR_INGEST,
      effectivePriority: FUSION_CONSTANTS.PRI_AEB_ACTUATOR,
      eventType: 'PRIO_BOOST',
      startUs: cursorUs,
      durationUs: inversionDelay,
      detail: 'PTHREAD_PRIO_INHERIT boost PRI 24 -> 32 clearing mutex',
      tone: 'warn',
    });
    cursorUs += inversionDelay;
  } else {
    events.push({
      id: 'ev-ceiling',
      threadName: 'fusion_voter',
      basePriority: FUSION_CONSTANTS.PRI_FUSION_VOTER,
      effectivePriority: FUSION_CONSTANTS.PRI_AEB_ACTUATOR,
      eventType: 'MUTEX_LOCK',
      startUs: cursorUs,
      durationUs: 140,
      detail: 'PTHREAD_PRIO_PROTECT ceiling PRI 32 (0 us inversion)',
      tone: 'safe',
    });
    cursorUs += 140;
  }

  events.push({
    id: 'ev-voter',
    threadName: 'fusion_voter',
    basePriority: FUSION_CONSTANTS.PRI_FUSION_VOTER,
    effectivePriority: FUSION_CONSTANTS.PRI_FUSION_VOTER,
    eventType: 'VOTER_EVAL',
    startUs: cursorUs,
    durationUs: 520,
    detail: '2-of-3 TTC plausibility voter & brake envelope',
    tone: hasFault ? 'warn' : 'safe',
  });
  cursorUs += 520;

  const actuatorDuration = aebTriggered ? 780 : 340;
  events.push({
    id: 'ev-aeb',
    threadName: 'aeb_actuator',
    basePriority: FUSION_CONSTANTS.PRI_AEB_ACTUATOR,
    effectivePriority: FUSION_CONSTANTS.PRI_AEB_ACTUATOR,
    eventType: 'MSGSEND_ACTUATOR',
    startUs: cursorUs,
    durationUs: actuatorDuration,
    detail: aebTriggered
      ? 'MsgSend emergency 9.5 m/s^2 hydraulic clamp'
      : 'MsgSend nominal brake hold command',
    tone: aebTriggered ? 'crit' : 'safe',
  });
  cursorUs += actuatorDuration;

  events.push({
    id: 'ev-done',
    threadName: 'fusion_voter',
    basePriority: FUSION_CONSTANTS.PRI_FUSION_VOTER,
    effectivePriority: FUSION_CONSTANTS.PRI_FUSION_VOTER,
    eventType: 'CYCLE_COMPLETE',
    startUs: cursorUs,
    durationUs: 90,
    detail: `Cycle complete at ${cursorUs + 90} us / 10000 us budget`,
    tone: 'accent',
  });

  return {
    events,
    priorityInversionUs: inversionDelay,
    cycleExecUs: cursorUs + 90,
  };
}

export function evaluateFusionCycle(params: {
  cycleSeq: number;
  nowUs: number;
  samples: [SensorSample, SensorSample, SensorSample];
  usePriorityCeiling: boolean;
}): FusionCycleResult {
  const diagnostics = params.samples.map((s) => validateSensorChannel(s, params.nowUs));

  const radar = diagnostics.find((d) => d.channel === 'RADAR')!;
  const lidar = diagnostics.find((d) => d.channel === 'LIDAR')!;
  const vision = diagnostics.find((d) => d.channel === 'VISION')!;

  const acceptedChannels = diagnostics.filter((d) => d.accepted).map((d) => d.channel);
  const quarantinedChannels = diagnostics.filter((d) => !d.accepted).map((d) => d.channel);

  let consensusMask = 0;
  if (radar.accepted) consensusMask |= 1;
  if (lidar.accepted) consensusMask |= 2;
  if (vision.accepted) consensusMask |= 4;

  let voterState: VoterState = 'SAFE_STOP_FAULT';
  let fusedTtcSeconds = 99.0;
  let brakeRequestMps2 = 0.0;

  const delta = FUSION_CONSTANTS.TTC_PLAUSIBILITY_DELTA_S;
  const aebThresh = FUSION_CONSTANTS.TTC_AEB_THRESHOLD_S;
  const fcwThresh = FUSION_CONSTANTS.TTC_FCW_THRESHOLD_S;

  if (acceptedChannels.length === 3) {
    const rTtc = radar.ttcSeconds!;
    const lTtc = lidar.ttcSeconds!;
    const vTtc = vision.ttcSeconds!;
    const rl = Math.abs(rTtc - lTtc) <= delta;
    const rv = Math.abs(rTtc - vTtc) <= delta;
    const lv = Math.abs(lTtc - vTtc) <= delta;

    if (rl && rv && lv) {
      fusedTtcSeconds = Number(((rTtc + lTtc + vTtc) / 3).toFixed(3));
      voterState = fusedTtcSeconds <= aebThresh ? 'AEB_ACTUATED' : 'NOMINAL_3OF3';
    } else if (rl) {
      fusedTtcSeconds = Number((0.55 * rTtc + 0.45 * lTtc).toFixed(3));
      voterState = fusedTtcSeconds <= aebThresh ? 'AEB_ACTUATED' : 'DEGRADED_2OF3';
    } else if (rv) {
      fusedTtcSeconds = Number((0.55 * rTtc + 0.45 * vTtc).toFixed(3));
      voterState = fusedTtcSeconds <= aebThresh ? 'AEB_ACTUATED' : 'DEGRADED_2OF3';
    } else if (lv) {
      fusedTtcSeconds = Number((0.55 * lTtc + 0.45 * vTtc).toFixed(3));
      voterState = fusedTtcSeconds <= aebThresh ? 'AEB_ACTUATED' : 'DEGRADED_2OF3';
    } else {
      voterState = 'SAFE_STOP_FAULT';
      brakeRequestMps2 = 6.5;
    }
  } else if (acceptedChannels.length === 2) {
    const pair = diagnostics.filter((d) => d.accepted);
    const tA = pair[0].ttcSeconds!;
    const tB = pair[1].ttcSeconds!;
    if (Math.abs(tA - tB) <= delta) {
      fusedTtcSeconds = Number(((tA + tB) / 2).toFixed(3));
      if (fusedTtcSeconds <= aebThresh) {
        voterState = 'AEB_ACTUATED';
      } else if (radar.accepted && lidar.accepted) {
        voterState = 'FAIL_OP_RADAR_LIDAR';
      } else {
        voterState = 'DEGRADED_2OF3';
      }
    } else {
      voterState = 'SAFE_STOP_FAULT';
      brakeRequestMps2 = 7.0;
    }
  } else {
    voterState = 'SAFE_STOP_FAULT';
    brakeRequestMps2 = 8.5;
  }

  if (voterState === 'AEB_ACTUATED') {
    brakeRequestMps2 = 9.5;
  } else if (fusedTtcSeconds <= fcwThresh && brakeRequestMps2 < 2.0) {
    brakeRequestMps2 = 2.5;
  }

  const hasFault = quarantinedChannels.length > 0 || voterState === 'SAFE_STOP_FAULT';
  const aebTriggered = voterState === 'AEB_ACTUATED' || voterState === 'SAFE_STOP_FAULT';
  const trace = generateKevTraceCycle({
    voterState,
    usePriorityCeiling: params.usePriorityCeiling,
    hasFault,
    aebTriggered,
  });

  const headroomPct = Number(
    (
      ((FUSION_CONSTANTS.CYCLE_BUDGET_US - trace.cycleExecUs) /
        FUSION_CONSTANTS.CYCLE_BUDGET_US) *
      100
    ).toFixed(1),
  );

  return {
    cycleSeq: params.cycleSeq,
    nowUs: params.nowUs,
    voterState,
    fusedTtcSeconds,
    brakeRequestMps2,
    consensusMask,
    acceptedChannels,
    quarantinedChannels,
    diagnostics,
    mutexProtocol: params.usePriorityCeiling
      ? 'PTHREAD_PRIO_PROTECT'
      : 'PTHREAD_PRIO_INHERIT',
    priorityInversionUs: trace.priorityInversionUs,
    cycleExecUs: trace.cycleExecUs,
    headroomPct,
    deadlineMet: trace.cycleExecUs <= FUSION_CONSTANTS.CYCLE_BUDGET_US,
    kevEvents: trace.events,
  };
}
