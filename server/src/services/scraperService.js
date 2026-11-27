const fs = require('fs');
const axios = require('axios');
const { chromium } = require('playwright-core');
const { pool } = require('../config/db');
const { parseWhatsAppMessage } = require('./whatsappParser');

/**
 * ==============================================================================
 * CAMPUSFORGE: LIVE PLAYWRIGHT & REAL-TIME OPPORTUNITY SCRAPER
 * ==============================================================================
 * Zero fake/hardcoded listings. Every extraction pulls live data from:
 * 1. LINKEDIN_PUBLIC        : Real Playwright headless browser scraping LinkedIn public jobs
 * 2. MAANG_CAREERS          : Real Playwright (Google Careers) + Live APIs (Amazon, Stripe, Databricks, Figma)
 * 3. UNSTOP                 : Live Unstop public opportunity search API
 * 4. KRISHAN_KUMAR_LINKEDIN : Playwright check on @krishan-kumar08 + quick-paste post parser
 * 5. CUSTOM_URL / RAW_TEXT  : Real Playwright SPA browser rendering on any career URL or raw text
 */

const KRISHAN_KUMAR_PROFILE = 'https://www.linkedin.com/in/krishan-kumar08';

function findBrowserExecutable() {
    const candidates = [
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
    ];
    return candidates.find(p => fs.existsSync(p)) || null;
}

function detectYearsFromText(text) {
    if (!text) return 'ALL';
    const matches = text.match(/\b(202[5-9]|2030)\b/g);
    if (!matches || matches.length === 0) return 'ALL';
    return Array.from(new Set(matches)).sort().join(',');
}

function inferSkillsFromText(text) {
    const lower = (text || '').toLowerCase();
    const skills = new Set();
    if (/\b(react|frontend|ui|web)\b/.test(lower)) { skills.add('React'); skills.add('JavaScript'); }
    if (/\b(node\.?js|express|backend|api)\b/.test(lower)) { skills.add('Node.js'); skills.add('REST APIs'); }
    if (/\b(python|django|flask|pandas)\b/.test(lower)) skills.add('Python');
    if (/\b(java|spring)\b/.test(lower)) skills.add('Java');
    if (/\b(c\+\+|cpp)\b/.test(lower)) skills.add('C++');
    if (/(?:^|\W)c(?:\W|$)/.test(lower)) skills.add('C');
    if (/\b(sql|mysql|postgres|database)\b/.test(lower)) skills.add('SQL');
    if (/\b(docker|kubernetes|cloud|aws)\b/.test(lower)) { skills.add('Docker'); skills.add('AWS'); }
    if (/\b(ml|ai|machine learning|data science|pytorch|tensorflow)\b/.test(lower)) {
        skills.add('Python');
        skills.add('Machine Learning');
    }
    if (/\b(vlsi|verilog|silicon|hardware|embedded)\b/.test(lower)) {
        skills.add('Embedded Systems');
        skills.add('C++');
    }
    if (skills.size === 0) {
        skills.add('Problem Solving');
        skills.add('Python');
        skills.add('C++');
    }
    return Array.from(skills).slice(0, 6);
}

function formatSlugTitle(urlStr) {
    try {
        const u = new URL(urlStr);
        const seg = u.pathname.split('/').filter(Boolean).pop() || '';
        return seg
            .replace(/^\d+-/, '')
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, c => c.toUpperCase())
            .trim() || 'Software Engineering Intern';
    } catch {
        return 'Software Engineering Intern';
    }
}

/**
 * Checks if a live scraped job fits the TPO's optional keyword and passout batch filter.
 */
