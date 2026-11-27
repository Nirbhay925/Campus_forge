const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');
const {
    extractTextFromPDF,
    extractSkillsFromText,
    detectCGPAFromText
} = require('../services/resumeParser');
const { reapExpiredInternships } = require('../services/osScheduler');

// Mandatory default foundation skills for all Graphic Era students
const DEFAULT_SKILLS = ['C', 'C++', 'Python'];

/**
 * Helper: Ensures default skills (C, C++, Python) exist in master skills table
 * and are assigned to the student.
 */
async function ensureDefaultSkills(conn, studentUserId) {
    for (const skillName of DEFAULT_SKILLS) {
        let [rows] = await conn.query('SELECT id FROM skills WHERE skill_name = ?', [skillName]);
        let skillId;
        if (rows.length === 0) {
            const [ins] = await conn.query('INSERT INTO skills (skill_name, category) VALUES (?, ?)', [skillName, 'TECHNICAL']);
            skillId = ins.insertId;
        } else {
            skillId = rows[0].id;
        }
        await conn.query(
            `INSERT INTO student_skills (student_id, skill_id, proficiency_level, extracted_from_resume)
             VALUES (?, ?, 'INTERMEDIATE', FALSE)
             ON DUPLICATE KEY UPDATE student_id = student_id`,
            [studentUserId, skillId]
        );
    }
}

/**
 * Helper: Checks whether student's resume PDF exists on disk.
 */
function hasResumeFileOnDisk(studentUserId) {
    const filePath = path.join(__dirname, '../../uploads/resumes', `resume_${studentUserId}.pdf`);
    return fs.existsSync(filePath);
}

/**
 * ==============================================================================
 * 1. UPLOAD & PARSE RESUME (POST /api/students/resume)
 * ==============================================================================
 * - Saves raw PDF to disk (`uploads/resumes/resume_<id>.pdf`) so it persists
 * - Extracts plaintext + matches skills against canonical skills dictionary
 * - Guarantees default skills (C, C++, Python)
 * - Extracts CGPA from PDF ONLY if explicitly present; auto-fills CGPA if student's
 *   CGPA column is currently empty (NULL), never assumes a random fallback number!
 */
