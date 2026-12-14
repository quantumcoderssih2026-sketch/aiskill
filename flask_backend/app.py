from __future__ import annotations
import csv
import functools
import hashlib
import hmac
import io
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, make_response, request, send_from_directory
from werkzeug.security import check_password_hash, generate_password_hash

from gemini_client import explain_career_fit, generate_roadmap_plan
from recommender import compute_career_matches, compute_skill_gaps, score_to_skill_level

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = BASE_DIR / "dist"
DATA_FILE = BASE_DIR / ".data" / "campusskill.json"

app = Flask(__name__, static_folder=str(DIST_DIR), static_url_path="")
SESSION_SECRET = os.environ.get("SESSION_SECRET") or secrets.token_hex(32)
COOKIE_NAME = "campusskill_session"


def load_store() -> dict:
    if DATA_FILE.exists():
        return json.loads(DATA_FILE.read_text(encoding="utf-8"))
    raise RuntimeError(
        "Database seed file .data/campusskill.json not found. Run seed initialization or connect PostgreSQL."
    )


def save_store(db: dict) -> None:
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = DATA_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, indent=2), encoding="utf-8")
    tmp.replace(DATA_FILE)


def sign_token(user: dict, remember_me: bool = False) -> str:
    ttl = 7 * 86400 if remember_me else 12 * 3600
    payload = json.dumps({"uid": user["id"], "role": user["role"], "exp": int(time.time()) + ttl})
    sig = hmac.new(SESSION_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload.encode().hex()}.{sig}"


