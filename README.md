# QnxRadarFuser

QNX Neutrino 8.0 deterministic 100 Hz Radar-LiDAR-Vision sensor fusion, ISO 26262 ASIL-D `2-of-3` Time-To-Collision (TTC) safety voter, AUTOSAR E2E Profile 5 guard, `.kev` priority-inheritance kernel trace workbench, and interactive `#codelab`.

- **Live Workbench:** https://cocvn157.github.io/qnx-radarfuser-rtos/
- **Interactive QNX #codelab:** https://cocvn157.github.io/qnx-radarfuser-rtos/#codelab
- **HD Demo Video:** https://cdn.jsdelivr.net/gh/cocvn157/qnx-radarfuser-rtos@media/qnx-radarfuser-demo.mp4

## Architecture

- `qnx-target/`: Native C11 QNX Neutrino 8.0 target (`radarfuser_qnx.c`, `Makefile`, `radarfuser.use`) implementing:
  - Lockless double-buffered POSIX shared-memory ring (`shm_open("/qnx_radarfuser_ring")`, `mmap64()`, `atomic_load_explicit(..., memory_order_acquire)`).
  - `ChannelCreate(_NTO_CHF_FIXED_PRIORITY)` + `SIGEV_PULSE_INIT` + `timer_create(CLOCK_MONOTONIC)` + `MsgReceivePulse()` for deterministic `10 ms` (100 Hz) deadline enforcement.
  - AUTOSAR E2E Profile 5 CRC-16-CCITT (`0x1021`, init `0xFFFF`), alive-counter sequence guard, and `25 ms` staleness gate.
  - `2-of-3` Radar + LiDAR + Vision TTC plausibility voter (`0.35 s` consensus window) with fail-operational fallback and `9.5 m/s²` AEB clamp.
  - Selectable `PTHREAD_PRIO_INHERIT` vs `PTHREAD_PRIO_PROTECT` (`--prio-ceiling`, PRI 32) actuator mutex protection.
- `src/shared/`: Pure TypeScript deterministic mirror (`fusionEngine.ts`, `scenarios.ts`, `codelab.ts`) verified by Vitest unit tests.
- `src/web/`: Dark automotive telemetry UI (`#0B0F17` / `#121826` / `#38BDF8`) with live polar sensor cone & TTC schematic, `.kev` microsecond priority-inheritance Gantt trace, fault-injection bench, and 5-module interactive `#codelab`.

## Local Development & Verification

```bash
npm.cmd install
npx.cmd tsc --noEmit
npx.cmd vitest run
npm.cmd run build
```

## Cross-Compiling QNX SDP 8.0 Target

```bash
source ~/qnx800/qnxsdp-env.sh
cd qnx-target
make aarch64
./radarfuser_qnx --prio-ceiling 500
```

## License

MIT — see [LICENSE](LICENSE).