async function uploadAndParseResume(req, res) {
    if (!req.file) {
        return res.status(400).json({
            success: false,
            message: 'No resume file selected. Please select a valid .pdf file.'
        });
    }

    const studentUserId = req.user.id;

    let connection;
    try {
        // Save PDF file to disk for persistent in-app viewing
        const uploadDir = path.join(__dirname, '../../uploads/resumes');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        const savedFileName = `resume_${studentUserId}.pdf`;
        const filePath = path.join(uploadDir, savedFileName);
        fs.writeFileSync(filePath, req.file.buffer);

        let rawText = '';
        let parseSucceeded = true;
        try {
            rawText = await extractTextFromPDF(req.file.buffer);
        } catch (pdfErr) {
            console.warn('PDF parser warning:', pdfErr.message);
            parseSucceeded = false;
            rawText = '';
        }

        connection = await pool.getConnection();

        // Fetch master skills dictionary & student's current CGPA
        const [masterSkills] = await connection.query('SELECT id, skill_name, category FROM skills');
        const [stuRows] = await connection.query('SELECT cgpa FROM students WHERE user_id = ?', [studentUserId]);
        const currentCgpa = stuRows.length > 0 && stuRows[0].cgpa !== null ? parseFloat(stuRows[0].cgpa) : null;

        // Extract skills & explicit CGPA from PDF text
        const extractedSkills = extractSkillsFromText(rawText, masterSkills);
        const detectedCGPA = detectCGPAFromText(rawText);

        await connection.beginTransaction();

        // 1. Update resume text and persistent resume URL in `students`
        await connection.query(
            'UPDATE students SET resume_raw_text = ?, resume_url = ? WHERE user_id = ?',
            [rawText || null, '/api/students/resume/file', studentUserId]
        );

        // 2. If student's CGPA is empty (NULL) and PDF explicitly has CGPA, auto-fill from PDF!
        let cgpaAutoFilled = false;
        if (currentCgpa === null && detectedCGPA !== null) {
            await connection.query(
                'UPDATE students SET cgpa = ? WHERE user_id = ?',
                [detectedCGPA.toFixed(2), studentUserId]
            );
            cgpaAutoFilled = true;
        }

        // 3. Ensure default foundation skills (C, C++, Python) are guaranteed
        await ensureDefaultSkills(connection, studentUserId);

        // 4. Insert matched skills extracted from resume into `student_skills`
        if (extractedSkills.length > 0) {
            for (const skill of extractedSkills) {
                await connection.query(
                    `INSERT INTO student_skills (student_id, skill_id, proficiency_level, extracted_from_resume)
                     VALUES (?, ?, 'INTERMEDIATE', TRUE)
                     ON DUPLICATE KEY UPDATE extracted_from_resume = TRUE`,
                    [studentUserId, skill.id]
                );
            }
        }

        await connection.commit();

        const cgpaNote = cgpaAutoFilled
            ? ` Extracted CGPA (${detectedCGPA.toFixed(2)}) saved to your profile.`
            : (currentCgpa === null && detectedCGPA === null
                ? ' No CGPA found in PDF — please enter your CGPA manually before applying.'
                : '');

        const message = parseSucceeded
            ? `Resume PDF saved & parsed! Extracted ${extractedSkills.length} skill(s) alongside default skills (C, C++, Python).${cgpaNote}`
            : `Resume PDF saved! Could not read text layer from PDF (scanned/image PDF). Default skills (C, C++, Python) retained.${cgpaNote}`;

        return res.status(200).json({
            success: true,
            message,
            resume_url: '/api/students/resume/file',
            cgpaAutoFilled,
            extractedCGPA: detectedCGPA || null,
            suggestedCGPA: (!cgpaAutoFilled && detectedCGPA !== null && detectedCGPA !== currentCgpa) ? detectedCGPA : null,
            extractedSkills,
            totalSkillsFound: extractedSkills.length,
            resumeSummary: rawText ? rawText.trim().substring(0, 600) : ''
        });

    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Error in uploadAndParseResume:', error);
        return res.status(500).json({
            success: false,
            message: 'Error processing resume file: ' + error.message
        });
    } finally {
        if (connection) connection.release();
    }
}

/**
 * ==============================================================================
 * 2. GET STUDENT SKILLS (GET /api/students/skills)
 * ==============================================================================
 */
async function getStudentSkills(req, res) {
    try {
        const studentUserId = req.user.id;

        // Ensure default skills (C, C++, Python) are guaranteed for every student
        await ensureDefaultSkills(pool, studentUserId);

        const [skills] = await pool.query(
            `SELECT s.id, s.skill_name, s.category, ss.proficiency_level, ss.extracted_from_resume
             FROM student_skills ss
             JOIN skills s ON ss.skill_id = s.id
             WHERE ss.student_id = ?
             ORDER BY s.skill_name ASC`,
            [studentUserId]
        );

        return res.json({
            success: true,
            count: skills.length,
            skills
        });
    } catch (error) {
        console.error('Error fetching student skills:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error fetching skills.'
        });
    }
}

/**
 * ==============================================================================
 * 3. ADD SKILL MANUALLY (POST /api/students/skills)
 * ==============================================================================
 */
