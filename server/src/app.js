const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const { pool, testConnection } = require('./config/db');
const { ensureV2Schema } = require('./database/migration_v2_batches_cgpa_os');
const { startSchedulerWorker } = require('./workers/schedulerWorker');

const app = express();
const PORT = process.env.PORT || 5000;

// ==============================================================================
// 1. CORE MIDDLEWARE
// ==============================================================================
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/assets', express.static(path.join(__dirname, '../../assets')));

// ==============================================================================
// 2. ROUTE MOUNTING (PHASES 2, 3, 4 & 5)
// ==============================================================================
const authRoutes = require('./routes/authRoutes');
const studentRoutes = require('./routes/studentRoutes');
const facultyRoutes = require('./routes/facultyRoutes');
const adminRoutes = require('./routes/adminRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/faculty', facultyRoutes);
app.use('/api/admin', adminRoutes);

// ==============================================================================
// 3. HEALTH & SYSTEM DIAGNOSTIC ROUTES
// ==============================================================================
app.get('/api/health', async (req, res) => {
    let dbStatus = 'DISCONNECTED';
    try {
        const [rows] = await pool.query('SELECT 1 + 1 AS result');
        if (rows && rows[0].result === 2) {
            dbStatus = 'CONNECTED';
        }
    } catch (err) {
        dbStatus = `ERROR: ${err.message}`;
    }

    res.json({
        success: true,
        project: 'CampusForge API',
        institution: 'Graphic Era Hill University, Bhimtal',
        server: 'Online',
        database: dbStatus,
        timestamp: new Date().toISOString()
    });
});

// ==============================================================================
// 4. CLIENT STATIC HOSTING (Single-Page App)
// ==============================================================================
const clientDistPath = path.join(__dirname, '../../client/dist');
if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/assets')) {
            return next();
        }
        res.sendFile(path.join(clientDistPath, 'index.html'));
    });
} else {
    app.get('/', (req, res) => {
        res.json({
            message: 'Welcome to CampusForge Backend API — Graphic Era Hill University, Bhimtal',
            healthCheck: '/api/health',
            documentation: 'See database/schema.sql and project documentation for full schema'
        });
    });
}

// ==============================================================================
// 5. SERVER STARTUP & DATABASE PING
// ==============================================================================
app.listen(PORT, async () => {
    console.log('===============================================================');
    console.log(`  CAMPUSFORGE SERVER RUNNING ON PORT ${PORT}`);
    console.log(`  Institution: Graphic Era Hill University, Bhimtal`);
    console.log(`  Web Application: http://localhost:${PORT}`);
    console.log(`  Health Check: http://localhost:${PORT}/api/health`);
    console.log('===============================================================');
    const connected = await testConnection();
    if (connected) {
        await ensureV2Schema();
        startSchedulerWorker();
    }
});

module.exports = app;
