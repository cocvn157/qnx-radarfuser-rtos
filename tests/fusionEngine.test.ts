import { describe, expect, it } from 'vitest';
import {
  FUSION_CONSTANTS,
  buildSignedSample,
  computeE2ECrc16,
  computeTtcSeconds,
  evaluateFusionCycle,
  formatHex16,
  generateKevTraceCycle,
  validateSensorChannel,
  type SensorSample,
} from '@shared/fusionEngine';

const NOW_US = 2_000_000;

function makeNominalSamples(nowUs = NOW_US): [SensorSample, SensorSample, SensorSample] {
  return [
    buildSignedSample({
      channel: 'RADAR',
      dataId: FUSION_CONSTANTS.DATA_IDS.RADAR,
      aliveCounter: 10,
      prevAliveCounter: 9,
      validFlag: true,
      timestampUs: nowUs - 2_000,
      rangeMeters: 54.0,
      relVelocityMps: 18.0,
      azimuthDeg: -1.0,
      confidence: 0.96,
    }),
    buildSignedSample({
      channel: 'LIDAR',
      dataId: FUSION_CONSTANTS.DATA_IDS.LIDAR,
      aliveCounter: 20,
      prevAliveCounter: 19,
      validFlag: true,
      timestampUs: nowUs - 3_000,
      rangeMeters: 53.8,
      relVelocityMps: 18.1,
      azimuthDeg: -0.9,
      confidence: 0.95,
    }),
    buildSignedSample({
      channel: 'VISION',
      dataId: FUSION_CONSTANTS.DATA_IDS.VISION,
      aliveCounter: 30,
      prevAliveCounter: 29,
      validFlag: true,
      timestampUs: nowUs - 4_500,
      rangeMeters: 54.4,
      relVelocityMps: 17.9,
      azimuthDeg: -1.2,
      confidence: 0.92,
    }),
  ];
}

describe('AUTOSAR E2E Profile 5 CRC-16 & format helpers', () => {
  it('formats 16-bit hex identifiers with leading zero padding', () => {
    expect(formatHex16(0x00a1)).toBe('0x00A1');
    expect(formatHex16(0x10b2)).toBe('0x10B2');
    expect(formatHex16(0xffff)).toBe('0xFFFF');
  });

  it('produces deterministic CRC-16-CCITT values for identical payloads', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    expect(computeE2ECrc16(base)).toBe(radar.crc16);
  });

  it('changes CRC-16 when aliveCounter mutates', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    expect(computeE2ECrc16({ ...base, aliveCounter: base.aliveCounter + 1 })).not.toBe(
      radar.crc16,
    );
  });

  it('changes CRC-16 when DataID mutates', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    expect(computeE2ECrc16({ ...base, dataId: 0x9999 })).not.toBe(radar.crc16);
  });

  it('changes CRC-16 when rangeMeters mutates', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    expect(computeE2ECrc16({ ...base, rangeMeters: base.rangeMeters + 0.25 })).not.toBe(
      radar.crc16,
    );
  });

  it('changes CRC-16 when azimuthDeg mutates', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    expect(computeE2ECrc16({ ...base, azimuthDeg: base.azimuthDeg + 1.5 })).not.toBe(
      radar.crc16,
    );
  });

  it('changes CRC-16 when timestampUs mutates', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    expect(computeE2ECrc16({ ...base, timestampUs: base.timestampUs - 500 })).not.toBe(
      radar.crc16,
    );
  });

  it('corrupts CRC cleanly when buildSignedSample(..., true) is called', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    const corrupted = buildSignedSample(base, true);
    expect(corrupted.crc16).not.toBe(radar.crc16);
  });
});

