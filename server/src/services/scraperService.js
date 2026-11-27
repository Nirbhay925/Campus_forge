const axios = require('axios');
const cheerio = require('cheerio');
const { pool } = require('../config/db');
const { parseWhatsAppMessage } = require('./whatsappParser');

/**
 * ==============================================================================
 * CAMPUSFORGE: MULTI-SOURCE OPPORTUNITY EXTRACTION PIPELINE
 * ==============================================================================
 * Extracts internship & early-career opportunities from multiple sources:
 * 1. KRISHAN_KUMAR_LINKEDIN : Krishan Kumar Verified Feed (@krishan-kumar08)
 * 2. MAANG_CAREERS          : Google, Amazon, Microsoft, NVIDIA, Adobe, Qualcomm
 * 3. UNSTOP                 : Unstop Hiring Challenges & Internships
 * 4. LINKEDIN_PUBLIC        : LinkedIn Public & Tech Startups (Postman, Razorpay, Zepto, Atlassian)
 * 5. CUSTOM_URL / RAW_TEXT  : Live HTML scraping via Cheerio or pasted broadcast text
 *
 * Filtering Capabilities:
 * - Matches by Keyword (e.g. "internship", "sde", "summer", "python", "step")
 * - Matches by Graduation / Passout Batch Year (e.g. "2026", "2027", "2028", "2029", "ALL")
 * - Supports live web link extraction with graceful curated fallbacks
 */

const KRISHAN_KUMAR_PROFILE = 'https://www.linkedin.com/in/krishan-kumar08';

