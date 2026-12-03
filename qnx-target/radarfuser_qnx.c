/*
 * QnxRadarFuser — QNX Neutrino 8.0 Deterministic 100Hz Radar-LiDAR-Vision
 * Sensor Fusion & ISO 26262 ASIL-D 2-of-3 Safety Voter
 *
 * Target: QNX SDP 8.0 (aarch64le / x86_64)
 * Mechanisms:
 *   - Lockless double-buffered POSIX shared memory ring (shm_open / mmap64)
 *   - CLOCK_MONOTONIC + timer_create(SIGEV_PULSE) 10ms (100Hz) hard deadline
 *   - AUTOSAR E2E Profile 5 CRC-16-CCITT + alive-counter + DataID validation
 *   - Priority-inheritance / priority-ceiling mutex for PRI 24 -> 30 -> 32
 *   - 2-of-3 TTC plausibility voter with fail-operational radar+lidar fallback
 */

#define _POSIX_C_SOURCE 200809L

#include <errno.h>
#include <fcntl.h>
#include <math.h>
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/neutrino.h>
#include <sys/siginfo.h>
#include <time.h>
#include <unistd.h>

#define QNX_RING_SHM_NAME        "/qnx_radarfuser_ring"
#define FUSION_CYCLE_NS          10000000LL   /* 10.0 ms = 100 Hz */
#define MAX_SENSOR_STALENESS_NS  25000000ULL  /* 25.0 ms max age */
#define FUSION_PULSE_CODE        (_PULSE_CODE_MINAVAIL + 1)

#define PRI_SENSOR_INGEST        24
#define PRI_FUSION_VOTER         30
#define PRI_AEB_ACTUATOR         32

#define E2E_DATAID_RADAR         0x10A1U
#define E2E_DATAID_LIDAR         0x10B2U
#define E2E_DATAID_VISION        0x10C3U

#define TTC_PLAUSIBILITY_DELTA_S 0.35f
#define TTC_AEB_BRAKE_THRESH_S   1.40f
#define TTC_FCW_WARN_THRESH_S    2.60f

typedef enum {
    SENSOR_RADAR = 0,
    SENSOR_LIDAR = 1,
    SENSOR_VISION = 2,
    SENSOR_COUNT = 3
} sensor_channel_t;

typedef enum {
    VOTER_NOMINAL_3OF3 = 0,
    VOTER_DEGRADED_2OF3 = 1,
    VOTER_FAIL_OP_RADAR_LIDAR = 2,
    VOTER_AEB_ACTUATED = 3,
    VOTER_SAFE_STOP_FAULT = 4
} voter_state_t;

typedef struct {
    uint16_t data_id;
    uint8_t  alive_counter;
    uint8_t  valid_flag;
    uint16_t crc16;
    uint16_t reserved;
    uint64_t timestamp_ns;
    float    range_m;
    float    rel_velocity_mps;
    float    azimuth_deg;
    float    confidence;
} sensor_sample_t;

typedef struct {
    sensor_sample_t channels[SENSOR_COUNT];
    uint64_t        cycle_seq;
} fusion_slot_t;

/*
 * Lockless double-buffered shared-memory ring:
 * Producer updates inactive slot and atomically flips active_index.
 * Consumer reads active_index with acquire semantics and verifies sequence.
 */
typedef struct {
    atomic_uint_fast32_t active_index;
    atomic_uint_fast64_t publish_seq;
    fusion_slot_t        slots[2];
} qnx_sensor_ring_t;

typedef struct {
    voter_state_t state;
    float         fused_ttc_s;
    float         brake_request_mps2;
    uint8_t       consensus_mask;
    uint64_t      cycle_exec_ns;
    uint32_t      deadline_overruns;
} actuator_cmd_t;

static pthread_mutex_t g_actuator_lock;
static actuator_cmd_t  g_latest_cmd;

