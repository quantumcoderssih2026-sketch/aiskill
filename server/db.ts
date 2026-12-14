import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { parse } from 'csv-parse/sync';
import type {
  AssessmentCategory,
  AssessmentQuestion,
  CareerRole,
  CareerSkillRequirement,
  DatabaseState,
  LearningResource,
  QuestionOption,
  Skill,
  StudentProfile,
  AcademicDetails,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'campusskill.json');
const ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');

let cachedDb: DatabaseState | null = null;

function readCsvRecords(filename: string): Record<string, string>[] {
  const filePath = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return [];
  }
  const raw = fs.readFileSync(filePath, 'utf-8');
  return parse(raw, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as Record<string, string>[];
}

function createSeedState(): DatabaseState {
  const now = new Date().toISOString();

  // 1. Seed skills from skills_cb88cd22.csv
  const skillRows = readCsvRecords('skills_cb88cd22.csv');
  const skillDescriptions: Record<string, string> = {
    'Python Programming': 'Core syntax, data structures, functions, scripting, and Pythonic problem solving.',
    SQL: 'Relational database querying, filtering, joins, grouping, and analytical aggregations.',
    Excel: 'Spreadsheet formulas, PivotTables, data cleaning, and business reporting.',
    'Power BI': 'Interactive BI dashboards, DAX measures, data modeling, and visual storytelling.',
    Statistics: 'Descriptive statistics, probability distributions, dispersion, and hypothesis testing.',
    'Machine Learning': 'Supervised and unsupervised learning concepts, evaluation metrics, and generalization.',
    HTML: 'Semantic webpage structure, accessibility attributes, forms, and hypermedia markup.',
    CSS: 'Visual layout systems (Flexbox, Grid), responsive styling, and typography.',
    JavaScript: 'DOM manipulation, modern ES6+ syntax, JSON handling, and asynchronous browser logic.',
    React: 'Component-driven UI architecture, hooks, state management, and JSX rendering.',
    'Cybersecurity Fundamentals': 'Threat awareness, authentication controls, vulnerability hygiene, and risk mitigation.',
    Linux: 'Command-line navigation, file permissions, shell workflows, and system administration basics.',
    Communication: 'Active listening, clear technical and business writing, and structured presentation.',
    'Problem Solving': 'Problem framing, decomposition, hypothesis testing, and solution evaluation.',
    Teamwork: 'Cross-functional collaboration, constructive conflict resolution, and shared ownership.',
    'Critical Thinking': 'Evidence evaluation, bias detection, multi-source verification, and logical reasoning.',
    Adaptability: 'Learning agility, feedback incorporation, and resilience to shifting project requirements.',
    'Time Management': 'Task prioritization, realistic scheduling, buffer planning, and deadline execution.',
  };

  const skills: Skill[] = skillRows.map((row, idx) => ({
    id: `skill-${row.skill_id || idx + 1}`,
    code: row.skill_id || `SK${String(idx + 1).padStart(2, '0')}`,
    name: row.skill_name,
    skill_type: row.skill_type === 'Soft' ? 'Soft' : 'Technical',
    category: row.category || 'General',
    description: skillDescriptions[row.skill_name] || `${row.skill_name} competency evaluation.`,
    is_active: true,
  }));

  const skillByCode = new Map(skills.map((s) => [s.code, s]));
  const skillByName = new Map(skills.map((s) => [s.name.toLowerCase(), s]));

  // 2. Seed assessment categories (one per skill)
  const assessment_categories: AssessmentCategory[] = skills.map((skill) => ({
    id: `cat-${skill.code}`,
    skill_id: skill.id,
    title: `${skill.name} Skill Assessment`,
    instructions: `Evaluate your foundational and applied proficiency in ${skill.name}. Answer all multiple-choice questions carefully before submitting. Your score maps directly to your verified 1–5 skill profile.`,
    duration_minutes: 8,
    difficulty: 'Easy',
    passing_threshold: 60,
    is_active: true,
  }));

  // 3. Seed questions & options from assessment_questions_ff8f6115.csv
  const questionRows = readCsvRecords('assessment_questions_ff8f6115.csv');
  const assessment_questions: AssessmentQuestion[] = [];
  const question_options: QuestionOption[] = [];

  for (const row of questionRows) {
    const skill =
      skillByCode.get(row.skill_id) ||
      skillByName.get((row.skill_name || '').toLowerCase());
    if (!skill) continue;

    const qId = `q-${row.question_id || crypto.randomUUID()}`;
    const diff =
      row.difficulty === 'Hard'
        ? 'Hard'
        : row.difficulty === 'Medium'
        ? 'Medium'
        : 'Easy';

    assessment_questions.push({
      id: qId,
      category_id: `cat-${skill.code}`,
      skill_id: skill.id,
      question_text: row.question_text,
      difficulty: diff,
      explanation: row.explanation || '',
      created_at: now,
    });

    const correctKey = (row.correct_option || 'A').trim().toUpperCase();
    const opts: Array<{ key: 'A' | 'B' | 'C' | 'D'; text: string }> = [
      { key: 'A', text: row.option_a },
      { key: 'B', text: row.option_b },
      { key: 'C', text: row.option_c },
      { key: 'D', text: row.option_d },
    ];
    for (const opt of opts) {
      question_options.push({
        id: `${qId}-${opt.key}`,
        question_id: qId,
        option_key: opt.key,
        option_text: opt.text,
        is_correct: opt.key === correctKey,
      });
    }
  }

  // 4. Seed learning resources from learning_resources_6868cda2.csv + supplementary verified official docs
  const resourceRows = readCsvRecords('learning_resources_6868cda2.csv');
  const learning_resources: LearningResource[] = resourceRows.map((row, idx) => {
    const skill = skillByName.get((row.skill_name || '').toLowerCase());
    return {
      id: `res-${row.resource_id || idx + 1}`,
      code: row.resource_id || `LR${String(idx + 1).padStart(3, '0')}`,
      title: row.resource_title,
      url: row.resource_url,
      skill_id: skill ? skill.id : '',
      skill_name: row.skill_name,
      level: row.level || 'Beginner',
      resource_type: row.resource_type || 'Guide',
      is_verified: true,
    };
  });

  // Add verified Adaptability resource & extra Python/Data/ML verified official docs
  const extraResources: Array<Omit<LearningResource, 'id'>> = [
    {
      code: 'LR019',
      title: 'MindTools: Adaptability & Change Management',
      url: 'https://www.mindtools.com/pages/main/newMN_TCS.htm',
      skill_id: skillByName.get('adaptability')?.id || '',
      skill_name: 'Adaptability',
      level: 'Beginner',
      resource_type: 'Guide',
      is_verified: true,
    },
    {
      code: 'LR020',
      title: 'Pandas Official Getting Started Tutorials',
      url: 'https://pandas.pydata.org/docs/getting_started/intro_tutorials/index.html',
      skill_id: skillByName.get('python programming')?.id || '',
      skill_name: 'Python Programming',
      level: 'Intermediate',
      resource_type: 'Documentation',
      is_verified: true,
    },
    {
      code: 'LR021',
      title: 'PostgreSQL Official Tutorial',
      url: 'https://www.postgresql.org/docs/current/tutorial.html',
      skill_id: skillByName.get('sql')?.id || '',
      skill_name: 'SQL',
      level: 'Intermediate',
      resource_type: 'Documentation',
      is_verified: true,
    },
    {
      code: 'LR022',
      title: 'Scikit-learn User Guide',
      url: 'https://scikit-learn.org/stable/user_guide.html',
      skill_id: skillByName.get('machine learning')?.id || '',
      skill_name: 'Machine Learning',
      level: 'Intermediate',
      resource_type: 'Documentation',
      is_verified: true,
    },
  ];
  for (const extra of extraResources) {
    learning_resources.push({
      id: `res-${extra.code}`,
      ...extra,
    });
  }

  // 5. Seed the 9 Career Roles & Skill Requirements
  const careerDefs: Array<{
    id: string;
    slug: string;
    title: string;
    domain: string;
    description: string;
    qualifications: string;
    salary_outlook: string;
    reqs: Array<{ skillName: string; level: number; weight: number; mandatory: boolean }>;
  }> = [
    {
      id: 'career-data-analyst',
      slug: 'data-analyst',
      title: 'Data Analyst',
      domain: 'Data Analytics',
      description:
        'Transform raw operational and academic datasets into clear reports, KPI dashboards, and actionable business insights using SQL, spreadsheets, Python, and BI tools.',
      qualifications: 'B.Tech / B.Sc / BCA / MCA in CS, IT, Data Science, or Statistics with analytical project portfolio.',
      salary_outlook: 'Entry-level: $55k–$80k / ₹4.5–8.5 LPA',
      reqs: [
        { skillName: 'Python Programming', level: 4, weight: 1.2, mandatory: true },
        { skillName: 'SQL', level: 4, weight: 1.3, mandatory: true },
        { skillName: 'Excel', level: 4, weight: 1.1, mandatory: true },
        { skillName: 'Power BI', level: 4, weight: 1.2, mandatory: true },
        { skillName: 'Statistics', level: 4, weight: 1.1, mandatory: true },
        { skillName: 'Communication', level: 4, weight: 1.0, mandatory: true },
        { skillName: 'Problem Solving', level: 4, weight: 1.0, mandatory: true },
      ],
    },
    {
      id: 'career-data-scientist',
      slug: 'data-scientist',
      title: 'Data Scientist',
      domain: 'Artificial Intelligence',
      description:
        'Design statistical experiments, predictive machine learning models, and data-driven features to solve complex forecasting and classification problems.',
      qualifications: 'B.Tech / M.Sc / MCA in Data Science, AI, Mathematics, or Computer Science.',
      salary_outlook: 'Entry-level: $75k–$110k / ₹7–14 LPA',
      reqs: [
        { skillName: 'Python Programming', level: 5, weight: 1.3, mandatory: true },
        { skillName: 'Statistics', level: 5, weight: 1.3, mandatory: true },
        { skillName: 'Machine Learning', level: 4, weight: 1.4, mandatory: true },
        { skillName: 'SQL', level: 4, weight: 1.1, mandatory: true },
        { skillName: 'Critical Thinking', level: 4, weight: 1.0, mandatory: true },
        { skillName: 'Communication', level: 3, weight: 0.9, mandatory: false },
      ],
    },
    {
      id: 'career-ml-engineer',
      slug: 'machine-learning-engineer',
      title: 'Machine Learning Engineer',
      domain: 'Artificial Intelligence',
      description:
        'Build, evaluate, optimize, and deploy scalable machine learning pipelines and production inference services.',
      qualifications: 'B.Tech / B.E. in AI/ML or Computer Science with strong Python, algorithms, and ML deployment projects.',
      salary_outlook: 'Entry-level: $85k–$125k / ₹8–16 LPA',
      reqs: [
        { skillName: 'Python Programming', level: 5, weight: 1.4, mandatory: true },
        { skillName: 'Machine Learning', level: 5, weight: 1.4, mandatory: true },
        { skillName: 'Statistics', level: 4, weight: 1.1, mandatory: true },
        { skillName: 'SQL', level: 3, weight: 0.9, mandatory: false },
        { skillName: 'Linux', level: 3, weight: 1.0, mandatory: false },
        { skillName: 'Problem Solving', level: 4, weight: 1.0, mandatory: true },
      ],
    },
    {
      id: 'career-python-developer',
      slug: 'python-developer',
      title: 'Python Developer',
      domain: 'Software Development',
      description:
        'Develop clean backend services, REST APIs, automation scripts, and data-processing pipelines using Python and relational databases.',
      qualifications: 'B.Tech / BCA / MCA / B.Sc CS with solid programming and database fundamentals.',
      salary_outlook: 'Entry-level: $65k–$95k / ₹5–10 LPA',
      reqs: [
        { skillName: 'Python Programming', level: 5, weight: 1.4, mandatory: true },
        { skillName: 'SQL', level: 4, weight: 1.2, mandatory: true },
        { skillName: 'Linux', level: 3, weight: 1.0, mandatory: false },
        { skillName: 'Problem Solving', level: 4, weight: 1.1, mandatory: true },
        { skillName: 'Teamwork', level: 4, weight: 0.9, mandatory: false },
        { skillName: 'Time Management', level: 3, weight: 0.8, mandatory: false },
      ],
    },
    {
      id: 'career-frontend-developer',
      slug: 'frontend-developer',
      title: 'Frontend Developer',
      domain: 'Web Development',
      description:
        'Craft responsive, accessible, interactive browser applications using semantic HTML, modern CSS, JavaScript, and React.',
      qualifications: 'Degree in CS/IT or equivalent web portfolio demonstrating responsive UI engineering.',
      salary_outlook: 'Entry-level: $60k–$92k / ₹4.5–9.5 LPA',
      reqs: [
        { skillName: 'HTML', level: 5, weight: 1.2, mandatory: true },
        { skillName: 'CSS', level: 5, weight: 1.2, mandatory: true },
        { skillName: 'JavaScript', level: 5, weight: 1.4, mandatory: true },
        { skillName: 'React', level: 4, weight: 1.3, mandatory: true },
        { skillName: 'Problem Solving', level: 4, weight: 1.0, mandatory: true },
        { skillName: 'Communication', level: 3, weight: 0.9, mandatory: false },
      ],
    },
    {
      id: 'career-backend-developer',
      slug: 'backend-developer',
      title: 'Backend Developer',
      domain: 'Software Development',
      description:
        'Architect secure APIs, relational data schemas, authentication flows, and server infrastructure in Python and Linux environments.',
      qualifications: 'B.Tech / MCA / B.Sc CS with API design, SQL optimization, and system security coursework.',
      salary_outlook: 'Entry-level: $70k–$102k / ₹5.5–11 LPA',
      reqs: [
        { skillName: 'Python Programming', level: 4, weight: 1.3, mandatory: true },
        { skillName: 'SQL', level: 5, weight: 1.4, mandatory: true },
        { skillName: 'Linux', level: 4, weight: 1.2, mandatory: true },
        { skillName: 'Cybersecurity Fundamentals', level: 3, weight: 1.0, mandatory: false },
        { skillName: 'JavaScript', level: 3, weight: 0.8, mandatory: false },
        { skillName: 'Problem Solving', level: 4, weight: 1.0, mandatory: true },
      ],
    },
    {
      id: 'career-fullstack-developer',
      slug: 'full-stack-developer',
      title: 'Full Stack Developer',
      domain: 'Web Development',
      description:
        'Deliver end-to-end web products across frontend interfaces, backend APIs, relational databases, and collaborative software releases.',
      qualifications: 'B.Tech / BCA / MCA with full-stack deployed web applications.',
      salary_outlook: 'Entry-level: $72k–$108k / ₹6–12 LPA',
      reqs: [
        { skillName: 'HTML', level: 4, weight: 1.0, mandatory: true },
        { skillName: 'CSS', level: 4, weight: 1.0, mandatory: true },
        { skillName: 'JavaScript', level: 5, weight: 1.3, mandatory: true },
        { skillName: 'React', level: 4, weight: 1.2, mandatory: true },
        { skillName: 'Python Programming', level: 4, weight: 1.2, mandatory: true },
        { skillName: 'SQL', level: 4, weight: 1.2, mandatory: true },
        { skillName: 'Teamwork', level: 4, weight: 1.0, mandatory: true },
      ],
    },
    {
      id: 'career-cybersecurity-analyst',
      slug: 'cybersecurity-analyst',
      title: 'Cybersecurity Analyst',
      domain: 'Cybersecurity',
      description:
        'Monitor security posture, analyze threats, harden Linux systems, enforce access controls, and respond to security incidents.',
      qualifications: 'B.Tech / BCA in Cybersecurity or CS with Linux, networking, and security lab experience.',
      salary_outlook: 'Entry-level: $70k–$105k / ₹5.5–11 LPA',
      reqs: [
        { skillName: 'Cybersecurity Fundamentals', level: 5, weight: 1.5, mandatory: true },
        { skillName: 'Linux', level: 4, weight: 1.3, mandatory: true },
        { skillName: 'Python Programming', level: 3, weight: 1.0, mandatory: false },
        { skillName: 'Critical Thinking', level: 4, weight: 1.1, mandatory: true },
        { skillName: 'Problem Solving', level: 4, weight: 1.1, mandatory: true },
        { skillName: 'Adaptability', level: 4, weight: 1.0, mandatory: true },
      ],
    },
    {
      id: 'career-business-analyst',
      slug: 'business-analyst',
      title: 'Business Analyst',
      domain: 'Business Analytics',
      description:
        'Bridge stakeholders and engineering teams by translating business questions into data analyses, KPIs, and clear executive recommendations.',
      qualifications: 'B.Tech / BBA / BCA / MBA with strong analytical, BI, and stakeholder communication skills.',
      salary_outlook: 'Entry-level: $58k–$85k / ₹4.5–9 LPA',
      reqs: [
        { skillName: 'Excel', level: 5, weight: 1.3, mandatory: true },
        { skillName: 'SQL', level: 4, weight: 1.2, mandatory: true },
        { skillName: 'Power BI', level: 4, weight: 1.2, mandatory: true },
        { skillName: 'Statistics', level: 3, weight: 1.0, mandatory: false },
        { skillName: 'Communication', level: 5, weight: 1.3, mandatory: true },
        { skillName: 'Critical Thinking', level: 4, weight: 1.1, mandatory: true },
        { skillName: 'Time Management', level: 4, weight: 1.0, mandatory: true },
      ],
    },
  ];

  const career_roles: CareerRole[] = [];
  const career_skill_requirements: CareerSkillRequirement[] = [];

  for (const c of careerDefs) {
    career_roles.push({
      id: c.id,
      slug: c.slug,
      title: c.title,
      domain: c.domain,
      description: c.description,
      qualifications: c.qualifications,
      salary_outlook: c.salary_outlook,
      is_active: true,
    });
    for (const r of c.reqs) {
      const skill = skillByName.get(r.skillName.toLowerCase());
      if (!skill) continue;
      career_skill_requirements.push({
        id: `csr-${c.slug}-${skill.code}`,
        career_id: c.id,
        skill_id: skill.id,
        required_level: r.level,
        weight: r.weight,
        is_mandatory: r.mandatory,
      });
    }
  }

  return {
    users: [],
    student_profiles: [],
    academic_details: [],
    skills,
    student_skills: [],
    assessment_categories,
    assessment_questions,
    question_options,
    assessment_attempts: [],
    assessment_answers: [],
    career_roles,
    career_skill_requirements,
    career_recommendations: [],
    learning_resources,
    learning_roadmaps: [],
    roadmap_tasks: [],
    notifications: [],
    admin_activity_logs: [],
    dataset_imports: [],
    research_dataset_records: [],
    settings: {
      technical_weight: 0.6,
      soft_weight: 0.25,
      interest_weight: 0.15,
      level_thresholds: {
        proficient_min: 80,
        advanced_min: 60,
        intermediate_min: 40,
        beginner_min: 20,
      },
    },
  };
}