def verify_token(token: str) -> dict | None:
    if not token or "." not in token:
        return None
    hex_payload, sig = token.split(".", 1)
    try:
        payload_bytes = bytes.fromhex(hex_payload)
        expected = hmac.new(SESSION_SECRET.encode(), payload_bytes, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        data = json.loads(payload_bytes.decode())
        if data.get("exp", 0) < time.time():
            return None
        return data
    except Exception:
        return None


def get_auth_user() -> dict | None:
    auth_header = request.headers.get("Authorization", "")
    token = auth_header[7:].strip() if auth_header.startswith("Bearer ") else request.cookies.get(COOKIE_NAME)
    payload = verify_token(token or "")
    if not payload:
        return None
    db = load_store()
    return next((u for u in db["users"] if u["id"] == payload["uid"] and u.get("is_active", True)), None)


def require_auth(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_auth_user()
        if not user:
            return jsonify({"error": "Authentication required."}), 401
        return fn(user, *args, **kwargs)

    return wrapper


def require_admin(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_auth_user()
        if not user:
            return jsonify({"error": "Authentication required."}), 401
        if user.get("role") != "admin":
            return jsonify({"error": "Administrator privileges required."}), 403
        return fn(user, *args, **kwargs)

    return wrapper


@app.get("/api/health")
def health():
    return jsonify({"status": "ok", "backend": "python-flask"})


@app.get("/api/auth/admin-status")
def admin_status():
    db = load_store()
    has_admin = any(u.get("role") == "admin" and u.get("is_active", True) for u in db["users"])
    raw_passcode = os.environ.get("ADMIN_PASSCODE", "").strip()
    uses_env = bool(raw_passcode and raw_passcode != "MY_ADMIN_PASSCODE")
    return jsonify({"hasAdmin": has_admin, "usesEnvPasscode": uses_env})


EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")


def validate_email_address(raw_email: str) -> dict:
    email = str(raw_email or "").strip().lower()
    if not EMAIL_REGEX.match(email):
        return {
            "valid": False,
            "email": email,
            "format_valid": False,
            "mx_found": False,
            "smtp_check": None,
            "disposable": False,
            "did_you_mean": "",
            "score": 0,
            "source": "format_fallback",
            "message": "Please enter a valid email address (e.g., student@college.edu).",
        }
    api_key = os.environ.get("MAILBOXLAYER_API_KEY", "").strip()
    if not api_key or api_key == "MY_MAILBOXLAYER_API_KEY":
        return {
            "valid": True,
            "email": email,
            "format_valid": True,
            "mx_found": True,
            "smtp_check": None,
            "disposable": False,
            "did_you_mean": "",
            "score": None,
            "source": "format_fallback",
            "message": "Valid email format.",
        }
    try:
        params = urllib.parse.urlencode({"access_key": api_key, "email": email, "smtp": 1, "format": 1})
        data = {}
        for base_url in (
            "https://api.apilayer.net/mailboxlayer/api/check",
            "https://apilayer.net/api/check",
        ):
            try:
                with urllib.request.urlopen(f"{base_url}?{params}", timeout=6) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                if data.get("success") is False and (data.get("error") or {}).get("code") == 101:
                    continue
                break
            except urllib.error.HTTPError as http_err:
                if http_err.code == 401 and base_url.startswith("https://api.apilayer.net"):
                    continue
                raise
        if data.get("success") is False:
            return {
                "valid": True,
                "email": email,
                "format_valid": True,
                "mx_found": True,
                "smtp_check": None,
                "disposable": False,
                "did_you_mean": "",
                "score": None,
                "source": "format_fallback",
                "message": "Valid email format.",
                "provider_warning": (data.get("error") or {}).get("info", "Mailboxlayer error"),
            }
        fmt_ok = bool(data.get("format_valid"))
        mx_ok = data.get("mx_found") is not False
        disposable = bool(data.get("disposable"))
        did_you_mean = str(data.get("did_you_mean") or "").strip()
        is_valid = fmt_ok and mx_ok and not disposable
        msg = "Email address verified via Mailboxlayer."
        if not fmt_ok:
            msg = f"Invalid email format. Did you mean {did_you_mean}?" if did_you_mean else "Email address format is invalid."
        elif not mx_ok:
            msg = f"Email domain cannot receive mail. Did you mean {did_you_mean}?" if did_you_mean else (data.get("reason") or "Email domain has no valid MX record.")
        elif disposable:
            msg = "Disposable or temporary email addresses are not allowed."
        elif did_you_mean:
            msg = f"Email domain is reachable (did you mean {did_you_mean}?)."
        return {
            "valid": is_valid,
            "email": data.get("email") or email,
            "format_valid": fmt_ok,
            "mx_found": mx_ok,
            "smtp_check": data.get("smtp_check"),
            "disposable": disposable,
            "did_you_mean": did_you_mean,
            "score": data.get("score"),
            "source": "mailboxlayer",
            "message": msg,
        }
    except Exception as exc:
        return {
            "valid": True,
            "email": email,
            "format_valid": True,
            "mx_found": True,
            "smtp_check": None,
            "disposable": False,
            "did_you_mean": "",
            "score": None,
            "source": "format_fallback",
            "message": "Valid email format.",
            "provider_warning": str(exc),
        }


@app.post("/api/validate-email")
def api_validate_email():
    body = request.get_json(silent=True) or {}
    return jsonify(validate_email_address(str(body.get("email", ""))))


@app.post("/api/auth/admin-setup")
def admin_setup():
    db = load_store()
    if any(u.get("role") == "admin" and u.get("is_active", True) for u in db["users"]):
        return jsonify({"error": "Initial administrator setup is already completed."}), 403
    body = request.get_json(silent=True) or {}
    full_name = str(body.get("full_name", "")).strip()
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))
    if not full_name or "@" not in email or len(password) < 8:
        return jsonify({"error": "Provide administrator name, valid email, and password (8+ chars)."}), 400
    email_check = validate_email_address(email)
    if not email_check["valid"]:
        return jsonify({"error": email_check["message"], "email_validation": email_check}), 400
    if any(u["email"].lower() == email for u in db["users"]):
        return jsonify({"error": "Email already registered."}), 409
    now = datetime.now(timezone.utc).isoformat()
    admin_user = {
        "id": f"usr-{uuid.uuid4()}",
        "full_name": full_name,
        "email": email,
        "password_hash": generate_password_hash(password),
        "role": "admin",
        "is_active": True,
        "created_at": now,
        "updated_at": now,
    }
    db["users"].append(admin_user)
    save_store(db)
    token = sign_token(admin_user, False)
    resp = make_response(
        jsonify({"token": token, "user": {k: admin_user[k] for k in ("id", "full_name", "email", "role")}}),
        201,
    )
    resp.set_cookie(COOKIE_NAME, token, httponly=True, secure=True, samesite="None")
    return resp


@app.post("/api/auth/register")
def register():
    body = request.get_json(silent=True) or {}
    full_name = str(body.get("full_name", "")).strip()
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))
    confirm = str(body.get("confirm_password", ""))
    college = str(body.get("college", "")).strip()
    course = str(body.get("course", "")).strip()
    year = int(body.get("year_of_study", 1))

    if not full_name or "@" not in email or len(password) < 8 or password != confirm:
        return jsonify({"error": "Invalid registration details."}), 400

    email_check = validate_email_address(email)
    if not email_check["valid"]:
        return jsonify({"error": email_check["message"], "email_validation": email_check}), 400

    db = load_store()
    if any(u["email"].lower() == email for u in db["users"]):
        return jsonify({"error": "Email already registered."}), 409

    now = datetime.now(timezone.utc).isoformat()
    uid = f"usr-{uuid.uuid4()}"
    user = {
        "id": uid,
        "full_name": full_name,
        "email": email,
        "password_hash": generate_password_hash(password),
        "role": "student",
        "is_active": True,
        "created_at": now,
        "updated_at": now,
    }
    db["users"].append(user)
    db["student_profiles"].append(
        {
            "id": f"prof-{uuid.uuid4()}",
            "user_id": uid,
            "phone": "",
            "college": college,
            "course": course,
            "year_of_study": year,
            "profile_photo": "/src/assets/images/student_avatar_default_1797263926437.jpg",
            "career_interests": [],
            "preferred_industry": "",
            "short_term_goal": "",
            "long_term_goal": "",
            "preferred_domains": [],
            "profile_completion": 36,
            "updated_at": now,
        }
    )
    db["academic_details"].append(
        {
            "id": f"acad-{uuid.uuid4()}",
            "user_id": uid,
            "cgpa": None,
            "percentage": None,
            "previous_performance": "",
            "certifications": [],
            "internship_experience": "",
            "projects": [],
            "updated_at": now,
        }
    )
    save_store(db)

    token = sign_token(user, False)
    resp = make_response(
        jsonify({"token": token, "user": {k: user[k] for k in ("id", "full_name", "email", "role")}}),
        201,
    )
    resp.set_cookie(COOKIE_NAME, token, httponly=True, secure=True, samesite="None")
    return resp