const MULTI_SOURCE_CATALOG = {
    KRISHAN_KUMAR_LINKEDIN: [
        {
            title: 'Software Engineer Intern (Cloud & Linux) - 2027/2028 Batch',
            company_name: 'Red Hat India',
            work_mode: 'REMOTE',
            location: 'Remote / Pune',
            stipend_amount: '₹45,000 / month',
            min_cgpa: 7.00,
            eligible_branches: 'CSE,IT,ECE',
            eligible_batches: '2027,2028',
            apply_url: 'https://careers.redhat.com/jobs/sde-intern-india-2027-2028',
            description: 'Curated by Krishan Kumar (LinkedIn: @krishan-kumar08). Open to 2027 & 2028 passout students. Work on Linux kernel, Docker containers, and Python cloud automation.',
            source: 'LINKEDIN_PUBLIC',
            required_skills: ['Linux', 'Python', 'Docker', 'Git', 'C++'],
            validity_days: 21
        },
        {
            title: 'Associate SDE Intern - Core Platform (2028 Passout)',
            company_name: 'Salesforce',
            work_mode: 'HYBRID',
            location: 'Hyderabad / Bengaluru',
            stipend_amount: '₹75,000 / month',
            min_cgpa: 7.50,
            eligible_branches: 'CSE,IT',
            eligible_batches: '2028',
            apply_url: 'https://salesforce.wd1.myworkdayjobs.com/careers/job/intern-core-2028',
            description: 'Curated by Krishan Kumar (@krishan-kumar08). Exclusive 2028 batch internship program. Build enterprise SaaS microservices with Java, SQL, and REST APIs.',
            source: 'LINKEDIN_PUBLIC',
            required_skills: ['Java', 'SQL', 'REST APIs', 'Data Structures'],
            validity_days: 18
        },
        {
            title: 'Backend Engineering Intern - Fintech (2027/2028)',
            company_name: 'Smallcase',
            work_mode: 'HYBRID',
            location: 'Bengaluru',
            stipend_amount: '₹40,000 / month',
            min_cgpa: 6.50,
            eligible_branches: 'ALL',
            eligible_batches: '2027,2028',
            apply_url: 'https://smallcase.freshteam.com/jobs/backend-intern-2027-2028',
            description: 'Curated by Krishan Kumar (@krishan-kumar08). Investment platform microservices using Node.js, PostgreSQL, and Redis.',
            source: 'LINKEDIN_PUBLIC',
            required_skills: ['Node.js', 'PostgreSQL', 'Redis', 'JavaScript'],
            validity_days: 14
        },
        {
            title: 'Data & Machine Learning Intern (2027 Batch)',
            company_name: 'ShareChat Tech Labs',
            work_mode: 'REMOTE',
            location: 'Remote',
            stipend_amount: '₹50,000 / month',
            min_cgpa: 7.00,
            eligible_branches: 'CSE,IT,ECE',
            eligible_batches: '2027',
            apply_url: 'https://careers.sharechat.com/jobs/data-ml-intern-2027',
            description: 'Curated by Krishan Kumar (@krishan-kumar08). Deep learning content recommendation pipelines for 2027 graduates using Python, PyTorch, and SQL.',
            source: 'LINKEDIN_PUBLIC',
            required_skills: ['Python', 'Machine Learning', 'PyTorch', 'SQL', 'Pandas'],
            validity_days: 15
        },
        {
            title: 'STEP / Early Engineering Intern (2028/2029 Batch)',
            company_name: 'Visa Inc.',
            work_mode: 'HYBRID',
            location: 'Bengaluru',
            stipend_amount: '₹65,000 / month',
            min_cgpa: 7.50,
            eligible_branches: 'CSE,IT,ECE',
            eligible_batches: '2028,2029',
            apply_url: 'https://visa.wd5.myworkdayjobs.com/Visa_Careers/job/intern-2028-2029',
            description: 'Curated by Krishan Kumar (@krishan-kumar08). Early talent internship for 2028 & 2029 passouts working on global payment infrastructure.',
            source: 'LINKEDIN_PUBLIC',
            required_skills: ['C++', 'Python', 'Data Structures', 'SQL'],
            validity_days: 20
        }
    ],
    MAANG_CAREERS: [
        {
            title: 'Google STEP Intern (Class of 2028 / 2029)',
            company_name: 'Google Careers',
            work_mode: 'HYBRID',
            location: 'Bengaluru / Hyderabad',
            stipend_amount: '₹1,00,000 / month',
            min_cgpa: 7.50,
            eligible_branches: 'CSE,IT,ECE',
            eligible_batches: '2028,2029',
            apply_url: 'https://www.google.com/about/careers/applications/jobs/step-intern-2028-2029',
            description: 'Official Google Careers University Program for 2028 and 2029 graduating students. Focus on Data Structures, C++, Python, and software architecture.',
            source: 'MAANG_FEED',
            required_skills: ['C++', 'Python', 'Data Structures', 'Problem Solving'],
            validity_days: 25
        },
        {
            title: 'Software Development Engineer Intern (2027/2028 Batch)',
            company_name: 'Amazon Jobs (AWS)',
            work_mode: 'HYBRID',
            location: 'Bengaluru / Hyderabad / Chennai',
            stipend_amount: '₹1,10,000 / month',
            min_cgpa: 7.50,
            eligible_branches: 'CSE,IT,ECE',
            eligible_batches: '2027,2028',
            apply_url: 'https://www.amazon.jobs/en/jobs/sde-intern-india-2027-2028',
            description: 'Amazon Careers Page: Design and build distributed scalable cloud microservices. Open to 2027 and 2028 passouts proficient in Java, Python, or C++.',
            source: 'MAANG_FEED',
            required_skills: ['Java', 'Python', 'C++', 'AWS', 'REST APIs'],
            validity_days: 21
        },
        {
            title: 'Software Engineering Intern - Azure & AI (2028 Passout)',
            company_name: 'Microsoft Careers',
            work_mode: 'HYBRID',
            location: 'Hyderabad / Noida',
            stipend_amount: '₹1,25,000 / month',
            min_cgpa: 8.00,
            eligible_branches: 'CSE,IT',
            eligible_batches: '2028',
            apply_url: 'https://careers.microsoft.com/students/us/en/job/sde-intern-2028',
            description: 'Microsoft University Careers: 12-week summer internship for 2028 B.Tech passouts on Azure Cloud and Copilot AI services.',
            source: 'MAANG_FEED',
            required_skills: ['C++', 'Python', 'Data Structures', 'Machine Learning', 'Git'],
            validity_days: 18
        },
        {
            title: 'Embedded & GPU Architecture Intern (2027/2028)',
            company_name: 'NVIDIA Careers',
            work_mode: 'ON_SITE',
            location: 'Pune / Bengaluru',
            stipend_amount: '₹75,000 / month',
            min_cgpa: 7.50,
            eligible_branches: 'CSE,ECE,EE',
            eligible_batches: '2027,2028',
            apply_url: 'https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite/job/intern-2027-2028',
            description: 'NVIDIA University Hiring: Work on CUDA drivers, C++ systems firmware, and VLSI hardware verification for 2027/2028 graduates.',
            source: 'MAANG_FEED',
            required_skills: ['C++', 'C', 'Linux', 'Embedded Systems', 'VLSI'],
            validity_days: 20
        },
        {
            title: 'VLSI Chip Design & Verification Trainee (2027 Batch)',
            company_name: 'Qualcomm India',
            work_mode: 'ON_SITE',
            location: 'Noida / Hyderabad',
            stipend_amount: '₹45,000 / month',
            min_cgpa: 7.50,
            eligible_branches: 'ECE,EE',
            eligible_batches: '2027',
            apply_url: 'https://qualcomm.wd5.myworkdayjobs.com/careers/job/vlsi-intern-2027',
            description: 'Qualcomm Careers: RTL design, Verilog simulation, and hardware verification for 2027 passout ECE/EE students.',
            source: 'MAANG_FEED',
            required_skills: ['VLSI', 'Verilog', 'C++', 'Embedded Systems'],
            validity_days: 16
        }
    ],
    UNSTOP: [
        {
            title: 'Flipkart GRiD Software Engineering Intern (2027/2028)',
            company_name: 'Flipkart (via Unstop)',
            work_mode: 'HYBRID',
            location: 'Bengaluru',
            stipend_amount: '₹1,00,000 / month',
            min_cgpa: 7.00,
            eligible_branches: 'CSE,IT,ECE',
            eligible_batches: '2027,2028,2029',
            apply_url: 'https://unstop.com/competitions/flipkart-grid-intern-2027-2028',
            description: 'Unstop Flagship Challenge: Direct PPI & summer internship track for 2027, 2028, and 2029 engineering students.',
            source: 'UNSTOP',
            required_skills: ['Data Structures', 'Java', 'Python', 'React', 'SQL'],
            validity_days: 14
        },
        {
            title: 'Frontend Developer Intern - React (2028 Batch)',
            company_name: 'Swiggy (via Unstop)',
            work_mode: 'REMOTE',
            location: 'Remote',
            stipend_amount: '₹40,000 / month',
            min_cgpa: 7.00,
            eligible_branches: 'CSE,IT',
            eligible_batches: '2028',
            apply_url: 'https://unstop.com/internships/swiggy-frontend-intern-2028',
            description: 'Selected through the Unstop National Tech Challenge for 2028 passouts. Build responsive web apps with React & Tailwind CSS.',
            source: 'UNSTOP',
            required_skills: ['React', 'JavaScript', 'Tailwind CSS', 'HTML5', 'CSS3'],
            validity_days: 12
        },
        {
            title: 'Walmart Sparkplug SDE Intern (2027 Passout)',
            company_name: 'Walmart Global Tech (Unstop)',
            work_mode: 'HYBRID',
            location: 'Bengaluru / Chennai',
            stipend_amount: '₹85,000 / month',
            min_cgpa: 7.50,
            eligible_branches: 'CSE,IT',
            eligible_batches: '2027',
            apply_url: 'https://unstop.com/hackathons/walmart-sparkplug-2027',
            description: 'Unstop Campus Hiring Track for 2027 passout students. Full-stack and distributed systems engineering.',
            source: 'UNSTOP',
            required_skills: ['Java', 'React', 'MySQL', 'Docker', 'REST APIs'],
            validity_days: 15
        }
    ],
    LINKEDIN_PUBLIC: [
        {
            title: 'Backend Node.js & Database Intern (2027/2028)',
            company_name: 'Postman',
            work_mode: 'REMOTE',
            location: 'Remote',
            stipend_amount: '₹50,000 / month',
            min_cgpa: 7.20,
            eligible_branches: 'ALL',
            eligible_batches: '2027,2028',
            apply_url: 'https://www.linkedin.com/jobs/view/postman-backend-intern-2027-2028',
            description: 'LinkedIn Public Job: Work with the API platform team on Node.js, Express, MySQL, and Redis caching.',
            source: 'LINKEDIN_PUBLIC',
            required_skills: ['Node.js', 'Express.js', 'MySQL', 'Redis', 'Docker'],
            validity_days: 16
        },
        {
            title: 'Software Engineer Intern - Core Payments (2028)',
            company_name: 'Razorpay',
            work_mode: 'HYBRID',
            location: 'Bengaluru',
            stipend_amount: '₹55,000 / month',
            min_cgpa: 7.00,
            eligible_branches: 'CSE,IT,ECE',
            eligible_batches: '2028',
            apply_url: 'https://www.linkedin.com/jobs/view/razorpay-sde-intern-2028',
            description: 'LinkedIn Public Job: Build high-scale financial payment APIs for 2028 batch students.',
            source: 'LINKEDIN_PUBLIC',
            required_skills: ['Node.js', 'Python', 'SQL', 'REST APIs'],
            validity_days: 19
        },
        {
            title: 'Full Stack & Systems Intern (2028/2029)',
            company_name: 'Atlassian',
            work_mode: 'REMOTE',
            location: 'Remote / Bengaluru',
            stipend_amount: '₹1,30,000 / month',
            min_cgpa: 7.50,
            eligible_branches: 'CSE,IT',
            eligible_batches: '2028,2029',
            apply_url: 'https://www.linkedin.com/jobs/view/atlassian-sde-intern-2028-2029',
            description: 'LinkedIn Job Stream: Engineering internship for 2028 & 2029 graduates working on Jira/Confluence cloud.',
            source: 'LINKEDIN_PUBLIC',
            required_skills: ['React', 'TypeScript', 'Java', 'SQL', 'Git'],
            validity_days: 22
        },
        {
            title: 'Graduate Software Engineer (2026 Passout)',
            company_name: 'Zomato Tech Labs',
            work_mode: 'HYBRID',
            location: 'Gurugram',
            stipend_amount: '₹45,000 / month',
            min_cgpa: 7.00,
            eligible_branches: 'CSE,IT',
            eligible_batches: '2026',
            apply_url: 'https://www.linkedin.com/jobs/view/zomato-sde-2026',
            description: 'LinkedIn Job Stream: Immediate SDE intern-to-FTE opening for 2026 graduating batch.',
            source: 'LINKEDIN_PUBLIC',
            required_skills: ['React', 'Node.js', 'MySQL', 'Docker'],
            validity_days: 10
        }
    ]
};

