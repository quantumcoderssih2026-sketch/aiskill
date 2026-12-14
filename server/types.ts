export type UserRole = 'student' | 'admin';

export interface User {
  id: string;
  full_name: string;
  email: string;
  password_hash: string | null;
  role: UserRole;
  is_active: boolean;
  reset_code_hash?: string | null;
  reset_code_expires_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentProfile {
  id: string;
  user_id: string;
  phone: string;
  college: string;
  course: string;
  year_of_study: number;
  profile_photo: string;
  career_interests: string[];
  preferred_industry: string;
  short_term_goal: string;
  long_term_goal: string;
  preferred_domains: string[];
  profile_completion: number;
  updated_at: string;
}

export interface AcademicDetails {
  id: string;
  user_id: string;
  cgpa: number | null;
  percentage: number | null;
  previous_performance: string;
  certifications: string[];
  internship_experience: string;
  projects: string[];
  updated_at: string;
}

export interface Skill {
  id: string;
  code: string;
  name: string;
  skill_type: 'Technical' | 'Soft';
  category: string;
  description: string;
  is_active: boolean;
}

export interface StudentSkill {
  id: string;
  user_id: string;
  skill_id: string;
  self_rating: number;
  assessed_level: number;
  latest_score_pct: number | null;
  updated_at: string;
}

export interface AssessmentCategory {
  id: string;
  skill_id: string;
  title: string;
  instructions: string;
  duration_minutes: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  passing_threshold: number;
  is_active: boolean;
}

export interface AssessmentQuestion {
  id: string;
  category_id: string;
  skill_id: string;
  question_text: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  explanation: string;
  created_at: string;
}

export interface QuestionOption {
  id: string;
  question_id: string;
  option_key: 'A' | 'B' | 'C' | 'D';
  option_text: string;
  is_correct: boolean;
}

export interface AssessmentAttempt {
  id: string;
  user_id: string;
  category_id: string;
  skill_id: string;
  status: 'in_progress' | 'completed';
  total_questions: number;
  correct_answers: number;
  incorrect_answers: number;
  score_percentage: number;
  skill_level: number;
  skill_level_label: string;
  started_at: string;
  completed_at: string | null;
}

export interface AssessmentAnswer {
  id: string;
  attempt_id: string;
  question_id: string;
  selected_option: 'A' | 'B' | 'C' | 'D' | null;
  is_correct: boolean;
}

export interface CareerRole {
  id: string;
  slug: string;
  title: string;
  domain: string;
  description: string;
  qualifications: string;
  salary_outlook: string;
  is_active: boolean;
}

export interface CareerSkillRequirement {
  id: string;
  career_id: string;
  skill_id: string;
  required_level: number;
  weight: number;
  is_mandatory: boolean;
}

export interface CareerRecommendation {
  id: string;
  user_id: string;
  career_id: string;
  match_percentage: number;
  technical_match_pct: number;
  soft_match_pct: number;
  interest_match_pct: number;
  matching_skills: string[];
  missing_skills: string[];
  ai_explanation: string | null;
  created_at: string;
}

export interface LearningResource {
  id: string;
  code: string;
  title: string;
  url: string;
  skill_id: string;
  skill_name: string;
  level: string;
  resource_type: string;
  is_verified: boolean;
}

export interface LearningRoadmap {
  id: string;
  user_id: string;
  career_id: string;
  career_title: string;
  summary: string;
  ai_notes: string | null;
  created_at: string;
}

export interface RoadmapTask {
  id: string;
  roadmap_id: string;
  phase_number: number;
  phase_title: string;
  week_number: number;
  topic: string;
  description: string;
  skill_id: string;
  skill_name: string;
  priority: 'High' | 'Medium' | 'Low';
  resource_url: string;
  resource_title: string;
  resource_verified: boolean;
  estimated_duration: string;
  status: 'pending' | 'in_progress' | 'completed';
  completed_at: string | null;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning';
  is_read: boolean;
  created_at: string;
}

export interface AdminActivityLog {
  id: string;
  admin_user_id: string;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
  created_at: string;
}

export interface DatasetImport {
  id: string;
  imported_by: string;
  filename: string;
  dataset_type: string;
  total_rows: number;
  imported_rows: number;
  missing_value_count: number;
  duplicate_count: number;
  columns: string[];
  column_mapping: Record<string, string>;
  preview_rows: Record<string, string>[];
  aggregate_summary: Record<string, unknown>;
  created_at: string;
}

export interface ResearchDatasetRecord {
  id: string;
  import_id: string;
  dataset_type: string;
  payload: Record<string, string | number | null>;
}

export interface PlatformSettings {
  technical_weight: number;
  soft_weight: number;
  interest_weight: number;
  level_thresholds: {
    proficient_min: number;
    advanced_min: number;
    intermediate_min: number;
    beginner_min: number;
  };
}

export interface DatabaseState {
  users: User[];
  student_profiles: StudentProfile[];
  academic_details: AcademicDetails[];
  skills: Skill[];
  student_skills: StudentSkill[];
  assessment_categories: AssessmentCategory[];
  assessment_questions: AssessmentQuestion[];
  question_options: QuestionOption[];
  assessment_attempts: AssessmentAttempt[];
  assessment_answers: AssessmentAnswer[];
  career_roles: CareerRole[];
  career_skill_requirements: CareerSkillRequirement[];
  career_recommendations: CareerRecommendation[];
  learning_resources: LearningResource[];
  learning_roadmaps: LearningRoadmap[];
  roadmap_tasks: RoadmapTask[];
  notifications: Notification[];
  admin_activity_logs: AdminActivityLog[];
  dataset_imports: DatasetImport[];
  research_dataset_records: ResearchDatasetRecord[];
  settings: PlatformSettings;
}