@app.post("/api/auth/login")
def login():
    body = request.get_json(silent=True) or {}
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))
    remember = bool(body.get("remember_me", False))
    db = load_store()
    user = next((u for u in db["users"] if u["email"].lower() == email and u.get("is_active", True)), None)
    if not user or not user.get("password_hash") or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Invalid email or password."}), 401

    token = sign_token(user, remember)
    resp = make_response(
        jsonify({"token": token, "user": {k: user[k] for k in ("id", "full_name", "email", "role")}})
    )
    resp.set_cookie(COOKIE_NAME, token, httponly=True, secure=True, samesite="None")
    return resp


@app.post("/api/auth/logout")
def logout():
    resp = make_response(jsonify({"message": "Signed out."}))
    resp.set_cookie(COOKIE_NAME, "", max_age=0)
    return resp


@app.get("/api/auth/me")
@require_auth
def auth_me(user: dict):
    db = load_store()
    profile = next((p for p in db["student_profiles"] if p["user_id"] == user["id"]), None)
    academic = next((a for a in db["academic_details"] if a["user_id"] == user["id"]), None)
    notifs = [n for n in db["notifications"] if n["user_id"] == user["id"]][:15]
    return jsonify(
        {
            "user": {k: user[k] for k in ("id", "full_name", "email", "role", "created_at")},
            "profile": profile,
            "academic": academic,
            "notifications": notifs,
        }
    )


@app.get("/api/skills")
def get_skills():
    db = load_store()
    return jsonify({"skills": [s for s in db["skills"] if s.get("is_active", True)]})