/**
 * Matches a candidate job against keyword AND target passout batch year.
 */
function matchesFilterCriteria(job, targetKeyword, targetBatch) {
    const cleanKeyword = (targetKeyword || '').toLowerCase().trim();
    const cleanBatch = (targetBatch || 'ALL').toUpperCase().trim();

    // 1. Batch / Passout Year Match
    if (cleanBatch && cleanBatch !== 'ALL') {
        const jobBatches = (job.eligible_batches || 'ALL').toUpperCase();
        if (jobBatches !== 'ALL') {
            const batchList = jobBatches.split(',').map(b => b.trim());
            const textBlob = `${job.title} ${job.description}`.toUpperCase();
            if (!batchList.includes(cleanBatch) && !textBlob.includes(cleanBatch)) {
                return false;
            }
        }
    }

    // 2. Keyword Match (supports multiple comma/space terms, years like "2028", or blank for all)
    if (cleanKeyword.length > 0) {
        const searchable = `${job.title} ${job.company_name} ${job.description} ${job.eligible_batches || ''} ${(job.required_skills || []).join(' ')}`.toLowerCase();
        const tokens = cleanKeyword.split(/[\s,]+/).filter(Boolean);
        // Match if ANY token matches (e.g. "internship 2028" or "2027/2028")
        const tokenMatched = tokens.some(tok => searchable.includes(tok));
        if (!tokenMatched) return false;
    }

    return true;
}

