import {
  DEFAULT_FAULT_CONFIG,
  FUSION_SCENARIOS,
  exportKevTraceJson,
  getScenarioById,
  runScenarioWithFaults,
  type ScenarioId,
} from '../shared/scenarios';

function main() {
  const argScenario = process.argv[2] as ScenarioId | undefined;
  const useCeiling = process.argv.includes('--prio-ceiling');
  const scenario = argScenario
    ? getScenarioById(argScenario)
    : FUSION_SCENARIOS[0];

  const result = runScenarioWithFaults(scenario, {
    ...DEFAULT_FAULT_CONFIG,
    enablePriorityCeiling: useCeiling,
  });

  process.stdout.write(`${exportKevTraceJson(scenario, result)}\n`);
}

main();