@app.get("/api/careers")
def get_careers():
    db = load_store()
    skill_map = {s["id"]: s for s in db["skills"]}
    careers = []
    for c in db["career_roles"]:
        if not c.get("is_active", True):
            continue
        reqs = [
            {
                "skill_id": r["skill_id"],
                "skill_name": skill_map.get(r["skill_id"], {}).get("name", ""),
                "skill_type": skill_map.get(r["skill_id"], {}).get("skill_type", "Technical"),
                "required_level": r["required_level"],
                "weight": r["weight"],
            }
            for r in db["career_skill_requirements"]
            if r["career_id"] == c["id"]
        ]
        careers.append({**c, "required_skills": reqs})
    return jsonify({"careers": careers})


def calculate_profile_completion(full_name: str, profile: dict | None, academic: dict | None) -> int:
    profile = profile or {}
    academic = academic or {}
    checks = [
        bool((full_name or "").strip()),
        bool((profile.get("phone") or "").strip()),
        bool((profile.get("college") or "").strip()),
        bool((profile.get("course") or "").strip()),
        bool(profile.get("year_of_study") and int(profile.get("year_of_study", 0)) > 0),
        bool(profile.get("career_interests")),
        bool((profile.get("preferred_industry") or "").strip()),
        bool((profile.get("short_term_goal") or "").strip()),
        bool((profile.get("long_term_goal") or "").strip()),
        bool(profile.get("preferred_domains")),
        academic.get("cgpa") is not None,
        academic.get("percentage") is not None,
        bool(academic.get("certifications")),
        bool(academic.get("projects")),
    ]
    return round((sum(1 for c in checks if c) / len(checks)) * 100)


def student_career_matches(db: dict, user_id: str) -> list[dict]:
    profile = next((p for p in db["student_profiles"] if p["user_id"] == user_id), {})
    levels = {
        ss["skill_id"]: ss.get("assessed_level") or ss.get("self_rating", 0)
        for ss in db["student_skills"]
        if ss["user_id"] == user_id
    }
    interests = " ".join(
        (profile.get("career_interests") or [])
        + (profile.get("preferred_domains") or [])
        + [
            profile.get("preferred_industry", ""),
            profile.get("short_term_goal", ""),
            profile.get("long_term_goal", ""),
        ]
    )
    return compute_career_matches(
        levels,
        interests,
        [c for c in db["career_roles"] if c.get("is_active", True)],
        db["career_skill_requirements"],
        {s["id"]: s for s in db["skills"]},
        db["settings"],
    )


def sync_student_recommendations(db: dict, user_id: str, invalidate_ai: bool = True) -> list[dict]:
    matches = student_career_matches(db, user_id)
    now = datetime.now(timezone.utc).isoformat()
    existing_ai = (
        {}
        if invalidate_ai
        else {
            r["career_id"]: r.get("ai_explanation")
            for r in db.get("career_recommendations", [])
            if r["user_id"] == user_id and r.get("ai_explanation")
        }
    )
    db["career_recommendations"] = [r for r in db.get("career_recommendations", []) if r["user_id"] != user_id]
    for m in matches:
        db["career_recommendations"].append(
            {
                "id": f"rec-{uuid.uuid4()}",
                "user_id": user_id,
                "career_id": m["career_id"],
                "match_percentage": m["match_percentage"],
                "technical_match_pct": m["technical_match_pct"],
                "soft_match_pct": m["soft_match_pct"],
                "interest_match_pct": m["interest_match_pct"],
                "matching_skills": m["matching_skills"],
                "missing_skills": m["missing_skills"],
                "ai_explanation": existing_ai.get(m["career_id"]),
                "created_at": now,
            }
        )
    return matches


@app.get("/api/students/profile")
@require_auth
def get_student_profile(user: dict):
    db = load_store()
    profile = next((p for p in db["student_profiles"] if p["user_id"] == user["id"]), None)
    academic = next((a for a in db["academic_details"] if a["user_id"] == user["id"]), None)
    return jsonify(
        {
            "user": {k: user[k] for k in ("id", "full_name", "email", "role", "created_at")},
            "profile": profile,
            "academic": academic,
        }
    )