describe('Kinematics TTC and channel validation', () => {
  it('computes TTC = range / relVelocity', () => {
    expect(computeTtcSeconds(36.0, 18.0)).toBe(2.0);
    expect(computeTtcSeconds(28.0, 20.0)).toBe(1.4);
  });

  it('clamps TTC to 99.0 s when closing velocity is near zero or negative', () => {
    expect(computeTtcSeconds(40.0, 0.05)).toBe(99.0);
    expect(computeTtcSeconds(40.0, -3.0)).toBe(99.0);
  });

  it('accepts a valid signed sensor sample within 25 ms staleness', () => {
    const [radar] = makeNominalSamples();
    const diag = validateSensorChannel(radar, NOW_US);
    expect(diag.accepted).toBe(true);
    expect(diag.crcValid).toBe(true);
    expect(diag.freshnessValid).toBe(true);
    expect(diag.aliveValid).toBe(true);
    expect(diag.rejectionReason).toBeNull();
  });

  it('rejects a sample with corrupted CRC-16', () => {
    const [radar] = makeNominalSamples();
    const diag = validateSensorChannel({ ...radar, crc16: radar.crc16 ^ 0x1 }, NOW_US);
    expect(diag.accepted).toBe(false);
    expect(diag.crcValid).toBe(false);
    expect(diag.rejectionReason).toContain('CRC-16');
  });

  it('rejects a sample with mismatched DataID', () => {
    const [radar] = makeNominalSamples();
    const diag = validateSensorChannel({ ...radar, dataId: 0x10b2 }, NOW_US);
    expect(diag.accepted).toBe(false);
    expect(diag.crcValid).toBe(false);
  });

  it('rejects a sample older than 25,000 us', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    const stale = buildSignedSample({ ...base, timestampUs: NOW_US - 30_000 });
    const diag = validateSensorChannel(stale, NOW_US);
    expect(diag.accepted).toBe(false);
    expect(diag.freshnessValid).toBe(false);
    expect(diag.ageUs).toBe(30_000);
  });

  it('accepts a sample right at the 25,000 us boundary', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    const edge = buildSignedSample({ ...base, timestampUs: NOW_US - 25_000 });
    const diag = validateSensorChannel(edge, NOW_US);
    expect(diag.freshnessValid).toBe(true);
    expect(diag.accepted).toBe(true);
  });

  it('rejects frozen aliveCounter (delta = 0)', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    const frozen = buildSignedSample({ ...base, aliveCounter: 9, prevAliveCounter: 9 });
    const diag = validateSensorChannel(frozen, NOW_US);
    expect(diag.aliveValid).toBe(false);
    expect(diag.accepted).toBe(false);
  });

  it('handles 8-bit aliveCounter wraparound (255 -> 0) cleanly', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    const wrapped = buildSignedSample({ ...base, aliveCounter: 0, prevAliveCounter: 255 });
    const diag = validateSensorChannel(wrapped, NOW_US);
    expect(diag.aliveValid).toBe(true);
    expect(diag.accepted).toBe(true);
  });

  it('accepts aliveCounter step of 3 within max tolerance', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    const stepped = buildSignedSample({ ...base, aliveCounter: 12, prevAliveCounter: 9 });
    const diag = validateSensorChannel(stepped, NOW_US);
    expect(diag.aliveValid).toBe(true);
  });

  it('rejects aliveCounter jump larger than 3', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    const skipped = buildSignedSample({ ...base, aliveCounter: 14, prevAliveCounter: 9 });
    const diag = validateSensorChannel(skipped, NOW_US);
    expect(diag.aliveValid).toBe(false);
    expect(diag.accepted).toBe(false);
  });

  it('rejects low-confidence occluded vision samples (< 0.35)', () => {
    const [, , vision] = makeNominalSamples();
    const { crc16: _ignored, ...base } = vision;
    const occluded = buildSignedSample({ ...base, confidence: 0.25 });
    const diag = validateSensorChannel(occluded, NOW_US);
    expect(diag.kinematicsValid).toBe(false);
    expect(diag.accepted).toBe(false);
  });

  it('rejects samples with validFlag=false even when CRC is signed', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    const flagged = buildSignedSample({ ...base, validFlag: false });
    const diag = validateSensorChannel(flagged, NOW_US);
    expect(diag.kinematicsValid).toBe(false);
    expect(diag.accepted).toBe(false);
  });

  it('rejects samples with non-physical range <= 0.2 m', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    const zeroRange = buildSignedSample({ ...base, rangeMeters: 0.1 });
    const diag = validateSensorChannel(zeroRange, NOW_US);
    expect(diag.kinematicsValid).toBe(false);
    expect(diag.accepted).toBe(false);
  });

  it('treats null prevAliveCounter as first-frame bootstrap valid', () => {
    const [radar] = makeNominalSamples();
    const { crc16: _ignored, ...base } = radar;
    const first = buildSignedSample({ ...base, prevAliveCounter: null });
    const diag = validateSensorChannel(first, NOW_US);
    expect(diag.aliveValid).toBe(true);
    expect(diag.accepted).toBe(true);
  });
});

