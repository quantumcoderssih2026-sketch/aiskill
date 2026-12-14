import crypto from 'crypto';
import express from 'express';
import { parse } from 'csv-parse/sync';
import {
  clearSessionCookie,
  hashPassword,
  requireAdmin,
  requireAuth,
  sanitizeUser,
  setSessionCookie,
  signAuthToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import {
  computeCareerRecommendations,
  computeSkillGapsForCareer,
  scoreToSkillLevel,
} from './algorithms.ts';
import { calculateProfileCompletion, getDb, saveDb } from './db.ts';
import { validateEmailAddress } from './emailValidation.ts';
import { generateCareerExplanation, generatePersonalizedRoadmap } from './gemini.ts';
import type {
  AssessmentAttempt,
  LearningRoadmap,
  QuestionOption,
  RoadmapTask,
  User,
} from './types.ts';

function logAdminAction(
  adminUserId: string,
  action: string,
  targetType: string,
  targetId: string,
  details: string
): void {
  const db = getDb();
  db.admin_activity_logs.unshift({
    id: `log-${crypto.randomUUID()}`,
    admin_user_id: adminUserId,
    action,
    target_type: targetType,
    target_id: targetId,
    details,
    created_at: new Date().toISOString(),
  });
  if (db.admin_activity_logs.length > 200) {
    db.admin_activity_logs = db.admin_activity_logs.slice(0, 200);
  }
}

function syncStudentCareerRecommendations(
  db: ReturnType<typeof getDb>,
  userId: string,
  invalidateAi = true
): void {
  const matches = computeCareerRecommendations(db, userId);
  const now = new Date().toISOString();
  const existingExplanations = invalidateAi
    ? new Map<string, string | null>()
    : new Map(
        db.career_recommendations
          .filter((r) => r.user_id === userId && r.ai_explanation)
          .map((r) => [r.career_id, r.ai_explanation])
      );

  db.career_recommendations = db.career_recommendations.filter((r) => r.user_id !== userId);
  for (const m of matches) {
    db.career_recommendations.push({
      id: `rec-${crypto.randomUUID()}`,
      user_id: userId,
      career_id: m.career_id,
      match_percentage: m.match_percentage,
      technical_match_pct: m.technical_match_pct,
      soft_match_pct: m.soft_match_pct,
      interest_match_pct: m.interest_match_pct,
      matching_skills: m.matching_skills,
      missing_skills: m.missing_skills,
      ai_explanation: existingExplanations.get(m.career_id) || null,
      created_at: now,
    });
  }
}

export function createApiRouter() {
  const router = express.Router();

  // ==================== AUTHENTICATION ====================

  router.get('/auth/admin-status', (_req, res) => {
    const db = getDb();
    const hasAdmin = db.users.some((u) => u.role === 'admin' && u.is_active);
    const rawPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    const usesEnvPasscode = Boolean(rawPasscode && rawPasscode !== 'MY_ADMIN_PASSCODE');
    res.json({ hasAdmin, usesEnvPasscode });
  });

  router.post('/validate-email', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const result = await validateEmailAddress(email);
    res.json(result);
  });

  router.post('/auth/admin-setup', async (req, res) => {
    const db = getDb();
    const existingAdmin = db.users.some((u) => u.role === 'admin' && u.is_active);
    if (existingAdmin) {
      res.status(403).json({
        error: 'Initial administrator setup is already completed. Please sign in with your admin email and password.',
      });
      return;
    }

    const fullName = String(req.body?.full_name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!fullName || !email || !email.includes('@') || password.length < 8) {
      res.status(400).json({
        error: 'Provide full name, valid email, and a password of at least 8 characters.',
      });
      return;
    }

    const emailCheck = await validateEmailAddress(email);
    if (!emailCheck.valid) {
      res.status(400).json({ error: emailCheck.message, email_validation: emailCheck });
      return;
    }

    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const adminUser: User = {
      id: `usr-${crypto.randomUUID()}`,
      full_name: fullName,
      email,
      password_hash: hashPassword(password),
      role: 'admin',
      is_active: true,
      created_at: now,
      updated_at: now,
    };

    db.users.push(adminUser);
    logAdminAction(adminUser.id, 'ADMIN_BOOTSTRAP', 'user', adminUser.id, 'Initial admin account claimed.');
    saveDb(db);

    const token = signAuthToken(adminUser, false);
    setSessionCookie(res, token, false);
    res.status(201).json({ token, user: sanitizeUser(adminUser) });
  });

  router.post('/auth/register', async (req, res) => {
    const db = getDb();
    const fullName = String(req.body?.full_name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirm_password || '');
    const college = String(req.body?.college || '').trim();
    const course = String(req.body?.course || '').trim();
    const yearOfStudy = Number(req.body?.year_of_study || 1);

    if (!fullName || !email || !email.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid full name and email address.' });
      return;
    }
    const emailCheck = await validateEmailAddress(email);
    if (!emailCheck.valid) {
      res.status(400).json({ error: emailCheck.message, email_validation: emailCheck });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Password and confirm password do not match.' });
      return;
    }
    if (!college || !course) {
      res.status(400).json({ error: 'College name and course are required.' });
      return;
    }
    if (Number.isNaN(yearOfStudy) || yearOfStudy < 1 || yearOfStudy > 6) {
      res.status(400).json({ error: 'Year of study must be between 1 and 6.' });
      return;
    }

    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const userId = `usr-${crypto.randomUUID()}`;

    // Public registration strictly forces role = 'student'
    const newUser: User = {
      id: userId,
      full_name: fullName,
      email,
      password_hash: hashPassword(password),
      role: 'student',
      is_active: true,
      created_at: now,
      updated_at: now,
    };

    const profile = {
      id: `prof-${crypto.randomUUID()}`,
      user_id: userId,
      phone: '',
      college,
      course,
      year_of_study: yearOfStudy,
      profile_photo: '/src/assets/images/student_avatar_default_1797263926437.jpg',
      career_interests: [] as string[],
      preferred_industry: '',
      short_term_goal: '',
      long_term_goal: '',
      preferred_domains: [] as string[],
      profile_completion: 0,
      updated_at: now,
    };

    const academic = {
      id: `acad-${crypto.randomUUID()}`,
      user_id: userId,
      cgpa: null,
      percentage: null,
      previous_performance: '',
      certifications: [] as string[],
      internship_experience: '',
      projects: [] as string[],
      updated_at: now,
    };

    profile.profile_completion = calculateProfileCompletion(fullName, profile, academic);

    db.users.push(newUser);
    db.student_profiles.push(profile);
    db.academic_details.push(academic);
    db.notifications.unshift({
      id: `notif-${crypto.randomUUID()}`,
      user_id: userId,
      title: 'Welcome to CampusSkill AI',
      message: 'Complete your academic profile and take your first skill assessment to unlock personalized career matches.',
      type: 'info',
      is_read: false,
      created_at: now,
    });

    saveDb(db);

    const token = signAuthToken(newUser, false);
    setSessionCookie(res, token, false);
    res.status(201).json({
      token,
      user: sanitizeUser(newUser),
    });
  });

  router.post('/auth/login', (req, res) => {
    const db = getDb();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rememberMe = Boolean(req.body?.remember_me);
    const loginAsAdmin = Boolean(req.body?.admin_mode);

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const rawPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    const envPasscode = rawPasscode && rawPasscode !== 'MY_ADMIN_PASSCODE' ? rawPasscode : '';

    let user = db.users.find((u) => u.email.toLowerCase() === email && u.is_active) || null;

    // Optional ADMIN_PASSCODE login bootstrap when configured in server env
    if (loginAsAdmin && envPasscode && password === envPasscode) {
      if (!user) {
        const now = new Date().toISOString();
        user = {
          id: `usr-${crypto.randomUUID()}`,
          full_name: 'Platform Administrator',
          email,
          password_hash: null,
          role: 'admin',
          is_active: true,
          created_at: now,
          updated_at: now,
        };
        db.users.push(user);
        saveDb(db);
      } else if (user.role !== 'admin') {
        res.status(403).json({ error: 'This email belongs to a student account.' });
        return;
      }
      const token = signAuthToken(user, rememberMe);
      setSessionCookie(res, token, rememberMe);
      res.json({ token, user: sanitizeUser(user) });
      return;
    }

    if (loginAsAdmin && !db.users.some((u) => u.role === 'admin' && u.is_active)) {
      res.status(401).json({
        error: 'No administrator account exists yet. Click "Create Administrator Account" below to set up your admin login.',
      });
      return;
    }

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (loginAsAdmin && user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges are required for admin sign-in.' });
      return;
    }

    const token = signAuthToken(user, rememberMe);
    setSessionCookie(res, token, rememberMe);
    res.json({ token, user: sanitizeUser(user) });
  });

  router.post('/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ message: 'Signed out successfully.' });
  });

  router.post('/auth/forgot-password', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (user) {
      db.notifications.unshift({
        id: `notif-${crypto.randomUUID()}`,
        user_id: user.id,
        title: 'Password Reset Requested',
        message: 'A password reset request was submitted. An administrator can issue a temporary reset code if email delivery is not configured.',
        type: 'warning',
        is_read: false,
        created_at: new Date().toISOString(),
      });
      saveDb(db);
    }
    res.json({
      message:
        'If an account exists for that email, a reset request has been logged. Ask your campus administrator for a one-time reset code if SMTP is not enabled.',
    });
  });

  router.post('/auth/reset-password', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const resetCode = String(req.body?.reset_code || '').trim().toUpperCase();
    const newPassword = String(req.body?.new_password || '');

    if (!email || !resetCode || newPassword.length < 8) {
      res.status(400).json({
        error: 'Email, valid reset code, and a new password (8+ characters) are required.',
      });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email && u.is_active);
    if (
      !user ||
      !user.reset_code_hash ||
      !user.reset_code_expires_at ||
      new Date(user.reset_code_expires_at).getTime() < Date.now() ||
      !verifyPassword(resetCode, user.reset_code_hash)
    ) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }

    user.password_hash = hashPassword(newPassword);
    user.reset_code_hash = null;
    user.reset_code_expires_at = null;
    user.updated_at = new Date().toISOString();
    saveDb(db);

    res.json({ message: 'Password updated successfully. You can now sign in.' });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const profile = db.student_profiles.find((p) => p.user_id === user.id) || null;
    const academic = db.academic_details.find((a) => a.user_id === user.id) || null;
    const notifications = db.notifications
      .filter((n) => n.user_id === user.id)
      .slice(0, 15);

    res.json({
      user: sanitizeUser(user),
      profile,
      academic,
      notifications,
    });
  });

  // ==================== STUDENT PROFILE & DASHBOARD ====================

  router.get('/students/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const profile = db.student_profiles.find((p) => p.user_id === user.id);
    const academic = db.academic_details.find((a) => a.user_id === user.id);
    res.json({
      user: sanitizeUser(user),
      profile: profile || null,
      academic: academic || null,
    });
  });

  router.put('/students/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const now = new Date().toISOString();

    const fullName = String(req.body?.full_name ?? user.full_name).trim();
    if (!fullName) {
      res.status(400).json({ error: 'Full name cannot be empty.' });
      return;
    }

    const requestedEmail =
      req.body?.email !== undefined
        ? String(req.body.email).trim().toLowerCase()
        : user.email.toLowerCase();
    if (!requestedEmail || !requestedEmail.includes('@') || !requestedEmail.includes('.')) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (requestedEmail !== user.email.toLowerCase()) {
      const emailCheck = await validateEmailAddress(requestedEmail);
      if (!emailCheck.valid) {
        res.status(400).json({ error: emailCheck.message, email_validation: emailCheck });
        return;
      }
    }
    if (
      requestedEmail !== user.email.toLowerCase() &&
      db.users.some((u) => u.id !== user.id && u.email.toLowerCase() === requestedEmail)
    ) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    user.full_name = fullName;
    user.email = requestedEmail;
    user.updated_at = now;

    let profile = db.student_profiles.find((p) => p.user_id === user.id);
    if (!profile) {
      profile = {
        id: `prof-${crypto.randomUUID()}`,
        user_id: user.id,
        phone: '',
        college: '',
        course: '',
        year_of_study: 1,
        profile_photo: '/src/assets/images/student_avatar_default_1797263926437.jpg',
        career_interests: [],
        preferred_industry: '',
        short_term_goal: '',
        long_term_goal: '',
        preferred_domains: [],
        profile_completion: 0,
        updated_at: now,
      };
      db.student_profiles.push(profile);
    }

    const toStringArray = (val: unknown): string[] => {
      if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
      if (typeof val === 'string') {
        return val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      return [];
    };

    const photo = String(req.body?.profile_photo || profile.profile_photo).trim();
    const isSafePhoto =
      photo.startsWith('/src/assets/') ||
      photo.startsWith('data:image/png;base64,') ||
      photo.startsWith('data:image/jpeg;base64,') ||
      photo.startsWith('data:image/jpg;base64,') ||
      photo.startsWith('data:image/webp;base64,');

    profile.phone = String(req.body?.phone ?? profile.phone).trim();
    profile.college = String(req.body?.college ?? profile.college).trim();
    profile.course = String(req.body?.course ?? profile.course).trim();
    profile.year_of_study = Math.min(6, Math.max(1, Number(req.body?.year_of_study ?? profile.year_of_study) || 1));
    if (isSafePhoto) {
      profile.profile_photo = photo;
    }
    profile.career_interests = toStringArray(req.body?.career_interests ?? profile.career_interests);
    profile.preferred_industry = String(req.body?.preferred_industry ?? profile.preferred_industry).trim();
    profile.short_term_goal = String(req.body?.short_term_goal ?? profile.short_term_goal).trim();
    profile.long_term_goal = String(req.body?.long_term_goal ?? profile.long_term_goal).trim();
    profile.preferred_domains = toStringArray(req.body?.preferred_domains ?? profile.preferred_domains);
    profile.updated_at = now;

    let academic = db.academic_details.find((a) => a.user_id === user.id);
    if (!academic) {
      academic = {
        id: `acad-${crypto.randomUUID()}`,
        user_id: user.id,
        cgpa: null,
        percentage: null,
        previous_performance: '',
        certifications: [],
        internship_experience: '',
        projects: [],
        updated_at: now,
      };
      db.academic_details.push(academic);
    }

    const cgpaRaw = req.body?.cgpa;
    const pctRaw = req.body?.percentage;
    if (cgpaRaw === '' || cgpaRaw === null || cgpaRaw === undefined) {
      academic.cgpa = null;
    } else {
      const parsedCgpa = Number(cgpaRaw);
      if (Number.isNaN(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10) {
        res.status(400).json({ error: 'CGPA must be between 0 and 10.' });
        return;
      }
      academic.cgpa = parsedCgpa;
    }
    if (pctRaw === '' || pctRaw === null || pctRaw === undefined) {
      academic.percentage = null;
    } else {
      const parsedPct = Number(pctRaw);
      if (Number.isNaN(parsedPct) || parsedPct < 0 || parsedPct > 100) {
        res.status(400).json({ error: 'Percentage must be between 0 and 100.' });
        return;
      }
      academic.percentage = parsedPct;
    }
    academic.previous_performance = String(req.body?.previous_performance ?? academic.previous_performance).trim();
    academic.certifications = toStringArray(req.body?.certifications ?? academic.certifications);
    academic.internship_experience = String(req.body?.internship_experience ?? academic.internship_experience).trim();
    academic.projects = toStringArray(req.body?.projects ?? academic.projects);
    academic.updated_at = now;

    profile.profile_completion = calculateProfileCompletion(user.full_name, profile, academic);
    syncStudentCareerRecommendations(db, user.id, true);
    saveDb(db);

    res.json({
      message: 'Profile updated successfully.',
      user: sanitizeUser(user),
      profile,
      academic,
    });
  });

  router.put('/students/notifications/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    for (const n of db.notifications) {
      if (n.user_id === req.authUser!.id) {
        n.is_read = true;
      }
    }
    saveDb(db);
    res.json({ ok: true });
  });

  router.get('/students/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const profile = db.student_profiles.find((p) => p.user_id === user.id);
    const academic = db.academic_details.find((a) => a.user_id === user.id);

    const activeSkills = db.skills.filter((s) => s.is_active);
    const studentSkillMap = new Map(
      db.student_skills.filter((ss) => ss.user_id === user.id).map((ss) => [ss.skill_id, ss])
    );

    const skillsSummary = activeSkills.map((sk) => {
      const st = studentSkillMap.get(sk.id);
      return {
        skill_id: sk.id,
        code: sk.code,
        name: sk.name,
        skill_type: sk.skill_type,
        category: sk.category,
        self_rating: st?.self_rating || 0,
        assessed_level: st?.assessed_level || 0,
        latest_score_pct: st?.latest_score_pct ?? null,
      };
    });

    const completedAttempts = db.assessment_attempts
      .filter((a) => a.user_id === user.id && a.status === 'completed')
      .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''));

    const assessedSkillIds = new Set(completedAttempts.map((a) => a.skill_id));
    const totalCategories = db.assessment_categories.filter((c) => c.is_active).length;

    const avgSkillScore =
      completedAttempts.length > 0
        ? Math.round(
            (completedAttempts.reduce((acc, a) => acc + a.score_percentage, 0) /
              completedAttempts.length) *
              10
          ) / 10
        : 0;

    const recommendations = computeCareerRecommendations(db, user.id);
    const topFiveCareers = recommendations.slice(0, 5);
    const topMatchPct = topFiveCareers.length > 0 ? topFiveCareers[0].match_percentage : 0;

    const roadmaps = db.learning_roadmaps.filter((r) => r.user_id === user.id);
    const roadmapIds = new Set(roadmaps.map((r) => r.id));
    const tasks = db.roadmap_tasks.filter((t) => roadmapIds.has(t.roadmap_id));
    const completedTasks = tasks.filter((t) => t.status === 'completed').length;
    const pendingTasks = tasks.length - completedTasks;
    const learningProgressPct = tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;

    const skillNameMap = new Map(db.skills.map((s) => [s.id, s.name]));
    const recentAssessments = completedAttempts.slice(0, 5).map((a) => ({
      id: a.id,
      skill_name: skillNameMap.get(a.skill_id) || 'Skill',
      score_percentage: a.score_percentage,
      skill_level: a.skill_level,
      skill_level_label: a.skill_level_label,
      completed_at: a.completed_at,
    }));

    const pendingCategories = db.assessment_categories
      .filter((c) => c.is_active && !assessedSkillIds.has(c.skill_id))
      .slice(0, 6)
      .map((c) => ({
        id: c.id,
        title: c.title,
        skill_name: skillNameMap.get(c.skill_id) || '',
      }));

    // Build chronological recent activity from real DB events
    const activity: Array<{ title: string; detail: string; timestamp: string; type: string }> = [];
    for (const att of completedAttempts.slice(0, 4)) {
      activity.push({
        title: `Completed ${skillNameMap.get(att.skill_id) || ''} Assessment`,
        detail: `Scored ${att.score_percentage}% (${att.skill_level_label})`,
        timestamp: att.completed_at || att.started_at,
        type: 'assessment',
      });
    }
    for (const rm of roadmaps.slice(0, 3)) {
      activity.push({
        title: `Generated ${rm.career_title} Roadmap`,
        detail: `${db.roadmap_tasks.filter((t) => t.roadmap_id === rm.id).length} learning tasks`,
        timestamp: rm.created_at,
        type: 'roadmap',
      });
    }
    if (profile?.updated_at) {
      activity.push({
        title: 'Updated Student Profile',
        detail: `Profile completion: ${profile.profile_completion}%`,
        timestamp: profile.updated_at,
        type: 'profile',
      });
    }
    activity.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    const notifications = db.notifications
      .filter((n) => n.user_id === user.id)
      .slice(0, 15);

    res.json({
      user: sanitizeUser(user),
      stats: {
        profile_completion: profile?.profile_completion ?? 0,
        assessments_completed: assessedSkillIds.size,
        total_assessments: totalCategories,
        average_skill_score: avgSkillScore,
        career_match_percentage: topMatchPct,
      },
      profile,
      academic,
      skills: skillsSummary,
      recommended_careers: topFiveCareers,
      assessment_progress: {
        completed_count: assessedSkillIds.size,
        pending_count: Math.max(0, totalCategories - assessedSkillIds.size),
        recent_scores: recentAssessments,
        pending_categories: pendingCategories,
      },
      learning_progress: {
        total_tasks: tasks.length,
        completed_tasks: completedTasks,
        pending_tasks: pendingTasks,
        overall_percentage: learningProgressPct,
        active_roadmaps: roadmaps.length,
      },
      recent_activity: activity.slice(0, 6),
      notifications,
    });
  });

  // ==================== SKILLS ====================

  router.get('/skills', (_req, res) => {
    const db = getDb();
    res.json({ skills: db.skills.filter((s) => s.is_active) });
  });

  router.get('/students/skills', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const map = new Map(
      db.student_skills
        .filter((ss) => ss.user_id === req.authUser!.id)
        .map((ss) => [ss.skill_id, ss])
    );
    const items = db.skills
      .filter((s) => s.is_active)
      .map((s) => ({
        ...s,
        self_rating: map.get(s.id)?.self_rating || 0,
        assessed_level: map.get(s.id)?.assessed_level || 0,
        latest_score_pct: map.get(s.id)?.latest_score_pct ?? null,
      }));
    res.json({ skills: items });
  });

  router.put('/students/skills', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const updates = Array.isArray(req.body?.skills) ? req.body.skills : [];
    const now = new Date().toISOString();

    for (const item of updates) {
      const skillId = String(item?.skill_id || '');
      const rating = Math.min(5, Math.max(0, Number(item?.self_rating || 0)));
      if (!db.skills.some((s) => s.id === skillId)) continue;

      let record = db.student_skills.find(
        (ss) => ss.user_id === req.authUser!.id && ss.skill_id === skillId
      );
      if (!record) {
        record = {
          id: `ss-${crypto.randomUUID()}`,
          user_id: req.authUser!.id,
          skill_id: skillId,
          self_rating: rating,
          assessed_level: 0,
          latest_score_pct: null,
          updated_at: now,
        };
        db.student_skills.push(record);
      } else {
        record.self_rating = rating;
        record.updated_at = now;
      }
    }

    syncStudentCareerRecommendations(db, req.authUser!.id, true);
    saveDb(db);
    res.json({ message: 'Self-reported skill ratings saved.' });
  });

  // ==================== ASSESSMENTS ====================

  router.get('/assessments', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const userId = req.authUser!.id;
    const skillMap = new Map(db.skills.map((s) => [s.id, s]));

    const categories = db.assessment_categories
      .filter((c) => c.is_active)
      .map((cat) => {
        const skill = skillMap.get(cat.skill_id);
        const qCount = db.assessment_questions.filter((q) => q.category_id === cat.id).length;
        const attempts = db.assessment_attempts
          .filter((a) => a.user_id === userId && a.category_id === cat.id && a.status === 'completed')
          .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''));
        const latest = attempts[0] || null;
        return {
          ...cat,
          skill_name: skill?.name || '',
          skill_type: skill?.skill_type || 'Technical',
          skill_category: skill?.category || 'General',
          question_count: qCount,
          completed_attempts: attempts.length,
          latest_attempt: latest
            ? {
                id: latest.id,
                score_percentage: latest.score_percentage,
                skill_level: latest.skill_level,
                skill_level_label: latest.skill_level_label,
                completed_at: latest.completed_at,
              }
            : null,
        };
      });

    res.json({ assessments: categories });
  });

  router.get('/assessments/results', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const skillMap = new Map(db.skills.map((s) => [s.id, s]));
    const results = db.assessment_attempts
      .filter((a) => a.user_id === req.authUser!.id && a.status === 'completed')
      .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''))
      .map((a) => ({
        ...a,
        skill_name: skillMap.get(a.skill_id)?.name || 'Skill',
        skill_type: skillMap.get(a.skill_id)?.skill_type || 'Technical',
      }));
    res.json({ results });
  });

  router.get('/assessments/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const cat = db.assessment_categories.find((c) => c.id === req.params.id && c.is_active);
    if (!cat) {
      res.status(404).json({ error: 'Assessment category not found.' });
      return;
    }
    const skill = db.skills.find((s) => s.id === cat.skill_id);
    const questions = db.assessment_questions.filter((q) => q.category_id === cat.id);
    if (questions.length === 0) {
      res.status(400).json({ error: 'No questions configured for this assessment yet.' });
      return;
    }

    // Reuse an existing in_progress attempt or create a fresh one
    let attempt = db.assessment_attempts.find(
      (a) =>
        a.user_id === req.authUser!.id &&
        a.category_id === cat.id &&
        a.status === 'in_progress'
    );
    if (!attempt) {
      attempt = {
        id: `att-${crypto.randomUUID()}`,
        user_id: req.authUser!.id,
        category_id: cat.id,
        skill_id: cat.skill_id,
        status: 'in_progress',
        total_questions: questions.length,
        correct_answers: 0,
        incorrect_answers: 0,
        score_percentage: 0,
        skill_level: 1,
        skill_level_label: 'Novice',
        started_at: new Date().toISOString(),
        completed_at: null,
      };
      db.assessment_attempts.push(attempt);
      saveDb(db);
    }

    // NEVER expose is_correct or explanation before submission!
    const safeQuestions = questions.map((q) => ({
      id: q.id,
      question_text: q.question_text,
      difficulty: q.difficulty,
      options: db.question_options
        .filter((o) => o.question_id === q.id)
        .map((o) => ({
          option_key: o.option_key,
          option_text: o.option_text,
        })),
    }));

    res.json({
      attempt_id: attempt.id,
      category: {
        ...cat,
        skill_name: skill?.name || '',
        skill_type: skill?.skill_type || 'Technical',
      },
      questions: safeQuestions,
    });
  });

  router.post('/assessments/:id/submit', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const cat = db.assessment_categories.find((c) => c.id === req.params.id);
    if (!cat) {
      res.status(404).json({ error: 'Assessment category not found.' });
      return;
    }

    const attemptId = String(req.body?.attempt_id || '');
    const answersPayload = (req.body?.answers || {}) as Record<string, string>;

    const attempt = db.assessment_attempts.find(
      (a) => a.id === attemptId && a.user_id === req.authUser!.id && a.category_id === cat.id
    );

    if (!attempt) {
      res.status(404).json({ error: 'Assessment attempt not found.' });
      return;
    }

    if (attempt.status === 'completed') {
      res.status(409).json({ error: 'This assessment attempt has already been submitted.' });
      return;
    }

    const questions = db.assessment_questions.filter((q) => q.category_id === cat.id);
    let correctCount = 0;
    const review: Array<{
      question_id: string;
      question_text: string;
      selected_option: string | null;
      correct_option: string;
      is_correct: boolean;
      explanation: string;
    }> = [];

    for (const q of questions) {
      const opts = db.question_options.filter((o) => o.question_id === q.id);
      const correctOpt = opts.find((o) => o.is_correct);
      const selected = answersPayload[q.id]
        ? String(answersPayload[q.id]).trim().toUpperCase()
        : null;
      const isCorrect = Boolean(selected && correctOpt && selected === correctOpt.option_key);
      if (isCorrect) correctCount += 1;

      db.assessment_answers.push({
        id: `ans-${crypto.randomUUID()}`,
        attempt_id: attempt.id,
        question_id: q.id,
        selected_option: (selected as 'A' | 'B' | 'C' | 'D' | null) || null,
        is_correct: isCorrect,
      });

      review.push({
        question_id: q.id,
        question_text: q.question_text,
        selected_option: selected,
        correct_option: correctOpt?.option_key || 'A',
        is_correct: isCorrect,
        explanation: q.explanation,
      });
    }

    const totalQuestions = questions.length;
    const incorrectCount = totalQuestions - correctCount;
    const scorePct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 1000) / 10 : 0;
    const { level, label } = scoreToSkillLevel(scorePct, db.settings.level_thresholds);
    const now = new Date().toISOString();

    attempt.status = 'completed';
    attempt.total_questions = totalQuestions;
    attempt.correct_answers = correctCount;
    attempt.incorrect_answers = incorrectCount;
    attempt.score_percentage = scorePct;
    attempt.skill_level = level;
    attempt.skill_level_label = label;
    attempt.completed_at = now;

    // Update student skill record
    let studentSkill = db.student_skills.find(
      (ss) => ss.user_id === req.authUser!.id && ss.skill_id === cat.skill_id
    );
    if (!studentSkill) {
      studentSkill = {
        id: `ss-${crypto.randomUUID()}`,
        user_id: req.authUser!.id,
        skill_id: cat.skill_id,
        self_rating: level,
        assessed_level: level,
        latest_score_pct: scorePct,
        updated_at: now,
      };
      db.student_skills.push(studentSkill);
    } else {
      studentSkill.assessed_level = level;
      studentSkill.latest_score_pct = scorePct;
      studentSkill.updated_at = now;
    }

    const skillName = db.skills.find((s) => s.id === cat.skill_id)?.name || 'Skill';
    db.notifications.unshift({
      id: `notif-${crypto.randomUUID()}`,
      user_id: req.authUser!.id,
      title: `${skillName} Assessment Completed`,
      message: `You scored ${scorePct}% (${correctCount}/${totalQuestions}) and achieved Level ${level}: ${label}.`,
      type: scorePct >= cat.passing_threshold ? 'success' : 'info',
      is_read: false,
      created_at: now,
    });

    syncStudentCareerRecommendations(db, req.authUser!.id, true);
    saveDb(db);

    res.json({
      result: {
        attempt_id: attempt.id,
        skill_id: cat.skill_id,
        skill_name: skillName,
        total_questions: totalQuestions,
        correct_answers: correctCount,
        incorrect_answers: incorrectCount,
        score_percentage: scorePct,
        skill_level: level,
        skill_level_label: label,
        completed_at: now,
        review,
      },
    });
  });

  // ==================== CAREERS & SKILL GAPS ====================

  router.get('/careers', (_req, res) => {
    const db = getDb();
    const skillMap = new Map(db.skills.map((s) => [s.id, s]));
    const careers = db.career_roles
      .filter((c) => c.is_active)
      .map((c) => {
        const reqs = db.career_skill_requirements
          .filter((r) => r.career_id === c.id)
          .map((r) => ({
            skill_id: r.skill_id,
            skill_name: skillMap.get(r.skill_id)?.name || '',
            skill_type: skillMap.get(r.skill_id)?.skill_type || 'Technical',
            required_level: r.required_level,
            weight: r.weight,
          }));
        return { ...c, required_skills: reqs };
      });
    res.json({ careers });
  });

  router.get('/careers/recommendations', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const userId = req.authUser!.id;
    const matches = computeCareerRecommendations(db, userId);

    const now = new Date().toISOString();
    const existingExplanations = new Map(
      db.career_recommendations
        .filter((r) => r.user_id === userId && r.ai_explanation)
        .map((r) => [r.career_id, r.ai_explanation])
    );

    // Replace stored recommendations snapshot for this student
    db.career_recommendations = db.career_recommendations.filter((r) => r.user_id !== userId);
    for (const m of matches) {
      db.career_recommendations.push({
        id: `rec-${crypto.randomUUID()}`,
        user_id: userId,
        career_id: m.career_id,
        match_percentage: m.match_percentage,
        technical_match_pct: m.technical_match_pct,
        soft_match_pct: m.soft_match_pct,
        interest_match_pct: m.interest_match_pct,
        matching_skills: m.matching_skills,
        missing_skills: m.missing_skills,
        ai_explanation: existingExplanations.get(m.career_id) || null,
        created_at: now,
      });
    }
    saveDb(db);

    res.json({
      top_five: matches.slice(0, 5),
      recommendations: matches.map((m) => ({
        ...m,
        ai_explanation: existingExplanations.get(m.career_id) || null,
      })),
    });
  });

  router.get('/careers/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const matches = computeCareerRecommendations(db, req.authUser!.id);
    const match = matches.find(
      (m) => m.career_id === req.params.id || m.slug === req.params.id
    );
    if (!match) {
      res.status(404).json({ error: 'Career role not found.' });
      return;
    }
    const stored = db.career_recommendations.find(
      (r) => r.user_id === req.authUser!.id && r.career_id === match.career_id
    );
    const resources = db.learning_resources.filter((lr) =>
      match.skill_gaps.some((g) => g.skill_id === lr.skill_id)
    );
    res.json({
      career: {
        ...match,
        ai_explanation: stored?.ai_explanation || null,
      },
      resources,
    });
  });

  router.post('/careers/:id/explain', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const matches = computeCareerRecommendations(db, user.id);
    const match = matches.find(
      (m) => m.career_id === req.params.id || m.slug === req.params.id
    );
    if (!match) {
      res.status(404).json({ error: 'Career role not found.' });
      return;
    }

    try {
      const profile = db.student_profiles.find((p) => p.user_id === user.id);
      const academic = db.academic_details.find((a) => a.user_id === user.id);
      const explanation = await generateCareerExplanation({
        user,
        profile,
        academic,
        careerMatch: match,
      });

      const stored = db.career_recommendations.find(
        (r) => r.user_id === user.id && r.career_id === match.career_id
      );
      if (stored) {
        stored.ai_explanation = JSON.stringify(explanation);
        saveDb(db);
      }

      res.json({ explanation });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate AI explanation.';
      res.status(502).json({ error: msg });
    }
  });

  router.get('/skill-gaps', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const userId = req.authUser!.id;
    const matches = computeCareerRecommendations(db, userId);
    const requestedCareerId = String(req.query.career_id || '');
    const selected =
      matches.find((m) => m.career_id === requestedCareerId || m.slug === requestedCareerId) ||
      matches[0];

    if (!selected) {
      res.status(404).json({ error: 'No career roles configured.' });
      return;
    }

    const gaps = computeSkillGapsForCareer(db, userId, selected.career_id);
    res.json({
      selected_career: selected,
      available_careers: matches.map((m) => ({
        career_id: m.career_id,
        title: m.title,
        domain: m.domain,
        match_percentage: m.match_percentage,
      })),
      gaps,
    });
  });

  // ==================== LEARNING ROADMAPS ====================

  router.get('/roadmaps', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const userRoadmaps = db.learning_roadmaps
      .filter((r) => r.user_id === req.authUser!.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((rm) => ({
        ...rm,
        tasks: db.roadmap_tasks
          .filter((t) => t.roadmap_id === rm.id)
          .sort((a, b) => a.phase_number - b.phase_number || a.week_number - b.week_number),
      }));

    res.json({ roadmaps: userRoadmaps });
  });

  router.post('/roadmaps/generate', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const careerId = String(req.body?.career_id || '');
    const career = db.career_roles.find(
      (c) => (c.id === careerId || c.slug === careerId) && c.is_active
    );
    if (!career) {
      res.status(400).json({ error: 'Please select a valid career role.' });
      return;
    }

    const gaps = computeSkillGapsForCareer(db, user.id, career.id);
    const profile = db.student_profiles.find((p) => p.user_id === user.id);

    try {
      const aiPayload = await generatePersonalizedRoadmap({
        user,
        profile,
        careerTitle: career.title,
        gaps,
        verifiedResources: db.learning_resources,
      });

      const now = new Date().toISOString();
      const roadmapId = `rm-${crypto.randomUUID()}`;
      const newRoadmap: LearningRoadmap = {
        id: roadmapId,
        user_id: user.id,
        career_id: career.id,
        career_title: career.title,
        summary: aiPayload.summary,
        ai_notes: aiPayload.ai_notes,
        created_at: now,
      };

      const resourceByCode = new Map(db.learning_resources.map((r) => [r.code, r]));
      const skillByName = new Map(db.skills.map((s) => [s.name.toLowerCase(), s]));

      const tasks: RoadmapTask[] = (aiPayload.tasks || []).map((t, idx) => {
        const resMatch = resourceByCode.get(t.resource_code);
        const skillMatch = skillByName.get((t.skill_name || '').toLowerCase());
        const fallbackResource = skillMatch
          ? db.learning_resources.find((r) => r.skill_id === skillMatch.id)
          : undefined;

        const chosenRes = resMatch || fallbackResource;

        const priority: 'High' | 'Medium' | 'Low' =
          t.priority === 'High' ? 'High' : t.priority === 'Low' ? 'Low' : 'Medium';

        return {
          id: `task-${crypto.randomUUID()}`,
          roadmap_id: roadmapId,
          phase_number: Number(t.phase_number) || Math.floor(idx / 2) + 1,
          phase_title: t.phase_title || `Phase ${Math.floor(idx / 2) + 1}`,
          week_number: Number(t.week_number) || idx + 1,
          topic: t.topic,
          description: t.description,
          skill_id: skillMatch?.id || '',
          skill_name: skillMatch?.name || t.skill_name,
          priority,
          resource_url: chosenRes ? chosenRes.url : '',
          resource_title: chosenRes
            ? chosenRes.title
            : 'External suggestion — verify link before use',
          resource_verified: Boolean(chosenRes?.is_verified),
          estimated_duration: t.estimated_duration || '3 hours',
          status: 'pending',
          completed_at: null,
        };
      });

      db.learning_roadmaps.unshift(newRoadmap);
      db.roadmap_tasks.push(...tasks);
      db.notifications.unshift({
        id: `notif-${crypto.randomUUID()}`,
        user_id: user.id,
        title: `${career.title} Roadmap Ready`,
        message: `Generated ${tasks.length} personalized learning tasks tailored to your skill gaps.`,
        type: 'success',
        is_read: false,
        created_at: now,
      });
      saveDb(db);

      res.status(201).json({
        roadmap: {
          ...newRoadmap,
          tasks,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate personalized roadmap.';
      res.status(502).json({ error: msg });
    }
  });

  router.put('/roadmaps/tasks/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const task = db.roadmap_tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Roadmap task not found.' });
      return;
    }
    const roadmap = db.learning_roadmaps.find((r) => r.id === task.roadmap_id);
    if (!roadmap || roadmap.user_id !== req.authUser!.id) {
      res.status(403).json({ error: 'You do not have permission to update this task.' });
      return;
    }

    const status = String(req.body?.status || 'pending');
    if (!['pending', 'in_progress', 'completed'].includes(status)) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }

    task.status = status as 'pending' | 'in_progress' | 'completed';
    task.completed_at = status === 'completed' ? new Date().toISOString() : null;
    saveDb(db);

    res.json({ task });
  });

  // ==================== ADMIN ROUTES ====================

  router.get('/admin/dashboard', requireAdmin, (_req, res) => {
    const db = getDb();
    const students = db.users.filter((u) => u.role === 'student');
    const activeUsers = db.users.filter((u) => u.is_active).length;
    const completedAttempts = db.assessment_attempts.filter((a) => a.status === 'completed');

    const avgStudentScore =
      completedAttempts.length > 0
        ? Math.round(
            (completedAttempts.reduce((acc, a) => acc + a.score_percentage, 0) /
              completedAttempts.length) *
              10
          ) / 10
        : 0;

    // Most recommended career across students
    const careerCounts = new Map<string, number>();
    for (const s of students) {
      const top = computeCareerRecommendations(db, s.id)[0];
      if (top) {
        careerCounts.set(top.title, (careerCounts.get(top.title) || 0) + 1);
      }
    }
    let mostRecommendedCareer = 'N/A';
    let topCount = 0;
    for (const [title, cnt] of careerCounts.entries()) {
      if (cnt > topCount) {
        topCount = cnt;
        mostRecommendedCareer = title;
      }
    }

    // Registration trends by month
    const monthCounts = new Map<string, number>();
    for (const st of students) {
      const monthKey = st.created_at.slice(0, 7);
      monthCounts.set(monthKey, (monthCounts.get(monthKey) || 0) + 1);
    }
    const registrationTrends = Array.from(monthCounts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, count]) => ({ month, count }));

    // Assessment performance by skill
    const skillMap = new Map(db.skills.map((s) => [s.id, s.name]));
    const skillScores = new Map<string, { sum: number; count: number }>();
    for (const att of completedAttempts) {
      const name = skillMap.get(att.skill_id) || 'Other';
      const entry = skillScores.get(name) || { sum: 0, count: 0 };
      entry.sum += att.score_percentage;
      entry.count += 1;
      skillScores.set(name, entry);
    }
    const assessmentPerformance = Array.from(skillScores.entries()).map(([skill, v]) => ({
      skill,
      average_score: Math.round((v.sum / v.count) * 10) / 10,
      attempts: v.count,
    }));

    // Popular careers
    const popularCareers = Array.from(careerCounts.entries()).map(([career, count]) => ({
      career,
      count,
    }));

    // Skill distribution across levels 1-5
    const levelCounts = [0, 0, 0, 0, 0];
    for (const ss of db.student_skills) {
      if (ss.assessed_level >= 1 && ss.assessed_level <= 5) {
        levelCounts[ss.assessed_level - 1] += 1;
      }
    }

    // Learning progress aggregate
    const completedTasks = db.roadmap_tasks.filter((t) => t.status === 'completed').length;
    const totalTasks = db.roadmap_tasks.length;

    res.json({
      stats: {
        total_students: students.length,
        total_assessments: db.assessment_categories.filter((c) => c.is_active).length,
        completed_assessments: completedAttempts.length,
        average_student_score: avgStudentScore,
        most_recommended_career: mostRecommendedCareer,
        total_active_users: activeUsers,
      },
      charts: {
        registration_trends: registrationTrends,
        assessment_performance: assessmentPerformance,
        popular_careers: popularCareers,
        skill_distribution: [
          { label: 'Level 1 (Novice)', count: levelCounts[0] },
          { label: 'Level 2 (Beginner)', count: levelCounts[1] },
          { label: 'Level 3 (Intermediate)', count: levelCounts[2] },
          { label: 'Level 4 (Advanced)', count: levelCounts[3] },
          { label: 'Level 5 (Proficient)', count: levelCounts[4] },
        ],
        learning_progress: {
          completed: completedTasks,
          pending: Math.max(0, totalTasks - completedTasks),
          total: totalTasks,
        },
      },
      recent_logs: db.admin_activity_logs.slice(0, 10),
    });
  });

  router.get('/admin/students', requireAdmin, (req, res) => {
    const db = getDb();
    const search = String(req.query.search || '').trim().toLowerCase();
    const courseFilter = String(req.query.course || '').trim().toLowerCase();

    const students = db.users
      .filter((u) => u.role === 'student')
      .map((u) => {
        const profile = db.student_profiles.find((p) => p.user_id === u.id) || null;
        const academic = db.academic_details.find((a) => a.user_id === u.id) || null;
        const attempts = db.assessment_attempts
          .filter((a) => a.user_id === u.id && a.status === 'completed')
          .map((a) => ({
            id: a.id,
            skill_name: db.skills.find((s) => s.id === a.skill_id)?.name || '',
            score_percentage: a.score_percentage,
            skill_level_label: a.skill_level_label,
            completed_at: a.completed_at,
          }));
        const topCareers = computeCareerRecommendations(db, u.id).slice(0, 3);
        return {
          ...sanitizeUser(u),
          profile,
          academic,
          attempts,
          top_careers: topCareers.map((c) => ({
            title: c.title,
            match_percentage: c.match_percentage,
          })),
        };
      })
      .filter((st) => {
        if (search) {
          const hay = `${st.full_name} ${st.email} ${st.profile?.college || ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        if (courseFilter && courseFilter !== 'all') {
          if ((st.profile?.course || '').toLowerCase() !== courseFilter) return false;
        }
        return true;
      });

    const courses = Array.from(
      new Set(
        db.student_profiles
          .map((p) => p.course)
          .filter(Boolean)
      )
    );

    res.json({ students, courses });
  });

  router.post('/admin/students/:id/reset-code', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.id && u.role === 'student');
    if (!target) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    target.reset_code_hash = hashPassword(code);
    target.reset_code_expires_at = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    logAdminAction(
      req.authUser!.id,
      'ISSUE_RESET_CODE',
      'user',
      target.id,
      `Issued password reset code for ${target.email}`
    );
    saveDb(db);
    res.json({ reset_code: code, expires_in_minutes: 30 });
  });

  // Questions CRUD
  router.get('/admin/questions', requireAdmin, (req, res) => {
    const db = getDb();
    const skillId = String(req.query.skill_id || '');
    const skillMap = new Map(db.skills.map((s) => [s.id, s]));

    const questions = db.assessment_questions
      .filter((q) => !skillId || q.skill_id === skillId)
      .map((q) => ({
        ...q,
        skill_name: skillMap.get(q.skill_id)?.name || '',
        options: db.question_options.filter((o) => o.question_id === q.id),
      }));

    res.json({ questions });
  });

  router.post('/admin/questions', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const skillId = String(req.body?.skill_id || '');
    const questionText = String(req.body?.question_text || '').trim();
    const difficulty = (req.body?.difficulty || 'Easy') as 'Easy' | 'Medium' | 'Hard';
    const explanation = String(req.body?.explanation || '').trim();
    const options = req.body?.options as Record<'A' | 'B' | 'C' | 'D', string> | undefined;
    const correctOption = String(req.body?.correct_option || 'A').trim().toUpperCase() as
      | 'A'
      | 'B'
      | 'C'
      | 'D';

    const category = db.assessment_categories.find((c) => c.skill_id === skillId);
    if (!category || !questionText || !options?.A || !options?.B || !options?.C || !options?.D) {
      res.status(400).json({ error: 'Skill, question text, and all 4 options are required.' });
      return;
    }

    const qId = `q-${crypto.randomUUID()}`;
    const newQ = {
      id: qId,
      category_id: category.id,
      skill_id: skillId,
      question_text: questionText,
      difficulty,
      explanation,
      created_at: new Date().toISOString(),
    };
    db.assessment_questions.push(newQ);

    const newOpts: QuestionOption[] = (['A', 'B', 'C', 'D'] as const).map((k) => ({
      id: `${qId}-${k}`,
      question_id: qId,
      option_key: k,
      option_text: String(options[k]).trim(),
      is_correct: k === correctOption,
    }));
    db.question_options.push(...newOpts);

    logAdminAction(req.authUser!.id, 'CREATE_QUESTION', 'question', qId, questionText.slice(0, 60));
    saveDb(db);

    res.status(201).json({ question: { ...newQ, options: newOpts } });
  });

  router.put('/admin/questions/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const question = db.assessment_questions.find((q) => q.id === req.params.id);
    if (!question) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }

    question.question_text = String(req.body?.question_text ?? question.question_text).trim();
    question.difficulty = (req.body?.difficulty || question.difficulty) as 'Easy' | 'Medium' | 'Hard';
    question.explanation = String(req.body?.explanation ?? question.explanation).trim();

    if (req.body?.options) {
      const correctOption = String(req.body?.correct_option || '').trim().toUpperCase();
      for (const opt of db.question_options.filter((o) => o.question_id === question.id)) {
        if (req.body.options[opt.option_key] !== undefined) {
          opt.option_text = String(req.body.options[opt.option_key]).trim();
        }
        if (['A', 'B', 'C', 'D'].includes(correctOption)) {
          opt.is_correct = opt.option_key === correctOption;
        }
      }
    }

    logAdminAction(req.authUser!.id, 'UPDATE_QUESTION', 'question', question.id, question.question_text.slice(0, 60));
    saveDb(db);
    res.json({ question });
  });

  router.delete('/admin/questions/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const exists = db.assessment_questions.some((q) => q.id === req.params.id);
    if (!exists) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    db.assessment_questions = db.assessment_questions.filter((q) => q.id !== req.params.id);
    db.question_options = db.question_options.filter((o) => o.question_id !== req.params.id);
    logAdminAction(req.authUser!.id, 'DELETE_QUESTION', 'question', req.params.id, 'Removed question');
    saveDb(db);
    res.json({ message: 'Question deleted.' });
  });

  // Skills & Categories CRUD
  router.post('/admin/skills', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const name = String(req.body?.name || '').trim();
    const skillType = req.body?.skill_type === 'Soft' ? 'Soft' : 'Technical';
    const category = String(req.body?.category || 'General').trim();
    const description = String(req.body?.description || '').trim();
    const durationMinutes = Number(req.body?.duration_minutes || 10);

    if (!name) {
      res.status(400).json({ error: 'Skill name is required.' });
      return;
    }

    const code = `SK${String(db.skills.length + 1).padStart(2, '0')}`;
    const skillId = `skill-${code}`;
    const newSkill = {
      id: skillId,
      code,
      name,
      skill_type: skillType as 'Technical' | 'Soft',
      category,
      description: description || `${name} skill competency.`,
      is_active: true,
    };
    db.skills.push(newSkill);

    const newCat = {
      id: `cat-${code}`,
      skill_id: skillId,
      title: `${name} Skill Assessment`,
      instructions: `Evaluate your proficiency in ${name}.`,
      duration_minutes: durationMinutes,
      difficulty: 'Easy' as const,
      passing_threshold: 60,
      is_active: true,
    };
    db.assessment_categories.push(newCat);

    logAdminAction(req.authUser!.id, 'CREATE_SKILL', 'skill', skillId, `Added ${name}`);
    saveDb(db);
    res.status(201).json({ skill: newSkill, category: newCat });
  });

  router.put('/admin/categories/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const cat = db.assessment_categories.find((c) => c.id === req.params.id);
    if (!cat) {
      res.status(404).json({ error: 'Assessment category not found.' });
      return;
    }
    cat.title = String(req.body?.title ?? cat.title).trim();
    cat.instructions = String(req.body?.instructions ?? cat.instructions).trim();
    cat.duration_minutes = Math.max(2, Number(req.body?.duration_minutes ?? cat.duration_minutes));
    cat.difficulty = (req.body?.difficulty || cat.difficulty) as 'Easy' | 'Medium' | 'Hard';
    cat.passing_threshold = Math.min(100, Math.max(10, Number(req.body?.passing_threshold ?? cat.passing_threshold)));
    logAdminAction(req.authUser!.id, 'UPDATE_CATEGORY', 'assessment_category', cat.id, cat.title);
    saveDb(db);
    res.json({ category: cat });
  });

  // Career Roles CRUD
  router.post('/admin/careers', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const title = String(req.body?.title || '').trim();
    const domain = String(req.body?.domain || '').trim();
    const description = String(req.body?.description || '').trim();
    const qualifications = String(req.body?.qualifications || '').trim();
    const salaryOutlook = String(req.body?.salary_outlook || '').trim();
    const requirements = Array.isArray(req.body?.requirements) ? req.body.requirements : [];

    if (!title || !domain || !description) {
      res.status(400).json({ error: 'Career title, domain, and description are required.' });
      return;
    }

    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const careerId = `career-${slug}-${crypto.randomBytes(2).toString('hex')}`;
    const newCareer = {
      id: careerId,
      slug,
      title,
      domain,
      description,
      qualifications: qualifications || 'Relevant degree and project portfolio.',
      salary_outlook: salaryOutlook || 'Competitive entry-level compensation',
      is_active: true,
    };
    db.career_roles.push(newCareer);

    for (const r of requirements) {
      if (!r.skill_id) continue;
      db.career_skill_requirements.push({
        id: `csr-${crypto.randomUUID()}`,
        career_id: careerId,
        skill_id: String(r.skill_id),
        required_level: Math.min(5, Math.max(1, Number(r.required_level || 3))),
        weight: Number(r.weight || 1.0),
        is_mandatory: Boolean(r.is_mandatory ?? true),
      });
    }

    logAdminAction(req.authUser!.id, 'CREATE_CAREER', 'career', careerId, title);
    saveDb(db);
    res.status(201).json({ career: newCareer });
  });

  router.put('/admin/careers/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const career = db.career_roles.find((c) => c.id === req.params.id);
    if (!career) {
      res.status(404).json({ error: 'Career role not found.' });
      return;
    }
    career.title = String(req.body?.title ?? career.title).trim();
    career.domain = String(req.body?.domain ?? career.domain).trim();
    career.description = String(req.body?.description ?? career.description).trim();
    career.qualifications = String(req.body?.qualifications ?? career.qualifications).trim();
    career.salary_outlook = String(req.body?.salary_outlook ?? career.salary_outlook).trim();

    if (Array.isArray(req.body?.requirements)) {
      db.career_skill_requirements = db.career_skill_requirements.filter(
        (r) => r.career_id !== career.id
      );
      for (const r of req.body.requirements) {
        if (!r.skill_id) continue;
        db.career_skill_requirements.push({
          id: `csr-${crypto.randomUUID()}`,
          career_id: career.id,
          skill_id: String(r.skill_id),
          required_level: Math.min(5, Math.max(1, Number(r.required_level || 3))),
          weight: Number(r.weight || 1.0),
          is_mandatory: Boolean(r.is_mandatory ?? true),
        });
      }
    }

    logAdminAction(req.authUser!.id, 'UPDATE_CAREER', 'career', career.id, career.title);
    saveDb(db);
    res.json({ career });
  });

  // Learning Resources CRUD
  router.get('/admin/resources', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ resources: db.learning_resources });
  });

  router.post('/admin/resources', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const title = String(req.body?.title || '').trim();
    const url = String(req.body?.url || '').trim();
    const skillId = String(req.body?.skill_id || '').trim();
    const level = String(req.body?.level || 'Beginner').trim();
    const resourceType = String(req.body?.resource_type || 'Course').trim();

    if (!title || !url || (!url.startsWith('https://') && !url.startsWith('http://'))) {
      res.status(400).json({ error: 'Valid title and http(s) URL are required.' });
      return;
    }

    const skill = db.skills.find((s) => s.id === skillId);
    const code = `LR${String(db.learning_resources.length + 1).padStart(3, '0')}`;
    const newRes = {
      id: `res-${crypto.randomUUID()}`,
      code,
      title,
      url,
      skill_id: skill?.id || '',
      skill_name: skill?.name || String(req.body?.skill_name || 'General'),
      level,
      resource_type: resourceType,
      is_verified: true,
    };
    db.learning_resources.push(newRes);
    logAdminAction(req.authUser!.id, 'CREATE_RESOURCE', 'learning_resource', newRes.id, title);
    saveDb(db);
    res.status(201).json({ resource: newRes });
  });

  router.put('/admin/resources/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const resource = db.learning_resources.find((r) => r.id === req.params.id);
    if (!resource) {
      res.status(404).json({ error: 'Resource not found.' });
      return;
    }
    resource.title = String(req.body?.title ?? resource.title).trim();
    const nextUrl = String(req.body?.url ?? resource.url).trim();
    if (nextUrl.startsWith('https://') || nextUrl.startsWith('http://')) {
      resource.url = nextUrl;
    }
    if (req.body?.skill_id) {
      const sk = db.skills.find((s) => s.id === req.body.skill_id);
      if (sk) {
        resource.skill_id = sk.id;
        resource.skill_name = sk.name;
      }
    }
    resource.level = String(req.body?.level ?? resource.level).trim();
    resource.resource_type = String(req.body?.resource_type ?? resource.resource_type).trim();
    logAdminAction(req.authUser!.id, 'UPDATE_RESOURCE', 'learning_resource', resource.id, resource.title);
    saveDb(db);
    res.json({ resource });
  });

  router.delete('/admin/resources/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    db.learning_resources = db.learning_resources.filter((r) => r.id !== req.params.id);
    logAdminAction(req.authUser!.id, 'DELETE_RESOURCE', 'learning_resource', req.params.id, 'Removed resource');
    saveDb(db);
    res.json({ message: 'Resource deleted.' });
  });

  // Settings & Admin Management
  router.get('/admin/settings', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ settings: db.settings });
  });

  router.put('/admin/settings', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const tw = Number(req.body?.technical_weight ?? db.settings.technical_weight);
    const sw = Number(req.body?.soft_weight ?? db.settings.soft_weight);
    const iw = Number(req.body?.interest_weight ?? db.settings.interest_weight);
    if (tw < 0 || sw < 0 || iw < 0 || tw + sw + iw === 0) {
      res.status(400).json({ error: 'Weights must be non-negative and sum to > 0.' });
      return;
    }
    db.settings.technical_weight = tw;
    db.settings.soft_weight = sw;
    db.settings.interest_weight = iw;

    if (req.body?.level_thresholds) {
      const lt = req.body.level_thresholds;
      db.settings.level_thresholds = {
        proficient_min: Number(lt.proficient_min ?? db.settings.level_thresholds.proficient_min),
        advanced_min: Number(lt.advanced_min ?? db.settings.level_thresholds.advanced_min),
        intermediate_min: Number(lt.intermediate_min ?? db.settings.level_thresholds.intermediate_min),
        beginner_min: Number(lt.beginner_min ?? db.settings.level_thresholds.beginner_min),
      };
    }

    logAdminAction(req.authUser!.id, 'UPDATE_SETTINGS', 'settings', 'platform', 'Updated matching weights and thresholds');
    saveDb(db);
    res.json({ settings: db.settings });
  });

  router.post('/admin/admins', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const fullName = String(req.body?.full_name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!fullName || !email.includes('@') || password.length < 8) {
      res.status(400).json({ error: 'Full name, valid email, and 8+ char password required.' });
      return;
    }
    const emailCheck = await validateEmailAddress(email);
    if (!emailCheck.valid) {
      res.status(400).json({ error: emailCheck.message, email_validation: emailCheck });
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'Email already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const newAdmin: User = {
      id: `usr-${crypto.randomUUID()}`,
      full_name: fullName,
      email,
      password_hash: hashPassword(password),
      role: 'admin',
      is_active: true,
      created_at: now,
      updated_at: now,
    };
    db.users.push(newAdmin);
    logAdminAction(req.authUser!.id, 'CREATE_ADMIN', 'user', newAdmin.id, `Created admin ${email}`);
    saveDb(db);
    res.status(201).json({ admin: sanitizeUser(newAdmin) });
  });

  // ==================== KAGGLE CSV DATASET IMPORT ====================

  router.post('/admin/datasets/preview', requireAdmin, (req, res) => {
    const csvContent = String(req.body?.csv_content || '');
    const filename = String(req.body?.filename || 'dataset.csv');
    if (!csvContent.trim()) {
      res.status(400).json({ error: 'CSV content is empty.' });
      return;
    }

    try {
      const records = parse(csvContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      }) as Record<string, string>[];

      if (records.length === 0) {
        res.status(400).json({ error: 'No rows found in CSV file.' });
        return;
      }

      const columns = Object.keys(records[0]);
      let missingValues = 0;
      const seenKeys = new Set<string>();
      let duplicateCount = 0;

      for (const row of records) {
        const key = JSON.stringify(row);
        if (seenKeys.has(key)) duplicateCount += 1;
        seenKeys.add(key);

        for (const col of columns) {
          if (row[col] === undefined || row[col] === null || String(row[col]).trim() === '') {
            missingValues += 1;
          }
        }
      }

      res.json({
        filename,
        total_rows: records.length,
        columns,
        missing_value_count: missingValues,
        duplicate_count: duplicateCount,
        preview_rows: records.slice(0, 10),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? `CSV parse error: ${err.message}` : 'Invalid CSV format.',
      });
    }
  });

  router.post('/admin/datasets/import', requireAdmin, (req: AuthenticatedRequest, res) => {
    const csvContent = String(req.body?.csv_content || '');
    const filename = String(req.body?.filename || 'dataset.csv');
    const datasetType = String(req.body?.dataset_type || 'student_career_research');
    const columnMapping = (req.body?.column_mapping || {}) as Record<string, string>;
    const requiredFields = Array.isArray(req.body?.required_fields)
      ? (req.body.required_fields as string[])
      : [];

    if (!csvContent.trim()) {
      res.status(400).json({ error: 'CSV content is required.' });
      return;
    }

    try {
      const records = parse(csvContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      }) as Record<string, string>[];

      if (records.length === 0) {
        res.status(400).json({ error: 'CSV contains no data rows.' });
        return;
      }

      const columns = Object.keys(records[0]);
      const errors: string[] = [];

      for (const reqField of requiredFields) {
        const mappedCol = columnMapping[reqField];
        if (!mappedCol || !columns.includes(mappedCol)) {
          errors.push(`Required target field "${reqField}" is not mapped to a valid CSV column.`);
        }
      }

      if (errors.length > 0) {
        res.status(400).json({ error: 'Column validation failed.', validation_errors: errors });
        return;
      }

      const db = getDb();
      const importId = `imp-${crypto.randomUUID()}`;
      const seen = new Set<string>();
      let duplicateCount = 0;
      let missingValueCount = 0;
      const validMappedRows: Record<string, string | number | null>[] = [];

      // Numeric aggregation summary across dataset
      const careerDistribution: Record<string, number> = {};
      let cgpaSum = 0;
      let cgpaCount = 0;

      for (const row of records) {
        const rowKey = JSON.stringify(row);
        if (seen.has(rowKey)) {
          duplicateCount += 1;
          continue;
        }
        seen.add(rowKey);

        const mapped: Record<string, string | number | null> = {};
        let rowHasMissingRequired = false;

        for (const [targetField, sourceCol] of Object.entries(columnMapping)) {
          if (!sourceCol) continue;
          const val = row[sourceCol] !== undefined ? String(row[sourceCol]).trim() : '';
          if (val === '') {
            missingValueCount += 1;
            if (requiredFields.includes(targetField)) {
              rowHasMissingRequired = true;
            }
            mapped[targetField] = null;
          } else {
            const num = Number(val);
            mapped[targetField] = !Number.isNaN(num) && val !== '' ? num : val;
          }
        }

        if (rowHasMissingRequired) continue;

        if (mapped.career_field || mapped.target_career || mapped.employment_class) {
          const label = String(
            mapped.career_field || mapped.target_career || mapped.employment_class
          );
          careerDistribution[label] = (careerDistribution[label] || 0) + 1;
        }
        if (typeof mapped.cgpa === 'number') {
          cgpaSum += mapped.cgpa;
          cgpaCount += 1;
        }

        validMappedRows.push(mapped);
      }

      // Store up to 2,000 representative records in research_dataset_records to keep JSON DB fast while recording full stats
      const storedSubset = validMappedRows.slice(0, 2000).map((payload) => ({
        id: `rec-${crypto.randomUUID()}`,
        import_id: importId,
        dataset_type: datasetType,
        payload,
      }));
      db.research_dataset_records.push(...storedSubset);

      const topCategories = Object.entries(careerDistribution)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);

      const newImport = {
        id: importId,
        imported_by: req.authUser!.id,
        filename,
        dataset_type: datasetType,
        total_rows: records.length,
        imported_rows: validMappedRows.length,
        missing_value_count: missingValueCount,
        duplicate_count: duplicateCount,
        columns,
        column_mapping: columnMapping,
        preview_rows: records.slice(0, 5),
        aggregate_summary: {
          average_cgpa: cgpaCount > 0 ? Math.round((cgpaSum / cgpaCount) * 100) / 100 : null,
          top_categories: topCategories,
          stored_sample_records: storedSubset.length,
        },
        created_at: new Date().toISOString(),
      };

      db.dataset_imports.unshift(newImport);
      logAdminAction(
        req.authUser!.id,
        'IMPORT_DATASET',
        'dataset_import',
        importId,
        `Imported ${validMappedRows.length} rows from ${filename}`
      );
      saveDb(db);

      res.status(201).json({ dataset_import: newImport });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to import CSV dataset.',
      });
    }
  });

  router.get('/admin/datasets/imports', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ imports: db.dataset_imports });
  });

  return router;
}