export function getDb(): DatabaseState {
  if (cachedDb) return cachedDb;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      cachedDb = JSON.parse(raw) as DatabaseState;
      return cachedDb;
    } catch {
      // Fallback to fresh seed if corrupted
    }
  }

  cachedDb = createSeedState();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: DatabaseState): void {
  cachedDb = db;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function calculateProfileCompletion(
  fullName: string,
  profile: StudentProfile | undefined,
  academic: AcademicDetails | undefined
): number {
  const checks: boolean[] = [
    Boolean(fullName?.trim()),
    Boolean(profile?.phone?.trim()),
    Boolean(profile?.college?.trim()),
    Boolean(profile?.course?.trim()),
    Boolean(profile?.year_of_study && profile.year_of_study > 0),
    Boolean(profile?.career_interests && profile.career_interests.length > 0),
    Boolean(profile?.preferred_industry?.trim()),
    Boolean(profile?.short_term_goal?.trim()),
    Boolean(profile?.long_term_goal?.trim()),
    Boolean(profile?.preferred_domains && profile.preferred_domains.length > 0),
    Boolean(academic?.cgpa !== null && academic?.cgpa !== undefined),
    Boolean(academic?.percentage !== null && academic?.percentage !== undefined),
    Boolean(academic?.certifications && academic.certifications.length > 0),
    Boolean(academic?.projects && academic.projects.length > 0),
  ];
  const filled = checks.filter(Boolean).length;
  return Math.round((filled / checks.length) * 100);
}
