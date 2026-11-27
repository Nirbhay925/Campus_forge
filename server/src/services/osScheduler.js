const { pool } = require('../config/db');

/**
 * ==============================================================================
 * CAMPUSFORGE: OPERATING SYSTEM SCHEDULER, AGING & PROCESS REAPER ENGINE
 * ==============================================================================
 * Implements real OS scheduling & process lifecycle principles:
 * 
 * 1. MULTI-LEVEL FEEDBACK QUEUE (MLFQ):
 *    - Queue 0 (Highest / Urgent): Time Quantum = 48 Hours. (Base Priority: 80)
 *    - Queue 1 (Standard): Time Quantum = 96 Hours. (Base Priority: 50)
 *    - Queue 2 (Low / Background): Time Quantum = 240 Hours. (Base Priority: 20)
 * 
 * 2. DYNAMIC AGING ALGORITHM (Anti-Starvation):
 *    Popular jobs get hundreds of student clicks. Niche / core jobs (like DRDO
 *    Embedded Systems) receive 0 clicks and would starve indefinitely.
 *    The Aging Boost mathematically amplifies neglected jobs:
 *      AgingBoost = alpha * (WaitTimeHours / LifespanHours) * (1 / (1 + ApplyClicks))
 * 
 * 3. PERIODIC PRIORITY BOOST (MLFQ Rule 5):
 *    After epoch interval S (or when starvation counter exceeds threshold),
 *    neglected jobs in Q2 are boosted back to Queue 0 to prevent starvation.
 * 
 * 4. PROCESS TTL TERMINATION / ZOMBIE REAPING (Auto-Expiry):
 *    When an internship's validity (deadline) expires, the OS process reaper
 *    terminates it (`verification_status = 'EXPIRED'`), removes its scheduling
 *    priority (`final_priority_score = 0`), logs `TTL_EXPIRED_TERMINATE`,
 *    and immediately deletes it from the student feed view.
 * ==============================================================================
 */

const QUEUE_CONFIG = {
    0: { name: 'Queue 0: Urgent / Fresh (48h Quantum)', quantumHours: 48, baseScore: 80.0 },
    1: { name: 'Queue 1: Standard Active (96h Quantum)', quantumHours: 96, baseScore: 50.0 },
    2: { name: 'Queue 2: Background / Niche (240h Quantum)', quantumHours: 240, baseScore: 20.0 }
};

/**
 * Calculates Dynamic Aging Boost score [0.00 to 50.00]
 */
function calculateAgingBoost(waitTimeHours, lifespanHours, applyClicks) {
    const alpha = 50.0; // Maximum boost weight
    const safeLifespan = Math.max(24.0, lifespanHours || 336.0);
    const safeWait = Math.max(0.0, waitTimeHours || 0.0);
    const safeClicks = Math.max(0, applyClicks || 0);

    const urgencyRatio = Math.min(1.0, safeWait / safeLifespan);
    const starvationFactor = 1.0 / (1.0 + safeClicks);

    const boost = alpha * urgencyRatio * starvationFactor;
    return parseFloat(Math.min(50.0, boost).toFixed(2));
}

/**
 * Computes Final Priority Score [0.00 to 100.00]
 */
function computeFinalPriorityScore(currentQueue, agingBoostScore) {
    const queueBase = QUEUE_CONFIG[currentQueue] ? QUEUE_CONFIG[currentQueue].baseScore : 50.0;
    const finalScore = queueBase + (parseFloat(agingBoostScore) || 0.0);
    return parseFloat(Math.min(100.0, finalScore).toFixed(2));
}

/**
 * OS Process Reaper: Auto-terminates internships whose validity/deadline has passed.
 * Transitions them to `EXPIRED`, zeros out MLFQ queue score, and logs `TTL_EXPIRED_TERMINATE`.
 * Can accept an active transaction connection or use the pool directly.
 */