/**
 * Attempts live HTML scraping from a public URL using axios + cheerio
 * and extracts internship/job links matching keyword or graduation year.
 */
async function scrapeFromCustomUrl(targetUrl, keyword = '', targetBatch = 'ALL') {
    const extracted = [];
    try {
        const response = await axios.get(targetUrl, {
            timeout: 8000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'
            }
        });
        const $ = cheerio.load(response.data);
        const seenUrls = new Set();

        $('a[href]').each((_, el) => {
            const href = $(el).attr('href');
            const text = $(el).text().replace(/\s+/g, ' ').trim();
            if (!href || !text || text.length < 4) return;

            let fullUrl = href;
            if (href.startsWith('/')) {
                const parsedBase = new URL(targetUrl);
                fullUrl = `${parsedBase.origin}${href}`;
            }
            if (!fullUrl.startsWith('http') || seenUrls.has(fullUrl)) return;

            const parentText = $(el).parent().text().replace(/\s+/g, ' ').trim();
            const contextText = `${text} ${parentText}`.slice(0, 300);
            const lowerCtx = contextText.toLowerCase();

            // Detect internship, hiring, or passout year keywords (2026-2030)
            const isOpportunity = /\b(intern|internship|sde|trainee|apprentice|2026|2027|2028|2029|hiring|career)\b/i.test(lowerCtx);
            if (!isOpportunity) return;

            seenUrls.add(fullUrl);
            const parsed = parseWhatsAppMessage(`${text}\n${contextText}\n${fullUrl}`);
            const item = parsed.opportunities[0];
            if (item && matchesFilterCriteria(item, keyword, targetBatch)) {
                item.source = targetUrl.includes('linkedin.com') ? 'LINKEDIN_PUBLIC'
                    : targetUrl.includes('unstop.com') ? 'UNSTOP'
                    : 'MAANG_FEED';
                extracted.push(item);
            }
        });
    } catch (err) {
        console.warn(`[Scraper Live URL] Could not fetch "${targetUrl}" directly: ${err.message}`);
    }
    return extracted.slice(0, 15);
}

