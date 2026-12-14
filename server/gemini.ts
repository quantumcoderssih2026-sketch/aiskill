import { GoogleGenAI, Type } from '@google/genai';
import type { ComputedCareerMatch, SkillGapItem } from './algorithms.ts';
import type { AcademicDetails, LearningResource, StudentProfile, User } from './types.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface CareerExplanationResult {
  why_recommended: string;
  strengths: string[];
  gaps_to_prioritize: string[];
  recommended_topics: string[];
}

export async function generateCareerExplanation(params: {
  user: User;
  profile: StudentProfile | undefined;
  academic: AcademicDetails | undefined;
  careerMatch: ComputedCareerMatch;
}): Promise<CareerExplanationResult> {
  const ai = getAiClient();

  const prompt = `Analyze why the career role "${params.careerMatch.title}" (${params.careerMatch.domain}) scored ${params.careerMatch.match_percentage}% match for this college student.
Use ONLY the factual student metrics provided below. Do not invent assessment scores or fake credentials.

Student Academic & Career Profile:
- Name: ${params.user.full_name}
- Course & Year: ${params.profile?.course || 'Not specified'}, Year ${params.profile?.year_of_study || 'N/A'}
- CGPA: ${params.academic?.cgpa ?? 'Not entered'}
- Career Interests: ${(params.profile?.career_interests || []).join(', ') || 'Not specified'}
- Preferred Domains: ${(params.profile?.preferred_domains || []).join(', ') || 'Not specified'}
- Short-term Goal: ${params.profile?.short_term_goal || 'Not specified'}

Weighted Match Breakdown:
- Overall Match: ${params.careerMatch.match_percentage}%
- Technical Match: ${params.careerMatch.technical_match_pct}%
- Soft Skill Match: ${params.careerMatch.soft_match_pct}%
- Interest Alignment: ${params.careerMatch.interest_match_pct}%

Skill Gaps (Scale 0-5):
${params.careerMatch.skill_gaps
  .map(
    (g) =>
      `- ${g.skill_name} (${g.skill_type}): Current ${g.current_level}/5 (${g.current_label}), Required ${g.required_level}/5, Gap: ${g.gap}`
  )
  .join('\n')}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are an academic career advisor for CampusSkill AI. Be honest, encouraging, and grounded strictly in the student data provided. Acknowledge that skill-matching is a transparent weighted heuristic.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          why_recommended: {
            type: Type.STRING,
            description: '2-3 sentence personalized explanation referencing actual scores and goals.',
          },
          strengths: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2-4 specific strengths based on current skill levels.',
          },
          gaps_to_prioritize: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2-4 concrete skill gaps that need attention.',
          },
          recommended_topics: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '4-6 specific study topics or hands-on project ideas.',
          },
        },
        required: ['why_recommended', 'strengths', 'gaps_to_prioritize', 'recommended_topics'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  return JSON.parse(text) as CareerExplanationResult;
}

export interface GeneratedRoadmapPhase {
  phase_number: number;
  phase_title: string;
  week_number: number;
  topic: string;
  description: string;
  skill_name: string;
  priority: 'High' | 'Medium' | 'Low';
  resource_code: string;
  estimated_duration: string;
}

export interface GeneratedRoadmapPayload {
  summary: string;
  ai_notes: string;
  tasks: GeneratedRoadmapPhase[];
}

export async function generatePersonalizedRoadmap(params: {
  user: User;
  profile: StudentProfile | undefined;
  careerTitle: string;
  gaps: SkillGapItem[];
  verifiedResources: LearningResource[];
}): Promise<GeneratedRoadmapPayload> {
  const ai = getAiClient();

  const resourceCatalog = params.verifiedResources.map((r) => ({
    code: r.code,
    title: r.title,
    skill_name: r.skill_name,
    level: r.level,
    type: r.resource_type,
    url: r.url,
  }));

  const prompt = `Create a structured 4-to-5 phase personalized learning roadmap for a college student targeting the role "${params.careerTitle}".

Student Context:
- Course: ${params.profile?.course || 'Undergraduate'} (Year ${params.profile?.year_of_study || 'N/A'})
- Goal: ${params.profile?.short_term_goal || 'Build job-ready skills'}

Identified Skill Gaps (0-5 scale):
${params.gaps
  .map(
    (g) =>
      `- ${g.skill_name} (${g.skill_type}): Current ${g.current_level}, Required ${g.required_level}, Gap=${g.gap}, Priority=${g.priority}`
  )
  .join('\n')}

Verified Learning Resource Catalog (YOU MUST pick resource_code strictly from this list, or use "NEEDS_VERIFICATION" only if no matching resource exists):
${JSON.stringify(resourceCatalog, null, 2)}

Generate 8 to 12 actionable tasks ordered from foundational skill gaps (Phase 1) to applied capstone projects (Phase 4 or 5).`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are a curriculum architect for CampusSkill AI. Sequence foundational skills before advanced topics and capstone projects. Never invent external URLs; map each task to a valid resource_code from the provided catalog.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: {
            type: Type.STRING,
            description: 'Concise 2-sentence overview of this personalized roadmap.',
          },
          ai_notes: {
            type: Type.STRING,
            description: 'Practical weekly study strategy advice tailored to the student.',
          },
          tasks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                phase_number: { type: Type.INTEGER },
                phase_title: { type: Type.STRING },
                week_number: { type: Type.INTEGER },
                topic: { type: Type.STRING },
                description: { type: Type.STRING },
                skill_name: { type: Type.STRING },
                priority: { type: Type.STRING },
                resource_code: { type: Type.STRING },
                estimated_duration: { type: Type.STRING },
              },
              required: [
                'phase_number',
                'phase_title',
                'week_number',
                'topic',
                'description',
                'skill_name',
                'priority',
                'resource_code',
                'estimated_duration',
              ],
            },
          },
        },
        required: ['summary', 'ai_notes', 'tasks'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  return JSON.parse(text) as GeneratedRoadmapPayload;
}