async function addSkillManually(req, res) {
    const { skill_name, proficiency_level } = req.body;
    const studentUserId = req.user.id;

    if (!skill_name || skill_name.trim().length === 0) {
        return res.status(400).json({
            success: false,
            message: 'Please provide a skill name.'
        });
    }

    try {
        const cleanSkill = skill_name.trim();

        let [skillRows] = await pool.query('SELECT id, skill_name FROM skills WHERE skill_name = ?', [cleanSkill]);
        let skillId;

        if (skillRows.length === 0) {
            const [insertRes] = await pool.query('INSERT INTO skills (skill_name, category) VALUES (?, ?)', [cleanSkill, 'TECHNICAL']);
            skillId = insertRes.insertId;
        } else {
            skillId = skillRows[0].id;
        }

        const level = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'].includes(proficiency_level) ? proficiency_level : 'INTERMEDIATE';
        await pool.query(
            `INSERT INTO student_skills (student_id, skill_id, proficiency_level, extracted_from_resume)
             VALUES (?, ?, ?, FALSE)
             ON DUPLICATE KEY UPDATE proficiency_level = VALUES(proficiency_level)`,
            [studentUserId, skillId, level]
        );

        return res.status(201).json({
            success: true,
            message: `Skill "${cleanSkill}" added to your profile!`,
            skill: { id: skillId, skill_name: cleanSkill, proficiency_level: level }
        });

    } catch (error) {
        console.error('Error adding skill manually:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error adding skill.'
        });
    }
}

/**
 * ==============================================================================
 * 4. REMOVE SKILL (DELETE /api/students/skills/:skillId)
 * ==============================================================================
 */
async function removeSkill(req, res) {
    const skillId = parseInt(req.params.skillId, 10);
    const studentUserId = req.user.id;

    if (isNaN(skillId)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid skill ID.'
        });
    }

    try {
        // Prevent deletion of mandatory default foundation skills
        const [skillRow] = await pool.query('SELECT skill_name FROM skills WHERE id = ?', [skillId]);
        if (skillRow.length > 0 && DEFAULT_SKILLS.includes(skillRow[0].skill_name)) {
            return res.status(400).json({
                success: false,
                message: `"${skillRow[0].skill_name}" is a mandatory foundation skill (C, C++, Python) for all Graphic Era students and cannot be removed.`
            });
        }

        const [result] = await pool.query(
            'DELETE FROM student_skills WHERE student_id = ? AND skill_id = ?',
            [studentUserId, skillId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: 'Skill not found on your profile.'
            });
        }

        return res.json({
            success: true,
            message: 'Skill removed from profile successfully.'
        });

    } catch (error) {
        console.error('Error removing skill:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error removing skill.'
        });
    }
}

/**
 * ==============================================================================
 * 5. GET PERSONALIZED FEED (GET /api/students/feed)
 * ==============================================================================
 * - Runs OS Process Reaper (`reapExpiredInternships`) so expired drives are
 *   immediately auto-deleted from student view & logged in OS audit logs
 * - Filters by student's Graduation / Passout Year (`batch_year`) by default
 * - Evaluates CGPA eligibility strictly (never assumes random CGPA if NULL)
 * - Ranks using Skill Match + OS MLFQ Queue + Dynamic Aging Boost
 */