@app.put("/api/students/profile")
@require_auth
def update_student_profile(user: dict):
    body = request.get_json(silent=True) or {}
    db = load_store()
    target_user = next((u for u in db["users"] if u["id"] == user["id"]), None)
    if not target_user:
        return jsonify({"error": "User not found."}), 404

    now = datetime.now(timezone.utc).isoformat()
    full_name = str(body.get("full_name", target_user["full_name"])).strip()
    if not full_name:
        return jsonify({"error": "Full name cannot be empty."}), 400

    req_email = str(body.get("email", target_user["email"])).strip().lower()
    if "@" not in req_email or "." not in req_email:
        return jsonify({"error": "Please provide a valid email address."}), 400
    if req_email != target_user["email"].lower():
        email_check = validate_email_address(req_email)
        if not email_check["valid"]:
            return jsonify({"error": email_check["message"], "email_validation": email_check}), 400
    if req_email != target_user["email"].lower() and any(
        u["id"] != target_user["id"] and u["email"].lower() == req_email for u in db["users"]
    ):
        return jsonify({"error": "An account with this email address already exists."}), 409

    target_user["full_name"] = full_name
    target_user["email"] = req_email
    target_user["updated_at"] = now

    def to_list(val) -> list[str]:
        if isinstance(val, list):
            return [str(v).strip() for v in val if str(v).strip()]
        if isinstance(val, str):
            return [s.strip() for s in val.split(",") if s.strip()]
        return []

    profile = next((p for p in db["student_profiles"] if p["user_id"] == target_user["id"]), None)
    if not profile:
        profile = {
            "id": f"prof-{uuid.uuid4()}",
            "user_id": target_user["id"],
            "phone": "",
            "college": "",
            "course": "",
            "year_of_study": 1,
            "profile_photo": "/src/assets/images/student_avatar_default_1797263926437.jpg",
            "career_interests": [],
            "preferred_industry": "",
            "short_term_goal": "",
            "long_term_goal": "",
            "preferred_domains": [],
            "profile_completion": 0,
            "updated_at": now,
        }
        db["student_profiles"].append(profile)

    photo = str(body.get("profile_photo") or profile.get("profile_photo", "")).strip()
    if photo.startswith(
        (
            "/src/assets/",
            "data:image/png;base64,",
            "data:image/jpeg;base64,",
            "data:image/jpg;base64,",
            "data:image/webp;base64,",
        )
    ):
        profile["profile_photo"] = photo

    profile["phone"] = str(body.get("phone", profile.get("phone", ""))).strip()
    profile["college"] = str(body.get("college", profile.get("college", ""))).strip()
    profile["course"] = str(body.get("course", profile.get("course", ""))).strip()
    profile["year_of_study"] = min(6, max(1, int(body.get("year_of_study") or profile.get("year_of_study") or 1)))
    if "career_interests" in body:
        profile["career_interests"] = to_list(body.get("career_interests"))
    if "preferred_domains" in body:
        profile["preferred_domains"] = to_list(body.get("preferred_domains"))
    profile["preferred_industry"] = str(body.get("preferred_industry", profile.get("preferred_industry", ""))).strip()
    profile["short_term_goal"] = str(body.get("short_term_goal", profile.get("short_term_goal", ""))).strip()
    profile["long_term_goal"] = str(body.get("long_term_goal", profile.get("long_term_goal", ""))).strip()
    profile["updated_at"] = now

    academic = next((a for a in db["academic_details"] if a["user_id"] == target_user["id"]), None)
    if not academic:
        academic = {
            "id": f"acad-{uuid.uuid4()}",
            "user_id": target_user["id"],
            "cgpa": None,
            "percentage": None,
            "previous_performance": "",
            "certifications": [],
            "internship_experience": "",
            "projects": [],
            "updated_at": now,
        }
        db["academic_details"].append(academic)

    cgpa_raw = body.get("cgpa")
    pct_raw = body.get("percentage")
    academic["cgpa"] = None if cgpa_raw in (None, "") else float(cgpa_raw)
    academic["percentage"] = None if pct_raw in (None, "") else float(pct_raw)
    academic["previous_performance"] = str(
        body.get("previous_performance", academic.get("previous_performance", ""))
    ).strip()
    if "certifications" in body:
        academic["certifications"] = to_list(body.get("certifications"))
    academic["internship_experience"] = str(
        body.get("internship_experience", academic.get("internship_experience", ""))
    ).strip()
    if "projects" in body:
        academic["projects"] = to_list(body.get("projects"))
    academic["updated_at"] = now

    profile["profile_completion"] = calculate_profile_completion(target_user["full_name"], profile, academic)
    sync_student_recommendations(db, target_user["id"], invalidate_ai=True)
    save_store(db)

    return jsonify(
        {
            "message": "Profile updated successfully.",
            "user": {k: target_user[k] for k in ("id", "full_name", "email", "role", "created_at")},
            "profile": profile,
            "academic": academic,
        }
    )