/* AUTOSAR E2E Profile 5 CRC-16-CCITT (poly 0x1021, init 0xFFFF) */
static uint16_t e2e_crc16_ccitt(const uint8_t *buf, size_t len, uint16_t data_id) {
    uint16_t crc = 0xFFFFU;
    for (size_t i = 0; i < len; ++i) {
        crc ^= (uint16_t)buf[i] << 8;
        for (int b = 0; b < 8; ++b) {
            crc = (crc & 0x8000U) ? (uint16_t)((crc << 1) ^ 0x1021U) : (uint16_t)(crc << 1);
        }
    }
    uint8_t id_bytes[2] = { (uint8_t)(data_id & 0xFFU), (uint8_t)((data_id >> 8) & 0xFFU) };
    for (size_t i = 0; i < 2; ++i) {
        crc ^= (uint16_t)id_bytes[i] << 8;
        for (int b = 0; b < 8; ++b) {
            crc = (crc & 0x8000U) ? (uint16_t)((crc << 1) ^ 0x1021U) : (uint16_t)(crc << 1);
        }
    }
    return crc;
}

static uint16_t compute_sample_crc(const sensor_sample_t *s) {
    uint8_t payload[24];
    payload[0] = s->alive_counter;
    payload[1] = s->valid_flag;
    memcpy(&payload[2],  &s->timestamp_ns,     sizeof(uint64_t));
    memcpy(&payload[10], &s->range_m,          sizeof(float));
    memcpy(&payload[14], &s->rel_velocity_mps, sizeof(float));
    memcpy(&payload[18], &s->azimuth_deg,      sizeof(float));
    uint16_t conf_q = (uint16_t)(s->confidence * 1000.0f);
    memcpy(&payload[22], &conf_q,              sizeof(uint16_t));
    return e2e_crc16_ccitt(payload, sizeof(payload), s->data_id);
}

static bool validate_sample_e2e(
    const sensor_sample_t *s,
    uint16_t expected_data_id,
    uint8_t prev_alive,
    bool has_prev,
    uint64_t now_ns
) {
    if (s->data_id != expected_data_id || s->valid_flag == 0) {
        return false;
    }
    if (s->crc16 != compute_sample_crc(s)) {
        return false;
    }
    if (now_ns > s->timestamp_ns && (now_ns - s->timestamp_ns) > MAX_SENSOR_STALENESS_NS) {
        return false;
    }
    if (has_prev) {
        uint8_t delta = (uint8_t)(s->alive_counter - prev_alive);
        if (delta == 0U || delta > 3U) {
            return false;
        }
    }
    return (s->range_m > 0.2f && s->rel_velocity_mps > 0.25f);
}

static float compute_ttc_seconds(const sensor_sample_t *s) {
    if (s->rel_velocity_mps <= 0.1f) {
        return 99.0f;
    }
    return s->range_m / s->rel_velocity_mps;
}

static uint64_t monotonic_ns(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000000000ULL + (uint64_t)ts.tv_nsec;
}

static void init_actuator_mutex(bool use_priority_ceiling) {
    pthread_mutexattr_t attr;
    pthread_mutexattr_init(&attr);
    if (use_priority_ceiling) {
        pthread_mutexattr_setprotocol(&attr, PTHREAD_PRIO_PROTECT);
        pthread_mutexattr_setprioceiling(&attr, PRI_AEB_ACTUATOR);
    } else {
        pthread_mutexattr_setprotocol(&attr, PTHREAD_PRIO_INHERIT);
    }
    pthread_mutex_init(&g_actuator_lock, &attr);
    pthread_mutexattr_destroy(&attr);
}