async function reapExpiredInternships(externalConnection = null) {
    let connection = externalConnection;
    const ownConnection = !externalConnection;

    try {
        if (ownConnection) {
            connection = await pool.getConnection();
            await connection.beginTransaction();
        }

        const [expiredDrives] = await connection.query(`
            SELECT i.id, i.title, i.company_name, i.deadline,
                   COALESCE(s.current_queue, 1) AS current_queue,
                   COALESCE(s.aging_boost_score, 0.00) AS aging_boost_score
            FROM internships i
            LEFT JOIN mlfq_scheduler_state s ON i.id = s.internship_id
            WHERE i.verification_status IN ('VERIFIED', 'PENDING')
              AND i.deadline IS NOT NULL
              AND i.deadline <= NOW()
        `);

        if (expiredDrives.length === 0) {
            if (ownConnection) await connection.commit();
            return { expiredCount: 0, reapedDrives: [] };
        }

        const expiredIds = expiredDrives.map(d => d.id);

        // 1. Terminate process state: mark as EXPIRED (auto-removed from student view)
        await connection.query(
            `UPDATE internships SET verification_status = 'EXPIRED' WHERE id IN (?)`,
            [expiredIds]
        );

        // 2. Evict from active MLFQ ready queues
        await connection.query(
            `UPDATE mlfq_scheduler_state 
             SET current_queue = 2, quantum_remaining_hours = 0, final_priority_score = 0.00, last_state_change = CURRENT_TIMESTAMP
             WHERE internship_id IN (?)`,
            [expiredIds]
        );

        // 3. Record immutable OS termination event in scheduler_audit_logs
        for (const drive of expiredDrives) {
            const deadlineStr = drive.deadline ? new Date(drive.deadline).toISOString().slice(0, 16).replace('T', ' ') : 'Unknown';
            await connection.query(
                `INSERT INTO scheduler_audit_logs
                 (internship_id, action_type, old_queue, new_queue, aging_score_applied, reason)
                 VALUES (?, 'TTL_EXPIRED_TERMINATE', ?, 2, ?, ?)`,
                [
                    drive.id,
                    drive.current_queue,
                    drive.aging_boost_score,
                    `Process TTL Expired (Validity ended at ${deadlineStr}): Auto-terminated and removed from student view`
                ]
            );
        }

        if (ownConnection) await connection.commit();

        console.log(`[OS Reaper] Auto-terminated ${expiredDrives.length} expired internship(s): ${expiredDrives.map(d => d.company_name).join(', ')}`);

        return {
            expiredCount: expiredDrives.length,
            reapedDrives: expiredDrives.map(d => ({
                id: d.id,
                company_name: d.company_name,
                title: d.title,
                deadline: d.deadline
            }))
        };
    } catch (error) {
        if (ownConnection && connection) await connection.rollback();
        console.error('[OS Reaper] Error reaping expired internships:', error.message);
        throw error;
    } finally {
        if (ownConnection && connection) connection.release();
    }
}

/**
 * Executes an Operating System MLFQ + Aging + Reaper scheduling tick.
 */