@app.get("/api/students/skills")
@require_auth
def get_student_skills(user: dict):
    db = load_store()
    ss_map = {ss["skill_id"]: ss for ss in db["student_skills"] if ss["user_id"] == user["id"]}
    items = [
        {
            **s,
            "self_rating": ss_map.get(s["id"], {}).get("self_rating", 0),
            "assessed_level": ss_map.get(s["id"], {}).get("assessed_level", 0),
            "latest_score_pct": ss_map.get(s["id"], {}).get("latest_score_pct"),
        }
        for s in db["skills"]
        if s.get("is_active", True)
    ]
    return jsonify({"skills": items})


@app.put("/api/students/skills")
@require_auth
def update_student_skills(user: dict):
    body = request.get_json(silent=True) or {}
    db = load_store()
    now = datetime.now(timezone.utc).isoformat()
    valid_ids = {s["id"] for s in db["skills"]}
    for item in body.get("skills") or []:
        sid = str(item.get("skill_id", ""))
        if sid not in valid_ids:
            continue
        rating = min(5, max(0, int(item.get("self_rating") or 0)))
        rec = next((ss for ss in db["student_skills"] if ss["user_id"] == user["id"] and ss["skill_id"] == sid), None)
        if not rec:
            db["student_skills"].append(
                {
                    "id": f"ss-{uuid.uuid4()}",
                    "user_id": user["id"],
                    "skill_id": sid,
                    "self_rating": rating,
                    "assessed_level": 0,
                    "latest_score_pct": None,
                    "updated_at": now,
                }
            )
        else:
            rec["self_rating"] = rating
            rec["updated_at"] = now

    sync_student_recommendations(db, user["id"], invalidate_ai=True)
    save_store(db)
    return jsonify({"message": "Self-reported skill ratings saved."})


