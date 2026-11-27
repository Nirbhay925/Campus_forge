-- ==============================================================================
-- CAMPUSFORGE: FRESH CLEAN SEED DATA SCRIPT
-- Seeds standardized skills + 1 Sample TPO Officer + 1 Sample Faculty Coordinator.
-- ZERO pre-seeded students: all students sign up fresh via @gehu.ac.in OTP!
-- ==============================================================================

USE campus_forge;

-- 1. SEED CANONICAL TECHNICAL SKILLS
INSERT INTO skills (skill_name, category) VALUES
('React', 'TECHNICAL'),
('Node.js', 'TECHNICAL'),
('Express.js', 'TECHNICAL'),
('JavaScript', 'TECHNICAL'),
('TypeScript', 'TECHNICAL'),
('HTML5', 'TECHNICAL'),
('CSS3', 'TECHNICAL'),
('Tailwind CSS', 'TECHNICAL'),
('Next.js', 'TECHNICAL'),
('Python', 'TECHNICAL'),
('Java', 'TECHNICAL'),
('C++', 'TECHNICAL'),
('C', 'TECHNICAL'),
('SQL', 'TECHNICAL'),
('MySQL', 'TECHNICAL'),
('PostgreSQL', 'TECHNICAL'),
('MongoDB', 'TECHNICAL'),
('Redis', 'TECHNICAL'),
('Docker', 'TECHNICAL'),
('AWS', 'TECHNICAL'),
('Git', 'TECHNICAL'),
('Linux', 'TECHNICAL'),
('REST APIs', 'TECHNICAL'),
('Machine Learning', 'TECHNICAL'),
('PyTorch', 'TECHNICAL'),
('TensorFlow', 'TECHNICAL'),
('Pandas', 'TECHNICAL'),
('NumPy', 'TECHNICAL'),
('Embedded Systems', 'CORE_ENGINEERING'),
('IoT', 'CORE_ENGINEERING'),
('Arduino', 'CORE_ENGINEERING'),
('Raspberry Pi', 'CORE_ENGINEERING'),
('VLSI', 'CORE_ENGINEERING'),
('Verilog', 'CORE_ENGINEERING'),
('MATLAB', 'CORE_ENGINEERING'),
('Problem Solving', 'TECHNICAL'),
('Data Structures', 'TECHNICAL')
ON DUPLICATE KEY UPDATE skill_name=VALUES(skill_name);

-- 2. SEED 1 SAMPLE TPO OFFICER + 1 SAMPLE FACULTY COORDINATOR (NO STUDENTS)
-- TPO Password    : Admin@123
-- Faculty Password: Faculty@123
INSERT INTO users (id, email, password_hash, full_name, user_type) VALUES
(1, 'tpo@gehu.ac.in', '$2a$10$xbVPCO2owT.5FxnfHkZr0usb42ngN.nydU2q61GSDhoJdzUzZFMoW', 'TPO Placement Officer', 'ADMIN'),
(2, 'faculty@gehu.ac.in', '$2a$10$u8kPEMTPaGzRp1uOIegs.OxRvHFyhNiHCUt5oFYSfejCepvbh3ZwC', 'Faculty Placement Coordinator', 'FACULTY')
ON DUPLICATE KEY UPDATE email=VALUES(email), password_hash=VALUES(password_hash), full_name=VALUES(full_name);

INSERT INTO admins (user_id, employee_code, tpo_role, office_extension) VALUES
(1, 'GEHU-TPO-01', 'Head Training & Placement Officer', 'Ext-402')
ON DUPLICATE KEY UPDATE employee_code=VALUES(employee_code);

INSERT INTO faculty (user_id, employee_code, department, designation, cabin_location, phone_number) VALUES
(2, 'GEHU-FAC-101', 'CSE', 'Placement Faculty Coordinator', 'Block-B Cabin 204', '+91 9876543210')
ON DUPLICATE KEY UPDATE employee_code=VALUES(employee_code);