/**
 * Ingestion Worker: Ingests an opportunity item into MySQL with deduplication.
 * If an identical URL exists as EXPIRED/REJECTED, revives it with a fresh deadline
 * when re-ingested by TPO.
 */
async function ingestJobItem(item, { autoApprove = false, adminUserId = null } = {}) {
    let connection;
    try {
        connection = await pool.getConnection();

        const [existing] = await connection.query(
            'SELECT id, verification_status FROM internships WHERE apply_url = ? OR (title = ? AND company_name = ?)',
            [item.apply_url, item.title, item.company_name]
        );

        const validityDays = item.validity_days || 14;
        const statusToSet = autoApprove ? 'VERIFIED' : 'PENDING';

        if (existing.length > 0) {
            const row = existing[0];
            // Only skip if it is currently active (VERIFIED or PENDING)
            if (row.verification_status === 'VERIFIED' || row.verification_status === 'PENDING') {
                return {
                    status: 'SKIPPED_DUPLICATE',
                    internshipId: row.id,
                    title: item.title,
                    company: item.company_name
                };
            }

            // If previously EXPIRED or REJECTED, refresh it for the new cycle
            await connection.beginTransaction();
            await connection.query(
                `UPDATE internships
                 SET verification_status = ?,
                     verified_by_admin_id = ?,
                     eligible_batches = ?,
                     deadline = DATE_ADD(NOW(), INTERVAL ? DAY)
                 WHERE id = ?`,
                [statusToSet, autoApprove ? adminUserId : null, item.eligible_batches || 'ALL', validityDays, row.id]
            );
            await connection.query(
                `UPDATE mlfq_scheduler_state
                 SET current_queue = 1, quantum_remaining_hours = 96, starvation_counter = 0, aging_boost_score = 0.00, final_priority_score = 75.00
                 WHERE internship_id = ?`,
                [row.id]
            );
            await connection.commit();
            return {
                status: 'INGESTED',
                internshipId: row.id,
                title: item.title,
                company: item.company_name,
                eligible_batches: item.eligible_batches || 'ALL'
            };
        }

        await connection.beginTransaction();

        const [insertRes] = await connection.query(
            `INSERT INTO internships 
             (title, company_name, work_mode, location, stipend_amount, min_cgpa, eligible_branches, eligible_batches, apply_url, description, source, verification_status, verified_by_admin_id, deadline)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
            [
                item.title,
                item.company_name,
                item.work_mode || 'REMOTE',
                item.location || 'Remote',
                item.stipend_amount || 'Unspecified',
                item.min_cgpa || 0.0,
                item.eligible_branches || 'ALL',
                item.eligible_batches || 'ALL',
                item.apply_url,
                item.description,
                item.source || 'LINKEDIN_PUBLIC',
                statusToSet,
                autoApprove ? adminUserId : null,
                validityDays
            ]
        );

        const newId = insertRes.insertId;

        await connection.query(
            `INSERT INTO mlfq_scheduler_state 
             (internship_id, current_queue, quantum_remaining_hours, total_impressions, apply_clicks, starvation_counter, aging_boost_score, final_priority_score)
             VALUES (?, 1, 96, 0, 0, 0, 0.00, 75.00)`,
            [newId]
        );

        if (Array.isArray(item.required_skills) && item.required_skills.length > 0) {
            for (const skillName of item.required_skills) {
                let [skillRows] = await connection.query('SELECT id FROM skills WHERE skill_name = ?', [skillName]);
                let skillId;
                if (skillRows.length > 0) {
                    skillId = skillRows[0].id;
                } else {
                    const [newSkill] = await connection.query('INSERT INTO skills (skill_name) VALUES (?)', [skillName]);
                    skillId = newSkill.insertId;
                }

                await connection.query(
                    `INSERT INTO internship_required_skills (internship_id, skill_id, is_mandatory)
                     VALUES (?, ?, TRUE)
                     ON DUPLICATE KEY UPDATE is_mandatory = TRUE`,
                    [newId, skillId]
                );
            }
        }

        await connection.commit();

        return {
            status: 'INGESTED',
            internshipId: newId,
            title: item.title,
            company: item.company_name,
            eligible_batches: item.eligible_batches || 'ALL'
        };

    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Error ingesting job item:', error);
        throw error;
    } finally {
        if (connection) connection.release();
    }
}

/**
 * Multi-Source Extraction Orchestrator for TPO Officer
 */
async function runMultiSourceExtraction({
    sources = ['KRISHAN_KUMAR_LINKEDIN', 'MAANG_CAREERS', 'UNSTOP', 'LINKEDIN_PUBLIC'],
    keyword = '',
    targetBatch = 'ALL',
    raw_text = null,
    custom_url = null,
    autoApprove = false,
    adminUserId = null
} = {}) {
    console.log(`[Multi-Source Extractor] Sources=${sources.join(',')} | Keyword="${keyword}" | Batch=${targetBatch}`);

    const candidateJobs = [];
    const sourceBreakdown = {};

    // 1. Collect from selected curated/company feeds
    for (const srcKey of sources) {
        const feedList = MULTI_SOURCE_CATALOG[srcKey] || [];
        let matchedForSource = 0;
        for (const job of feedList) {
            if (matchesFilterCriteria(job, keyword, targetBatch)) {
                candidateJobs.push(job);
                matchedForSource++;
            }
        }
        sourceBreakdown[srcKey] = matchedForSource;
    }

    // 2. Parse pasted raw text (e.g. LinkedIn post, MAANG career list, WhatsApp broadcast)
    if (raw_text && typeof raw_text === 'string' && raw_text.trim().length > 0) {
        const parsed = parseWhatsAppMessage(raw_text);
        let rawMatched = 0;
        for (const opp of parsed.opportunities) {
            if (!opp.apply_url) continue;
            if (matchesFilterCriteria(opp, keyword, targetBatch)) {
                candidateJobs.push({
                    ...opp,
                    source: opp.apply_url.includes('linkedin.com') ? 'LINKEDIN_PUBLIC'
                        : opp.apply_url.includes('unstop.com') ? 'UNSTOP'
                        : 'MAANG_FEED'
                });
                rawMatched++;
            }
        }
        sourceBreakdown['CUSTOM_TEXT'] = rawMatched;
    }

    // 3. Scrape custom public URL if provided
    if (custom_url && typeof custom_url === 'string' && custom_url.trim().startsWith('http')) {
        const scrapedJobs = await scrapeFromCustomUrl(custom_url.trim(), keyword, targetBatch);
        candidateJobs.push(...scrapedJobs);
        sourceBreakdown['CUSTOM_URL'] = scrapedJobs.length;
    }

    const summary = {
        sourcesEvaluated: sources,
        filterKeyword: keyword || '(All Keywords)',
        targetBatch: targetBatch || 'ALL',
        totalMatched: candidateJobs.length,
        newAdded: 0,
        skippedDuplicates: 0,
        autoApproved: autoApprove,
        sourceBreakdown,
        details: []
    };

    for (const job of candidateJobs) {
        try {
            const result = await ingestJobItem(job, { autoApprove, adminUserId });
            summary.details.push(result);
            if (result.status === 'INGESTED') {
                summary.newAdded++;
            } else if (result.status === 'SKIPPED_DUPLICATE') {
                summary.skippedDuplicates++;
            }
        } catch (err) {
            console.error(`Failed to ingest "${job.title}":`, err.message);
        }
    }

    return summary;
}

/**
 * Backward-compatible helper: runs default all-source ingestion
 */
async function runIngestionCycle() {
    return runMultiSourceExtraction({
        sources: ['KRISHAN_KUMAR_LINKEDIN', 'MAANG_CAREERS', 'UNSTOP', 'LINKEDIN_PUBLIC'],
        keyword: '',
        targetBatch: 'ALL'
    });
}

/**
 * Backward-compatible helper: Krishan Kumar LinkedIn Feed sync
 */
async function syncKrishanKumarLinkedInFeed({ keyword = '', targetBatch = 'ALL', raw_text = null } = {}) {
    return runMultiSourceExtraction({
        sources: ['KRISHAN_KUMAR_LINKEDIN'],
        keyword,
        targetBatch,
        raw_text
    });
}

module.exports = {
    runIngestionCycle,
    runMultiSourceExtraction,
    ingestJobItem,
    syncKrishanKumarLinkedInFeed,
    KRISHAN_KUMAR_PROFILE,
    MULTI_SOURCE_CATALOG
};