async function getPersonalizedFeed(req, res) {
    const studentUserId = req.user.id;
    const showAllBatches = req.query.showAllBatches === 'true';

    try {
        // 0. OS Process Reaper: Immediately expire any drives whose deadline validity has passed
        await reapExpiredInternships();

        // 1. Fetch student's profile & verified skills
        const [studentRows] = await pool.query(
            'SELECT user_id, roll_number, department, batch_year, current_semester, cgpa, resume_url, resume_raw_text FROM students WHERE user_id = ?',
            [studentUserId]
        );

        if (studentRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Student profile not found.' });
        }
        const student = studentRows[0];
        const studentCGPA = (student.cgpa !== null && student.cgpa !== undefined) ? parseFloat(student.cgpa) : null;
        const studentDept = (student.department || '').toUpperCase().trim();
        const studentBatch = student.batch_year ? String(student.batch_year).trim() : null;

        // Verify actual PDF file presence on disk so it persists reliably across sessions
        const pdfExistsOnDisk = hasResumeFileOnDisk(studentUserId);
        const verifiedResumeUrl = pdfExistsOnDisk ? '/api/students/resume/file' : null;
        if (verifiedResumeUrl !== student.resume_url) {
            await pool.query('UPDATE students SET resume_url = ? WHERE user_id = ?', [verifiedResumeUrl, studentUserId]);
        }

        const [studentSkillRows] = await pool.query(
            `SELECT s.id, s.skill_name 
             FROM student_skills ss
             JOIN skills s ON ss.skill_id = s.id
             WHERE ss.student_id = ?`,
            [studentUserId]
        );
        const studentSkillNames = new Set(studentSkillRows.map(s => s.skill_name.toLowerCase()));

        // 2. Fetch all student applications
        const [applications] = await pool.query(
            'SELECT internship_id, status, clicked_at FROM applications_tracker WHERE student_id = ?',
            [studentUserId]
        );
        const appliedMap = new Map(applications.map(a => [a.internship_id, a.status]));

        // 3. Fetch all active VERIFIED non-expired internships
        const [internships] = await pool.query(`
            SELECT 
                i.id,
                i.title,
                i.company_name,
                i.work_mode,
                i.location,
                i.stipend_amount,
                i.min_cgpa,
                i.eligible_branches,
                i.eligible_batches,
                i.apply_url,
                i.description,
                i.source,
                i.deadline,
                i.created_at,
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
            ORDER BY s.final_priority_score DESC
        `);

        // Fetch required skills for all internships
        const [allReqSkills] = await pool.query(`
            SELECT irs.internship_id, s.skill_name, irs.is_mandatory
            FROM internship_required_skills irs
            JOIN skills s ON irs.skill_id = s.id
        `);

        const skillsByJob = new Map();
        for (const item of allReqSkills) {
            if (!skillsByJob.has(item.internship_id)) {
                skillsByJob.set(item.internship_id, []);
            }
            skillsByJob.get(item.internship_id).push(item.skill_name);
        }

        // 4. Compute student-facing match score, batch match, & CGPA eligibility
        let feed = internships.map(job => {
            const requiredSkills = skillsByJob.get(job.id) || [];

            const matchedSkills = [];
            const missingSkills = [];

            for (const rSkill of requiredSkills) {
                if (studentSkillNames.has(rSkill.toLowerCase())) {
                    matchedSkills.push(rSkill);
                } else {
                    missingSkills.push(rSkill);
                }
            }

            let skillMatchPercentage = 100;
            if (requiredSkills.length > 0) {
                skillMatchPercentage = Math.round((matchedSkills.length / requiredSkills.length) * 100);
            }

            // Passout Batch Year Check
            const rawBatches = (job.eligible_batches || 'ALL').trim().toUpperCase();
            let matchesBatch = true;
            if (rawBatches !== 'ALL' && studentBatch) {
                const allowedBatches = rawBatches.split(',').map(b => b.trim());
                matchesBatch = allowedBatches.includes(studentBatch) || allowedBatches.includes('ALL');
            }

            // CGPA Eligibility Check (Never pre-assume CGPA if null!)
            const minCgpa = parseFloat(job.min_cgpa) || 0.0;
            let meetsCGPA = false;
            if (studentCGPA !== null) {
                meetsCGPA = studentCGPA >= minCgpa;
            }

            // Branch Eligibility Check
            let meetsBranch = true;
            if (job.eligible_branches && job.eligible_branches !== 'ALL') {
                const allowedBranches = job.eligible_branches.split(',').map(b => b.trim().toUpperCase());
                meetsBranch = allowedBranches.includes(studentDept) || allowedBranches.includes('ALL');
            }

            const isEligible = meetsCGPA && meetsBranch && matchesBatch;
            const eligibilityWarnings = [];
            if (studentCGPA === null) {
                eligibilityWarnings.push('CGPA not set — enter your CGPA or upload a resume with CGPA to apply');
            } else if (!meetsCGPA) {
                eligibilityWarnings.push(`Requires min ${minCgpa.toFixed(1)} CGPA (Your CGPA: ${studentCGPA.toFixed(2)})`);
            }
            if (!meetsBranch) {
                eligibilityWarnings.push(`Branch restricted to: ${job.eligible_branches}`);
            }
            if (!matchesBatch) {
                eligibilityWarnings.push(`Restricted to ${job.eligible_batches} passout batch (Your batch: ${studentBatch})`);
            }

            const finalPriorityScore = parseFloat(job.final_priority_score) || 50.0;
            const agingBoost = parseFloat(job.aging_boost_score) || 0.0;

            let compositeRankingScore = (skillMatchPercentage * 0.40) + (finalPriorityScore * 0.35) + (agingBoost * 0.25);
            if (!isEligible) {
                compositeRankingScore = Math.max(0, compositeRankingScore - 25);
            }
            compositeRankingScore = parseFloat(compositeRankingScore.toFixed(2));

            const hasApplied = appliedMap.has(job.id);

            return {
                ...job,
                required_skills: requiredSkills,
                matched_skills: matchedSkills,
                missing_skills: missingSkills,
                skill_match_percentage: skillMatchPercentage,
                matches_batch: matchesBatch,
                is_eligible: isEligible,
                needs_cgpa: studentCGPA === null,
                eligibility_warnings: eligibilityWarnings,
                has_applied: hasApplied,
                application_status: appliedMap.get(job.id) || null,
                composite_ranking_score: compositeRankingScore,
                is_featured: job.current_queue === 0 || agingBoost > 15,
                is_starvation_rescued: agingBoost >= 15 || job.starvation_counter >= 2
            };
        });

        const totalBeforeBatchFilter = feed.length;

        // 5. Filter by student's graduation passout year unless `showAllBatches=true`
        if (!showAllBatches && studentBatch) {
            feed = feed.filter(job => job.matches_batch);
        }

        // 6. Sort feed descending by composite score (OS MLFQ + Aging + Skill Match)
        feed.sort((a, b) => b.composite_ranking_score - a.composite_ranking_score);

        return res.json({
            success: true,
            studentProfile: {
                roll_number: student.roll_number,
                department: student.department,
                batch_year: student.batch_year,
                cgpa: studentCGPA,
                resume_url: verifiedResumeUrl,
                resume_summary: student.resume_raw_text ? student.resume_raw_text.trim().substring(0, 600) : '',
                total_skills: studentSkillRows.length
            },
            totalBeforeBatchFilter,
            count: feed.length,
            feed
        });

    } catch (error) {
        console.error('Error generating personalized feed:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error generating student feed.'
        });
    }
}