async function runSchedulingCycle(options = {}) {
    const timeStepHours = options.timeStepHours || 24;
    const forceEpochBoost = options.forceEpochBoost || false;
    const starvationThreshold = options.starvationThreshold || 3;

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // STEP 0: Reap all expired internships first (Process Termination)
        const reapResult = await reapExpiredInternships(connection);

        // STEP 1: Fetch all active verified opportunities and their MLFQ states
        const [drives] = await connection.query(`
            SELECT 
                i.id AS internship_id,
                i.title,
                i.company_name,
                i.created_at,
                i.deadline,
                s.current_queue,
                s.quantum_remaining_hours,
                s.total_impressions,
                s.apply_clicks,
                s.starvation_counter,
                s.aging_boost_score,
                s.final_priority_score
            FROM internships i
            JOIN mlfq_scheduler_state s ON i.id = s.internship_id
            WHERE i.verification_status = 'VERIFIED'
              AND (i.deadline IS NULL OR i.deadline > NOW())
        `);

        const telemetryEvents = [];
        let demotionsCount = 0;
        let promotionsCount = 0;

        const now = new Date();

        for (const drive of drives) {
            let currentQueue = drive.current_queue;
            let quantumRemaining = drive.quantum_remaining_hours - timeStepHours;
            let starvationCounter = drive.starvation_counter;
            let actionType = null;
            let oldQueue = currentQueue;
            let newQueue = currentQueue;
            let reason = '';

            const createdAt = new Date(drive.created_at);
            const waitTimeHours = Math.max(1, (now - createdAt) / (1000 * 60 * 60));

            let lifespanHours = 336; // Default 14 days
            if (drive.deadline) {
                const deadlineDate = new Date(drive.deadline);
                lifespanHours = Math.max(24, (deadlineDate - createdAt) / (1000 * 60 * 60));
            }

            if (drive.apply_clicks === 0) {
                starvationCounter += 1;
            } else {
                starvationCounter = Math.max(0, starvationCounter - 1);
            }

            // Calculate Dynamic Aging Boost
            const newAgingBoost = calculateAgingBoost(waitTimeHours, lifespanHours, drive.apply_clicks);

            // ==============================================================
            // MLFQ STATE MACHINE TRANSITION RULES:
            // ==============================================================

            // RULE A: STARVATION RESCUE / PRIORITY BOOST (MLFQ Rule 5)
            if (currentQueue === 2 && (starvationCounter >= starvationThreshold || forceEpochBoost)) {
                newQueue = 0;
                quantumRemaining = QUEUE_CONFIG[0].quantumHours;
                starvationCounter = 0;
                actionType = forceEpochBoost ? 'PRIORITY_BOOST_CYCLE' : 'STARVATION_RESCUE';
                reason = forceEpochBoost
                    ? 'Global Epoch Priority Boost (MLFQ Rule 5): Starved opportunity promoted to Q0'
                    : `Starvation Counter reached ${drive.starvation_counter} with 0 clicks: Rescued to Q0`;
                promotionsCount++;
            }
            // RULE A2: DYNAMIC AGING PROMOTION (Q1 -> Q0 when aging boost is high)
            else if (currentQueue === 1 && newAgingBoost >= 25.0 && drive.apply_clicks <= 1) {
                newQueue = 0;
                quantumRemaining = QUEUE_CONFIG[0].quantumHours;
                actionType = 'AGING_PROMOTION';
                reason = `Aging Boost reached ${newAgingBoost.toFixed(1)} with low engagement: Promoted Q1 -> Q0`;
                promotionsCount++;
            }
            // RULE B: QUANTUM EXPIRATION DEMOTION Q0 -> Q1
            else if (currentQueue === 0 && quantumRemaining <= 0) {
                newQueue = 1;
                quantumRemaining = QUEUE_CONFIG[1].quantumHours;
                actionType = 'QUANTUM_EXPIRE_DEMOTE';
                reason = `Quantum expired in Q0 (${QUEUE_CONFIG[0].quantumHours}h consumed): Demoted to Q1`;
                demotionsCount++;
            }
            // RULE C: QUANTUM EXPIRATION DEMOTION Q1 -> Q2
            else if (currentQueue === 1 && quantumRemaining <= 0) {
                newQueue = 2;
                quantumRemaining = QUEUE_CONFIG[2].quantumHours;
                actionType = 'QUANTUM_EXPIRE_DEMOTE';
                reason = `Quantum expired in Q1 (${QUEUE_CONFIG[1].quantumHours}h consumed): Demoted to Q2`;
                demotionsCount++;
            }

            const newFinalScore = computeFinalPriorityScore(newQueue, newAgingBoost);

            await connection.query(`
                UPDATE mlfq_scheduler_state
                SET current_queue = ?,
                    quantum_remaining_hours = ?,
                    starvation_counter = ?,
                    aging_boost_score = ?,
                    final_priority_score = ?,
                    last_state_change = CURRENT_TIMESTAMP
                WHERE internship_id = ?
            `, [newQueue, Math.max(0, quantumRemaining), starvationCounter, newAgingBoost, newFinalScore, drive.internship_id]);

            if (actionType) {
                await connection.query(`
                    INSERT INTO scheduler_audit_logs 
                    (internship_id, action_type, old_queue, new_queue, aging_score_applied, reason)
                    VALUES (?, ?, ?, ?, ?, ?)
                `, [drive.internship_id, actionType, oldQueue, newQueue, newAgingBoost, reason]);

                telemetryEvents.push({
                    internshipId: drive.internship_id,
                    company: drive.company_name,
                    title: drive.title,
                    actionType,
                    oldQueue,
                    newQueue,
                    agingScore: newAgingBoost,
                    finalScore: newFinalScore,
                    reason
                });
            }
        }

        await connection.commit();

        return {
            success: true,
            totalEvaluated: drives.length,
            expiredReapedCount: reapResult.expiredCount,
            reapedDrives: reapResult.reapedDrives,
            timeStepHoursSimulated: timeStepHours,
            promotionsCount,
            demotionsCount,
            telemetryEvents
        };

    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Error in runSchedulingCycle:', error);
        throw error;
    } finally {
        if (connection) connection.release();
    }
}