function matchesFilterCriteria(job, targetKeyword, targetBatch) {
    const cleanKeyword = (targetKeyword || '').toLowerCase().trim();
    const cleanBatch = (targetBatch || 'ALL').toUpperCase().trim();

    if (cleanBatch && cleanBatch !== 'ALL') {
        const jobBatches = (job.eligible_batches || 'ALL').toUpperCase();
        // If job specifies explicit batches (e.g. '2026' or '2027') and doesn't include targetBatch, exclude it
        if (jobBatches !== 'ALL') {
            const list = jobBatches.split(',').map(b => b.trim());
            if (!list.includes(cleanBatch)) return false;
        }
    }

    if (cleanKeyword.length > 0) {
        const searchable = `${job.title} ${job.company_name} ${job.description} ${job.location} ${job.eligible_batches || ''} ${(job.required_skills || []).join(' ')}`.toLowerCase();
        const tokens = cleanKeyword.split(/[\s,]+/).filter(Boolean);
        if (!tokens.some(tok => searchable.includes(tok))) return false;
    }

    return true;
}

/**
 * 1. PLAYWRIGHT LIVE SCRAPER: LinkedIn Public Jobs Search
 */
async function scrapeLinkedInPublicJobs(browser, keyword, targetBatch) {
    const jobs = [];
    const cleanKw = (!keyword || /^(intern|internship)$/i.test(keyword.trim()))
        ? 'Software Engineer Intern'
        : keyword.trim();
    const queryTerms = [cleanKw, targetBatch !== 'ALL' ? targetBatch : '']
        .filter(Boolean)
        .join(' ');
    const searchUrl = `https://www.linkedin.com/jobs/search?keywords=${encodeURIComponent(queryTerms)}&location=India`;

    const context = await browser.newContext({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'
    });
    const page = await context.newPage();

    try {
        await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForTimeout(2500);

        const rawCards = await page.evaluate(() => {
            const seen = new Set();
            const out = [];
            for (const el of document.querySelectorAll('.base-card, ul.jobs-search__results-list li')) {
                const title = el.querySelector('.base-search-card__title, h3')?.innerText?.trim() || '';
                const company_name = el.querySelector('.base-search-card__subtitle, h4')?.innerText?.trim() || '';
                const location = el.querySelector('.job-search-card__location')?.innerText?.trim() || 'India';
                const apply_url = (el.querySelector('a.base-card__full-link, a')?.href || '').split('?')[0];
                if (!title || !company_name || !apply_url || seen.has(apply_url)) continue;
                seen.add(apply_url);
                out.push({ title, company_name, location, apply_url });
                if (out.length >= 15) break;
            }
            return out;
        });

        for (const card of rawCards) {
            const combined = `${card.title} ${card.company_name} ${card.location}`;
            jobs.push({
                title: card.title,
                company_name: card.company_name,
                work_mode: /remote/i.test(combined) ? 'REMOTE' : /hybrid/i.test(combined) ? 'HYBRID' : 'ON_SITE',
                location: card.location,
                stipend_amount: 'Industry Standard',
                min_cgpa: 0.0,
                eligible_branches: 'ALL',
                eligible_batches: detectYearsFromText(combined),
                apply_url: card.apply_url,
                description: `Live LinkedIn posting for ${card.title} at ${card.company_name} (${card.location}).`,
                source: 'LINKEDIN_PUBLIC',
                required_skills: inferSkillsFromText(combined),
                validity_days: 14
            });
        }
        return { status: 'LIVE_SCRAPED', count: jobs.length, jobs, note: `Playwright Edge scraped ${jobs.length} live LinkedIn postings` };
    } catch (err) {
        return { status: 'ERROR', count: 0, jobs: [], note: `LinkedIn Playwright error: ${err.message}` };
    } finally {
        await context.close();
    }
}

/**
 * 2. PLAYWRIGHT + LIVE APIs: MAANG & Top Tech Career Pages
 *    - Google Careers via Playwright headless Edge
 *    - Amazon Jobs via live JSON API
 *    - Databricks / Stripe / Figma live Greenhouse engineering boards
 */
