from __future__ import annotations
from typing import Any

SKILL_LEVEL_LABELS = {
    0: "Unassessed",
    1: "Novice",
    2: "Beginner",
    3: "Intermediate",
    4: "Advanced",
    5: "Proficient",
}


def score_to_skill_level(score_pct: float, thresholds: dict[str, int]) -> tuple[int, str]:
    if score_pct >= thresholds.get("proficient_min", 80):
        return 5, "Proficient"
    if score_pct >= thresholds.get("advanced_min", 60):
        return 4, "Advanced"
    if score_pct >= thresholds.get("intermediate_min", 40):
        return 3, "Intermediate"
    if score_pct >= thresholds.get("beginner_min", 20):
        return 2, "Beginner"
    return 1, "Novice"


def compute_skill_gaps(
    student_levels: dict[str, int],
    skills_by_id: dict[str, dict[str, Any]],
    requirements: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for req in requirements:
        skill = skills_by_id.get(req["skill_id"])
        if not skill:
            continue
        current = int(student_levels.get(skill["id"], 0))
        required = int(req["required_level"])
        gap = max(required - current, 0)
        priority = "High" if gap >= 3 else "Medium" if gap >= 1 else "Met"
        items.append(
            {
                "skill_id": skill["id"],
                "skill_code": skill["code"],
                "skill_name": skill["name"],
                "skill_type": skill["skill_type"],
                "current_level": current,
                "current_label": SKILL_LEVEL_LABELS.get(current, "Unassessed"),
                "required_level": required,
                "required_label": SKILL_LEVEL_LABELS.get(required, "Intermediate"),
                "gap": gap,
                "weight": float(req.get("weight", 1.0)),
                "priority": priority,
            }
        )
    items.sort(key=lambda x: (-x["gap"], -x["weight"]))
    return items


def compute_career_matches(
    student_levels: dict[str, int],
    interests_text: str,
    careers: list[dict[str, Any]],
    requirements: list[dict[str, Any]],
    skills_by_id: dict[str, dict[str, Any]],
    weights: dict[str, float],
) -> list[dict[str, Any]]:
    tw = float(weights.get("technical_weight", 0.60))
    sw = float(weights.get("soft_weight", 0.25))
    iw = float(weights.get("interest_weight", 0.15))
    total_w = tw + sw + iw or 1.0
    tw, sw, iw = tw / total_w, sw / total_w, iw / total_w

    results: list[dict[str, Any]] = []
    norm_interest = (interests_text or "").lower()

    for career in careers:
        c_reqs = [r for r in requirements if r["career_id"] == career["id"]]
        gaps = compute_skill_gaps(student_levels, skills_by_id, c_reqs)
        tech_gaps = [g for g in gaps if g["skill_type"] == "Technical"]
        soft_gaps = [g for g in gaps if g["skill_type"] == "Soft"]

        def avg_ratio(rows: list[dict[str, Any]]) -> float:
            if not rows:
                return 0.0
            w_sum = 0.0
            w_tot = 0.0
            for item in rows:
                ratio = min(item["current_level"] / max(item["required_level"], 1), 1.0)
                w_sum += ratio * item["weight"]
                w_tot += item["weight"]
            return (w_sum / w_tot) * 100.0 if w_tot > 0 else 0.0

        tech_pct = round(avg_ratio(tech_gaps), 1)
        soft_pct = round(avg_ratio(soft_gaps), 1) if soft_gaps else 50.0

        interest_pct = 35.0
        if norm_interest.strip():
            title_l = career["title"].lower()
            domain_l = career["domain"].lower()
            if title_l in norm_interest or domain_l in norm_interest:
                interest_pct = 100.0
            else:
                hits = sum(1 for w in f"{title_l} {domain_l}".split() if len(w) > 3 and w in norm_interest)
                if hits > 0:
                    interest_pct = min(90.0, 55.0 + hits * 15.0)

        overall = round(tech_pct * tw + soft_pct * sw + interest_pct * iw, 1)
        results.append(
            {
                "career_id": career["id"],
                "slug": career["slug"],
                "title": career["title"],
                "domain": career["domain"],
                "description": career["description"],
                "qualifications": career.get("qualifications", ""),
                "salary_outlook": career.get("salary_outlook", ""),
                "match_percentage": overall,
                "technical_match_pct": tech_pct,
                "soft_match_pct": soft_pct,
                "interest_match_pct": interest_pct,
                "matching_skills": [g["skill_name"] for g in gaps if g["gap"] == 0 and g["current_level"] > 0],
                "missing_skills": [f"{g['skill_name']} (Gap: {g['gap']})" for g in gaps if g["gap"] > 0],
                "skill_gaps": gaps,
            }
        )

    results.sort(key=lambda r: -r["match_percentage"])
    return results
