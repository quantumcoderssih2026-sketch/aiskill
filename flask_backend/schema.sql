-- CampusSkill AI PostgreSQL Database Schema (All 19 Core Tables + Research Records)

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT,
  role VARCHAR(20) NOT NULL CHECK (role IN ('student', 'admin')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  reset_code_hash TEXT,
  reset_code_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_profiles (
  id UUID PRIMARY KEY,
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone VARCHAR(40),
  college VARCHAR(255),
  course VARCHAR(150),
  year_of_study SMALLINT CHECK (year_of_study BETWEEN 1 AND 6),
  profile_photo TEXT,
  career_interests TEXT[] DEFAULT '{}',
  preferred_industry VARCHAR(150),
  short_term_goal TEXT,
  long_term_goal TEXT,
  preferred_domains TEXT[] DEFAULT '{}',
  profile_completion SMALLINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS academic_details (
  id UUID PRIMARY KEY,
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cgpa NUMERIC(4,2),
  percentage NUMERIC(5,2),
  previous_performance TEXT,
  certifications TEXT[] DEFAULT '{}',
  internship_experience TEXT,
  projects TEXT[] DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS skills (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(120) UNIQUE NOT NULL,
  skill_type VARCHAR(20) NOT NULL CHECK (skill_type IN ('Technical', 'Soft')),
  category VARCHAR(80) NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS student_skills (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_id VARCHAR(64) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  self_rating SMALLINT DEFAULT 0 CHECK (self_rating BETWEEN 0 AND 5),
  assessed_level SMALLINT DEFAULT 0 CHECK (assessed_level BETWEEN 0 AND 5),
  latest_score_pct NUMERIC(5,2),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, skill_id)
);

CREATE TABLE IF NOT EXISTS assessment_categories (
  id VARCHAR(64) PRIMARY KEY,
  skill_id VARCHAR(64) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  title VARCHAR(180) NOT NULL,
  instructions TEXT NOT NULL,
  duration_minutes SMALLINT NOT NULL DEFAULT 8,
  difficulty VARCHAR(20) NOT NULL DEFAULT 'Easy',
  passing_threshold SMALLINT NOT NULL DEFAULT 60,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS assessment_questions (
  id VARCHAR(64) PRIMARY KEY,
  category_id VARCHAR(64) NOT NULL REFERENCES assessment_categories(id) ON DELETE CASCADE,
  skill_id VARCHAR(64) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  difficulty VARCHAR(20) NOT NULL DEFAULT 'Easy',
  explanation TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS question_options (
  id VARCHAR(80) PRIMARY KEY,
  question_id VARCHAR(64) NOT NULL REFERENCES assessment_questions(id) ON DELETE CASCADE,
  option_key CHAR(1) NOT NULL CHECK (option_key IN ('A', 'B', 'C', 'D')),
  option_text TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (question_id, option_key)
);

CREATE TABLE IF NOT EXISTS assessment_attempts (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id VARCHAR(64) NOT NULL REFERENCES assessment_categories(id),
  skill_id VARCHAR(64) NOT NULL REFERENCES skills(id),
  status VARCHAR(20) NOT NULL CHECK (status IN ('in_progress', 'completed')),
  total_questions SMALLINT NOT NULL,
  correct_answers SMALLINT NOT NULL DEFAULT 0,
  incorrect_answers SMALLINT NOT NULL DEFAULT 0,
  score_percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  skill_level SMALLINT NOT NULL DEFAULT 1,
  skill_level_label VARCHAR(40) NOT NULL DEFAULT 'Novice',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS assessment_answers (
  id UUID PRIMARY KEY,
  attempt_id UUID NOT NULL REFERENCES assessment_attempts(id) ON DELETE CASCADE,
  question_id VARCHAR(64) NOT NULL REFERENCES assessment_questions(id),
  selected_option CHAR(1),
  is_correct BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS career_roles (
  id VARCHAR(64) PRIMARY KEY,
  slug VARCHAR(80) UNIQUE NOT NULL,
  title VARCHAR(150) NOT NULL,
  domain VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  qualifications TEXT,
  salary_outlook VARCHAR(150),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS career_skill_requirements (
  id VARCHAR(80) PRIMARY KEY,
  career_id VARCHAR(64) NOT NULL REFERENCES career_roles(id) ON DELETE CASCADE,
  skill_id VARCHAR(64) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  required_level SMALLINT NOT NULL CHECK (required_level BETWEEN 1 AND 5),
  weight NUMERIC(4,2) NOT NULL DEFAULT 1.0,
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (career_id, skill_id)
);

CREATE TABLE IF NOT EXISTS career_recommendations (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  career_id VARCHAR(64) NOT NULL REFERENCES career_roles(id) ON DELETE CASCADE,
  match_percentage NUMERIC(5,2) NOT NULL,
  technical_match_pct NUMERIC(5,2) NOT NULL,
  soft_match_pct NUMERIC(5,2) NOT NULL,
  interest_match_pct NUMERIC(5,2) NOT NULL,
  matching_skills TEXT[] DEFAULT '{}',
  missing_skills TEXT[] DEFAULT '{}',
  ai_explanation TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS learning_resources (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(20) UNIQUE NOT NULL,
  title VARCHAR(200) NOT NULL,
  url TEXT NOT NULL,
  skill_id VARCHAR(64) REFERENCES skills(id) ON DELETE SET NULL,
  skill_name VARCHAR(120) NOT NULL,
  level VARCHAR(40) NOT NULL DEFAULT 'Beginner',
  resource_type VARCHAR(60) NOT NULL DEFAULT 'Course',
  is_verified BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS learning_roadmaps (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  career_id VARCHAR(64) NOT NULL REFERENCES career_roles(id),
  career_title VARCHAR(150) NOT NULL,
  summary TEXT,
  ai_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS roadmap_tasks (
  id UUID PRIMARY KEY,
  roadmap_id UUID NOT NULL REFERENCES learning_roadmaps(id) ON DELETE CASCADE,
  phase_number SMALLINT NOT NULL,
  phase_title VARCHAR(150) NOT NULL,
  week_number SMALLINT NOT NULL,
  topic VARCHAR(200) NOT NULL,
  description TEXT,
  skill_id VARCHAR(64),
  skill_name VARCHAR(120),
  priority VARCHAR(20) NOT NULL DEFAULT 'Medium',
  resource_url TEXT,
  resource_title VARCHAR(200),
  resource_verified BOOLEAN NOT NULL DEFAULT FALSE,
  estimated_duration VARCHAR(60),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  type VARCHAR(20) NOT NULL DEFAULT 'info',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_activity_logs (
  id UUID PRIMARY KEY,
  admin_user_id UUID NOT NULL REFERENCES users(id),
  action VARCHAR(80) NOT NULL,
  target_type VARCHAR(80) NOT NULL,
  target_id VARCHAR(100),
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dataset_imports (
  id UUID PRIMARY KEY,
  imported_by UUID NOT NULL REFERENCES users(id),
  filename VARCHAR(255) NOT NULL,
  dataset_type VARCHAR(80) NOT NULL,
  total_rows INTEGER NOT NULL,
  imported_rows INTEGER NOT NULL,
  missing_value_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  columns_json JSONB NOT NULL,
  column_mapping_json JSONB NOT NULL,
  aggregate_summary_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_dataset_records (
  id UUID PRIMARY KEY,
  import_id UUID NOT NULL REFERENCES dataset_imports(id) ON DELETE CASCADE,
  dataset_type VARCHAR(80) NOT NULL,
  payload_json JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attempts_user ON assessment_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_student_skills_user ON student_skills(user_id);
CREATE INDEX IF NOT EXISTS idx_roadmap_tasks_roadmap ON roadmap_tasks(roadmap_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_research_records_import ON research_dataset_records(import_id);