async function scrapeMaangCareers(browser, keyword, targetBatch) {
    const jobs = [];
    const notes = [];

    // 2A. Google Careers via Playwright Edge
    const context = await browser.newContext({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'
    });
    const page = await context.newPage();
    try {
        const gQuery = [keyword || 'Intern', targetBatch !== 'ALL' ? targetBatch : ''].filter(Boolean).join(' ');
        const gUrl = `https://www.google.com/about/careers/applications/jobs/results/?q=${encodeURIComponent(gQuery)}&location=India`;
        await page.goto(gUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForTimeout(2500);

        const gCards = await page.evaluate(() => {
            const links = Array.from(document.querySelectorAll('a[href*="jobs/results/"]'));
            const seen = new Set();
            const items = [];
            for (const a of links) {
                const href = (a.href || '').split('?')[0];
                if (!href || seen.has(href) || !/jobs\/results\/\d+/.test(href)) continue;
                seen.add(href);
                const container = a.closest('li') || a.parentElement;
                const cardText = (container ? container.innerText : a.innerText || '').replace(/\s+/g, ' ').trim();
                items.push({ href, cardText });
            }
            return items.slice(0, 10);
        });

        for (const item of gCards) {
            const title = formatSlugTitle(item.href);
            const combined = `${title} ${item.cardText}`;
            jobs.push({
                title,
                company_name: 'Google',
                work_mode: 'HYBRID',
                location: /bengaluru|bangalore|hyderabad|pune|gurgaon/i.test(combined)
                    ? combined.match(/Bengaluru|Bangalore|Hyderabad|Pune|Gurgaon/i)[0] + ', India'
                    : 'India',
                stipend_amount: 'Industry Standard',
                min_cgpa: 0.0,
                eligible_branches: 'CSE,IT,ECE',
                eligible_batches: detectYearsFromText(combined),
                apply_url: item.href,
                description: `Live Google Careers posting: ${title}. ${item.cardText.slice(0, 220)}`,
                source: 'MAANG_FEED',
                required_skills: inferSkillsFromText(combined),
                validity_days: 21
            });
        }
        notes.push(`Google Careers (Playwright): ${gCards.length}`);
    } catch (err) {
        notes.push(`Google Careers err: ${err.message}`);
    } finally {
        await context.close();
    }

    // 2B. Amazon Jobs Live Public JSON API
    try {
        const aQuery = keyword || 'intern';
        const aRes = await axios.get(
            `https://www.amazon.jobs/en/search.json?base_query=${encodeURIComponent(aQuery)}&loc_query=India&result_limit=8`,
            { timeout: 10000, headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        const aJobs = aRes.data?.jobs || [];
        for (const j of aJobs) {
            const desc = (j.description_short || j.basic_qualifications || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            const combined = `${j.title} ${desc}`;
            jobs.push({
                title: j.title,
                company_name: 'Amazon',
                work_mode: /remote/i.test(j.normalized_location || '') ? 'REMOTE' : 'ON_SITE',
                location: j.normalized_location || j.location || 'India',
                stipend_amount: 'Industry Standard',
                min_cgpa: 0.0,
                eligible_branches: 'CSE,IT,ECE',
                eligible_batches: detectYearsFromText(combined),
                apply_url: j.job_path ? `https://www.amazon.jobs${j.job_path}` : 'https://www.amazon.jobs/en/',
                description: `Live Amazon Jobs posting: ${desc.slice(0, 260) || j.title}`,
                source: 'MAANG_FEED',
                required_skills: inferSkillsFromText(combined),
                validity_days: 21
            });
        }
        notes.push(`Amazon Jobs API: ${aJobs.length}`);
    } catch (err) {
        notes.push(`Amazon API err: ${err.message}`);
    }

    // 2C. Live Greenhouse Public Tech Boards (Databricks, Stripe, Figma)
    let ghCount = 0;
    for (const [board, displayCompany] of [['databricks', 'Databricks'], ['stripe', 'Stripe'], ['figma', 'Figma']]) {
        try {
            const gRes = await axios.get(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs`, { timeout: 8000 });
            const matches = (gRes.data?.jobs || [])
                .filter(j => /intern|student|university|new grad|2027|2028/i.test(j.title))
                .slice(0, 4);
            for (const j of matches) {
                const loc = j.location?.name || 'Global / Remote';
                const combined = `${j.title} ${loc}`;
                jobs.push({
                    title: j.title,
                    company_name: displayCompany,
                    work_mode: /remote/i.test(loc) ? 'REMOTE' : 'HYBRID',
                    location: loc,
                    stipend_amount: 'Competitive',
                    min_cgpa: 0.0,
                    eligible_branches: 'CSE,IT,ECE',
                    eligible_batches: detectYearsFromText(combined),
                    apply_url: j.absolute_url,
                    description: `Live ${displayCompany} Careers posting (${loc}): ${j.title}`,
                    source: 'MAANG_FEED',
                    required_skills: inferSkillsFromText(combined),
                    validity_days: 21
                });
                ghCount++;
            }
        } catch {
            // Skip unreachable individual board cleanly
        }
    }
    notes.push(`Tech Career Boards (Databricks/Stripe/Figma): ${ghCount}`);

    return {
        status: jobs.length > 0 ? 'LIVE_SCRAPED' : 'EMPTY',
        count: jobs.length,
        jobs,
        note: notes.join(' | ')
    };
}

/**
 * 3. LIVE UNSTOP API: Real Open Internships & Challenges
 */
async function scrapeUnstopLive(keyword, targetBatch) {
    const jobs = [];
    try {
        const q = [keyword, targetBatch !== 'ALL' ? targetBatch : ''].filter(Boolean).join(' ');
        let url = 'https://unstop.com/api/public/opportunity/search-result?opportunity=internships&per_page=15&oppstatus=open';
        if (q) url += `&search=${encodeURIComponent(q)}`;

        const res = await axios.get(url, {
            timeout: 10000,
            headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        const items = res.data?.data?.data || [];

        for (const item of items) {
            const company = item.organisation?.name || 'Unstop Partner';
            const rawUrl = item.public_url || '';
            const applyUrl = rawUrl.startsWith('http')
                ? rawUrl
                : rawUrl
                ? `https://unstop.com/${rawUrl.replace(/^\/+/, '')}`
                : `https://unstop.com/o/${item.id}`;

            const detailsText = `${item.title || ''} ${item.seo_details?.[0]?.description || ''} ${company}`;
            let deadlineIso = null;
            if (item.regnRequirements?.end_regn_dt) {
                const d = new Date(item.regnRequirements.end_regn_dt);
                if (!isNaN(d.getTime()) && d > new Date()) deadlineIso = d;
            }

            const loc = item.region || 'India / Online';
            jobs.push({
                title: item.title || 'Unstop Internship',
                company_name: company,
                work_mode: /online|remote/i.test(`${loc} ${item.type || ''}`) ? 'REMOTE' : 'ON_SITE',
                location: loc,
                stipend_amount: item.stipend ? String(item.stipend) : 'Check Unstop Portal',
                min_cgpa: 0.0,
                eligible_branches: 'ALL',
                eligible_batches: detectYearsFromText(detailsText),
                apply_url: applyUrl,
                description: `Live Unstop opportunity by ${company}: ${item.title}`,
                source: 'UNSTOP',
                required_skills: inferSkillsFromText(detailsText),
                deadline_date: deadlineIso,
                validity_days: 14
            });
        }
        return { status: 'LIVE_SCRAPED', count: jobs.length, jobs, note: `Unstop Live API returned ${jobs.length} open internships` };
    } catch (err) {
        return { status: 'ERROR', count: 0, jobs: [], note: `Unstop API error: ${err.message}` };
    }
}

/**
 * 4. PLAYWRIGHT CHECK: Krishan Kumar LinkedIn (@krishan-kumar08)
 *    Attempts real browser visit; honestly reports LinkedIn Authwall if unauthenticated,
 *    and parses any pasted text or public links without inventing fake data!
 */
async function checkKrishanKumarLinkedIn(browser, rawText, keyword, targetBatch) {
    const jobs = [];
    let authwallHit = false;
    let note = '';

    // 1. If user pasted post text from Krishan Kumar's LinkedIn, parse it directly
    if (rawText && typeof rawText === 'string' && rawText.trim().length > 0) {
        const parsed = parseWhatsAppMessage(rawText);
        for (const opp of parsed.opportunities) {
            if (!opp.apply_url) continue;
            jobs.push({
                ...opp,
                description: `Extracted from Krishan Kumar post (@krishan-kumar08): ${opp.description}`,
                source: 'LINKEDIN_PUBLIC'
            });
        }
        note = `Parsed ${jobs.length} real link(s) from pasted Krishan Kumar post`;
        return { status: 'LIVE_PARSED', count: jobs.length, jobs, note };
    }

    // 2. Visit real URL via Playwright headless Edge
    const context = await browser.newContext({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'
    });
    const page = await context.newPage();
    try {
        await page.goto(KRISHAN_KUMAR_PROFILE, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.waitForTimeout(1500);
        const currentUrl = page.url();

        if (currentUrl.includes('authwall') || currentUrl.includes('/login')) {
            authwallHit = true;
            note = 'LinkedIn blocked unauthenticated profile scraping (/authwall on @krishan-kumar08). Paste any post text in the Quick-Paste box to extract links directly.';
        } else {
            const links = await page.evaluate(() =>
                Array.from(document.querySelectorAll('a[href^="http"]'))
                    .map(a => ({ text: a.innerText.trim(), href: a.href }))
                    .filter(x => x.text.length > 4 && !x.href.includes('linkedin.com/legal'))
                    .slice(0, 10)
            );
            for (const l of links) {
                const parsed = parseWhatsAppMessage(`${l.text}\n${l.href}`);
                if (parsed.opportunities[0]) {
                    jobs.push({ ...parsed.opportunities[0], source: 'LINKEDIN_PUBLIC' });
                }
            }
            note = `Playwright extracted ${jobs.length} link(s) from @krishan-kumar08`;
        }
    } catch (err) {
        note = `Playwright check error: ${err.message}`;
    } finally {
        await context.close();
    }

    return {
        status: authwallHit ? 'AUTHWALL_NEEDS_PASTE' : 'LIVE_SCRAPED',
        count: jobs.length,
        jobs,
        note
    };
}

/**
 * 5. PLAYWRIGHT LIVE CUSTOM URL SCRAPER: Renders ANY SPA/HTML Career Page
 */
async function scrapeCustomUrlWithPlaywright(browser, targetUrl) {
    const jobs = [];
    const context = await browser.newContext({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'
    });
    const page = await context.newPage();
    try {
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForTimeout(2500);

        const rawLinks = await page.evaluate(() => {
            const seen = new Set();
            return Array.from(document.querySelectorAll('a[href]')).map(a => {
                const href = a.href;
                const text = (a.innerText || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
                const parentText = (a.parentElement?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 220);
                return { href, text, parentText };
            }).filter(item => {
                if (!item.href || !item.href.startsWith('http') || seen.has(item.href)) return false;
                const blob = `${item.text} ${item.parentText} ${item.href}`.toLowerCase();
                if (!/\b(intern|internship|sde|trainee|career|job|2026|2027|2028|2029)\b/.test(blob)) return false;
                seen.add(item.href);
                return true;
            }).slice(0, 20);
        });

        for (const l of rawLinks) {
            const parsed = parseWhatsAppMessage(`${l.text}\n${l.parentText}\n${l.href}`);
            const opp = parsed.opportunities[0];
            if (opp) {
                opp.source = targetUrl.includes('linkedin.com') ? 'LINKEDIN_PUBLIC'
                    : targetUrl.includes('unstop.com') ? 'UNSTOP'
                    : 'MAANG_FEED';
                jobs.push(opp);
            }
        }
        return { status: 'LIVE_SCRAPED', count: jobs.length, jobs, note: `Playwright rendered ${targetUrl} and found ${jobs.length} candidate links` };
    } catch (err) {
        return { status: 'ERROR', count: 0, jobs: [], note: `Playwright URL error: ${err.message}` };
    } finally {
        await context.close();
    }
}

/**
 * Ingestion Worker: Saves real scraped job to MySQL with deduplication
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
            if (row.verification_status === 'VERIFIED' || row.verification_status === 'PENDING') {
                return {
                    status: 'SKIPPED_DUPLICATE',
                    internshipId: row.id,
                    title: item.title,
                    company: item.company_name,
                    apply_url: item.apply_url,
                    eligible_batches: item.eligible_batches || 'ALL',
                    source: item.source
                };
            }

            await connection.beginTransaction();
            await connection.query(
                `UPDATE internships
                 SET verification_status = ?,
                     verified_by_admin_id = ?,
                     eligible_batches = ?,
                     deadline = ?
                 WHERE id = ?`,
                [
                    statusToSet,
                    autoApprove ? adminUserId : null,
                    item.eligible_batches || 'ALL',
                    item.deadline_date ? item.deadline_date : new Date(Date.now() + validityDays * 86400000),
                    row.id
                ]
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
                apply_url: item.apply_url,
                eligible_batches: item.eligible_batches || 'ALL',
                source: item.source
            };
        }

        await connection.beginTransaction();

        const deadlineVal = item.deadline_date ? item.deadline_date : new Date(Date.now() + validityDays * 86400000);
        const [insertRes] = await connection.query(
            `INSERT INTO internships 
             (title, company_name, work_mode, location, stipend_amount, min_cgpa, eligible_branches, eligible_batches, apply_url, description, source, verification_status, verified_by_admin_id, deadline)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                item.title.slice(0, 195),
                item.company_name.slice(0, 145),
                item.work_mode || 'REMOTE',
                (item.location || 'Remote').slice(0, 95),
                (item.stipend_amount || 'Unspecified').slice(0, 95),
                item.min_cgpa || 0.0,
                item.eligible_branches || 'ALL',
                item.eligible_batches || 'ALL',
                item.apply_url,
                item.description || item.title,
                item.source || 'LINKEDIN_PUBLIC',
                statusToSet,
                autoApprove ? adminUserId : null,
                deadlineVal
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
            apply_url: item.apply_url,
            eligible_batches: item.eligible_batches || 'ALL',
            source: item.source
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
 * Multi-Source Live Playwright + API Extraction Orchestrator
 */
async function runMultiSourceExtraction({
    sources = ['LINKEDIN_PUBLIC', 'MAANG_CAREERS', 'UNSTOP'],
    keyword = '',
    targetBatch = 'ALL',
    raw_text = null,
    custom_url = null,
    autoApprove = false,
    adminUserId = null
} = {}) {
    console.log(`[Live Playwright Extractor] Sources=${sources.join(',')} | Keyword="${keyword}" | Batch=${targetBatch}`);

    const browserExe = findBrowserExecutable();
    let browser = null;
    const candidateJobs = [];
    const sourceDiagnostics = {};

    const needsPlaywright = Boolean(
        browserExe && (
            sources.includes('LINKEDIN_PUBLIC') ||
            sources.includes('MAANG_CAREERS') ||
            (sources.includes('KRISHAN_KUMAR_LINKEDIN') && !raw_text) ||
            (custom_url && custom_url.trim().startsWith('http'))
        )
    );

    try {
        if (needsPlaywright) {
            browser = await chromium.launch({
                executablePath: browserExe,
                headless: true,
                args: ['--no-sandbox', '--disable-blink-features=AutomationControlled']
            });
        }

        // 1. LinkedIn Public Jobs (Playwright)
        if (sources.includes('LINKEDIN_PUBLIC')) {
            if (browser) {
                const res = await scrapeLinkedInPublicJobs(browser, keyword, targetBatch);
                const filtered = res.jobs.filter(j => matchesFilterCriteria(j, keyword, targetBatch));
                candidateJobs.push(...filtered);
                sourceDiagnostics.LINKEDIN_PUBLIC = { status: res.status, matched: filtered.length, note: res.note };
            } else {
                sourceDiagnostics.LINKEDIN_PUBLIC = { status: 'NO_BROWSER', matched: 0, note: 'Edge/Chrome executable not found' };
            }
        }

        // 2. MAANG & Tech Career Pages (Playwright Google + Amazon/Greenhouse Live APIs)
        if (sources.includes('MAANG_CAREERS')) {
            const res = browser
                ? await scrapeMaangCareers(browser, keyword, targetBatch)
                : { status: 'NO_BROWSER', jobs: [], note: 'Playwright browser unavailable' };
            const filtered = res.jobs.filter(j => matchesFilterCriteria(j, keyword, targetBatch));
            candidateJobs.push(...filtered);
            sourceDiagnostics.MAANG_CAREERS = { status: res.status, matched: filtered.length, note: res.note };
        }

        // 3. Unstop Live API
        if (sources.includes('UNSTOP')) {
            const res = await scrapeUnstopLive(keyword, targetBatch);
            const filtered = res.jobs.filter(j => matchesFilterCriteria(j, keyword, targetBatch));
            candidateJobs.push(...filtered);
            sourceDiagnostics.UNSTOP = { status: res.status, matched: filtered.length, note: res.note };
        }

        // 4. Krishan Kumar LinkedIn (@krishan-kumar08)
        if (sources.includes('KRISHAN_KUMAR_LINKEDIN')) {
            if (browser || (raw_text && raw_text.trim())) {
                const res = await checkKrishanKumarLinkedIn(browser, raw_text, keyword, targetBatch);
                const filtered = res.jobs.filter(j => matchesFilterCriteria(j, keyword, targetBatch));
                candidateJobs.push(...filtered);
                sourceDiagnostics.KRISHAN_KUMAR_LINKEDIN = { status: res.status, matched: filtered.length, note: res.note };
            }
        }

        // 5. Raw Paste Text (if not already handled by Krishan source)
        if (raw_text && typeof raw_text === 'string' && raw_text.trim().length > 0 && !sources.includes('KRISHAN_KUMAR_LINKEDIN')) {
            const parsed = parseWhatsAppMessage(raw_text);
            const matched = [];
            for (const opp of parsed.opportunities) {
                if (!opp.apply_url) continue;
                const item = {
                    ...opp,
                    source: opp.apply_url.includes('linkedin.com') ? 'LINKEDIN_PUBLIC'
                        : opp.apply_url.includes('unstop.com') ? 'UNSTOP'
                        : 'MAANG_FEED'
                };
                if (matchesFilterCriteria(item, keyword, targetBatch)) {
                    matched.push(item);
                }
            }
            candidateJobs.push(...matched);
            sourceDiagnostics.CUSTOM_TEXT = { status: 'LIVE_PARSED', matched: matched.length, note: `Parsed ${matched.length} opportunity link(s) from pasted text` };
        }

        // 6. Custom Public URL (Playwright SPA Rendering)
        if (custom_url && typeof custom_url === 'string' && custom_url.trim().startsWith('http')) {
            if (browser) {
                const res = await scrapeCustomUrlWithPlaywright(browser, custom_url.trim());
                const filtered = res.jobs.filter(j => matchesFilterCriteria(j, keyword, targetBatch));
                candidateJobs.push(...filtered);
                sourceDiagnostics.CUSTOM_URL = { status: res.status, matched: filtered.length, note: res.note };
            }
        }
    } finally {
        if (browser) {
            await browser.close().catch(() => {});
        }
    }

    const summary = {
        engine: browserExe ? 'Playwright Headless Edge + Live Company APIs' : 'Live Company APIs',
        sourcesEvaluated: sources,
        filterKeyword: keyword || '(All Keywords)',
        targetBatch: targetBatch || 'ALL',
        totalMatched: candidateJobs.length,
        newAdded: 0,
        skippedDuplicates: 0,
        autoApproved: autoApprove,
        sourceDiagnostics,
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

async function runIngestionCycle() {
    return runMultiSourceExtraction({
        sources: ['LINKEDIN_PUBLIC', 'MAANG_CAREERS', 'UNSTOP'],
        keyword: 'intern',
        targetBatch: 'ALL'
    });
}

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
    KRISHAN_KUMAR_PROFILE
};