/**
 * ==============================================================================
 * 6. APPLY TO INTERNSHIP (POST /api/students/apply/:internshipId)
 * ==============================================================================
 * Strictly enforces that the student has filled in their CGPA (or extracted it
 * from their resume PDF) and that the internship has not expired.
 */
async function applyToInternship(req, res) {
    const studentUserId = req.user.id;
    const internshipId = parseInt(req.params.internshipId, 10);

    if (isNaN(internshipId)) {
        return res.status(400).json({ success: false, message: 'Invalid internship ID.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // 1. Check student CGPA first (Never allow applying with empty/assumed CGPA)
        const [stuRows] = await connection.query(
            'SELECT cgpa FROM students WHERE user_id = ?',
            [studentUserId]
        );
        if (stuRows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Student profile not found.' });
        }
        if (stuRows[0].cgpa === null || stuRows[0].cgpa === undefined) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                requires_cgpa: true,
                message: 'Please enter your verified CGPA (or upload a resume PDF with your CGPA) before applying to any internship.'
            });
        }

        // 2. Check internship validity & expiry
        const [jobRows] = await connection.query(
            `SELECT id, title, company_name, apply_url, deadline, verification_status
             FROM internships
             WHERE id = ?`,
            [internshipId]
        );

        if (jobRows.length === 0 || jobRows[0].verification_status !== 'VERIFIED') {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: 'Verified internship not found or has been archived.'
            });
        }
        const job = jobRows[0];

        if (job.deadline && new Date(job.deadline) <= new Date()) {
            await connection.rollback();
            await reapExpiredInternships();
            return res.status(410).json({
                success: false,
                expired: true,
                message: 'This internship drive has passed its validity deadline and has been removed.'
            });
        }

        // 3. Insert into `applications_tracker`
        await connection.query(
            `INSERT INTO applications_tracker (student_id, internship_id, status)
             VALUES (?, ?, 'CLICKED_APPLY')
             ON DUPLICATE KEY UPDATE status = 'CLICKED_APPLY', clicked_at = CURRENT_TIMESTAMP`,
            [studentUserId, internshipId]
        );

        // 4. Atomically increment apply_clicks and total_impressions in mlfq_scheduler_state
        await connection.query(
            `UPDATE mlfq_scheduler_state
             SET apply_clicks = apply_clicks + 1,
                 total_impressions = total_impressions + 1,
                 last_state_change = CURRENT_TIMESTAMP
             WHERE internship_id = ?`,
            [internshipId]
        );

        await connection.commit();

        return res.json({
            success: true,
            message: `Application recorded for ${job.company_name} - ${job.title}!`,
            apply_url: job.apply_url
        });

    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Error applying to internship:', error);
        return res.status(500).json({
            success: false,
            message: 'Database error recording application.'
        });
    } finally {
        if (connection) connection.release();
    }
}