/**
 * Returns comprehensive OS dashboard metrics for TPO & examiners:
 * - Queue distribution counts (Q0, Q1, Q2)
 * - Starving opportunities list
 * - Recently expired/auto-reaped processes
 * - Audit logs history
 */
async function getOSDashboardTelemetry() {
    // 1. Queue distribution counts (Active VERIFIED only)
    const [queueDist] = await pool.query(`
        SELECT 
            current_queue,
            COUNT(*) AS total_jobs,
            AVG(aging_boost_score) AS avg_aging_boost,
            AVG(final_priority_score) AS avg_priority
        FROM mlfq_scheduler_state s
        JOIN internships i ON s.internship_id = i.id
        WHERE i.verification_status = 'VERIFIED'
          AND (i.deadline IS NULL OR i.deadline > NOW())
        GROUP BY current_queue
        ORDER BY current_queue ASC
    `);

    // 2. Starving Opportunities (0 or low clicks receiving aging boosts)
    const [starvingJobs] = await pool.query(`
        SELECT 
            i.id,
            i.title,
            i.company_name,
            i.eligible_branches,
            i.eligible_batches,
            i.deadline,
            s.current_queue,
            s.quantum_remaining_hours,
            s.starvation_counter,
            s.apply_clicks,
            s.aging_boost_score,
            s.final_priority_score
        FROM internships i
        JOIN mlfq_scheduler_state s ON i.id = s.internship_id
        WHERE i.verification_status = 'VERIFIED'
          AND (i.deadline IS NULL OR i.deadline > NOW())
        ORDER BY s.aging_boost_score DESC, s.starvation_counter DESC
        LIMIT 10
    `);

    // 3. Auto-expired / reaped internships count & recent list
    const [expiredCountRows] = await pool.query(`
        SELECT COUNT(*) AS total_expired FROM internships WHERE verification_status = 'EXPIRED'
    `);
    const [recentExpiredJobs] = await pool.query(`
        SELECT id, title, company_name, source, eligible_batches, deadline
        FROM internships
        WHERE verification_status = 'EXPIRED'
        ORDER BY deadline DESC
        LIMIT 10
    `);

    // 4. Recent 25 Audit Log records
    const [auditLogs] = await pool.query(`
        SELECT 
            a.id,
            a.internship_id,
            i.company_name,
            i.title,
            a.action_type,
            a.old_queue,
            a.new_queue,
            a.aging_score_applied,
            a.reason,
            a.executed_at
        FROM scheduler_audit_logs a
        JOIN internships i ON a.internship_id = i.id
        ORDER BY a.executed_at DESC, a.id DESC
        LIMIT 25
    `);

    return {
        queueConfig: QUEUE_CONFIG,
        queueDistribution: queueDist,
        starvingJobs,
        expiredCount: expiredCountRows[0]?.total_expired || 0,
        recentExpiredJobs,
        recentAuditLogs: auditLogs
    };
}

module.exports = {
    calculateAgingBoost,
    computeFinalPriorityScore,
    reapExpiredInternships,
    runSchedulingCycle,
    getOSDashboardTelemetry,
    QUEUE_CONFIG
};