@app.get("/api/students/dashboard")
@require_auth
def get_student_dashboard(user: dict):
    db = load_store()
    profile = next((p for p in db["student_profiles"] if p["user_id"] == user["id"]), None)
    academic = next((a for a in db["academic_details"] if a["user_id"] == user["id"]), None)
    ss_map = {ss["skill_id"]: ss for ss in db["student_skills"] if ss["user_id"] == user["id"]}
    skills_summary = [
        {
            "skill_id": sk["id"],
            "code": sk["code"],
            "name": sk["name"],
            "skill_type": sk["skill_type"],
            "category": sk["category"],
            "self_rating": ss_map.get(sk["id"], {}).get("self_rating", 0),
            "assessed_level": ss_map.get(sk["id"], {}).get("assessed_level", 0),
            "latest_score_pct": ss_map.get(sk["id"], {}).get("latest_score_pct"),
        }
        for sk in db["skills"]
        if sk.get("is_active", True)
    ]
    completed = sorted(
        [a for a in db["assessment_attempts"] if a["user_id"] == user["id"] and a["status"] == "completed"],
        key=lambda a: a.get("completed_at") or "",
        reverse=True,
    )
    assessed_ids = {a["skill_id"] for a in completed}
    total_cats = sum(1 for c in db["assessment_categories"] if c.get("is_active", True))
    avg_score = round(sum(a["score_percentage"] for a in completed) / len(completed), 1) if completed else 0
    recs = student_career_matches(db, user["id"])
    top_five = recs[:5]
    roadmaps = [r for r in db["learning_roadmaps"] if r["user_id"] == user["id"]]
    rm_ids = {r["id"] for r in roadmaps}
    tasks = [t for t in db["roadmap_tasks"] if t["roadmap_id"] in rm_ids]
    done_tasks = sum(1 for t in tasks if t["status"] == "completed")
    skill_name_map = {s["id"]: s["name"] for s in db["skills"]}
    notifs = [n for n in db["notifications"] if n["user_id"] == user["id"]][:15]
    return jsonify(
        {
            "user": {k: user[k] for k in ("id", "full_name", "email", "role", "created_at")},
            "stats": {
                "profile_completion": profile.get("profile_completion", 0) if profile else 0,
                "assessments_completed": len(assessed_ids),
                "total_assessments": total_cats,
                "average_skill_score": avg_score,
                "career_match_percentage": top_five[0]["match_percentage"] if top_five else 0,
            },
            "profile": profile,
            "academic": academic,
            "skills": skills_summary,
            "recommended_careers": top_five,
            "assessment_progress": {
                "completed_count": len(assessed_ids),
                "pending_count": max(0, total_cats - len(assessed_ids)),
                "recent_scores": [
                    {
                        "id": a["id"],
                        "skill_name": skill_name_map.get(a["skill_id"], "Skill"),
                        "score_percentage": a["score_percentage"],
                        "skill_level": a["skill_level"],
                        "skill_level_label": a["skill_level_label"],
                        "completed_at": a.get("completed_at"),
                    }
                    for a in completed[:5]
                ],
                "pending_categories": [
                    {"id": c["id"], "title": c["title"], "skill_name": skill_name_map.get(c["skill_id"], "")}
                    for c in db["assessment_categories"]
                    if c.get("is_active", True) and c["skill_id"] not in assessed_ids
                ][:6],
            },
            "learning_progress": {
                "total_tasks": len(tasks),
                "completed_tasks": done_tasks,
                "pending_tasks": len(tasks) - done_tasks,
                "overall_percentage": round((done_tasks / len(tasks)) * 100) if tasks else 0,
                "active_roadmaps": len(roadmaps),
            },
            "recent_activity": [],
            "notifications": notifs,
        }
    )


@app.get("/api/skill-gaps")
@require_auth
def get_skill_gaps(user: dict):
    db = load_store()
    matches = student_career_matches(db, user["id"])
    req_career = str(request.args.get("career_id", ""))
    selected = next((m for m in matches if m["career_id"] == req_career or m["slug"] == req_career), None)
    if not selected and matches:
        selected = matches[0]
    if not selected:
        return jsonify({"error": "No career roles configured."}), 404
    return jsonify(
        {
            "selected_career": selected,
            "available_careers": [
                {
                    "career_id": m["career_id"],
                    "title": m["title"],
                    "domain": m["domain"],
                    "match_percentage": m["match_percentage"],
                }
                for m in matches
            ],
            "gaps": selected["skill_gaps"],
        }
    )


@app.get("/api/careers/recommendations")
@require_auth
def get_recommendations(user: dict):
    db = load_store()
    matches = student_career_matches(db, user["id"])
    return jsonify({"top_five": matches[:5], "recommendations": matches})


@app.post("/api/careers/<career_id>/explain")
@require_auth
def api_explain_career(user: dict, career_id: str):
    db = load_store()
    profile = next((p for p in db["student_profiles"] if p["user_id"] == user["id"]), {})
    levels = {
        ss["skill_id"]: ss["assessed_level"] or ss["self_rating"]
        for ss in db["student_skills"]
        if ss["user_id"] == user["id"]
    }
    matches = compute_career_matches(
        levels,
        " ".join(profile.get("career_interests") or []),
        db["career_roles"],
        db["career_skill_requirements"],
        {s["id"]: s for s in db["skills"]},
        db["settings"],
    )
    target = next((m for m in matches if m["career_id"] == career_id or m["slug"] == career_id), None)
    if not target:
        return jsonify({"error": "Career role not found."}), 404
    try:
        explanation = explain_career_fit({"full_name": user["full_name"], **profile}, target)
        return jsonify({"explanation": explanation})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502


