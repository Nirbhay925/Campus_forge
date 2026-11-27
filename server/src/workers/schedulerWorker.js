const { runSchedulingCycle, reapExpiredInternships } = require('../services/osScheduler');

/**
 * ==============================================================================
 * OPERATING SYSTEM SCHEDULER & PROCESS REAPER BACKGROUND WORKER
 * ==============================================================================
 * Simulates real OS hardware clock interrupts in the background:
 * 1. Reaper Timer (every 60s): Immediately terminates & removes internships
 *    whose deadline validity has expired (`verification_status = 'EXPIRED'`).
 * 2. MLFQ & Aging Tick (every 60m): Evaluates time quantum decay, demotions,
 *    starvation counters, dynamic aging boosts, and Rule 5 priority boosts.
 */

let reaperInterval = null;
let schedulerInterval = null;

function startSchedulerWorker({
    reapIntervalMs = 60 * 1000,       // Check expired validity every 60 seconds
    scheduleIntervalMs = 60 * 60 * 1000 // Run MLFQ quantum/aging tick every 1 hour
} = {}) {
    if (reaperInterval || schedulerInterval) {
        console.log('[OS Scheduler Worker] Already running.');
        return;
    }

    console.log(`[OS Scheduler Worker] Booting OS Kernel Threads (Reaper: ${reapIntervalMs / 1000}s, MLFQ Tick: ${scheduleIntervalMs / 1000}s)...`);

    // Run immediate startup reap + initial aging evaluation
    setTimeout(async () => {
        try {
            const res = await runSchedulingCycle({ timeStepHours: 0 });
            console.log(`[OS Boot Sync] Active Drives Evaluated: ${res.totalEvaluated}, Expired Reaped: ${res.expiredReapedCount}`);
        } catch (err) {
            console.error('[OS Boot Sync] Initial tick error:', err.message);
        }
    }, 2000);

    // 1. Fast Process Reaper Timer (Auto-deletes expired internships from student view)
    reaperInterval = setInterval(async () => {
        try {
            await reapExpiredInternships();
        } catch (err) {
            console.error('[OS Reaper Worker] Error:', err.message);
        }
    }, reapIntervalMs);

    // 2. MLFQ & Aging Clock Interrupt
    schedulerInterval = setInterval(async () => {
        try {
            console.log('[OS Scheduler Worker] Clock tick: running MLFQ & Aging cycle...');
            const results = await runSchedulingCycle({ timeStepHours: 1 });
            if (results.demotionsCount > 0 || results.promotionsCount > 0 || results.expiredReapedCount > 0) {
                console.log(`[OS Scheduler Worker] Transitions: ${results.promotionsCount} promoted, ${results.demotionsCount} demoted, ${results.expiredReapedCount} expired/reaped.`);
            }
        } catch (err) {
            console.error('[OS Scheduler Worker] Error executing clock tick:', err.message);
        }
    }, scheduleIntervalMs);
}

function stopSchedulerWorker() {
    if (reaperInterval) {
        clearInterval(reaperInterval);
        reaperInterval = null;
    }
    if (schedulerInterval) {
        clearInterval(schedulerInterval);
        schedulerInterval = null;
    }
    console.log('[OS Scheduler Worker] Stopped.');
}

module.exports = {
    startSchedulerWorker,
    stopSchedulerWorker
};
