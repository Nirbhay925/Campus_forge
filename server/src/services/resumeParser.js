const pdfParse = require('pdf-parse');

/**
 * CONCEPT EXPLANATION: Binary Stream PDF Extraction & Skill Matching
 * -------------------------------------------------------------------
 * This service takes the raw buffer of an uploaded PDF, converts it to
 * text in memory, and performs algorithmic matching against our canonical
 * skills dictionary stored in MySQL (plus common resume abbreviations/aliases).
 */

const SKILL_ALIASES = {
    'React': ['react', 'reactjs', 'react.js'],
    'Node.js': ['node.js', 'nodejs', 'node js'],
    'Express.js': ['express.js', 'expressjs', 'express'],
    'JavaScript': ['javascript', 'js', 'ecmascript'],
    'TypeScript': ['typescript', 'ts'],
    'HTML5': ['html5', 'html'],
    'CSS3': ['css3', 'css'],
    'Tailwind CSS': ['tailwind css', 'tailwindcss', 'tailwind'],
    'Next.js': ['next.js', 'nextjs'],
    'Python': ['python', 'python3', 'py'],
    'Java': ['java'],
    'C++': ['c++', 'cpp'],
    'C': ['c'],
    'SQL': ['sql'],
    'MySQL': ['mysql'],
    'PostgreSQL': ['postgresql', 'postgres'],
    'MongoDB': ['mongodb', 'mongo'],
    'Redis': ['redis'],
    'Docker': ['docker', 'containers'],
    'AWS': ['aws', 'amazon web services'],
    'Git': ['git', 'github', 'gitlab'],
    'Linux': ['linux', 'ubuntu', 'bash', 'shell scripting'],
    'REST APIs': ['rest apis', 'rest api', 'restful'],
    'Machine Learning': ['machine learning', 'ml'],
    'PyTorch': ['pytorch'],
    'TensorFlow': ['tensorflow'],
    'Pandas': ['pandas'],
    'NumPy': ['numpy'],
    'Embedded Systems': ['embedded systems', 'embedded', 'microcontrollers'],
    'IoT': ['iot', 'internet of things'],
    'Arduino': ['arduino'],
    'Raspberry Pi': ['raspberry pi'],
    'VLSI': ['vlsi'],
    'Verilog': ['verilog'],
    'MATLAB': ['matlab'],
    'Problem Solving': ['problem solving', 'competitive programming'],
    'Data Structures': ['data structures', 'dsa', 'data structures and algorithms']
};

/**
 * 1. Convert binary PDF buffer into clean plaintext
 */
async function extractTextFromPDF(buffer) {
    try {
        // Copy into an isolated Uint8Array (byteOffset === 0) so pdf-parse's bundled
        // pdf.js never reads stale slab memory from Node's shared 8KB Buffer pool.
        const isolatedBytes = new Uint8Array(buffer);
        const data = await pdfParse(isolatedBytes);
        // Clean up excessive whitespace and newline characters
        const cleanedText = (data.text || '').replace(/\r\n/g, '\n').replace(/\t/g, ' ');
        return cleanedText;
    } catch (error) {
        console.error('Error parsing PDF buffer:', error);
        throw new Error('Failed to extract text from PDF resume: ' + error.message);
    }
}

/**
 * Helper: Build exact boundary regex for a token (handling symbols like C++, Node.js)
 */
function buildTokenPattern(token) {
    const escaped = token.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    if (token === 'c') {
        // Match standalone C (e.g. "C,", "C/", "C ", "(C)") without matching C++ or C#
        return /(?:^|[\s,(/•\-:])c(?=[\s,.)/•\-;:]|$)(?!\+\+|#)/i;
    }
    if (token.endsWith('++')) {
        return new RegExp(`(?:^|[\\s,(/•\\-:])${escaped}(?=[\\s,.)/•\\-;:]|$)`, 'i');
    }
    return new RegExp(`\\b${escaped}\\b`, 'i');
}

/**
 * 2. Algorithmic Skill Extractor with Word Boundaries + Alias Matching
 */
function extractSkillsFromText(resumeText, masterSkillsList) {
    if (!resumeText || !masterSkillsList || !Array.isArray(masterSkillsList)) {
        return [];
    }

    const matchedSkills = [];
    const seenIds = new Set();

    for (const skill of masterSkillsList) {
        const skillName = skill.skill_name.trim();
        if (skillName.toLowerCase() === 'js') continue; // Normalize 'js' under 'JavaScript'

        const candidates = SKILL_ALIASES[skillName] || [skillName.toLowerCase()];
        const isMatched = candidates.some(alias => buildTokenPattern(alias).test(resumeText));

        if (isMatched && !seenIds.has(skill.id)) {
            seenIds.add(skill.id);
            matchedSkills.push({
                id: skill.id,
                skill_name: skill.skill_name,
                category: skill.category
            });
        }
    }

    return matchedSkills;
}

/**
 * 3. CGPA Heuristic Pattern Detector (Strict - never guesses random numbers)
 * Only matches explicit CGPA/GPA/SGPA labels or X.XX/10 format.
 */
function detectCGPAFromText(resumeText) {
    if (!resumeText) return null;

    // Pattern 1: Explicit label e.g. "CGPA: 8.45", "CGPA - 9", "GPA: 8.2/10", "SGPA 8.75"
    const cgpaRegex = /\b(?:CGPA|GPA|SGPA|Cumulative\s+GPA)\b\s*(?:\([^)]*\))?\s*[:=\-\u2013]?\s*(10(?:\.0{1,2})?|[0-9](?:\.[0-9]{1,2})?)\b/i;
    const match1 = resumeText.match(cgpaRegex);
    if (match1 && match1[1]) {
        const val = parseFloat(match1[1]);
        if (val > 0.0 && val <= 10.0) return parseFloat(val.toFixed(2));
    }

    // Pattern 2: Explicit "/ 10" denominator e.g. "8.45/10" or "8.5 / 10.0"
    const slashRegex = /\b(10(?:\.0{1,2})?|[0-9]\.[0-9]{1,2})\s*\/\s*10(?:\.0{1,2})?\b/i;
    const match2 = resumeText.match(slashRegex);
    if (match2 && match2[1]) {
        const val = parseFloat(match2[1]);
        if (val > 0.0 && val <= 10.0) return parseFloat(val.toFixed(2));
    }

    return null;
}

module.exports = {
    extractTextFromPDF,
    extractSkillsFromText,
    detectCGPAFromText
};