@app.post("/api/roadmaps/generate")
@require_auth
def api_generate_roadmap(user: dict):
    body = request.get_json(silent=True) or {}
    career_id = str(body.get("career_id", ""))
    db = load_store()
    career = next((c for c in db["career_roles"] if c["id"] == career_id or c["slug"] == career_id), None)
    if not career:
        return jsonify({"error": "Career role not found."}), 400

    levels = {
        ss["skill_id"]: ss["assessed_level"] or ss["self_rating"]
        for ss in db["student_skills"]
        if ss["user_id"] == user["id"]
    }
    c_reqs = [r for r in db["career_skill_requirements"] if r["career_id"] == career["id"]]
    gaps = compute_skill_gaps(levels, {s["id"]: s for s in db["skills"]}, c_reqs)

    try:
        plan = generate_roadmap_plan(career["title"], gaps, db["learning_resources"])
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502

    roadmap_id = f"rm-{uuid.uuid4()}"
    now = datetime.now(timezone.utc).isoformat()
    roadmap = {
        "id": roadmap_id,
        "user_id": user["id"],
        "career_id": career["id"],
        "career_title": career["title"],
        "summary": plan.get("summary", ""),
        "ai_notes": plan.get("ai_notes", ""),
        "created_at": now,
    }
    res_by_code = {r["code"]: r for r in db["learning_resources"]}
    tasks = []
    for idx, t in enumerate(plan.get("tasks", [])):
        res = res_by_code.get(t.get("resource_code"))
        tasks.append(
            {
                "id": f"task-{uuid.uuid4()}",
                "roadmap_id": roadmap_id,
                "phase_number": t.get("phase_number", idx + 1),
                "phase_title": t.get("phase_title", f"Phase {idx + 1}"),
                "week_number": t.get("week_number", idx + 1),
                "topic": t.get("topic", ""),
                "description": t.get("description", ""),
                "skill_id": "",
                "skill_name": t.get("skill_name", ""),
                "priority": t.get("priority", "Medium"),
                "resource_url": res["url"] if res else "",
                "resource_title": res["title"] if res else "External suggestion — verify link",
                "resource_verified": bool(res and res.get("is_verified")),
                "estimated_duration": t.get("estimated_duration", "3 hours"),
                "status": "pending",
                "completed_at": None,
            }
        )
    db["learning_roadmaps"].insert(0, roadmap)
    db["roadmap_tasks"].extend(tasks)
    save_store(db)
    return jsonify({"roadmap": {**roadmap, "tasks": tasks}}), 201


@app.post("/api/admin/datasets/preview")
@require_admin
def api_preview_csv(_admin: dict):
    body = request.get_json(silent=True) or {}
    content = str(body.get("csv_content", ""))
    filename = str(body.get("filename", "dataset.csv"))
    reader = csv.DictReader(io.StringIO(content))
    rows = list(reader)
    if not rows:
        return jsonify({"error": "CSV file is empty."}), 400
    cols = list(rows[0].keys())
    missing = sum(1 for r in rows for c in cols if not str(r.get(c, "")).strip())
    seen = set()
    dupes = 0
    for r in rows:
        key = tuple(r.get(c, "") for c in cols)
        if key in seen:
            dupes += 1
        seen.add(key)
    return jsonify(
        {
            "filename": filename,
            "total_rows": len(rows),
            "columns": cols,
            "missing_value_count": missing,
            "duplicate_count": dupes,
            "preview_rows": rows[:10],
        }
    )


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_frontend(path: str):
    if DIST_DIR.exists():
        target = DIST_DIR / path
        if path and target.exists() and target.is_file():
            return send_from_directory(str(DIST_DIR), path)
        return send_from_directory(str(DIST_DIR), "index.html")
    return jsonify({"message": "Build frontend with 'npm run build' to serve static HTML/CSS/JS/Bootstrap bundle."})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port)
