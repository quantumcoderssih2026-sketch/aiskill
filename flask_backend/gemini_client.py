from __future__ import annotations
import os
import json
from typing import Any
from google import genai
from google.genai import types


def _get_client() -> genai.Client:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "MY_GEMINI_API_KEY":
        raise RuntimeError("GEMINI_API_KEY is not configured in environment variables.")
    return genai.Client(api_key=api_key)


def explain_career_fit(student_context: dict[str, Any], career_match: dict[str, Any]) -> dict[str, Any]:
    client = _get_client()
    prompt = (
        f"Explain why '{career_match['title']}' scored {career_match['match_percentage']}% "
        f"for student {student_context.get('full_name', 'Student')}.\n"
        f"Profile: {json.dumps(student_context)}\n"
        f"Skill Gaps: {json.dumps(career_match.get('skill_gaps', []))}"
    )
    response = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=(
                "You are a CampusSkill AI advisor. Ground your response strictly in the provided "
                "student scores and skill gaps. Return valid JSON."
            ),
            response_mime_type="application/json",
            response_schema={
                "type": "OBJECT",
                "properties": {
                    "why_recommended": {"type": "STRING"},
                    "strengths": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "gaps_to_prioritize": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "recommended_topics": {"type": "ARRAY", "items": {"type": "STRING"}},
                },
                "required": [
                    "why_recommended",
                    "strengths",
                    "gaps_to_prioritize",
                    "recommended_topics",
                ],
            },
        ),
    )
    return json.loads((response.text or "{}").strip())


def generate_roadmap_plan(
    career_title: str,
    gaps: list[dict[str, Any]],
    verified_resources: list[dict[str, Any]],
) -> dict[str, Any]:
    client = _get_client()
    prompt = (
        f"Create a 4-to-5 phase personalized learning roadmap for '{career_title}'.\n"
        f"Skill Gaps: {json.dumps(gaps)}\n"
        f"Verified Resource Catalog: {json.dumps(verified_resources)}\n"
        "Select resource_code strictly from the verified catalog."
    )
    response = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=(
                "You are a curriculum architect for CampusSkill AI. Sequence foundational gaps first "
                "and finish with applied projects. Return valid JSON."
            ),
            response_mime_type="application/json",
            response_schema={
                "type": "OBJECT",
                "properties": {
                    "summary": {"type": "STRING"},
                    "ai_notes": {"type": "STRING"},
                    "tasks": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "phase_number": {"type": "INTEGER"},
                                "phase_title": {"type": "STRING"},
                                "week_number": {"type": "INTEGER"},
                                "topic": {"type": "STRING"},
                                "description": {"type": "STRING"},
                                "skill_name": {"type": "STRING"},
                                "priority": {"type": "STRING"},
                                "resource_code": {"type": "STRING"},
                                "estimated_duration": {"type": "STRING"},
                            },
                            "required": [
                                "phase_number",
                                "phase_title",
                                "week_number",
                                "topic",
                                "description",
                                "skill_name",
                                "priority",
                                "resource_code",
                                "estimated_duration",
                            ],
                        },
                    },
                },
                "required": ["summary", "ai_notes", "tasks"],
            },
        ),
    )
    return json.loads((response.text or "{}").strip())
