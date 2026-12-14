import * as bootstrap from 'bootstrap';
import Chart from 'chart.js/auto';
import { apiFetch, setAuthToken } from '../api.js';
import {
  escapeHtml,
  formatDate,
  levelLabel,
  openModal,
  safeUrl,
  showToast,
} from '../utils.js';

let activeCharts = [];

function destroyCharts() {
  for (const ch of activeCharts) {
    try {
      ch.destroy();
    } catch {
      // ignore
    }
  }
  activeCharts = [];
}

export async function renderStudentApp(
  root,
  navigate,
  currentUser,
  initialTab = 'dashboard',
  onLogout,
  onUserUpdated
) {
  let activeTab = initialTab;
  let activeUser = currentUser;
  let dashboardData = null;
  let quizState = null; // { attempt_id, category, questions, currentIndex, answers, remainingSec, timerId }
  let quizResult = null;
  let selectedCareerId = '';
  let skillFilter = 'All';

  function clearQuizTimer() {
    if (quizState?.timerId) {
      clearInterval(quizState.timerId);
      quizState.timerId = null;
    }
  }

  async function loadDashboard() {
    dashboardData = await apiFetch('/students/dashboard');
    if (dashboardData?.user) {
      activeUser = dashboardData.user;
      if (typeof onUserUpdated === 'function') {
        onUserUpdated(dashboardData.user);
      }
    }
    if (!selectedCareerId && dashboardData.recommended_careers?.length > 0) {
      selectedCareerId = dashboardData.recommended_careers[0].career_id;
    }
  }

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: 'bi-grid-1x2-fill' },
    { id: 'profile', label: 'My Profile', icon: 'bi-person-circle' },
    { id: 'assessments', label: 'Skill Assessments', icon: 'bi-clipboard2-check' },
    { id: 'careers', label: 'Career Matches', icon: 'bi-briefcase' },
    { id: 'skill-gaps', label: 'Skill Gap Analysis', icon: 'bi-bar-chart-steps' },
    { id: 'roadmap', label: 'Learning Roadmap', icon: 'bi-signpost-split' },
  ];

  function renderSidebarLinks(isMobile = false) {
    return navItems
      .map(
        (item) => `
      <a href="#/${item.id}" class="nav-link ${activeTab === item.id ? 'active' : ''}" data-student-tab="${item.id}" ${
          isMobile ? 'data-bs-dismiss="offcanvas"' : ''
        }>
        <i class="bi ${item.icon}"></i>
        <span>${item.label}</span>
      </a>
    `
      )
      .join('');
  }

  function renderShell(contentHtml) {
    const user = dashboardData?.user || activeUser;
    const profile = dashboardData?.profile;
    const notifications = dashboardData?.notifications || [];
    const unreadCount = notifications.filter((n) => !n.is_read).length;
    const avatarUrl = safeUrl(
      profile?.profile_photo || '/src/assets/images/student_avatar_default_1797263926437.jpg'
    );
    const activeMeta = navItems.find((n) => n.id === activeTab) || navItems[0];
    const subtitleParts = [
      profile?.course,
      profile?.year_of_study ? `Year ${profile.year_of_study}` : '',
      profile?.college,
    ].filter(Boolean);

    root.innerHTML = `
      <div class="cs-app-shell">
        <!-- Desktop Fixed Left Sidebar -->
        <aside class="cs-sidebar p-3">
          <div class="px-2 py-2 mb-4">
            <a href="#/dashboard" class="cs-brand-mark" data-student-tab="dashboard">
              <span class="cs-brand-icon"><i class="bi bi-mortarboard-fill"></i></span>
              <span>CampusSkill AI</span>
            </a>
          </div>

          <nav class="cs-sidebar-nav flex-grow-1">
            ${renderSidebarLinks(false)}
          </nav>

          <div class="pt-3 border-top">
            <a href="#/profile" data-student-tab="profile" class="d-flex align-items-center gap-2 p-2 rounded-3 mb-2 text-decoration-none text-dark bg-lavender-cs">
              <img src="${avatarUrl}" alt="Student avatar" class="cs-avatar-img flex-shrink-0" style="width: 34px; height: 34px;" referrerpolicy="no-referrer" />
              <div style="min-width: 0; flex: 1;">
                <div class="fw-semibold small text-truncate">${escapeHtml(user.full_name)}</div>
                <div class="text-muted text-truncate" style="font-size: 0.72rem;">${escapeHtml(profile?.college || user.email)}</div>
              </div>
            </a>
            <button type="button" class="btn btn-outline-secondary w-100 d-flex align-items-center justify-content-center gap-2 btn-sm" id="sidebar-logout-btn">
              <i class="bi bi-box-arrow-left"></i>
              <span>Logout</span>
            </button>
          </div>
        </aside>

        <!-- Mobile Offcanvas Sidebar -->
        <div class="offcanvas offcanvas-start" tabindex="-1" id="mobileStudentNav" aria-labelledby="mobileStudentNavLabel">
          <div class="offcanvas-header border-bottom">
            <span class="cs-brand-mark" id="mobileStudentNavLabel">
              <span class="cs-brand-icon"><i class="bi bi-mortarboard-fill"></i></span>
              <span>CampusSkill AI</span>
            </span>
            <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Close"></button>
          </div>
          <div class="offcanvas-body d-flex flex-column justify-content-between">
            <nav class="cs-sidebar-nav">
              ${renderSidebarLinks(true)}
            </nav>
            <button type="button" class="btn btn-outline-secondary w-100 mt-4" id="mobile-logout-btn">
              <i class="bi bi-box-arrow-left me-2"></i>Logout
            </button>
          </div>
        </div>

        <!-- Main Viewport -->
        <div class="cs-main-area">
          <header class="cs-topbar">
            <div class="d-flex align-items-center gap-3">
              <button
                class="btn btn-outline-secondary btn-sm d-lg-none"
                type="button"
                data-bs-toggle="offcanvas"
                data-bs-target="#mobileStudentNav"
                aria-label="Open navigation menu"
              >
                <i class="bi bi-list fs-5"></i>
              </button>
              <div>
                <h6 class="mb-0 fw-bold">${escapeHtml(activeMeta.label)}</h6>
                <div class="small text-muted d-none d-sm-block">${escapeHtml(
                  subtitleParts.length > 0 ? subtitleParts.join(' · ') : 'Student Portal'
                )}</div>
              </div>
            </div>

            <div class="d-flex align-items-center gap-3">
              <!-- Notifications Dropdown -->
              <div class="dropdown">
                <button
                  class="btn btn-light border btn-sm position-relative px-2.5 py-2"
                  type="button"
                  data-bs-toggle="dropdown"
                  aria-expanded="false"
                  aria-label="Notifications"
                  id="notif-dropdown-btn"
                >
                  <i class="bi bi-bell"></i>
                  ${
                    unreadCount > 0
                      ? `<span class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger tabular-nums">${unreadCount}</span>`
                      : ''
                  }
                </button>
                <div class="dropdown-menu dropdown-menu-end shadow-lg border-0 rounded-4 p-0" style="width: 320px; max-height: 380px; overflow-y: auto;">
                  <div class="d-flex justify-content-between align-items-center px-3 py-2.5 border-bottom">
                    <span class="fw-bold small">Notifications</span>
                    <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none text-primary-cs" id="mark-notifs-read">
                      Mark all read
                    </button>
                  </div>
                  ${
                    notifications.length === 0
                      ? '<div class="p-4 text-center small text-muted">No notifications yet.</div>'
                      : notifications
                          .map(
                            (n) => `
                      <div class="px-3 py-2.5 border-bottom ${n.is_read ? '' : 'bg-lavender-cs'}">
                        <div class="fw-semibold small">${escapeHtml(n.title)}</div>
                        <div class="small text-muted">${escapeHtml(n.message)}</div>
                        <div class="text-muted mt-1" style="font-size: 0.72rem;">${formatDate(n.created_at)}</div>
                      </div>
                    `
                          )
                          .join('')
                  }
                </div>
              </div>

              <!-- Profile Dropdown -->
              <div class="dropdown">
                <button
                  class="btn btn-light border btn-sm d-flex align-items-center gap-2 py-1 px-2"
                  type="button"
                  data-bs-toggle="dropdown"
                  aria-expanded="false"
                >
                  <img src="${avatarUrl}" alt="Student avatar" class="cs-avatar-img" style="width: 30px; height: 30px;" referrerpolicy="no-referrer" />
                  <span class="fw-semibold small d-none d-md-inline">${escapeHtml(user.full_name)}</span>
                  <i class="bi bi-chevron-down small text-muted"></i>
                </button>
                <ul class="dropdown-menu dropdown-menu-end shadow border-0 rounded-3">
                  <li class="px-3 py-2 border-bottom">
                    <div class="fw-semibold small">${escapeHtml(user.full_name)}</div>
                    <div class="text-muted" style="font-size: 0.75rem;">${escapeHtml(user.email)}</div>
                  </li>
                  <li><button class="dropdown-item small" type="button" data-student-tab="profile"><i class="bi bi-person me-2"></i>My Profile</button></li>
                  <li><button class="dropdown-item small" type="button" data-student-tab="assessments"><i class="bi bi-clipboard2-check me-2"></i>Skill Assessments</button></li>
                  <li><hr class="dropdown-divider" /></li>
                  <li><button class="dropdown-item small text-danger" type="button" id="top-logout-btn"><i class="bi bi-box-arrow-left me-2"></i>Logout</button></li>
                </ul>
              </div>
            </div>
          </header>

          <main class="p-3 p-lg-4 flex-grow-1">
            <div class="container-fluid px-0" style="max-width: 1280px;">
              ${contentHtml}
            </div>
          </main>
        </div>
      </div>
    `;

    root.querySelectorAll('[data-student-tab]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const nextTab = el.getAttribute('data-student-tab');
        if (quizState && nextTab !== 'assessments') {
          clearQuizTimer();
          quizState = null;
        }
        activeTab = nextTab;
        navigate(`/${nextTab}`);
        paintActiveTab();
      });
    });

    const doLogout = async () => {
      clearQuizTimer();
      try {
        await apiFetch('/auth/logout', { method: 'POST' });
      } catch {
        // ignore
      }
      setAuthToken(null);
      onLogout();
    };
    document.getElementById('sidebar-logout-btn')?.addEventListener('click', doLogout);
    document.getElementById('mobile-logout-btn')?.addEventListener('click', doLogout);
    document.getElementById('top-logout-btn')?.addEventListener('click', doLogout);

    document.getElementById('mark-notifs-read')?.addEventListener('click', async () => {
      await apiFetch('/students/notifications/read', { method: 'PUT' });
      await loadDashboard();
      paintActiveTab();
    });
  }

  // ==================== TAB 1: DASHBOARD ====================
  function renderDashboardTab() {
    const d = dashboardData;
    const stats = d.stats;
    const filteredSkills = (d.skills || []).filter((s) =>
      skillFilter === 'All' ? true : s.skill_type === skillFilter
    );

    renderShell(`
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h3 class="fw-bold mb-1">Welcome back, ${escapeHtml(d.user.full_name)}!</h3>
          <p class="text-muted mb-0">Track your verified skill levels, career match readiness, and learning roadmap progress.</p>
        </div>
        <div class="d-flex gap-2">
          <button type="button" class="btn btn-outline-primary btn-sm" data-quick-tab="profile">Update Profile</button>
          <button type="button" class="btn btn-primary btn-sm" data-quick-tab="assessments">Take Skill Quiz</button>
        </div>
      </div>

      <!-- 4 Statistic Cards -->
      <div class="row g-3 mb-4">
        <div class="col-sm-6 col-xl-3">
          <div class="cs-card p-3 p-lg-4 h-100 d-flex align-items-center gap-3">
            <div class="cs-icon-tile cs-icon-purple"><i class="bi bi-person-check"></i></div>
            <div>
              <div class="small text-muted">Profile Completion</div>
              <div class="fs-4 fw-bold tabular-nums">${stats.profile_completion}%</div>
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="cs-card p-3 p-lg-4 h-100 d-flex align-items-center gap-3">
            <div class="cs-icon-tile cs-icon-green"><i class="bi bi-check2-square"></i></div>
            <div>
              <div class="small text-muted">Assessments Completed</div>
              <div class="fs-4 fw-bold tabular-nums">${stats.assessments_completed} / ${stats.total_assessments}</div>
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="cs-card p-3 p-lg-4 h-100 d-flex align-items-center gap-3">
            <div class="cs-icon-tile cs-icon-amber"><i class="bi bi-award"></i></div>
            <div>
              <div class="small text-muted">Average Skill Score</div>
              <div class="fs-4 fw-bold tabular-nums">${stats.average_skill_score}%</div>
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="cs-card p-3 p-lg-4 h-100 d-flex align-items-center gap-3">
            <div class="cs-icon-tile cs-icon-purple"><i class="bi bi-graph-up-arrow"></i></div>
            <div>
              <div class="small text-muted">Career Match Score</div>
              <div class="fs-4 fw-bold tabular-nums">${stats.career_match_percentage}%</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Profile & Academic Snapshot (reflects profile edits everywhere immediately) -->
      <div class="cs-card p-4 mb-4">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div class="d-flex align-items-center gap-3">
            <img
              src="${safeUrl(d.profile?.profile_photo || '/src/assets/images/student_avatar_default_1797263926437.jpg')}"
              alt="Student profile photo"
              class="cs-avatar-img flex-shrink-0"
              style="width: 52px; height: 52px;"
              referrerpolicy="no-referrer"
            />
            <div>
              <div class="fw-bold fs-6">${escapeHtml(d.user.full_name)}</div>
              <div class="small text-muted">
                ${escapeHtml(d.user.email)}${d.profile?.phone ? ` · ${escapeHtml(d.profile.phone)}` : ''}
              </div>
              <div class="small text-muted">
                ${escapeHtml(d.profile?.college || 'College not set')} · ${escapeHtml(d.profile?.course || 'Course not set')} · Year ${d.profile?.year_of_study || 1}
              </div>
            </div>
          </div>

          <div class="d-flex flex-wrap gap-4 small">
            <div>
              <div class="text-muted">CGPA / Score</div>
              <div class="fw-semibold tabular-nums">${
                d.academic?.cgpa !== null && d.academic?.cgpa !== undefined
                  ? `${d.academic.cgpa} CGPA`
                  : d.academic?.percentage !== null && d.academic?.percentage !== undefined
                  ? `${d.academic.percentage}%`
                  : 'Not added'
              }</div>
            </div>
            <div>
              <div class="text-muted">Preferred Industry</div>
              <div class="fw-semibold">${escapeHtml(d.profile?.preferred_industry || 'Not specified')}</div>
            </div>
            <div>
              <div class="text-muted">Career Interests</div>
              <div class="fw-semibold">${escapeHtml((d.profile?.career_interests || []).slice(0, 3).join(', ') || 'Not specified')}</div>
            </div>
            <div>
              <div class="text-muted">Short-Term Goal</div>
              <div class="fw-semibold text-truncate" style="max-width: 240px;">${escapeHtml(d.profile?.short_term_goal || 'Not set')}</div>
            </div>
          </div>
        </div>
      </div>

      <div class="row g-4 mb-4">
        <!-- My Skills -->
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <div>
                <h5 class="fw-bold mb-0">My Skills</h5>
                <div class="small text-muted">Verified assessment levels &amp; self-ratings (0–5 scale)</div>
              </div>
              <div class="cs-segmented">
                <button type="button" class="${skillFilter === 'All' ? 'active' : ''}" data-skill-filter="All">All</button>
                <button type="button" class="${skillFilter === 'Technical' ? 'active' : ''}" data-skill-filter="Technical">Technical</button>
                <button type="button" class="${skillFilter === 'Soft' ? 'active' : ''}" data-skill-filter="Soft">Soft</button>
              </div>
            </div>

            <div class="d-flex flex-column gap-3" style="max-height: 390px; overflow-y: auto; padding-right: 4px;">
              ${filteredSkills
                .map((sk) => {
                  const effectiveLevel = sk.assessed_level > 0 ? sk.assessed_level : sk.self_rating;
                  const pct = Math.round((effectiveLevel / 5) * 100);
                  const statusNote =
                    sk.assessed_level > 0
                      ? `Assessed L${sk.assessed_level} (${levelLabel(sk.assessed_level)})`
                      : sk.self_rating > 0
                      ? `Self-rated L${sk.self_rating}`
                      : 'Not assessed yet';
                  return `
                  <div>
                    <div class="d-flex justify-content-between align-items-center mb-1">
                      <span class="fw-medium small">${escapeHtml(sk.name)} <span class="text-muted">· ${escapeHtml(sk.skill_type)}</span></span>
                      <span class="small tabular-nums text-muted">${escapeHtml(statusNote)}</span>
                    </div>
                    <div class="progress">
                      <div class="progress-bar" role="progressbar" style="width: ${pct}%" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"></div>
                    </div>
                  </div>
                `;
                })
                .join('')}
            </div>
          </div>
        </div>

        <!-- Top 5 Recommended Careers -->
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100 d-flex flex-column">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <div>
                <h5 class="fw-bold mb-0">Recommended Careers</h5>
                <div class="small text-muted">Top 5 weighted skill-match suggestions</div>
              </div>
              <button type="button" class="btn btn-link btn-sm text-primary-cs text-decoration-none fw-semibold p-0" data-quick-tab="careers">
                View All <i class="bi bi-arrow-right"></i>
              </button>
            </div>

            <div class="d-flex flex-column gap-3 flex-grow-1">
              ${(d.recommended_careers || [])
                .map(
                  (c) => `
                <div class="p-3 rounded-3 border bg-white d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <div style="min-width: 200px; flex: 1;">
                    <div class="d-flex align-items-center gap-2">
                      <span class="fw-bold">${escapeHtml(c.title)}</span>
                      <span class="small text-primary-cs fw-bold tabular-nums">${c.match_percentage}% Match</span>
                    </div>
                    <div class="small text-muted text-truncate" style="max-width: 390px;">${escapeHtml(c.description)}</div>
                    <div class="small text-muted mt-1">
                      ${c.matching_skills.length} matched · ${c.missing_skills.length} gaps
                    </div>
                  </div>
                  <button type="button" class="btn btn-outline-primary btn-sm" data-view-career="${escapeHtml(c.career_id)}">
                    View Details
                  </button>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- Assessment Progress, Learning Progress, Recent Activity -->
      <div class="row g-4">
        <div class="col-lg-4">
          <div class="cs-card p-4 h-100">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h6 class="fw-bold mb-0">Assessment Progress</h6>
              <span class="small text-muted tabular-nums">${d.assessment_progress.completed_count} done · ${d.assessment_progress.pending_count} pending</span>
            </div>
            ${
              d.assessment_progress.recent_scores.length === 0
                ? `<div class="text-center py-4">
                    <p class="small text-muted mb-3">You haven't completed any skill quizzes yet.</p>
                    <button type="button" class="btn btn-primary btn-sm" data-quick-tab="assessments">Start First Assessment</button>
                  </div>`
                : `<div class="d-flex flex-column gap-2 mb-3">
                    ${d.assessment_progress.recent_scores
                      .map(
                        (r) => `
                      <div class="d-flex justify-content-between align-items-center py-2 border-bottom small">
                        <span class="fw-medium">${escapeHtml(r.skill_name)}</span>
                        <span class="tabular-nums fw-semibold text-primary-cs">${r.score_percentage}% · ${escapeHtml(r.skill_level_label)}</span>
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
            }
            ${
              d.assessment_progress.pending_categories.length > 0
                ? `<div class="small text-muted mb-2 fw-semibold">Next Pending Quizzes:</div>
                   <div class="d-flex flex-wrap gap-2">
                    ${d.assessment_progress.pending_categories
                      .slice(0, 3)
                      .map(
                        (p) =>
                          `<button type="button" class="btn btn-light border btn-sm" data-start-cat="${escapeHtml(p.id)}">${escapeHtml(p.skill_name)}</button>`
                      )
                      .join('')}
                   </div>`
                : ''
            }
          </div>
        </div>

        <div class="col-lg-4">
          <div class="cs-card p-4 h-100 d-flex flex-column justify-content-between">
            <div>
              <div class="d-flex justify-content-between align-items-center mb-3">
                <h6 class="fw-bold mb-0">Learning Progress</h6>
                <span class="small text-primary-cs fw-bold tabular-nums">${d.learning_progress.overall_percentage}%</span>
              </div>
              <div class="progress mb-3" style="height: 10px;">
                <div class="progress-bar" style="width: ${d.learning_progress.overall_percentage}%"></div>
              </div>
              <div class="row g-2 text-center mb-3">
                <div class="col-6">
                  <div class="p-2.5 rounded-3 border">
                    <div class="fs-5 fw-bold tabular-nums cs-status-success">${d.learning_progress.completed_tasks}</div>
                    <div class="small text-muted">Completed Tasks</div>
                  </div>
                </div>
                <div class="col-6">
                  <div class="p-2.5 rounded-3 border">
                    <div class="fs-5 fw-bold tabular-nums">${d.learning_progress.pending_tasks}</div>
                    <div class="small text-muted">Pending Tasks</div>
                  </div>
                </div>
              </div>
            </div>
            <button type="button" class="btn btn-outline-primary btn-sm w-100" data-quick-tab="roadmap">
              ${d.learning_progress.active_roadmaps > 0 ? 'Open Learning Roadmap' : 'Generate AI Roadmap'}
            </button>
          </div>
        </div>

        <div class="col-lg-4">
          <div class="cs-card p-4 h-100">
            <h6 class="fw-bold mb-3">Recent Activity</h6>
            ${
              d.recent_activity.length === 0
                ? '<p class="small text-muted mb-0">No activity recorded yet.</p>'
                : `<div class="d-flex flex-column gap-3">
                    ${d.recent_activity
                      .map(
                        (act) => `
                      <div class="border-bottom pb-2">
                        <div class="fw-semibold small">${escapeHtml(act.title)}</div>
                        <div class="small text-muted">${escapeHtml(act.detail)} · ${formatDate(act.timestamp)}</div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
            }
          </div>
        </div>
      </div>
    `);

    root.querySelectorAll('[data-skill-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        skillFilter = btn.getAttribute('data-skill-filter');
        renderDashboardTab();
      });
    });

    root.querySelectorAll('[data-quick-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-quick-tab');
        navigate(`/${activeTab}`);
        paintActiveTab();
      });
    });

    root.querySelectorAll('[data-view-career]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCareerId = btn.getAttribute('data-view-career');
        activeTab = 'careers';
        navigate('/careers');
        paintActiveTab();
      });
    });

    root.querySelectorAll('[data-start-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const catId = btn.getAttribute('data-start-cat');
        activeTab = 'assessments';
        navigate('/assessments');
        startAssessmentFlow(catId);
      });
    });
  }

  // ==================== TAB 2: STUDENT PROFILE ====================
  async function renderProfileTab() {
    const data = await apiFetch('/students/profile');
    const skillsRes = await apiFetch('/students/skills');
    const user = data.user;
    const profile = data.profile || {};
    const academic = data.academic || {};
    const skills = skillsRes.skills || [];
    let uploadedPhotoData = profile.profile_photo || '/src/assets/images/student_avatar_default_1797263926437.jpg';

    renderShell(`
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h3 class="fw-bold mb-1">Student Profile &amp; Academic Record</h3>
          <p class="text-muted mb-0">Keep your academic performance, career goals, and skill self-ratings up to date.</p>
        </div>
        <div class="cs-card px-3 py-2 d-flex align-items-center gap-3">
          <span class="small text-muted">Profile Completion</span>
          <span class="fw-bold text-primary-cs tabular-nums">${profile.profile_completion || 0}%</span>
        </div>
      </div>

      <form id="student-profile-form" class="row g-4">
        <!-- Personal Info -->
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <h5 class="fw-bold mb-3">Personal Information</h5>
            <div class="d-flex align-items-center gap-3 mb-4">
              <img id="profile-photo-preview" src="${safeUrl(uploadedPhotoData)}" alt="Profile avatar" class="cs-avatar-img" style="width: 68px; height: 68px;" referrerpolicy="no-referrer" />
              <div>
                <div class="d-flex flex-wrap gap-2 mb-1">
                  <label class="btn btn-outline-primary btn-sm mb-0" for="profile-photo-input">
                    Upload Photo
                  </label>
                  <button type="button" class="btn btn-outline-secondary btn-sm" id="reset-photo-btn">
                    Reset Default
                  </button>
                </div>
                <input type="file" id="profile-photo-input" class="d-none" accept="image/png,image/jpeg,image/webp" />
                <div class="small text-muted">PNG, JPG or WebP (max 1 MB)</div>
              </div>
            </div>

            <div class="row g-3">
              <div class="col-md-6">
                <label class="form-label small fw-medium">Full Name</label>
                <input type="text" id="prof-name" class="form-control" value="${escapeHtml(user.full_name)}" required />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-medium">Email</label>
                <input type="email" id="prof-email" class="form-control" value="${escapeHtml(user.email)}" required />
                <div id="prof-email-hint" class="small mt-1 d-none"></div>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-medium">Phone</label>
                <input type="tel" id="prof-phone" class="form-control" value="${escapeHtml(profile.phone || '')}" placeholder="+91 98765 43210" />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-medium">Year of Study</label>
                <select id="prof-year" class="form-select">
                  ${[1, 2, 3, 4, 5, 6]
                    .map(
                      (y) =>
                        `<option value="${y}" ${Number(profile.year_of_study) === y ? 'selected' : ''}>Year ${y}</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-medium">College / University</label>
                <input type="text" id="prof-college" class="form-control" value="${escapeHtml(profile.college || '')}" />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-medium">Course / Degree</label>
                <input type="text" id="prof-course" class="form-control" value="${escapeHtml(profile.course || '')}" />
              </div>
            </div>
          </div>
        </div>

        <!-- Academic Info -->
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <h5 class="fw-bold mb-3">Academic Details</h5>
            <div class="row g-3">
              <div class="col-md-6">
                <label class="form-label small fw-medium">Current CGPA (0–10)</label>
                <input type="number" step="0.01" min="0" max="10" id="acad-cgpa" class="form-control" value="${academic.cgpa ?? ''}" placeholder="e.g., 8.45" />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-medium">Percentage (%)</label>
                <input type="number" step="0.1" min="0" max="100" id="acad-pct" class="form-control" value="${academic.percentage ?? ''}" placeholder="e.g., 84.5" />
              </div>
              <div class="col-12">
                <label class="form-label small fw-medium">Previous Academic Performance</label>
                <input type="text" id="acad-prev" class="form-control" value="${escapeHtml(academic.previous_performance || '')}" placeholder="e.g., 12th Grade 91%, First Class Distinction" />
              </div>
              <div class="col-12">
                <label class="form-label small fw-medium">Certifications (comma-separated)</label>
                <input type="text" id="acad-certs" class="form-control" value="${escapeHtml((academic.certifications || []).join(', '))}" placeholder="AWS Cloud Practitioner, Google Data Analytics" />
              </div>
              <div class="col-12">
                <label class="form-label small fw-medium">Internship Experience</label>
                <input type="text" id="acad-intern" class="form-control" value="${escapeHtml(academic.internship_experience || '')}" placeholder="Summer Data Intern at ABC Corp (8 weeks)" />
              </div>
              <div class="col-12">
                <label class="form-label small fw-medium">Key Projects (comma-separated)</label>
                <input type="text" id="acad-projects" class="form-control" value="${escapeHtml((academic.projects || []).join(', '))}" placeholder="Sales Forecasting Dashboard, Portfolio Web App" />
              </div>
            </div>
          </div>
        </div>

        <!-- Career Goals -->
        <div class="col-12">
          <div class="cs-card p-4">
            <h5 class="fw-bold mb-3">Career Interests &amp; Goals</h5>
            <div class="row g-3">
              <div class="col-md-6">
                <label class="form-label small fw-medium">Career Interests (comma-separated)</label>
                <input type="text" id="car-interests" class="form-control" value="${escapeHtml((profile.career_interests || []).join(', '))}" placeholder="Data Analytics, Artificial Intelligence, Backend" />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-medium">Preferred Technical Domains (comma-separated)</label>
                <input type="text" id="car-domains" class="form-control" value="${escapeHtml((profile.preferred_domains || []).join(', '))}" placeholder="Python, SQL, Machine Learning, Web Development" />
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-medium">Preferred Industry</label>
                <input type="text" id="car-industry" class="form-control" value="${escapeHtml(profile.preferred_industry || '')}" placeholder="FinTech, SaaS, Healthcare Tech" />
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-medium">Short-Term Career Goal</label>
                <input type="text" id="car-short" class="form-control" value="${escapeHtml(profile.short_term_goal || '')}" placeholder="Secure a summer data analyst internship" />
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-medium">Long-Term Career Goal</label>
                <input type="text" id="car-long" class="form-control" value="${escapeHtml(profile.long_term_goal || '')}" placeholder="Lead ML &amp; Analytics architecture team" />
              </div>
            </div>
          </div>
        </div>

        <!-- Self-Reported Skill Matrix -->
        <div class="col-12">
          <div class="cs-card p-4">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <div>
                <h5 class="fw-bold mb-0">Self-Reported Skill Baseline</h5>
                <div class="small text-muted">Rate your current familiarity (1 = Novice to 5 = Proficient). Completed quizzes override self-ratings with verified scores.</div>
              </div>
            </div>
            <div class="row g-3">
              ${skills
                .map(
                  (sk) => `
                <div class="col-md-6 col-xl-4">
                  <div class="p-3 rounded-3 border d-flex justify-content-between align-items-center gap-2">
                    <div>
                      <div class="fw-medium small">${escapeHtml(sk.name)}</div>
                      <div class="text-muted" style="font-size: 0.75rem;">
                        ${escapeHtml(sk.skill_type)} ${sk.assessed_level > 0 ? `· Verified L${sk.assessed_level}` : ''}
                      </div>
                    </div>
                    <select class="form-select form-select-sm w-auto skill-self-select" data-skill-id="${escapeHtml(sk.id)}">
                      <option value="0" ${sk.self_rating === 0 ? 'selected' : ''}>0 - None</option>
                      <option value="1" ${sk.self_rating === 1 ? 'selected' : ''}>1 - Novice</option>
                      <option value="2" ${sk.self_rating === 2 ? 'selected' : ''}>2 - Beginner</option>
                      <option value="3" ${sk.self_rating === 3 ? 'selected' : ''}>3 - Intermediate</option>
                      <option value="4" ${sk.self_rating === 4 ? 'selected' : ''}>4 - Advanced</option>
                      <option value="5" ${sk.self_rating === 5 ? 'selected' : ''}>5 - Proficient</option>
                    </select>
                  </div>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="col-12 d-flex justify-content-end gap-2">
          <button type="submit" id="save-profile-btn" class="btn btn-primary px-4">
            Save Profile &amp; Skills
          </button>
        </div>
      </form>
    `);

    const profEmailInput = document.getElementById('prof-email');
    const profEmailHint = document.getElementById('prof-email-hint');
    profEmailInput?.addEventListener('blur', async () => {
      const em = profEmailInput.value.trim().toLowerCase();
      if (!em || em === user.email.toLowerCase()) {
        if (profEmailHint) profEmailHint.className = 'small mt-1 d-none';
        return;
      }
      try {
        const res = await apiFetch('/validate-email', {
          method: 'POST',
          body: JSON.stringify({ email: em }),
        });
        if (!res.valid) {
          profEmailHint.className = 'small mt-1 cs-status-error';
          profEmailHint.textContent = res.message;
        } else if (res.did_you_mean) {
          profEmailHint.className = 'small mt-1 cs-status-warning';
          profEmailHint.textContent = res.message;
        } else if (res.source === 'mailboxlayer') {
          profEmailHint.className = 'small mt-1 cs-status-success';
          profEmailHint.textContent = 'Email verified.';
        } else {
          profEmailHint.className = 'small mt-1 d-none';
        }
      } catch {
        if (profEmailHint) profEmailHint.className = 'small mt-1 d-none';
      }
    });

    const photoInput = document.getElementById('profile-photo-input');
    photoInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 1024 * 1024) {
        showToast('Please select an image smaller than 1 MB.', 'warning');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          uploadedPhotoData = reader.result;
          document.getElementById('profile-photo-preview').src = uploadedPhotoData;
        }
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('reset-photo-btn')?.addEventListener('click', () => {
      uploadedPhotoData = '/src/assets/images/student_avatar_default_1797263926437.jpg';
      document.getElementById('profile-photo-preview').src = uploadedPhotoData;
      if (photoInput) photoInput.value = '';
    });

    document.getElementById('student-profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('save-profile-btn');
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Saving...';

      try {
        const profileRes = await apiFetch('/students/profile', {
          method: 'PUT',
          body: JSON.stringify({
            full_name: document.getElementById('prof-name').value.trim(),
            email: document.getElementById('prof-email').value.trim(),
            phone: document.getElementById('prof-phone').value.trim(),
            college: document.getElementById('prof-college').value.trim(),
            course: document.getElementById('prof-course').value.trim(),
            year_of_study: Number(document.getElementById('prof-year').value),
            profile_photo: uploadedPhotoData,
            cgpa: document.getElementById('acad-cgpa').value,
            percentage: document.getElementById('acad-pct').value,
            previous_performance: document.getElementById('acad-prev').value.trim(),
            certifications: document.getElementById('acad-certs').value,
            internship_experience: document.getElementById('acad-intern').value.trim(),
            projects: document.getElementById('acad-projects').value,
            career_interests: document.getElementById('car-interests').value,
            preferred_domains: document.getElementById('car-domains').value,
            preferred_industry: document.getElementById('car-industry').value.trim(),
            short_term_goal: document.getElementById('car-short').value.trim(),
            long_term_goal: document.getElementById('car-long').value.trim(),
          }),
        });

        const skillUpdates = [];
        document.querySelectorAll('.skill-self-select').forEach((sel) => {
          skillUpdates.push({
            skill_id: sel.getAttribute('data-skill-id'),
            self_rating: Number(sel.value),
          });
        });
        await apiFetch('/students/skills', {
          method: 'PUT',
          body: JSON.stringify({ skills: skillUpdates }),
        });

        if (profileRes?.user) {
          activeUser = profileRes.user;
          if (typeof onUserUpdated === 'function') {
            onUserUpdated(profileRes.user);
          }
        }
        await loadDashboard();
        showToast('Student profile updated across your dashboard, career matches, and skill roadmap!', 'success');
        await renderProfileTab();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Save Profile & Skills';
      }
    });
  }

  // ==================== TAB 3: ASSESSMENTS & QUIZ RUNNER ====================
  let assessmentCategoryFilter = 'All';

  async function renderAssessmentsTab() {
    if (quizState) {
      renderActiveQuiz();
      return;
    }
    if (quizResult) {
      renderQuizResultScreen();
      return;
    }

    const [{ assessments }, { results }] = await Promise.all([
      apiFetch('/assessments'),
      apiFetch('/assessments/results'),
    ]);

    const filtered = assessments.filter((a) =>
      assessmentCategoryFilter === 'All' ? true : a.skill_type === assessmentCategoryFilter
    );

    renderShell(`
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h3 class="fw-bold mb-1">Skill Assessments</h3>
          <p class="text-muted mb-0">Complete structured quizzes across 12 technical and 6 soft skills to establish verified competency levels.</p>
        </div>
        <div class="cs-segmented">
          <button type="button" class="${assessmentCategoryFilter === 'All' ? 'active' : ''}" data-cat-filter="All">All (18)</button>
          <button type="button" class="${assessmentCategoryFilter === 'Technical' ? 'active' : ''}" data-cat-filter="Technical">Technical (12)</button>
          <button type="button" class="${assessmentCategoryFilter === 'Soft' ? 'active' : ''}" data-cat-filter="Soft">Soft Skills (6)</button>
        </div>
      </div>

      <div class="row g-3 mb-5">
        ${filtered
          .map(
            (cat) => `
          <div class="col-md-6 col-xl-4">
            <div class="cs-card cs-card-interactive p-4 h-100 d-flex flex-column justify-content-between">
              <div>
                <div class="d-flex justify-content-between align-items-center small text-muted mb-2">
                  <span>${escapeHtml(cat.skill_type)} · ${escapeHtml(cat.skill_category)}</span>
                  <span class="tabular-nums">${cat.question_count} Qs · ${cat.duration_minutes}m</span>
                </div>
                <h5 class="fw-bold mb-2">${escapeHtml(cat.skill_name)}</h5>
                <p class="small text-muted mb-3">${escapeHtml(cat.instructions)}</p>
              </div>

              <div class="pt-3 border-top d-flex justify-content-between align-items-center gap-2">
                <div class="small">
                  ${
                    cat.latest_attempt
                      ? `<span class="cs-status-success tabular-nums">${cat.latest_attempt.score_percentage}% (${escapeHtml(
                          cat.latest_attempt.skill_level_label
                        )})</span>`
                      : '<span class="text-muted">Not attempted yet</span>'
                  }
                </div>
                <button type="button" class="btn btn-primary btn-sm" data-begin-quiz="${escapeHtml(cat.id)}">
                  ${cat.latest_attempt ? 'Retake Quiz' : 'Start Quiz'}
                </button>
              </div>
            </div>
          </div>
        `
          )
          .join('')}
      </div>

      <!-- Assessment History -->
      <div class="cs-card p-4">
        <h5 class="fw-bold mb-3">Completed Assessment History</h5>
        ${
          results.length === 0
            ? '<p class="text-muted small mb-0">No assessments submitted yet. Start any skill quiz above to see your verified results here.</p>'
            : `<div class="table-responsive">
                <table class="table align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Skill</th>
                      <th>Type</th>
                      <th>Score</th>
                      <th>Correct / Total</th>
                      <th>Skill Level</th>
                      <th>Completed Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${results
                      .map(
                        (r) => `
                      <tr>
                        <td class="fw-semibold">${escapeHtml(r.skill_name)}</td>
                        <td class="small text-muted">${escapeHtml(r.skill_type)}</td>
                        <td class="fw-bold tabular-nums">${r.score_percentage}%</td>
                        <td class="tabular-nums">${r.correct_answers} / ${r.total_questions}</td>
                        <td><span class="text-primary-cs fw-semibold">Level ${r.skill_level} · ${escapeHtml(r.skill_level_label)}</span></td>
                        <td class="small text-muted">${formatDate(r.completed_at)}</td>
                      </tr>
                    `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </div>
    `);

    root.querySelectorAll('[data-cat-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        assessmentCategoryFilter = btn.getAttribute('data-cat-filter');
        renderAssessmentsTab();
      });
    });

    root.querySelectorAll('[data-begin-quiz]').forEach((btn) => {
      btn.addEventListener('click', () => {
        showInstructionsAndLaunch(btn.getAttribute('data-begin-quiz'), assessments);
      });
    });
  }

  function showInstructionsAndLaunch(categoryId, assessments) {
    const cat = assessments.find((a) => a.id === categoryId);
    if (!cat) return;

    openModal(
      `${cat.skill_name} — Assessment Instructions`,
      `
        <p class="text-muted">${escapeHtml(cat.instructions)}</p>
        <div class="row g-3 my-2">
          <div class="col-4">
            <div class="p-3 rounded-3 border text-center">
              <div class="fw-bold fs-5 tabular-nums">${cat.question_count}</div>
              <div class="small text-muted">Questions</div>
            </div>
          </div>
          <div class="col-4">
            <div class="p-3 rounded-3 border text-center">
              <div class="fw-bold fs-5 tabular-nums">${cat.duration_minutes} min</div>
              <div class="small text-muted">Time Limit</div>
            </div>
          </div>
          <div class="col-4">
            <div class="p-3 rounded-3 border text-center">
              <div class="fw-bold fs-5 tabular-nums">${cat.passing_threshold}%</div>
              <div class="small text-muted">Target Score</div>
            </div>
          </div>
        </div>
        <p class="small text-muted mb-0 mt-3">
          Each question has four options with one correct answer. Your quiz score is mapped onto a 1–5 skill scale (Novice to Proficient) and updates your career match profile immediately.
        </p>
      `,
      `
        <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button>
        <button type="button" class="btn btn-primary" id="confirm-launch-quiz">Begin Assessment</button>
      `
    );

    document.getElementById('confirm-launch-quiz')?.addEventListener('click', async () => {
      const modal = bootstrap.Modal.getInstance(document.getElementById('globalModal'));
      modal?.hide();
      await startAssessmentFlow(categoryId);
    });
  }

  async function startAssessmentFlow(categoryId) {
    try {
      const payload = await apiFetch(`/assessments/${categoryId}`);
      clearQuizTimer();
      quizResult = null;
      quizState = {
        attempt_id: payload.attempt_id,
        category: payload.category,
        questions: payload.questions,
        currentIndex: 0,
        answers: {},
        remainingSec: (payload.category.duration_minutes || 8) * 60,
        timerId: null,
      };
      quizState.timerId = setInterval(() => {
        if (!quizState) return;
        quizState.remainingSec -= 1;
        const timerEl = document.getElementById('quiz-timer-display');
        if (timerEl) {
          const m = Math.floor(Math.max(0, quizState.remainingSec) / 60);
          const s = Math.max(0, quizState.remainingSec) % 60;
          timerEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        }
        if (quizState.remainingSec <= 0) {
          submitActiveQuiz(true);
        }
      }, 1000);
      renderActiveQuiz();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderActiveQuiz() {
    const q = quizState.questions[quizState.currentIndex];
    const total = quizState.questions.length;
    const answeredCount = Object.keys(quizState.answers).length;
    const progressPct = Math.round(((quizState.currentIndex + 1) / total) * 100);
    const mins = Math.floor(Math.max(0, quizState.remainingSec) / 60);
    const secs = Math.max(0, quizState.remainingSec) % 60;
    const selectedOpt = quizState.answers[q.id] || null;

    renderShell(`
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <div class="small text-primary-cs fw-semibold">${escapeHtml(quizState.category.skill_name)} Assessment</div>
          <h4 class="fw-bold mb-0">Question ${quizState.currentIndex + 1} of ${total}</h4>
        </div>
        <div class="d-flex align-items-center gap-3">
          <div class="cs-card px-3 py-2 d-flex align-items-center gap-2">
            <i class="bi bi-clock text-primary-cs"></i>
            <span id="quiz-timer-display" class="font-mono-num fw-bold">${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}</span>
          </div>
          <button type="button" class="btn btn-outline-danger btn-sm" id="quit-quiz-btn">Exit Quiz</button>
        </div>
      </div>

      <div class="progress mb-4" style="height: 8px;">
        <div class="progress-bar" style="width: ${progressPct}%"></div>
      </div>

      <div class="row g-4">
        <div class="col-lg-8">
          <div class="cs-card p-4 p-lg-5">
            <div class="small text-muted mb-2">Difficulty: ${escapeHtml(q.difficulty)} · Select one answer</div>
            <h5 class="fw-bold mb-4">${escapeHtml(q.question_text)}</h5>

            <div class="d-flex flex-column gap-3 mb-4">
              ${q.options
                .map(
                  (opt) => `
                <button type="button" class="cs-quiz-option ${selectedOpt === opt.option_key ? 'selected' : ''}" data-pick-opt="${opt.option_key}">
                  <span class="cs-quiz-letter">${opt.option_key}</span>
                  <span>${escapeHtml(opt.option_text)}</span>
                </button>
              `
                )
                .join('')}
            </div>

            <div class="d-flex justify-content-between align-items-center pt-3 border-top">
              <button type="button" class="btn btn-outline-secondary" id="prev-q-btn" ${quizState.currentIndex === 0 ? 'disabled' : ''}>
                <i class="bi bi-arrow-left me-1"></i> Previous
              </button>
              ${
                quizState.currentIndex < total - 1
                  ? `<button type="button" class="btn btn-primary" id="next-q-btn">Next <i class="bi bi-arrow-right ms-1"></i></button>`
                  : `<button type="button" class="btn btn-primary" id="submit-quiz-btn">Submit Assessment (${answeredCount}/${total})</button>`
              }
            </div>
          </div>
        </div>

        <div class="col-lg-4">
          <div class="cs-card p-4">
            <h6 class="fw-bold mb-2">Question Navigator</h6>
            <p class="small text-muted mb-3">${answeredCount} of ${total} answered</p>
            <div class="d-flex flex-wrap gap-2 mb-4">
              ${quizState.questions
                .map((item, idx) => {
                  const isCurr = idx === quizState.currentIndex;
                  const isAns = Boolean(quizState.answers[item.id]);
                  return `<button type="button" class="cs-q-pill ${isCurr ? 'current' : isAns ? 'answered' : ''}" data-jump-q="${idx}">${idx + 1}</button>`;
                })
                .join('')}
            </div>
            <button type="button" class="btn btn-outline-primary w-100" id="submit-side-btn">
              Submit Assessment Now
            </button>
          </div>
        </div>
      </div>
    `);

    root.querySelectorAll('[data-pick-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        quizState.answers[q.id] = btn.getAttribute('data-pick-opt');
        renderActiveQuiz();
      });
    });

    root.querySelectorAll('[data-jump-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        quizState.currentIndex = Number(btn.getAttribute('data-jump-q'));
        renderActiveQuiz();
      });
    });

    document.getElementById('prev-q-btn')?.addEventListener('click', () => {
      if (quizState.currentIndex > 0) {
        quizState.currentIndex -= 1;
        renderActiveQuiz();
      }
    });

    document.getElementById('next-q-btn')?.addEventListener('click', () => {
      if (quizState.currentIndex < total - 1) {
        quizState.currentIndex += 1;
        renderActiveQuiz();
      }
    });

    document.getElementById('submit-quiz-btn')?.addEventListener('click', () => submitActiveQuiz(false));
    document.getElementById('submit-side-btn')?.addEventListener('click', () => submitActiveQuiz(false));
    document.getElementById('quit-quiz-btn')?.addEventListener('click', () => {
      clearQuizTimer();
      quizState = null;
      renderAssessmentsTab();
    });
  }

  async function submitActiveQuiz(autoTimeout) {
    if (!quizState) return;
    const stateSnapshot = quizState;
    clearQuizTimer();

    try {
      const res = await apiFetch(`/assessments/${stateSnapshot.category.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          attempt_id: stateSnapshot.attempt_id,
          answers: stateSnapshot.answers,
        }),
      });
      quizState = null;
      quizResult = res.result;
      await loadDashboard();
      showToast(
        autoTimeout ? 'Time expired — assessment submitted automatically.' : 'Assessment graded and saved!',
        'success'
      );
      renderQuizResultScreen();
    } catch (err) {
      showToast(err.message, 'error');
      quizState = null;
      renderAssessmentsTab();
    }
  }

  function renderQuizResultScreen() {
    const r = quizResult;
    renderShell(`
      <div class="cs-card p-4 p-lg-5 mb-4">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
          <div>
            <div class="small text-primary-cs fw-semibold">Assessment Graded</div>
            <h3 class="fw-bold mb-1">${escapeHtml(r.skill_name)} Results</h3>
            <div class="small text-muted">Completed on ${formatDate(r.completed_at)}</div>
          </div>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-outline-primary" id="back-to-assessments-btn">All Assessments</button>
            <button type="button" class="btn btn-primary" id="goto-careers-btn">View Career Matches</button>
          </div>
        </div>

        <div class="row g-3 mb-4">
          <div class="col-6 col-md-3">
            <div class="p-3 rounded-3 border text-center">
              <div class="fs-3 fw-bold tabular-nums text-primary-cs">${r.score_percentage}%</div>
              <div class="small text-muted">Percentage Score</div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="p-3 rounded-3 border text-center">
              <div class="fs-3 fw-bold tabular-nums">Level ${r.skill_level}</div>
              <div class="small text-muted">${escapeHtml(r.skill_level_label)}</div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="p-3 rounded-3 border text-center">
              <div class="fs-3 fw-bold tabular-nums cs-status-success">${r.correct_answers} / ${r.total_questions}</div>
              <div class="small text-muted">Correct Answers</div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="p-3 rounded-3 border text-center">
              <div class="fs-3 fw-bold tabular-nums cs-status-error">${r.incorrect_answers}</div>
              <div class="small text-muted">Incorrect Answers</div>
            </div>
          </div>
        </div>

        <h5 class="fw-bold mb-3">Answer Review &amp; Explanations</h5>
        <div class="d-flex flex-column gap-3">
          ${(r.review || [])
            .map(
              (item, idx) => `
            <div class="p-3 rounded-3 border ${item.is_correct ? 'bg-white' : 'bg-light'}">
              <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                <span class="fw-semibold">${idx + 1}. ${escapeHtml(item.question_text)}</span>
                <span class="${item.is_correct ? 'cs-status-success' : 'cs-status-error'} small flex-shrink-0">
                  ${item.is_correct ? 'Correct' : 'Incorrect'}
                </span>
              </div>
              <div class="small text-muted mb-1">
                Your answer: <strong>${escapeHtml(item.selected_option || 'Unanswered')}</strong> · Correct answer: <strong>${escapeHtml(item.correct_option)}</strong>
              </div>
              ${item.explanation ? `<div class="small text-primary-cs">${escapeHtml(item.explanation)}</div>` : ''}
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `);

    document.getElementById('back-to-assessments-btn')?.addEventListener('click', () => {
      quizResult = null;
      renderAssessmentsTab();
    });
    document.getElementById('goto-careers-btn')?.addEventListener('click', () => {
      quizResult = null;
      activeTab = 'careers';
      navigate('/careers');
      paintActiveTab();
    });
  }

  // ==================== TAB 4: CAREER RECOMMENDATIONS ====================
  async function renderCareersTab() {
    const res = await apiFetch('/careers/recommendations');
    const recommendations = res.recommendations || [];
    if (!selectedCareerId && recommendations.length > 0) {
      selectedCareerId = recommendations[0].career_id;
    }
    const activeCareer =
      recommendations.find((c) => c.career_id === selectedCareerId) || recommendations[0];

    let parsedAi = null;
    if (activeCareer?.ai_explanation) {
      try {
        parsedAi = JSON.parse(activeCareer.ai_explanation);
      } catch {
        parsedAi = null;
      }
    }

    renderShell(`
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h3 class="fw-bold mb-1">Career Recommendations</h3>
          <p class="text-muted mb-0">${escapeHtml(
            activeCareer?.algorithm_note || 'Transparent weighted skill-matching across 9 target roles.'
          )}</p>
        </div>
      </div>

      <div class="row g-4">
        <div class="col-lg-5">
          <div class="d-flex flex-column gap-3">
            ${recommendations
              .map(
                (c, index) => `
              <button type="button" class="cs-card cs-card-interactive p-3 text-start w-100 ${
                c.career_id === activeCareer?.career_id ? 'border-primary' : ''
              }" style="${
                  c.career_id === activeCareer?.career_id ? 'background-color: var(--cs-lavender-soft); border-color: var(--cs-primary);' : ''
                }" data-select-career="${escapeHtml(c.career_id)}">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <span class="small text-muted">#${index + 1} · ${escapeHtml(c.domain)}</span>
                  <span class="fw-bold text-primary-cs tabular-nums">${c.match_percentage}% Match</span>
                </div>
                <div class="fw-bold fs-6 mb-1">${escapeHtml(c.title)}</div>
                <div class="progress mb-2" style="height: 6px;">
                  <div class="progress-bar" style="width: ${c.match_percentage}%"></div>
                </div>
                <div class="small text-muted">
                  Tech: ${c.technical_match_pct}% · Soft: ${c.soft_match_pct}% · Interest: ${c.interest_match_pct}%
                </div>
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="col-lg-7">
          ${
            activeCareer
              ? `
            <div class="cs-card p-4 p-lg-5">
              <div class="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-3">
                <div>
                  <div class="small text-primary-cs fw-semibold">${escapeHtml(activeCareer.domain)}</div>
                  <h3 class="fw-bold mb-1">${escapeHtml(activeCareer.title)}</h3>
                  <div class="small text-muted">${escapeHtml(activeCareer.salary_outlook)}</div>
                </div>
                <div class="text-end">
                  <div class="fs-2 fw-bold text-primary-cs tabular-nums">${activeCareer.match_percentage}%</div>
                  <div class="small text-muted">Weighted Match</div>
                </div>
              </div>

              <p class="text-muted mb-3">${escapeHtml(activeCareer.description)}</p>
              <div class="p-3 rounded-3 bg-lavender-cs small mb-4">
                <strong>Required Qualifications:</strong> ${escapeHtml(activeCareer.qualifications)}
              </div>

              <div class="row g-3 mb-4">
                <div class="col-md-6">
                  <div class="p-3 rounded-3 border h-100">
                    <h6 class="fw-bold cs-status-success mb-2">Matching Skills (${activeCareer.matching_skills.length})</h6>
                    ${
                      activeCareer.matching_skills.length === 0
                        ? '<p class="small text-muted mb-0">Complete skill quizzes to verify your matching skills.</p>'
                        : `<ul class="small mb-0 ps-3">${activeCareer.matching_skills
                            .map((s) => `<li>${escapeHtml(s)}</li>`)
                            .join('')}</ul>`
                    }
                  </div>
                </div>
                <div class="col-md-6">
                  <div class="p-3 rounded-3 border h-100">
                    <h6 class="fw-bold cs-status-warning mb-2">Missing / Gap Skills (${activeCareer.missing_skills.length})</h6>
                    ${
                      activeCareer.missing_skills.length === 0
                        ? '<p class="small text-muted mb-0">All required target levels are currently met!</p>'
                        : `<ul class="small mb-0 ps-3">${activeCareer.missing_skills
                            .map((s) => `<li>${escapeHtml(s)}</li>`)
                            .join('')}</ul>`
                    }
                  </div>
                </div>
              </div>

              <!-- Action Buttons -->
              <div class="d-flex flex-wrap gap-2 mb-4">
                <button type="button" class="btn btn-primary" id="explain-career-ai-btn">
                  <i class="bi bi-stars me-1"></i> Explain Fit with Gemini AI
                </button>
                <button type="button" class="btn btn-outline-primary" id="open-gap-for-career-btn">
                  Analyze Skill Gaps
                </button>
                <button type="button" class="btn btn-outline-primary" id="open-roadmap-for-career-btn">
                  Build Learning Roadmap
                </button>
              </div>

              <!-- Gemini AI Explanation Panel -->
              <div id="career-ai-box" class="p-4 rounded-3 border bg-white">
                <h6 class="fw-bold mb-2">Personalized Career Fit Explanation</h6>
                ${
                  parsedAi
                    ? `
                  <p class="small mb-3">${escapeHtml(parsedAi.why_recommended)}</p>
                  <div class="row g-3 small">
                    <div class="col-md-6">
                      <div class="fw-semibold mb-1">Key Strengths</div>
                      <ul class="ps-3 mb-0">${(parsedAi.strengths || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
                    </div>
                    <div class="col-md-6">
                      <div class="fw-semibold mb-1">Gaps to Prioritize</div>
                      <ul class="ps-3 mb-0">${(parsedAi.gaps_to_prioritize || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
                    </div>
                    <div class="col-12">
                      <div class="fw-semibold mb-1">Recommended Study Topics</div>
                      <div class="text-muted">${(parsedAi.recommended_topics || []).map((t) => escapeHtml(t)).join(' · ')}</div>
                    </div>
                  </div>
                `
                    : '<p class="small text-muted mb-0">Click "Explain Fit with Gemini AI" to generate a personalized breakdown grounded in your assessment results and academic profile.</p>'
                }
              </div>
            </div>
          `
              : ''
          }
        </div>
      </div>
    `);

    root.querySelectorAll('[data-select-career]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCareerId = btn.getAttribute('data-select-career');
        renderCareersTab();
      });
    });

    document.getElementById('open-gap-for-career-btn')?.addEventListener('click', () => {
      activeTab = 'skill-gaps';
      navigate('/skill-gaps');
      paintActiveTab();
    });

    document.getElementById('open-roadmap-for-career-btn')?.addEventListener('click', () => {
      activeTab = 'roadmap';
      navigate('/roadmap');
      paintActiveTab();
    });

    document.getElementById('explain-career-ai-btn')?.addEventListener('click', async () => {
      const btn = document.getElementById('explain-career-ai-btn');
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Generating Explanation...';

      try {
        await apiFetch(`/careers/${activeCareer.career_id}/explain`, { method: 'POST' });
        showToast('Career explanation generated with Gemini AI.', 'success');
        renderCareersTab();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.innerHTML = '<i class="bi bi-stars me-1"></i> Explain Fit with Gemini AI';
      }
    });
  }

  // ==================== TAB 5: SKILL GAP ANALYSIS ====================
  async function renderSkillGapsTab() {
    const query = selectedCareerId ? `?career_id=${encodeURIComponent(selectedCareerId)}` : '';
    const data = await apiFetch(`/skill-gaps${query}`);
    const selected = data.selected_career;
    const available = data.available_careers || [];
    const gaps = data.gaps || [];

    selectedCareerId = selected.career_id;
    const totalGap = gaps.reduce((sum, g) => sum + g.gap, 0);
    const metCount = gaps.filter((g) => g.gap === 0).length;

    destroyCharts();

    renderShell(`
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h3 class="fw-bold mb-1">Skill Gap Analysis</h3>
          <p class="text-muted mb-0">Formula: Gap = max(Required Level − Current Level, 0)</p>
        </div>
        <div class="d-flex align-items-center gap-2">
          <label class="small fw-semibold text-muted text-nowrap" for="gap-career-select">Target Role:</label>
          <select id="gap-career-select" class="form-select">
            ${available
              .map(
                (c) =>
                  `<option value="${escapeHtml(c.career_id)}" ${
                    c.career_id === selected.career_id ? 'selected' : ''
                  }>${escapeHtml(c.title)} (${c.match_percentage}%)</option>`
              )
              .join('')}
          </select>
        </div>
      </div>

      <div class="row g-3 mb-4">
        <div class="col-md-4">
          <div class="cs-card p-3">
            <div class="small text-muted">Selected Career Match</div>
            <div class="fs-3 fw-bold text-primary-cs tabular-nums">${selected.match_percentage}%</div>
          </div>
        </div>
        <div class="col-md-4">
          <div class="cs-card p-3">
            <div class="small text-muted">Skills Meeting Target</div>
            <div class="fs-3 fw-bold cs-status-success tabular-nums">${metCount} / ${gaps.length}</div>
          </div>
        </div>
        <div class="col-md-4">
          <div class="cs-card p-3">
            <div class="small text-muted">Cumulative Skill Gap Levels</div>
            <div class="fs-3 fw-bold tabular-nums">${totalGap} levels</div>
          </div>
        </div>
      </div>

      <div class="row g-4 mb-4">
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <h6 class="fw-bold mb-3">Current vs. Required Skill Radar</h6>
            <div class="cs-chart-box">
              <canvas id="gap-radar-chart"></canvas>
            </div>
          </div>
        </div>
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <h6 class="fw-bold mb-3">Skill Level &amp; Gap Comparison</h6>
            <div class="cs-chart-box">
              <canvas id="gap-bar-chart"></canvas>
            </div>
          </div>
        </div>
      </div>

      <div class="cs-card p-4">
        <div class="d-flex justify-content-between align-items-center mb-3">
          <h5 class="fw-bold mb-0">Priority Skill Gap Table</h5>
          <button type="button" class="btn btn-primary btn-sm" id="gap-to-roadmap-btn">
            Generate Roadmap for ${escapeHtml(selected.title)}
          </button>
        </div>
        <div class="table-responsive">
          <table class="table align-middle mb-0">
            <thead>
              <tr>
                <th>Skill</th>
                <th>Current</th>
                <th>Required</th>
                <th>Gap</th>
                <th>Priority</th>
                <th>Suggested Improvement</th>
              </tr>
            </thead>
            <tbody>
              ${gaps
                .map((g) => {
                  const pClass =
                    g.priority === 'High'
                      ? 'cs-status-error'
                      : g.priority === 'Medium'
                      ? 'cs-status-warning'
                      : 'cs-status-success';
                  return `
                  <tr>
                    <td>
                      <div class="fw-semibold">${escapeHtml(g.skill_name)}</div>
                      <div class="small text-muted">${escapeHtml(g.skill_type)}</div>
                    </td>
                    <td class="tabular-nums">L${g.current_level} (${escapeHtml(g.current_label)})</td>
                    <td class="tabular-nums">L${g.required_level} (${escapeHtml(g.required_label)})</td>
                    <td class="fw-bold tabular-nums">${g.gap}</td>
                    <td class="${pClass} small">${escapeHtml(g.priority)}</td>
                    <td class="small text-muted">${escapeHtml(g.suggestion)}</td>
                  </tr>
                `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `);

    document.getElementById('gap-career-select')?.addEventListener('change', (e) => {
      selectedCareerId = e.target.value;
      renderSkillGapsTab();
    });

    document.getElementById('gap-to-roadmap-btn')?.addEventListener('click', () => {
      activeTab = 'roadmap';
      navigate('/roadmap');
      paintActiveTab();
    });

    // Render Chart.js Radar & Bar charts
    const labels = gaps.map((g) => g.skill_name);
    const currentVals = gaps.map((g) => g.current_level);
    const requiredVals = gaps.map((g) => g.required_level);

    const radarCtx = document.getElementById('gap-radar-chart');
    if (radarCtx) {
      activeCharts.push(
        new Chart(radarCtx, {
          type: 'radar',
          data: {
            labels,
            datasets: [
              {
                label: 'Current Level',
                data: currentVals,
                borderColor: '#5427C9',
                backgroundColor: 'rgba(84, 39, 201, 0.2)',
                pointBackgroundColor: '#5427C9',
              },
              {
                label: 'Required Level',
                data: requiredVals,
                borderColor: '#16A085',
                backgroundColor: 'rgba(22, 160, 133, 0.12)',
                pointBackgroundColor: '#16A085',
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              r: { min: 0, max: 5, ticks: { stepSize: 1 } },
            },
          },
        })
      );
    }

    const barCtx = document.getElementById('gap-bar-chart');
    if (barCtx) {
      activeCharts.push(
        new Chart(barCtx, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'Current',
                data: currentVals,
                backgroundColor: '#5427C9',
                borderRadius: 6,
              },
              {
                label: 'Required',
                data: requiredVals,
                backgroundColor: '#D6CCF5',
                borderRadius: 6,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: { min: 0, max: 5, ticks: { stepSize: 1 } },
            },
          },
        })
      );
    }
  }

  // ==================== TAB 6: PERSONALIZED LEARNING ROADMAP ====================
  let selectedRoadmapId = null;

  async function renderRoadmapTab() {
    const [{ roadmaps }, { careers }] = await Promise.all([
      apiFetch('/roadmaps'),
      apiFetch('/careers'),
    ]);

    if (!selectedRoadmapId && roadmaps.length > 0) {
      selectedRoadmapId = roadmaps[0].id;
    }
    const activeRoadmap = roadmaps.find((r) => r.id === selectedRoadmapId) || roadmaps[0] || null;
    const tasks = activeRoadmap?.tasks || [];
    const completedCount = tasks.filter((t) => t.status === 'completed').length;
    const progressPct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

    renderShell(`
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h3 class="fw-bold mb-1">Personalized Learning Roadmap</h3>
          <p class="text-muted mb-0">Gemini AI builds phased weekly learning plans mapped to verified resources for your missing skills.</p>
        </div>

        <div class="d-flex flex-wrap align-items-center gap-2">
          <select id="roadmap-career-select" class="form-select w-auto">
            ${careers
              .map(
                (c) =>
                  `<option value="${escapeHtml(c.id)}" ${
                    c.id === selectedCareerId ? 'selected' : ''
                  }>${escapeHtml(c.title)}</option>`
              )
              .join('')}
          </select>
          <button type="button" class="btn btn-primary" id="generate-roadmap-btn">
            <i class="bi bi-stars me-1"></i> Generate AI Roadmap
          </button>
        </div>
      </div>

      ${
        roadmaps.length > 1
          ? `<div class="mb-3 d-flex align-items-center gap-2 flex-wrap">
              <span class="small fw-semibold text-muted">Saved Roadmaps:</span>
              <div class="cs-segmented">
                ${roadmaps
                  .map(
                    (rm) =>
                      `<button type="button" class="${rm.id === activeRoadmap?.id ? 'active' : ''}" data-pick-rm="${escapeHtml(rm.id)}">${escapeHtml(
                        rm.career_title
                      )}</button>`
                  )
                  .join('')}
              </div>
            </div>`
          : ''
      }

      ${
        !activeRoadmap
          ? `<div class="cs-card p-5 text-center">
              <div class="cs-icon-tile cs-icon-purple mx-auto mb-3"><i class="bi bi-signpost-split"></i></div>
              <h5 class="fw-bold mb-2">No Learning Roadmap Generated Yet</h5>
              <p class="text-muted mx-auto mb-4" style="max-width: 48ch;">
                Select your target career role above and click <strong>Generate AI Roadmap</strong> to create a step-by-step weekly study plan tailored to your missing skills.
              </p>
            </div>`
          : `
        <div class="cs-card p-4 mb-4">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
            <div>
              <div class="small text-primary-cs fw-semibold">Target Career · ${formatDate(activeRoadmap.created_at)}</div>
              <h4 class="fw-bold mb-1">${escapeHtml(activeRoadmap.career_title)}</h4>
              <p class="text-muted small mb-0">${escapeHtml(activeRoadmap.summary)}</p>
            </div>
            <div class="text-end">
              <div class="fs-4 fw-bold text-primary-cs tabular-nums">${progressPct}% Complete</div>
              <div class="small text-muted tabular-nums">${completedCount} of ${tasks.length} tasks finished</div>
            </div>
          </div>
          <div class="progress mb-3" style="height: 10px;">
            <div class="progress-bar" style="width: ${progressPct}%"></div>
          </div>
          ${
            activeRoadmap.ai_notes
              ? `<div class="p-3 rounded-3 bg-lavender-cs small text-dark"><strong>Study Strategy:</strong> ${escapeHtml(
                  activeRoadmap.ai_notes
                )}</div>`
              : ''
          }
        </div>

        <div class="d-flex flex-column gap-3">
          ${tasks
            .map((t) => {
              const resLink = safeUrl(t.resource_url);
              const isDone = t.status === 'completed';
              const isInProgress = t.status === 'in_progress';
              return `
              <div class="cs-card p-4">
                <div class="d-flex flex-wrap justify-content-between align-items-start gap-3">
                  <div style="flex: 1; min-width: 260px;">
                    <div class="small text-muted mb-1">
                      Phase ${t.phase_number}: ${escapeHtml(t.phase_title)} · Week ${t.week_number} · ${escapeHtml(t.skill_name)} · ${escapeHtml(t.estimated_duration)}
                    </div>
                    <h5 class="fw-bold mb-1 ${isDone ? 'text-decoration-line-through text-muted' : ''}">${escapeHtml(t.topic)}</h5>
                    <p class="small text-muted mb-2">${escapeHtml(t.description)}</p>
                    <div class="d-flex flex-wrap align-items-center gap-3 small">
                      <span>Priority: <strong class="${
                        t.priority === 'High' ? 'cs-status-error' : t.priority === 'Medium' ? 'cs-status-warning' : 'cs-status-success'
                      }">${escapeHtml(t.priority)}</strong></span>
                      ${
                        resLink !== '#'
                          ? `<a href="${resLink}" target="_blank" rel="noopener noreferrer" class="text-primary-cs fw-semibold text-decoration-none">
                              <i class="bi bi-box-arrow-up-right me-1"></i>${escapeHtml(t.resource_title)} ${
                              t.resource_verified ? '(Verified Resource)' : '(External — Verify Link)'
                            }
                            </a>`
                          : `<span class="text-muted">${escapeHtml(t.resource_title)}</span>`
                      }
                    </div>
                  </div>

                  <div class="d-flex align-items-center gap-2 flex-shrink-0">
                    <div class="cs-segmented">
                      <button type="button" class="${t.status === 'pending' ? 'active' : ''}" data-task-status="${escapeHtml(t.id)}" data-val="pending">Pending</button>
                      <button type="button" class="${isInProgress ? 'active' : ''}" data-task-status="${escapeHtml(t.id)}" data-val="in_progress">In Progress</button>
                      <button type="button" class="${isDone ? 'active' : ''}" data-task-status="${escapeHtml(t.id)}" data-val="completed">Completed</button>
                    </div>
                  </div>
                </div>
              </div>
            `;
            })
            .join('')}
        </div>
      `
      }
    `);

    root.querySelectorAll('[data-pick-rm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedRoadmapId = btn.getAttribute('data-pick-rm');
        renderRoadmapTab();
      });
    });

    document.getElementById('generate-roadmap-btn')?.addEventListener('click', async () => {
      const careerId = document.getElementById('roadmap-career-select').value;
      const btn = document.getElementById('generate-roadmap-btn');
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Generating Roadmap...';

      try {
        const res = await apiFetch('/roadmaps/generate', {
          method: 'POST',
          body: JSON.stringify({ career_id: careerId }),
        });
        selectedRoadmapId = res.roadmap.id;
        await loadDashboard();
        showToast('Personalized learning roadmap generated!', 'success');
        renderRoadmapTab();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.innerHTML = '<i class="bi bi-stars me-1"></i> Generate AI Roadmap';
      }
    });

    root.querySelectorAll('[data-task-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const taskId = btn.getAttribute('data-task-status');
        const status = btn.getAttribute('data-val');
        try {
          await apiFetch(`/roadmaps/tasks/${taskId}`, {
            method: 'PUT',
            body: JSON.stringify({ status }),
          });
          await loadDashboard();
          renderRoadmapTab();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  async function paintActiveTab() {
    try {
      if (activeTab === 'dashboard') {
        renderDashboardTab();
      } else if (activeTab === 'profile') {
        await renderProfileTab();
      } else if (activeTab === 'assessments') {
        await renderAssessmentsTab();
      } else if (activeTab === 'careers') {
        await renderCareersTab();
      } else if (activeTab === 'skill-gaps') {
        await renderSkillGapsTab();
      } else if (activeTab === 'roadmap') {
        await renderRoadmapTab();
      } else {
        activeTab = 'dashboard';
        renderDashboardTab();
      }
    } catch (err) {
      showToast(err.message || 'Failed to load workspace view.', 'error');
    }
  }

  await loadDashboard();
  await paintActiveTab();
}
