# CampusSkill AI

**AI-Based Student Skill Assessment, Career Recommendation, Skill Gap Analysis & Personalized Learning Roadmap Platform**

## Tech Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES6+), Bootstrap 5.3, Bootstrap Icons, Chart.js
- **Live Preview Server (AI Studio / Node.js):** Express + TypeScript (`server.ts`) with `@google/genai` (`gemini-4-hydrogen`)
- **Python / Flask Backend (`flask_backend/`):** Flask, Werkzeug, `google-genai`, `psycopg2-binary`, `pandas`, `scikit-learn`, PostgreSQL schema (`flask_backend/schema.sql`)

---

## Quick Start (Live Preview / Node.js + Vite)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables in `.env` (see `.env.example`):
   - `GEMINI_API_KEY` — required for Gemini AI career explanations and learning roadmap generation.
   - `SESSION_SECRET` — optional HMAC session signing secret.
   - `ADMIN_PASSCODE` — optional administrator passcode (or claim the first admin account directly in the UI).
3. Start development server on port `3000`:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```

---

## Running the Python / Flask Backend (Local or Railway)

1. Build the HTML/CSS/JS/Bootstrap static assets:
   ```bash
   npm run build
   ```
2. Create a Python virtual environment and install dependencies:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r flask_backend/requirements.txt
   ```
3. Initialize PostgreSQL schema (when connecting a PostgreSQL instance):
   ```bash
   psql "$DATABASE_URL" -f flask_backend/schema.sql
   ```
4. Run Flask locally:
   ```bash
   python flask_backend/app.py
   ```
5. Deploy on Railway using `flask_backend/Procfile` and set `GEMINI_API_KEY`, `DATABASE_URL`, and `SESSION_SECRET` in Railway project variables.
