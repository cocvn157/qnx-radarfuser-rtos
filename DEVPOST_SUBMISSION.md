# QnxRadarFuser — Devpost Submission Packet

## Project Name
**QnxRadarFuser** (`qnx-radarfuser-rtos`)

## Tagline
QNX Neutrino 8.0 Deterministic 100 Hz Radar-LiDAR-Vision Sensor Fusion, ISO 26262 ASIL-D 2-of-3 Safety Voter & Interactive `#codelab`

## Hackathon Track & Prize Targets
- **Primary Category:** Category 2 — **Automotive & Mobility**
- **Bonus Tracks:** **Best Codelab** (`#codelab` interactive 5-module QNX RTOS guide) & **Best QNX Tech** (`qnx-target/` QNX SDP 8.0 C11 target)

## Links
- **GitHub Repository:** https://github.com/cocvn157/qnx-radarfuser-rtos
- **Live Interactive Workbench:** https://cocvn157.github.io/qnx-radarfuser-rtos/
- **Live QNX 8.0 Codelab (`#codelab`):** https://cocvn157.github.io/qnx-radarfuser-rtos/#codelab
- **HD Demo Video (1280x720 H.264):** https://cdn.jsdelivr.net/gh/cocvn157/qnx-radarfuser-rtos@media/qnx-radarfuser-demo.mp4

---

## Inspiration
Autonomous emergency braking (AEB) cannot rely on a single perception modality or best-effort scheduling. Rain occludes monocular vision, RF multipath or stale bus frames can corrupt 77 GHz radar, and priority inversion between sensor ingest and brake actuation can blow a `10 ms` (100 Hz) deadline. **QnxRadarFuser** demonstrates how QNX Neutrino 8.0 lockless shared memory, `CLOCK_MONOTONIC` pulses, `PTHREAD_PRIO_PROTECT` priority ceilings, and an ISO 26262 ASIL-D `2-of-3` TTC voter keep ADAS perception deterministic under fault conditions.

## What It Does
1. **Top-Down Polar Sensor Cone & TTC Schematic:** Renders 77 GHz Radar, 128-beam LiDAR, and Mono Vision detection cones, live E2E status, fused Time-To-Collision, and AEB deceleration envelopes across three proving-ground scenarios (`Highway Cut-In 110 km/h`, `Pedestrian Occlusion Rain`, `Radar Spoof / Stale Frame Fault`).
2. **AUTOSAR E2E Profile 5 & 2-of-3 Plausibility Voter:** Checks CRC-16-CCITT (`0x1021`), `DataID`, 8-bit alive counter wraparound, and `25,000 us` staleness bounds before voting on TTC within `0.35 s`.
3. **`.kev` Priority-Inheritance Gantt Trace:** Visualizes `PRI 24` Sensor Ingest -> `PRI 30` Fusion Voter -> `PRI 32` AEB Actuator across a `10,000 us` budget, toggling live between `PTHREAD_PRIO_INHERIT` and `PTHREAD_PRIO_PROTECT` priority ceiling (`0 us` inversion).
4. **Interactive Fault Injection & Audit Export:** Inject radar staleness, E2E CRC mismatch, and LiDAR drop, then export `.kev` JSON traces or ISO 26262 Markdown audit reports.
5. **5-Module QNX Neutrino 8.0 `#codelab`:** Guides developers through `qcc` + `usemsg`, `/dev/shmem` double-buffered rings, `SIGEV_PULSE_INIT` 100 Hz timers, `MsgSend` priority ceilings, and `.kev` fault debugging with interactive checks.

## Honest Architecture Scope
- **`qnx-target/`** provides genuine C11 QNX Neutrino 8.0 source (`radarfuser_qnx.c`, `Makefile`, `radarfuser.use`) for `qcc` cross-compilation (`aarch64le` / `x86_64`).
- **`src/shared/` & `src/web/`** run a strict TypeScript mirror of the C11 state machine and `.kev` trace model in the browser so judges can verify every fault and timing scenario immediately without QNX hardware.
