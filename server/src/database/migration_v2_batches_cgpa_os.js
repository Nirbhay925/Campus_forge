const { pool } = require('../config/db');

/**
 * Ensures database schema matches v2 requirements safely without dropping data:
 * 1. `students.cgpa` allows NULL (default NULL) so CGPA starts empty beforehand.
 * 2. `internships.eligible_batches` stores graduation/passout years ('ALL', '2028', '2027,2028', etc.).
 * 3. `internships.verification_status` supports 'EXPIRED' for OS TTL process termination.
 * 4. `scheduler_audit_logs.action_type` supports 'TTL_EXPIRED_TERMINATE'.
 */
async function ensureV2Schema() {
    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Allow NULL CGPA in students
        const [stuCols] = await connection.query("SHOW COLUMNS FROM students LIKE 'cgpa'");
        if (stuCols.length > 0 && stuCols[0].Null === 'NO') {
            await connection.query("ALTER TABLE students MODIFY COLUMN cgpa DECIMAL(4,2) NULL DEFAULT NULL");
        }

        // 2. Add eligible_batches column to internships if missing
        const [intCols] = await connection.query("SHOW COLUMNS FROM internships LIKE 'eligible_batches'");
        if (intCols.length === 0) {
            await connection.query(
                "ALTER TABLE internships ADD COLUMN eligible_batches VARCHAR(100) NOT NULL DEFAULT 'ALL' AFTER eligible_branches"
            );
            await connection.query("CREATE INDEX idx_internship_batches ON internships (eligible_batches)");
        }

        // 3. Ensure verification_status ENUM includes 'EXPIRED'
        const [statusCol] = await connection.query("SHOW COLUMNS FROM internships LIKE 'verification_status'");
        if (statusCol.length > 0 && !statusCol[0].Type.includes('EXPIRED')) {
            await connection.query(
                "ALTER TABLE internships MODIFY COLUMN verification_status ENUM('PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED') DEFAULT 'PENDING'"
            );
        }

        // 4. Ensure scheduler_audit_logs.action_type includes 'TTL_EXPIRED_TERMINATE'
        const [logCol] = await connection.query("SHOW COLUMNS FROM scheduler_audit_logs LIKE 'action_type'");
        if (logCol.length > 0 && !logCol[0].Type.includes('TTL_EXPIRED_TERMINATE')) {
            await connection.query(
                "ALTER TABLE scheduler_audit_logs MODIFY COLUMN action_type ENUM('QUANTUM_EXPIRE_DEMOTE', 'AGING_PROMOTION', 'STARVATION_RESCUE', 'PRIORITY_BOOST_CYCLE', 'TTL_EXPIRED_TERMINATE') NOT NULL"
            );
        }

        return true;
    } catch (err) {
        console.error('[Schema Migration] Error verifying v2 schema:', err.message);
        return false;
    } finally {
        if (connection) connection.release();
    }
}

module.exports = { ensureV2Schema };