/**
 * ==============================================================================
 * 7. GET RESUME PDF FILE (GET /api/students/resume/file)
 * ==============================================================================
 */
async function getResumeFile(req, res) {
    const targetUserId = req.query.studentId || req.user.id;
    const uploadDir = path.join(__dirname, '../../uploads/resumes');
    const filePath = path.join(uploadDir, `resume_${targetUserId}.pdf`);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({
            success: false,
            message: 'No resume PDF found on server. Please upload your PDF resume first.'
        });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="college_resume.pdf"');
    return res.sendFile(filePath);
}

/**
 * ==============================================================================
 * 8. UPDATE STUDENT CGPA (PUT /api/students/cgpa)
 * ==============================================================================
 */
async function updateCGPA(req, res) {
    const studentUserId = req.user.id;
    const { cgpa, clear } = req.body || {};

    try {
        if (clear === true) {
            await pool.query('UPDATE students SET cgpa = NULL WHERE user_id = ?', [studentUserId]);
            return res.json({
                success: true,
                message: 'CGPA cleared.',
                cgpa: null
            });
        }

        if (cgpa === undefined || cgpa === null || cgpa === '') {
            return res.status(400).json({
                success: false,
                message: 'Please provide your academic CGPA.'
            });
        }

        const numericCGPA = parseFloat(cgpa);
        if (isNaN(numericCGPA) || numericCGPA <= 0.0 || numericCGPA > 10.0) {
            return res.status(400).json({
                success: false,
                message: 'Please enter a valid CGPA between 0.01 and 10.00'
            });
        }

        await pool.query(
            'UPDATE students SET cgpa = ? WHERE user_id = ?',
            [numericCGPA.toFixed(2), studentUserId]
        );

        return res.json({
            success: true,
            message: `CGPA successfully updated to ${numericCGPA.toFixed(2)}`,
            cgpa: parseFloat(numericCGPA.toFixed(2))
        });
    } catch (error) {
        console.error('Error updating student CGPA:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error updating CGPA.'
        });
    }
}

/**
 * ==============================================================================
 * 9. UPDATE STUDENT PASSOUT / GRADUATION YEAR (PUT /api/students/batch-year)
 * ==============================================================================
 */
async function updateBatchYear(req, res) {
    const studentUserId = req.user.id;
    const { batch_year } = req.body || {};

    const numericYear = parseInt(batch_year, 10);
    if (isNaN(numericYear) || numericYear < 2024 || numericYear > 2032) {
        return res.status(400).json({
            success: false,
            message: 'Please select a valid graduation passout year (2024 - 2032).'
        });
    }

    try {
        await pool.query(
            'UPDATE students SET batch_year = ? WHERE user_id = ?',
            [numericYear, studentUserId]
        );

        return res.json({
            success: true,
            message: `Passout year updated to ${numericYear} Batch! Internships filtered accordingly.`,
            batch_year: numericYear
        });
    } catch (error) {
        console.error('Error updating batch year:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error updating passout year.'
        });
    }
}

module.exports = {
    uploadAndParseResume,
    getStudentSkills,
    addSkillManually,
    removeSkill,
    getPersonalizedFeed,
    applyToInternship,
    getResumeFile,
    updateCGPA,
    updateBatchYear
};
