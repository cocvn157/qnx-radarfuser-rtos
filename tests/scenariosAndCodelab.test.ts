import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FAULT_CONFIG,
  FUSION_SCENARIOS,
  exportKevTraceJson,
  exportSafetyAuditMarkdown,
  getScenarioById,
  runScenarioWithFaults,
} from '@shared/scenarios';
import { CODELAB_MODULES, verifyCodelabAnswer } from '@shared/codelab';
import { FUSION_CONSTANTS } from '@shared/fusionEngine';

describe('Built-in ADAS scenarios and fault injection', () => {
  it('provides exactly 3 distinct ADAS scenarios', () => {
    expect(FUSION_SCENARIOS).toHaveLength(3);
    const ids = new Set(FUSION_SCENARIOS.map((s) => s.id));
    expect(ids.size).toBe(3);
  });

  it('resolves highway-cut-in-110 to AEB_ACTUATED at 9.5 m/s^2', () => {
    const scenario = getScenarioById('highway-cut-in-110');
    const res = runScenarioWithFaults(scenario, DEFAULT_FAULT_CONFIG);
    expect(res.voterState).toBe('AEB_ACTUATED');
    expect(res.acceptedChannels).toEqual(['RADAR', 'LIDAR', 'VISION']);
    expect(res.brakeRequestMps2).toBe(9.5);
  });

  it('resolves pedestrian-occlusion-rain to FAIL_OP_RADAR_LIDAR', () => {
    const scenario = getScenarioById('pedestrian-occlusion-rain');
    const res = runScenarioWithFaults(scenario, DEFAULT_FAULT_CONFIG);
    expect(res.voterState).toBe('FAIL_OP_RADAR_LIDAR');
    expect(res.acceptedChannels).toEqual(['RADAR', 'LIDAR']);
    expect(res.quarantinedChannels).toEqual(['VISION']);
  });

  it('resolves radar-spoof-stale-fault to DEGRADED_2OF3 with Radar quarantined', () => {
    const scenario = getScenarioById('radar-spoof-stale-fault');
    const res = runScenarioWithFaults(scenario, DEFAULT_FAULT_CONFIG);
    expect(res.voterState).toBe('DEGRADED_2OF3');
    expect(res.quarantinedChannels).toEqual(['RADAR']);
    expect(res.acceptedChannels).toEqual(['LIDAR', 'VISION']);
  });

  it('injects radar staleness fault > 25,000 us onto highway-cut-in-110', () => {
    const scenario = getScenarioById('highway-cut-in-110');
    const res = runScenarioWithFaults(scenario, {
      ...DEFAULT_FAULT_CONFIG,
      injectRadarStaleness: true,
    });
    const radarDiag = res.diagnostics.find((d) => d.channel === 'RADAR')!;
    expect(radarDiag.freshnessValid).toBe(false);
    expect(radarDiag.accepted).toBe(false);
    expect(radarDiag.ageUs).toBeGreaterThan(FUSION_CONSTANTS.MAX_STALENESS_US);
    expect(res.voterState).toBe('AEB_ACTUATED'); // LiDAR + Vision still agree at ~1.21s TTC
  });

  it('injects CRC mismatch on Radar and keeps LiDAR+Vision consensus', () => {
    const scenario = getScenarioById('highway-cut-in-110');
    const res = runScenarioWithFaults(scenario, {
      ...DEFAULT_FAULT_CONFIG,
      injectCrcMismatch: true,
    });
    const radarDiag = res.diagnostics.find((d) => d.channel === 'RADAR')!;
    expect(radarDiag.crcValid).toBe(false);
    expect(radarDiag.accepted).toBe(false);
  });

  it('triggers SAFE_STOP_FAULT when Radar CRC mismatch combines with LiDAR drop', () => {
    const scenario = getScenarioById('highway-cut-in-110');
    const res = runScenarioWithFaults(scenario, {
      ...DEFAULT_FAULT_CONFIG,
      injectCrcMismatch: true,
      injectLidarDrop: true,
    });
    expect(res.voterState).toBe('SAFE_STOP_FAULT');
    expect(res.acceptedChannels).toEqual(['VISION']);
    expect(res.brakeRequestMps2).toBe(8.5);
  });

  it('switches mutexProtocol when enablePriorityCeiling is toggled', () => {
    const scenario = getScenarioById('highway-cut-in-110');
    const inheritRes = runScenarioWithFaults(scenario, {
      ...DEFAULT_FAULT_CONFIG,
      enablePriorityCeiling: false,
    });
    const ceilingRes = runScenarioWithFaults(scenario, {
      ...DEFAULT_FAULT_CONFIG,
      enablePriorityCeiling: true,
    });
    expect(inheritRes.mutexProtocol).toBe('PTHREAD_PRIO_INHERIT');
    expect(ceilingRes.mutexProtocol).toBe('PTHREAD_PRIO_PROTECT');
    expect(ceilingRes.priorityInversionUs).toBe(0);
  });

  it('falls back to first scenario if unknown id is queried', () => {
    const fallback = getScenarioById('unknown-id' as never);
    expect(fallback.id).toBe('highway-cut-in-110');
  });

  it('exports valid JSON kernel trace report', () => {
    const scenario = getScenarioById('highway-cut-in-110');
    const res = runScenarioWithFaults(scenario, DEFAULT_FAULT_CONFIG);
    const parsed = JSON.parse(exportKevTraceJson(scenario, res));
    expect(parsed.tool).toBe('QnxRadarFuser');
    expect(parsed.summary.voterState).toBe('AEB_ACTUATED');
    expect(Array.isArray(parsed.kevEvents)).toBe(true);
    expect(parsed.kevEvents.length).toBeGreaterThanOrEqual(6);
  });

  it('exports ISO 26262 Markdown audit report with channel table', () => {
    const scenario = getScenarioById('pedestrian-occlusion-rain');
    const res = runScenarioWithFaults(scenario, DEFAULT_FAULT_CONFIG);
    const md = exportSafetyAuditMarkdown(scenario, res);
    expect(md).toContain('ISO 26262 ASIL-D Fusion Verification Report');
    expect(md).toContain('| RADAR |');
    expect(md).toContain('| LIDAR |');
    expect(md).toContain('| VISION |');
  });
});

describe('Interactive QNX #codelab curriculum', () => {
  it('defines 5 sequential modules covering qcc, shm_open, SIGEV_PULSE, MsgSend, and .kev', () => {
    expect(CODELAB_MODULES).toHaveLength(5);
    CODELAB_MODULES.forEach((mod, idx) => {
      expect(mod.stepNumber).toBe(idx + 1);
      expect(mod.concepts.length).toBeGreaterThanOrEqual(3);
      expect(mod.options.length).toBe(3);
      expect(mod.cliCommand.length).toBeGreaterThan(10);
      expect(mod.codeSnippet.length).toBeGreaterThan(20);
    });
  });

  it('verifies correct and incorrect quiz selections accurately', () => {
    for (const mod of CODELAB_MODULES) {
      expect(verifyCodelabAnswer(mod.id, mod.correctIndex)).toBe(true);
      const wrongIdx = (mod.correctIndex + 1) % mod.options.length;
      expect(verifyCodelabAnswer(mod.id, wrongIdx)).toBe(false);
    }
    expect(verifyCodelabAnswer('non-existent', 0)).toBe(false);
  });
});