describe('2-of-3 ASIL-D plausibility voter & .kev trace', () => {
  it('reaches NOMINAL_3OF3 when all 3 channels pass and TTC > 1.4s', () => {
    const result = evaluateFusionCycle({
      cycleSeq: 1,
      nowUs: NOW_US,
      samples: makeNominalSamples(),
      usePriorityCeiling: false,
    });
    expect(result.voterState).toBe('NOMINAL_3OF3');
    expect(result.consensusMask).toBe(0b111);
    expect(result.acceptedChannels).toEqual(['RADAR', 'LIDAR', 'VISION']);
    expect(result.deadlineMet).toBe(true);
    expect(result.brakeRequestMps2).toBe(0);
  });

  it('applies 2.5 m/s^2 FCW pre-brake when TTC is between 1.4s and 2.6s', () => {
    const fcwSamples: [SensorSample, SensorSample, SensorSample] = [
      buildSignedSample({
        ...makeNominalSamples()[0],
        rangeMeters: 40.0,
        relVelocityMps: 20.0,
      }),
      buildSignedSample({
        ...makeNominalSamples()[1],
        rangeMeters: 40.2,
        relVelocityMps: 20.0,
      }),
      buildSignedSample({
        ...makeNominalSamples()[2],
        rangeMeters: 39.8,
        relVelocityMps: 20.0,
      }),
    ];
    const result = evaluateFusionCycle({
      cycleSeq: 11,
      nowUs: NOW_US,
      samples: fcwSamples,
      usePriorityCeiling: false,
    });
    expect(result.voterState).toBe('NOMINAL_3OF3');
    expect(result.fusedTtcSeconds).toBe(2.0);
    expect(result.brakeRequestMps2).toBe(2.5);
  });

  it('triggers AEB_ACTUATED at 9.5 m/s^2 when fused TTC <= 1.40 s', () => {
    const closeSamples: [SensorSample, SensorSample, SensorSample] = [
      buildSignedSample({
        channel: 'RADAR',
        dataId: FUSION_CONSTANTS.DATA_IDS.RADAR,
        aliveCounter: 11,
        prevAliveCounter: 10,
        validFlag: true,
        timestampUs: NOW_US - 1_500,
        rangeMeters: 22.0,
        relVelocityMps: 20.0,
        azimuthDeg: 0,
        confidence: 0.98,
      }),
      buildSignedSample({
        channel: 'LIDAR',
        dataId: FUSION_CONSTANTS.DATA_IDS.LIDAR,
        aliveCounter: 21,
        prevAliveCounter: 20,
        validFlag: true,
        timestampUs: NOW_US - 2_000,
        rangeMeters: 21.8,
        relVelocityMps: 20.0,
        azimuthDeg: 0.1,
        confidence: 0.97,
      }),
      buildSignedSample({
        channel: 'VISION',
        dataId: FUSION_CONSTANTS.DATA_IDS.VISION,
        aliveCounter: 31,
        prevAliveCounter: 30,
        validFlag: true,
        timestampUs: NOW_US - 3_000,
        rangeMeters: 22.4,
        relVelocityMps: 20.0,
        azimuthDeg: -0.1,
        confidence: 0.92,
      }),
    ];
    const result = evaluateFusionCycle({
      cycleSeq: 2,
      nowUs: NOW_US,
      samples: closeSamples,
      usePriorityCeiling: true,
    });
    expect(result.voterState).toBe('AEB_ACTUATED');
    expect(result.brakeRequestMps2).toBe(9.5);
    expect(result.fusedTtcSeconds).toBeLessThanOrEqual(1.4);
  });

  it('falls back to FAIL_OP_RADAR_LIDAR when Vision is occluded', () => {
    const samples = makeNominalSamples();
    const { crc16: _ignored, ...vBase } = samples[2];
    samples[2] = buildSignedSample({ ...vBase, confidence: 0.15 });
    const result = evaluateFusionCycle({
      cycleSeq: 3,
      nowUs: NOW_US,
      samples,
      usePriorityCeiling: false,
    });
    expect(result.voterState).toBe('FAIL_OP_RADAR_LIDAR');
    expect(result.consensusMask).toBe(0b011);
    expect(result.quarantinedChannels).toEqual(['VISION']);
  });

  it('quarantines Radar CRC failure and maintains DEGRADED_2OF3 via LiDAR + Vision', () => {
    const samples = makeNominalSamples();
    samples[0] = { ...samples[0], crc16: samples[0].crc16 ^ 0x00ff };
    const result = evaluateFusionCycle({
      cycleSeq: 4,
      nowUs: NOW_US,
      samples,
      usePriorityCeiling: false,
    });
    expect(result.voterState).toBe('DEGRADED_2OF3');
    expect(result.consensusMask).toBe(0b110);
    expect(result.quarantinedChannels).toEqual(['RADAR']);
  });

  it('maintains DEGRADED_2OF3 via Radar + Vision when LiDAR drops', () => {
    const samples = makeNominalSamples();
    samples[1] = { ...samples[1], validFlag: false };
    const result = evaluateFusionCycle({
      cycleSeq: 12,
      nowUs: NOW_US,
      samples,
      usePriorityCeiling: false,
    });
    expect(result.voterState).toBe('DEGRADED_2OF3');
    expect(result.consensusMask).toBe(0b101);
    expect(result.quarantinedChannels).toEqual(['LIDAR']);
  });

  it('isolates an outlier Radar TTC (> 0.35s divergence) while keeping 2-of-3 LiDAR+Vision', () => {
    const samples = makeNominalSamples();
    const { crc16: _ignored, ...rBase } = samples[0];
    samples[0] = buildSignedSample({ ...rBase, rangeMeters: 15.0 });
    const result = evaluateFusionCycle({
      cycleSeq: 5,
      nowUs: NOW_US,
      samples,
      usePriorityCeiling: false,
    });
    expect(result.voterState).toBe('DEGRADED_2OF3');
    expect(result.fusedTtcSeconds).toBeGreaterThan(2.5);
  });

  it('isolates an outlier Vision TTC (> 0.35s divergence) while keeping 2-of-3 Radar+LiDAR', () => {
    const samples = makeNominalSamples();
    const { crc16: _ignored, ...vBase } = samples[2];
    samples[2] = buildSignedSample({ ...vBase, rangeMeters: 90.0 });
    const result = evaluateFusionCycle({
      cycleSeq: 13,
      nowUs: NOW_US,
      samples,
      usePriorityCeiling: false,
    });
    expect(result.voterState).toBe('DEGRADED_2OF3');
    expect(result.fusedTtcSeconds).toBeLessThan(3.2);
  });

  it('enters SAFE_STOP_FAULT when two channels fail simultaneously', () => {
    const samples = makeNominalSamples();
    samples[0] = { ...samples[0], crc16: samples[0].crc16 ^ 0xffff };
    samples[1] = { ...samples[1], validFlag: false };
    const result = evaluateFusionCycle({
      cycleSeq: 6,
      nowUs: NOW_US,
      samples,
      usePriorityCeiling: false,
    });
    expect(result.voterState).toBe('SAFE_STOP_FAULT');
    expect(result.brakeRequestMps2).toBe(8.5);
  });

  it('enters SAFE_STOP_FAULT when only 2 channels are valid and diverge > 0.35s', () => {
    const samples = makeNominalSamples();
    samples[2] = { ...samples[2], validFlag: false };
    const { crc16: _ignored, ...rBase } = samples[0];
    samples[0] = buildSignedSample({ ...rBase, rangeMeters: 15.0 });
    const result = evaluateFusionCycle({
      cycleSeq: 14,
      nowUs: NOW_US,
      samples,
      usePriorityCeiling: false,
    });
    expect(result.voterState).toBe('SAFE_STOP_FAULT');
    expect(result.brakeRequestMps2).toBe(7.0);
  });

  it('enters SAFE_STOP_FAULT when all three channels disagree beyond 0.35 s', () => {
    const divergent: [SensorSample, SensorSample, SensorSample] = [
      buildSignedSample({
        ...makeNominalSamples()[0],
        rangeMeters: 20.0,
      }),
      buildSignedSample({
        ...makeNominalSamples()[1],
        rangeMeters: 40.0,
      }),
      buildSignedSample({
        ...makeNominalSamples()[2],
        rangeMeters: 70.0,
      }),
    ];
    const result = evaluateFusionCycle({
      cycleSeq: 7,
      nowUs: NOW_US,
      samples: divergent,
      usePriorityCeiling: false,
    });
    expect(result.voterState).toBe('SAFE_STOP_FAULT');
    expect(result.brakeRequestMps2).toBe(6.5);
  });

  it('eliminates priority inversion delay when PTHREAD_PRIO_PROTECT ceiling is enabled', () => {
    const withoutCeiling = generateKevTraceCycle({
      voterState: 'NOMINAL_3OF3',
      usePriorityCeiling: false,
      hasFault: false,
      aebTriggered: false,
    });
    const withCeiling = generateKevTraceCycle({
      voterState: 'NOMINAL_3OF3',
      usePriorityCeiling: true,
      hasFault: false,
      aebTriggered: false,
    });

    expect(withoutCeiling.priorityInversionUs).toBeGreaterThan(0);
    expect(withCeiling.priorityInversionUs).toBe(0);
    expect(withCeiling.cycleExecUs).toBeLessThan(withoutCeiling.cycleExecUs);
    expect(withoutCeiling.events.some((e) => e.eventType === 'PRIO_BOOST')).toBe(true);
    expect(withCeiling.events.some((e) => e.eventType === 'MUTEX_LOCK')).toBe(true);
  });

  it('preserves strict PRI 24 / 30 / 32 thread hierarchy in .kev events', () => {
    const trace = generateKevTraceCycle({
      voterState: 'AEB_ACTUATED',
      usePriorityCeiling: true,
      hasFault: false,
      aebTriggered: true,
    });
    const ingest = trace.events.find((e) => e.threadName === 'sensor_ingest')!;
    const voter = trace.events.find((e) => e.threadName === 'fusion_voter')!;
    const actuator = trace.events.find((e) => e.threadName === 'aeb_actuator')!;
    expect(ingest.basePriority).toBe(24);
    expect(voter.basePriority).toBe(30);
    expect(actuator.basePriority).toBe(32);
    expect(actuator.tone).toBe('crit');
  });

  it('keeps total cycle execution well below 10,000 us (100 Hz) budget', () => {
    const result = evaluateFusionCycle({
      cycleSeq: 8,
      nowUs: NOW_US,
      samples: makeNominalSamples(),
      usePriorityCeiling: true,
    });
    expect(result.cycleExecUs).toBeLessThan(FUSION_CONSTANTS.CYCLE_BUDGET_US);
    expect(result.headroomPct).toBeGreaterThan(50);
  });
});
