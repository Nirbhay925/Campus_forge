# CampusForge — Campus Placement & Internship Platform

A placement and internship management platform for **Graphic Era Hill University (GEHU), Bhimtal** with role-isolated portals, resume PDF parsing, multi-source job extraction, and an OS-inspired scheduling engine.

---

## How It Works

1. **Role-Isolated Portals (`client/src/App.jsx`):**
   - **`/` (Student Portal):** Students sign up using a `@gehu.ac.in` email verified via a 6-digit `bcrypt`-hashed OTP (`nodemailer`), upload a resume PDF (`<= 5 MB`), manage skills (`C`, `C++`, `Python` seeded by default and removable), confirm CGPA (strictly `NULL` until entered or extracted), filter drives by graduation batch year (`2026–2029`), and apply (`applications_tracker`). A UUID `active_session_token` enforces single-device student login.
   - **`/faculty` (Faculty Portal):** Professors paste unstructured WhatsApp circulars or multi-link broadcasts (`whatsappParser.js`), auto-extract job details, and submit single or batch drives into the `PENDING` moderation queue (starting in Queue 0).
   - **`/tpo` (TPO Officer Portal):** TPO officers extract live opportunities using **Playwright Headless Edge + Public APIs** (LinkedIn Public, Google Careers, Amazon, Databricks/Stripe/Figma, Unstop, `@krishan-kumar08`, or custom URLs/text), verify/reject postings in 1 click, and monitor OS scheduler telemetry.

2. **Resume & Feed Intelligence (`resumeParser.js` & `studentController.js`):**
   - Uploaded PDFs are saved to `server/uploads/resumes/resume_<userId>.pdf` and parsed in an isolated `Uint8Array` buffer (`pdf-parse`) for skills (token-boundary regex + aliases) and explicit CGPA patterns.
   - Student feeds filter out expired/mismatched-batch drives and rank results using a weighted score combining **Skill Match % (40%) + MLFQ Priority (35%) + Aging Boost (25%)**.

3. **OS Scheduler & Process Reaper (`osScheduler.js` & `schedulerWorker.js`):**
   - Drives run across a **3-Level Feedback Queue (`Q0: 48h`, `Q1: 96h`, `Q2: 240h`)**.
   - **Dynamic Aging** boosts neglected `0`-click drives (`AgingBoost` up to `50`) and **Rule 5** rescues starved drives from `Q2` back to `Q0`.
   - Background clock timers run a **60s Process Reaper** (auto-expiring past-deadline drives out of student view) and a **60m MLFQ/Aging tick**.

---

## How Everything Is Connected

```text
Students (/) ──► Netlify CDN (client/dist + _redirects)
                        │
                        │ /api/* & /assets/* proxy (HTTP 200)
                        ▼
               Tailscale Funnel (HTTPS :443 ──► localhost:5000)
                        ▲
Faculty (/faculty) & TPO (/tpo) on Localhost (:5000)
                        │
                        ▼
         Express API Server (server/src/app.js)
           ├── Auth & Guards (JWT + Single-Device Lock + RBAC + Multer)
           ├── Services (osScheduler, scraperService, resumeParser, whatsappParser, otpService)
           ├── Background Worker (60s TTL Reaper + 60m MLFQ Tick)
           └── Persistence
                 ├── MySQL 8.0 (campus_forge — 12 3NF tables)
                 └── Local Disk (server/uploads/resumes/resume_<id>.pdf)
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 5 (`^5.1.6`), Tailwind CSS 3 (`^3.4.1`), Lucide React |
| **Backend API** | Node.js, Express 4 (`^4.21.2`), CORS, `dotenv` |
| **Database** | MySQL 8.0 (InnoDB, 3NF + ISA schema), `mysql2/promise` |
| **Auth & Security** | `bcryptjs`, `jsonwebtoken` (JWT), Node `crypto` (`randomInt`, UUID locks) |
| **PDF & File Upload** | `multer` (`5 MB` RAM buffer), `pdf-parse` |
| **Scraping & Email** | `playwright-core` (Edge/Chrome), `axios`, `cheerio`, `nodemailer` |
| **Deployment / Tunnel** | Netlify Drop (`_redirects`) + Tailscale Funnel (WireGuard HTTPS relay) |