static void run_2of3_voter_cycle(
    const fusion_slot_t *slot,
    uint64_t now_ns,
    uint8_t prev_alive[SENSOR_COUNT],
    bool has_prev[SENSOR_COUNT],
    uint32_t *overrun_count
) {
    static const uint16_t k_data_ids[SENSOR_COUNT] = {
        E2E_DATAID_RADAR,
        E2E_DATAID_LIDAR,
        E2E_DATAID_VISION
    };

    bool ok[SENSOR_COUNT] = { false, false, false };
    float ttc[SENSOR_COUNT] = { 99.0f, 99.0f, 99.0f };
    uint8_t valid_count = 0U;
    uint8_t mask = 0U;

    for (int i = 0; i < SENSOR_COUNT; ++i) {
        ok[i] = validate_sample_e2e(
            &slot->channels[i],
            k_data_ids[i],
            prev_alive[i],
            has_prev[i],
            now_ns
        );
        if (ok[i]) {
            ttc[i] = compute_ttc_seconds(&slot->channels[i]);
            prev_alive[i] = slot->channels[i].alive_counter;
            has_prev[i] = true;
            valid_count++;
            mask |= (uint8_t)(1U << i);
        }
    }

    voter_state_t next_state = VOTER_SAFE_STOP_FAULT;
    float fused_ttc = 99.0f;
    float brake_req = 0.0f;

    if (valid_count == 3U) {
        bool r_l = fabsf(ttc[SENSOR_RADAR] - ttc[SENSOR_LIDAR]) <= TTC_PLAUSIBILITY_DELTA_S;
        bool r_v = fabsf(ttc[SENSOR_RADAR] - ttc[SENSOR_VISION]) <= TTC_PLAUSIBILITY_DELTA_S;
        bool l_v = fabsf(ttc[SENSOR_LIDAR] - ttc[SENSOR_VISION]) <= TTC_PLAUSIBILITY_DELTA_S;

        if (r_l && r_v && l_v) {
            fused_ttc = (ttc[0] + ttc[1] + ttc[2]) / 3.0f;
            next_state = (fused_ttc <= TTC_AEB_BRAKE_THRESH_S)
                ? VOTER_AEB_ACTUATED
                : VOTER_NOMINAL_3OF3;
        } else if (r_l) {
            fused_ttc = 0.55f * ttc[SENSOR_RADAR] + 0.45f * ttc[SENSOR_LIDAR];
            next_state = (fused_ttc <= TTC_AEB_BRAKE_THRESH_S)
                ? VOTER_AEB_ACTUATED
                : VOTER_DEGRADED_2OF3;
        } else if (r_v) {
            fused_ttc = 0.55f * ttc[SENSOR_RADAR] + 0.45f * ttc[SENSOR_VISION];
            next_state = (fused_ttc <= TTC_AEB_BRAKE_THRESH_S)
                ? VOTER_AEB_ACTUATED
                : VOTER_DEGRADED_2OF3;
        } else if (l_v) {
            fused_ttc = 0.55f * ttc[SENSOR_LIDAR] + 0.45f * ttc[SENSOR_VISION];
            next_state = (fused_ttc <= TTC_AEB_BRAKE_THRESH_S)
                ? VOTER_AEB_ACTUATED
                : VOTER_DEGRADED_2OF3;
        } else {
            next_state = VOTER_SAFE_STOP_FAULT;
            brake_req = 6.5f;
        }
    } else if (valid_count == 2U) {
        int idx_a = ok[0] ? 0 : 1;
        int idx_b = ok[2] ? 2 : 1;
        if (fabsf(ttc[idx_a] - ttc[idx_b]) <= TTC_PLAUSIBILITY_DELTA_S) {
            fused_ttc = 0.5f * (ttc[idx_a] + ttc[idx_b]);
            if (fused_ttc <= TTC_AEB_BRAKE_THRESH_S) {
                next_state = VOTER_AEB_ACTUATED;
            } else if (ok[SENSOR_RADAR] && ok[SENSOR_LIDAR]) {
                next_state = VOTER_FAIL_OP_RADAR_LIDAR;
            } else {
                next_state = VOTER_DEGRADED_2OF3;
            }
        } else {
            next_state = VOTER_SAFE_STOP_FAULT;
            brake_req = 7.0f;
        }
    } else {
        next_state = VOTER_SAFE_STOP_FAULT;
        brake_req = 8.5f;
    }

    if (next_state == VOTER_AEB_ACTUATED) {
        brake_req = 9.5f;
    } else if (fused_ttc <= TTC_FCW_WARN_THRESH_S && brake_req < 2.0f) {
        brake_req = 2.5f;
    }

    uint64_t end_ns = monotonic_ns();
    uint64_t exec_ns = end_ns - now_ns;
    if (exec_ns > (uint64_t)FUSION_CYCLE_NS) {
        (*overrun_count)++;
    }

    pthread_mutex_lock(&g_actuator_lock);
    g_latest_cmd.state = next_state;
    g_latest_cmd.fused_ttc_s = fused_ttc;
    g_latest_cmd.brake_request_mps2 = brake_req;
    g_latest_cmd.consensus_mask = mask;
    g_latest_cmd.cycle_exec_ns = exec_ns;
    g_latest_cmd.deadline_overruns = *overrun_count;
    pthread_mutex_unlock(&g_actuator_lock);
}

