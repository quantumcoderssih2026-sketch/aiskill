import type { DatabaseState, PlatformSettings } from './types.ts';

export const SKILL_LEVEL_LABELS: Record<number, string> = {
  0: 'Unassessed',
  1: 'Novice',
  2: 'Beginner',
  3: 'Intermediate',
  4: 'Advanced',
  5: 'Proficient',
};

export function scoreToSkillLevel(
  scorePercentage: number,
  thresholds: PlatformSettings['level_thresholds']
): { level: number; label: string } {
  if (scorePercentage >= thresholds.proficient_min) {
    return { level: 5, label: 'Proficient' };
  }
  if (scorePercentage >= thresholds.advanced_min) {
    return { level: 4, label: 'Advanced' };
  }
  if (scorePercentage >= thresholds.intermediate_min) {
    return { level: 3, label: 'Intermediate' };
  }
  if (scorePercentage >= thresholds.beginner_min) {
    return { level: 2, label: 'Beginner' };
  }
  return { level: 1, label: 'Novice' };
}

export interface SkillGapItem {
  skill_id: string;
  skill_code: string;
  skill_name: string;
  skill_type: 'Technical' | 'Soft';
  current_level: number;
  current_label: string;
  required_level: number;
  required_label: string;
  gap: number;
  weight: number;
  is_mandatory: boolean;
  priority: 'High' | 'Medium' | 'Met';
  suggestion: string;
}

export interface ComputedCareerMatch {
  career_id: string;
  slug: string;
  title: string;
  domain: string;
  description: string;
  qualifications: string;
  salary_outlook: string;
  match_percentage: number;
  technical_match_pct: number;
  soft_match_pct: number;
  interest_match_pct: number;
  matching_skills: string[];
  missing_skills: string[];
  skill_gaps: SkillGapItem[];
  algorithm_note: string;
}

export function getStudentSkillLevelMap(db: DatabaseState, userId: string): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of db.student_skills) {
    if (s.user_id === userId) {
      const effective = Math.max(s.assessed_level || 0, s.self_rating || 0);
      map.set(s.skill_id, s.assessed_level > 0 ? s.assessed_level : effective);
    }
  }
  return map;
}

export function computeSkillGapsForCareer(
  db: DatabaseState,
  userId: string,
  careerId: string
): SkillGapItem[] {
  const levelMap = getStudentSkillLevelMap(db, userId);
  const skillMap = new Map(db.skills.map((s) => [s.id, s]));
  const reqs = db.career_skill_requirements.filter((r) => r.career_id === careerId);

  const items: SkillGapItem[] = [];
  for (const req of reqs) {
    const skill = skillMap.get(req.skill_id);
    if (!skill) continue;

    const current = levelMap.get(skill.id) || 0;
    const gap = Math.max(req.required_level - current, 0);
    const priority: 'High' | 'Medium' | 'Met' =
      gap >= 3 ? 'High' : gap >= 1 ? 'Medium' : 'Met';

    const suggestion =
      gap === 0
        ? `Target proficiency met for ${skill.name}. Maintain with applied projects.`
        : gap >= 3
        ? `Priority focus: complete the ${skill.name} assessment and foundational modules to raise level from ${current} to ${req.required_level}.`
        : `Close the ${gap}-level gap in ${skill.name} with targeted practice and verified tutorials.`;

    items.push({
      skill_id: skill.id,
      skill_code: skill.code,
      skill_name: skill.name,
      skill_type: skill.skill_type,
      current_level: current,
      current_label: SKILL_LEVEL_LABELS[current] || 'Unassessed',
      required_level: req.required_level,
      required_label: SKILL_LEVEL_LABELS[req.required_level] || 'Intermediate',
      gap,
      weight: req.weight,
      is_mandatory: req.is_mandatory,
      priority,
      suggestion,
    });
  }

  return items.sort((a, b) => b.gap - a.gap || b.weight - a.weight);
}

export function computeCareerRecommendations(
  db: DatabaseState,
  userId: string
): ComputedCareerMatch[] {
  const profile = db.student_profiles.find((p) => p.user_id === userId);
  const interestsText = [
    ...(profile?.career_interests || []),
    ...(profile?.preferred_domains || []),
    profile?.preferred_industry || '',
    profile?.short_term_goal || '',
    profile?.long_term_goal || '',
  ]
    .join(' ')
    .toLowerCase();

  const { technical_weight, soft_weight, interest_weight } = db.settings;
  const totalWeight = technical_weight + soft_weight + interest_weight || 1;
  const tw = technical_weight / totalWeight;
  const sw = soft_weight / totalWeight;
  const iw = interest_weight / totalWeight;

  const results: ComputedCareerMatch[] = [];

  for (const career of db.career_roles.filter((c) => c.is_active)) {
    const gaps = computeSkillGapsForCareer(db, userId, career.id);
    const techGaps = gaps.filter((g) => g.skill_type === 'Technical');
    const softGaps = gaps.filter((g) => g.skill_type === 'Soft');

    const avgRatio = (list: SkillGapItem[]): number => {
      if (list.length === 0) return 0;
      let weightedSum = 0;
      let weightTotal = 0;
      for (const item of list) {
        const ratio = Math.min(item.current_level / Math.max(item.required_level, 1), 1.0);
        weightedSum += ratio * item.weight;
        weightTotal += item.weight;
      }
      return weightTotal > 0 ? (weightedSum / weightTotal) * 100 : 0;
    };

    const technical_match_pct = Math.round(avgRatio(techGaps) * 10) / 10;
    const soft_match_pct =
      softGaps.length > 0 ? Math.round(avgRatio(softGaps) * 10) / 10 : 50;

    // Transparent domain/interest alignment score
    let interest_match_pct = 35;
    if (interestsText.trim()) {
      const titleLower = career.title.toLowerCase();
      const domainLower = career.domain.toLowerCase();
      if (interestsText.includes(titleLower) || interestsText.includes(domainLower)) {
        interest_match_pct = 100;
      } else {
        const keywords = `${titleLower} ${domainLower}`.split(/\s+/).filter((w) => w.length > 3);
        const hits = keywords.filter((kw) => interestsText.includes(kw)).length;
        if (hits > 0) {
          interest_match_pct = Math.min(90, 55 + hits * 15);
        }
      }
    }

    const match_percentage = Math.round(
      (technical_match_pct * tw + soft_match_pct * sw + interest_match_pct * iw) * 10
    ) / 10;

    const matching_skills = gaps
      .filter((g) => g.gap === 0 && g.current_level > 0)
      .map((g) => g.skill_name);
    const missing_skills = gaps
      .filter((g) => g.gap > 0)
      .map((g) => `${g.skill_name} (Gap: ${g.gap})`);

    results.push({
      career_id: career.id,
      slug: career.slug,
      title: career.title,
      domain: career.domain,
      description: career.description,
      qualifications: career.qualifications,
      salary_outlook: career.salary_outlook,
      match_percentage,
      technical_match_pct,
      soft_match_pct,
      interest_match_pct,
      matching_skills,
      missing_skills,
      skill_gaps: gaps,
      algorithm_note: `Transparent weighted skill-matching (${Math.round(tw * 100)}% Technical, ${Math.round(
        sw * 100
      )}% Soft Skills, ${Math.round(iw * 100)}% Interest alignment).`,
    });
  }

  return results.sort((a, b) => b.match_percentage - a.match_percentage);
}