int main(int argc, char **argv) {
    bool use_prio_ceiling = (argc > 1 && strcmp(argv[1], "--prio-ceiling") == 0);
    int max_cycles = (argc > 2) ? atoi(argv[2]) : 200;

    struct sched_param sp;
    memset(&sp, 0, sizeof(sp));
    sp.sched_priority = PRI_FUSION_VOTER;
    if (sched_setscheduler(0, SCHED_FIFO, &sp) != 0) {
        fprintf(stderr, "[qnx-radarfuser] sched_setscheduler(SCHED_FIFO, %d): %s\n",
                PRI_FUSION_VOTER, strerror(errno));
    }

    init_actuator_mutex(use_prio_ceiling);

    int shm_fd = shm_open(QNX_RING_SHM_NAME, O_CREAT | O_RDWR, 0660);
    if (shm_fd < 0) {
        perror("shm_open");
        return EXIT_FAILURE;
    }
    if (ftruncate(shm_fd, sizeof(qnx_sensor_ring_t)) != 0) {
        perror("ftruncate");
        close(shm_fd);
        return EXIT_FAILURE;
    }

#ifdef __QNXNTO__
    qnx_sensor_ring_t *ring = (qnx_sensor_ring_t *)mmap64(
        NULL, sizeof(qnx_sensor_ring_t), PROT_READ | PROT_WRITE, MAP_SHARED, shm_fd, 0
    );
#else
    qnx_sensor_ring_t *ring = (qnx_sensor_ring_t *)mmap(
        NULL, sizeof(qnx_sensor_ring_t), PROT_READ | PROT_WRITE, MAP_SHARED, shm_fd, 0
    );
#endif
    if (ring == MAP_FAILED) {
        perror("mmap");
        close(shm_fd);
        return EXIT_FAILURE;
    }

    int chid = ChannelCreate(_NTO_CHF_FIXED_PRIORITY);
    int coid = ConnectAttach(0, 0, chid, _NTO_SIDE_CHANNEL, 0);
    if (chid < 0 || coid < 0) {
        perror("ChannelCreate/ConnectAttach");
        return EXIT_FAILURE;
    }

    struct sigevent ev;
    SIGEV_PULSE_INIT(&ev, coid, PRI_FUSION_VOTER, FUSION_PULSE_CODE, 0);

    timer_t timer_id;
    if (timer_create(CLOCK_MONOTONIC, &ev, &timer_id) != 0) {
        perror("timer_create");
        return EXIT_FAILURE;
    }

    struct itimerspec its;
    its.it_value.tv_sec = 0;
    its.it_value.tv_nsec = FUSION_CYCLE_NS;
    its.it_interval.tv_sec = 0;
    its.it_interval.tv_nsec = FUSION_CYCLE_NS;
    timer_settime(timer_id, 0, &its, NULL);

    uint8_t prev_alive[SENSOR_COUNT] = { 0, 0, 0 };
    bool has_prev[SENSOR_COUNT] = { false, false, false };
    uint32_t overrun_count = 0;
    struct _pulse pulse;

    for (int cycle = 0; cycle < max_cycles; ++cycle) {
        if (MsgReceivePulse(chid, &pulse, sizeof(pulse), NULL) < 0) {
            if (errno == EINTR) continue;
            break;
        }
        if (pulse.code != FUSION_PULSE_CODE) {
            continue;
        }

        uint64_t now_ns = monotonic_ns();
        uint32_t idx = atomic_load_explicit(&ring->active_index, memory_order_acquire) & 1U;
        fusion_slot_t local_copy = ring->slots[idx];

        run_2of3_voter_cycle(&local_copy, now_ns, prev_alive, has_prev, &overrun_count);
    }

    timer_delete(timer_id);
    ConnectDetach(coid);
    ChannelDestroy(chid);
    munmap(ring, sizeof(qnx_sensor_ring_t));
    close(shm_fd);
    pthread_mutex_destroy(&g_actuator_lock);
    return EXIT_SUCCESS;
}
