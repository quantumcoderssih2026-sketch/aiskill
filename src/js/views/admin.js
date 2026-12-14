import * as bootstrap from 'bootstrap';
import Chart from 'chart.js/auto';
import { apiFetch, setAuthToken } from '../api.js';
import {
  closeModal,
  escapeHtml,
  formatDate,
  openModal,
  safeUrl,
  showToast,
} from '../utils.js';

let adminCharts = [];

function destroyAdminCharts() {
  for (const ch of adminCharts) {
    try {
      ch.destroy();
    } catch {
      // ignore
    }
  }
  adminCharts = [];
}

export async function renderAdminApp(root, navigate, currentUser, initialTab = 'admin', onLogout) {
  let activeTab = initialTab === 'admin' ? 'admin-dashboard' : initialTab;
  let adminDashData = null;

  const navItems = [
    { id: 'admin-dashboard', label: 'Dashboard', icon: 'bi-speedometer2' },
    { id: 'admin-students', label: 'Manage Students', icon: 'bi-people' },
    { id: 'admin-assessments', label: 'Manage Assessments', icon: 'bi-ui-checks' },
    { id: 'admin-questions', label: 'Manage Questions', icon: 'bi-question-square' },
    { id: 'admin-skills', label: 'Manage Skills', icon: 'bi-layers' },
    { id: 'admin-careers', label: 'Manage Career Roles', icon: 'bi-briefcase' },
    { id: 'admin-resources', label: 'Learning Resources', icon: 'bi-book' },
    { id: 'admin-datasets', label: 'Kaggle CSV Import', icon: 'bi-file-earmark-spreadsheet' },
    { id: 'admin-reports', label: 'View Reports', icon: 'bi-bar-chart-line' },
    { id: 'admin-settings', label: 'Settings', icon: 'bi-gear' },
  ];

  function renderNavLinks(isMobile = false) {
    return navItems
      .map(
        (item) => `
      <a href="#/${item.id}" class="nav-link ${activeTab === item.id ? 'active' : ''}" data-admin-tab="${item.id}" ${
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
    const activeMeta = navItems.find((n) => n.id === activeTab) || navItems[0];

    root.innerHTML = `
      <div class="cs-app-shell">
        <aside class="cs-sidebar p-3">
          <div class="px-2 py-2 mb-4">
            <a href="#/admin-dashboard" class="cs-brand-mark" data-admin-tab="admin-dashboard">
              <span class="cs-brand-icon"><i class="bi bi-mortarboard-fill"></i></span>
              <span>CampusSkill AI</span>
            </a>
          </div>
          <nav class="cs-sidebar-nav flex-grow-1">
            ${renderNavLinks(false)}
          </nav>
          <div class="pt-3 border-top">
            <button type="button" class="btn btn-outline-secondary w-100 btn-sm d-flex align-items-center justify-content-center gap-2" id="admin-logout-btn">
              <i class="bi bi-box-arrow-left"></i>
              <span>Logout</span>
            </button>
          </div>
        </aside>

        <div class="offcanvas offcanvas-start" tabindex="-1" id="mobileAdminNav" aria-labelledby="mobileAdminNavLabel">
          <div class="offcanvas-header border-bottom">
            <span class="cs-brand-mark" id="mobileAdminNavLabel">
              <span class="cs-brand-icon"><i class="bi bi-mortarboard-fill"></i></span>
              <span>CampusSkill AI</span>
            </span>
            <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Close"></button>
          </div>
          <div class="offcanvas-body d-flex flex-column justify-content-between">
            <nav class="cs-sidebar-nav">${renderNavLinks(true)}</nav>
            <button type="button" class="btn btn-outline-secondary w-100 mt-4" id="mobile-admin-logout">
              <i class="bi bi-box-arrow-left me-2"></i>Logout
            </button>
          </div>
        </div>

        <div class="cs-main-area">
          <header class="cs-topbar">
            <div class="d-flex align-items-center gap-3">
              <button class="btn btn-outline-secondary btn-sm d-lg-none" type="button" data-bs-toggle="offcanvas" data-bs-target="#mobileAdminNav" aria-label="Open menu">
                <i class="bi bi-list fs-5"></i>
              </button>
              <div>
                <h6 class="mb-0 fw-bold">${escapeHtml(activeMeta.label)}</h6>
                <div class="small text-muted">Administrator Console</div>
              </div>
            </div>
            <div class="d-flex align-items-center gap-3">
              <span class="small text-muted d-none d-sm-inline">${escapeHtml(currentUser.email)}</span>
              <div class="fw-semibold small text-primary-cs">${escapeHtml(currentUser.full_name)}</div>
            </div>
          </header>

          <main class="p-3 p-lg-4 flex-grow-1">
            <div class="container-fluid px-0" style="max-width: 1320px;">
              ${contentHtml}
            </div>
          </main>
        </div>
      </div>
    `;

    root.querySelectorAll('[data-admin-tab]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        activeTab = el.getAttribute('data-admin-tab');
        navigate(`/${activeTab}`);
        paintActiveTab();
      });
    });

    const doLogout = async () => {
      destroyAdminCharts();
      try {
        await apiFetch('/auth/logout', { method: 'POST' });
      } catch {
        // ignore
      }
      setAuthToken(null);
      onLogout();
    };
    document.getElementById('admin-logout-btn')?.addEventListener('click', doLogout);
    document.getElementById('mobile-admin-logout')?.addEventListener('click', doLogout);
  }

  // ==================== 1. ADMIN DASHBOARD ====================
  async function renderAdminDashboard() {
    adminDashData = await apiFetch('/admin/dashboard');
    const st = adminDashData.stats;
    const ch = adminDashData.charts;

    destroyAdminCharts();

    renderShell(`
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h3 class="fw-bold mb-1">Admin Dashboard</h3>
          <p class="text-muted mb-0">Platform overview of student assessments, skill distributions, and career trends.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="goto-kaggle-btn">
          <i class="bi bi-upload me-1"></i> Import Kaggle CSV
        </button>
      </div>

      <div class="row g-3 mb-4">
        <div class="col-sm-6 col-xl-2">
          <div class="cs-card p-3 h-100">
            <div class="small text-muted">Total Students</div>
            <div class="fs-4 fw-bold tabular-nums">${st.total_students}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-2">
          <div class="cs-card p-3 h-100">
            <div class="small text-muted">Assessments</div>
            <div class="fs-4 fw-bold tabular-nums">${st.total_assessments}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-2">
          <div class="cs-card p-3 h-100">
            <div class="small text-muted">Completed Quizzes</div>
            <div class="fs-4 fw-bold tabular-nums">${st.completed_assessments}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-2">
          <div class="cs-card p-3 h-100">
            <div class="small text-muted">Avg Student Score</div>
            <div class="fs-4 fw-bold text-primary-cs tabular-nums">${st.average_student_score}%</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-2">
          <div class="cs-card p-3 h-100">
            <div class="small text-muted">Top Career Match</div>
            <div class="fw-bold text-truncate">${escapeHtml(st.most_recommended_career)}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-2">
          <div class="cs-card p-3 h-100">
            <div class="small text-muted">Active Users</div>
            <div class="fs-4 fw-bold cs-status-success tabular-nums">${st.total_active_users}</div>
          </div>
        </div>
      </div>

      <div class="row g-4 mb-4">
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <h6 class="fw-bold mb-3">Student Registration Trends</h6>
            <div class="cs-chart-box"><canvas id="adm-reg-chart"></canvas></div>
          </div>
        </div>
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <h6 class="fw-bold mb-3">Popular Career Recommendations</h6>
            <div class="cs-chart-box"><canvas id="adm-career-chart"></canvas></div>
          </div>
        </div>
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <h6 class="fw-bold mb-3">Average Assessment Score by Skill</h6>
            <div class="cs-chart-box"><canvas id="adm-perf-chart"></canvas></div>
          </div>
        </div>
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <h6 class="fw-bold mb-3">Assessed Skill Level Distribution</h6>
            <div class="cs-chart-box"><canvas id="adm-dist-chart"></canvas></div>
          </div>
        </div>
      </div>

      <div class="cs-card p-4">
        <h6 class="fw-bold mb-3">Recent Administrator Activity</h6>
        ${
          adminDashData.recent_logs.length === 0
            ? '<p class="small text-muted mb-0">No administrative changes logged yet.</p>'
            : `<div class="table-responsive">
                <table class="table align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Target</th>
                      <th>Details</th>
                      <th>Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${adminDashData.recent_logs
                      .map(
                        (l) => `
                      <tr>
                        <td class="fw-semibold small">${escapeHtml(l.action)}</td>
                        <td class="small text-muted">${escapeHtml(l.target_type)}</td>
                        <td class="small">${escapeHtml(l.details)}</td>
                        <td class="small text-muted">${formatDate(l.created_at)}</td>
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

    document.getElementById('goto-kaggle-btn')?.addEventListener('click', () => {
      activeTab = 'admin-datasets';
      navigate('/admin-datasets');
      paintActiveTab();
    });

    const regCtx = document.getElementById('adm-reg-chart');
    if (regCtx) {
      const labels = ch.registration_trends.length
        ? ch.registration_trends.map((r) => r.month)
        : ['Current'];
      const vals = ch.registration_trends.length
        ? ch.registration_trends.map((r) => r.count)
        : [0];
      adminCharts.push(
        new Chart(regCtx, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'Registered Students',
                data: vals,
                borderColor: '#5427C9',
                backgroundColor: 'rgba(84, 39, 201, 0.14)',
                fill: true,
                tension: 0.35,
              },
            ],
          },
          options: { responsive: true, maintainAspectRatio: false },
        })
      );
    }

    const carCtx = document.getElementById('adm-career-chart');
    if (carCtx) {
      const labels = ch.popular_careers.length
        ? ch.popular_careers.map((c) => c.career)
        : ['No Student Data Yet'];
      const vals = ch.popular_careers.length ? ch.popular_careers.map((c) => c.count) : [1];
      adminCharts.push(
        new Chart(carCtx, {
          type: 'doughnut',
          data: {
            labels,
            datasets: [
              {
                data: vals,
                backgroundColor: ['#5427C9', '#7650E8', '#16A085', '#F4A62A', '#E74C3C', '#8E73EC'],
              },
            ],
          },
          options: { responsive: true, maintainAspectRatio: false },
        })
      );
    }

    const perfCtx = document.getElementById('adm-perf-chart');
    if (perfCtx) {
      const labels = ch.assessment_performance.length
        ? ch.assessment_performance.map((p) => p.skill)
        : ['No Completed Quizzes'];
      const vals = ch.assessment_performance.length
        ? ch.assessment_performance.map((p) => p.average_score)
        : [0];
      adminCharts.push(
        new Chart(perfCtx, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'Average Score (%)',
                data: vals,
                backgroundColor: '#7650E8',
                borderRadius: 6,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: { y: { min: 0, max: 100 } },
          },
        })
      );
    }

    const distCtx = document.getElementById('adm-dist-chart');
    if (distCtx) {
      adminCharts.push(
        new Chart(distCtx, {
          type: 'bar',
          data: {
            labels: ch.skill_distribution.map((d) => d.label),
            datasets: [
              {
                label: 'Assessed Skill Records',
                data: ch.skill_distribution.map((d) => d.count),
                backgroundColor: '#16A085',
                borderRadius: 6,
              },
            ],
          },
          options: { responsive: true, maintainAspectRatio: false },
        })
      );
    }
  }

  // ==================== 2. MANAGE STUDENTS ====================
  let studentSearch = '';
  let studentCourse = 'all';

  async function renderManageStudents() {
    const data = await apiFetch(
      `/admin/students?search=${encodeURIComponent(studentSearch)}&course=${encodeURIComponent(studentCourse)}`
    );
    const students = data.students || [];
    const courses = data.courses || [];

    renderShell(`
      <div class="cs-card p-4 mb-4">
        <div class="row g-3 align-items-end">
          <div class="col-md-6">
            <label class="form-label small fw-medium">Search Students</label>
            <input type="text" id="adm-stu-search" class="form-control" value="${escapeHtml(studentSearch)}" placeholder="Search by name, email, or college..." />
          </div>
          <div class="col-md-4">
            <label class="form-label small fw-medium">Filter by Course</label>
            <select id="adm-stu-course" class="form-select">
              <option value="all">All Courses</option>
              ${courses
                .map(
                  (c) =>
                    `<option value="${escapeHtml(c)}" ${
                      studentCourse.toLowerCase() === c.toLowerCase() ? 'selected' : ''
                    }>${escapeHtml(c)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="col-md-2">
            <button type="button" class="btn btn-primary w-100" id="adm-stu-apply">Apply</button>
          </div>
        </div>
      </div>

      <div class="cs-card p-4">
        <h5 class="fw-bold mb-3">Registered Students (${students.length})</h5>
        ${
          students.length === 0
            ? '<p class="text-muted small mb-0">No matching students found.</p>'
            : `<div class="table-responsive">
                <table class="table align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>College &amp; Course</th>
                      <th>CGPA</th>
                      <th>Quizzes</th>
                      <th>Top Match</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${students
                      .map(
                        (s) => `
                      <tr>
                        <td>
                          <div class="d-flex align-items-center gap-2">
                            <img
                              src="${safeUrl(s.profile?.profile_photo || '/src/assets/images/student_avatar_default_1797263926437.jpg')}"
                              alt="Student avatar"
                              class="cs-avatar-img flex-shrink-0"
                              style="width: 34px; height: 34px;"
                              referrerpolicy="no-referrer"
                            />
                            <div>
                              <div class="fw-semibold">${escapeHtml(s.full_name)}</div>
                              <div class="small text-muted">${escapeHtml(s.email)}${s.profile?.phone ? ` · ${escapeHtml(s.profile.phone)}` : ''}</div>
                            </div>
                          </div>
                        </td>
                        <td class="small">
                          <div>${escapeHtml(s.profile?.college || '—')}</div>
                          <div class="text-muted">${escapeHtml(s.profile?.course || '—')} · Yr ${s.profile?.year_of_study || '—'}</div>
                        </td>
                        <td class="tabular-nums">${s.academic?.cgpa ?? '—'}</td>
                        <td class="tabular-nums">${s.attempts.length}</td>
                        <td class="small">${
                          s.top_careers[0]
                            ? `${escapeHtml(s.top_careers[0].title)} (${s.top_careers[0].match_percentage}%)`
                            : '—'
                        }</td>
                        <td>
                          <div class="d-flex gap-2">
                            <button type="button" class="btn btn-outline-primary btn-sm" data-view-stu="${escapeHtml(s.id)}">Inspect</button>
                            <button type="button" class="btn btn-outline-secondary btn-sm" data-reset-stu="${escapeHtml(s.id)}">Reset Code</button>
                          </div>
                        </td>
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

    document.getElementById('adm-stu-apply')?.addEventListener('click', () => {
      studentSearch = document.getElementById('adm-stu-search').value.trim();
      studentCourse = document.getElementById('adm-stu-course').value;
      renderManageStudents();
    });

    root.querySelectorAll('[data-view-stu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stu = students.find((x) => x.id === btn.getAttribute('data-view-stu'));
        if (!stu) return;
        const avatar = safeUrl(
          stu.profile?.profile_photo || '/src/assets/images/student_avatar_default_1797263926437.jpg'
        );
        openModal(
          `Student Record — ${stu.full_name}`,
          `
            <div class="d-flex align-items-center gap-3 mb-3 pb-3 border-bottom">
              <img src="${avatar}" alt="Student avatar" class="cs-avatar-img" style="width: 56px; height: 56px;" referrerpolicy="no-referrer" />
              <div class="small">
                <div class="fw-bold fs-6">${escapeHtml(stu.full_name)}</div>
                <div class="text-muted">${escapeHtml(stu.email)}${stu.profile?.phone ? ` · ${escapeHtml(stu.profile.phone)}` : ''}</div>
                <div class="text-muted">${escapeHtml(stu.profile?.college || '—')} · ${escapeHtml(stu.profile?.course || '—')} (Year ${stu.profile?.year_of_study || '—'})</div>
              </div>
            </div>
            <div class="mb-3 small">
              <div><strong>CGPA / Percentage:</strong> ${stu.academic?.cgpa ?? '—'} CGPA / ${stu.academic?.percentage ?? '—'}% · <strong>Profile Completion:</strong> ${stu.profile?.profile_completion ?? 0}%</div>
              <div><strong>Preferred Industry:</strong> ${escapeHtml(stu.profile?.preferred_industry || '—')}</div>
              <div><strong>Career Interests:</strong> ${escapeHtml((stu.profile?.career_interests || []).join(', ') || 'None')}</div>
              <div><strong>Preferred Domains:</strong> ${escapeHtml((stu.profile?.preferred_domains || []).join(', ') || 'None')}</div>
              <div><strong>Short-Term Goal:</strong> ${escapeHtml(stu.profile?.short_term_goal || '—')}</div>
              <div><strong>Long-Term Goal:</strong> ${escapeHtml(stu.profile?.long_term_goal || '—')}</div>
              <div><strong>Certifications:</strong> ${escapeHtml((stu.academic?.certifications || []).join(', ') || 'None')}</div>
              <div><strong>Projects:</strong> ${escapeHtml((stu.academic?.projects || []).join(', ') || 'None')}</div>
              <div><strong>Internship Experience:</strong> ${escapeHtml(stu.academic?.internship_experience || '—')}</div>
            </div>
            <h6 class="fw-bold">Assessment History (${stu.attempts.length})</h6>
            ${
              stu.attempts.length === 0
                ? '<p class="small text-muted">No completed assessments.</p>'
                : `<ul class="small ps-3">${stu.attempts
                    .map(
                      (a) =>
                        `<li>${escapeHtml(a.skill_name)}: ${a.score_percentage}% (${escapeHtml(a.skill_level_label)}) · ${formatDate(a.completed_at)}</li>`
                    )
                    .join('')}</ul>`
            }
            <h6 class="fw-bold mt-3">Top Recommended Careers</h6>
            <ul class="small ps-3 mb-0">${stu.top_careers
              .map((c) => `<li>${escapeHtml(c.title)} — ${c.match_percentage}% match</li>`)
              .join('')}</ul>
          `
        );
      });
    });

    root.querySelectorAll('[data-reset-stu]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-reset-stu');
        try {
          const res = await apiFetch(`/admin/students/${id}/reset-code`, { method: 'POST' });
          openModal(
            'One-Time Password Reset Code',
            `
              <p class="small text-muted">Share this temporary code securely with the student. It expires in ${res.expires_in_minutes} minutes.</p>
              <div class="p-3 rounded-3 bg-lavender-cs text-center font-mono-num fs-3 fw-bold text-primary-cs">${escapeHtml(res.reset_code)}</div>
            `
          );
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  // ==================== 3. MANAGE ASSESSMENTS & SKILLS ====================
  async function renderManageAssessments() {
    const { assessments } = await apiFetch('/assessments');

    renderShell(`
      <div class="cs-card p-4">
        <div class="d-flex justify-content-between align-items-center mb-3">
          <h5 class="fw-bold mb-0">Assessment Categories (${assessments.length})</h5>
        </div>
        <div class="table-responsive">
          <table class="table align-middle mb-0">
            <thead>
              <tr>
                <th>Category Title</th>
                <th>Type</th>
                <th>Questions</th>
                <th>Duration</th>
                <th>Difficulty</th>
                <th>Pass %</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${assessments
                .map(
                  (a) => `
                <tr>
                  <td class="fw-semibold">${escapeHtml(a.title)}</td>
                  <td class="small text-muted">${escapeHtml(a.skill_type)}</td>
                  <td class="tabular-nums">${a.question_count}</td>
                  <td class="tabular-nums">${a.duration_minutes}m</td>
                  <td class="small">${escapeHtml(a.difficulty)}</td>
                  <td class="tabular-nums">${a.passing_threshold}%</td>
                  <td>
                    <button type="button" class="btn btn-outline-primary btn-sm" data-edit-cat="${escapeHtml(a.id)}">Configure</button>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `);

    root.querySelectorAll('[data-edit-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = assessments.find((x) => x.id === btn.getAttribute('data-edit-cat'));
        if (!cat) return;
        openModal(
          `Configure ${cat.skill_name} Assessment`,
          `
            <form id="edit-cat-form">
              <div class="mb-3">
                <label class="form-label small fw-medium">Title</label>
                <input type="text" id="cat-title" class="form-control" value="${escapeHtml(cat.title)}" required />
              </div>
              <div class="mb-3">
                <label class="form-label small fw-medium">Instructions</label>
                <textarea id="cat-inst" class="form-control" rows="3">${escapeHtml(cat.instructions)}</textarea>
              </div>
              <div class="row g-3">
                <div class="col-md-4">
                  <label class="form-label small fw-medium">Duration (min)</label>
                  <input type="number" id="cat-dur" class="form-control" value="${cat.duration_minutes}" min="2" max="60" />
                </div>
                <div class="col-md-4">
                  <label class="form-label small fw-medium">Difficulty</label>
                  <select id="cat-diff" class="form-select">
                    <option ${cat.difficulty === 'Easy' ? 'selected' : ''}>Easy</option>
                    <option ${cat.difficulty === 'Medium' ? 'selected' : ''}>Medium</option>
                    <option ${cat.difficulty === 'Hard' ? 'selected' : ''}>Hard</option>
                  </select>
                </div>
                <div class="col-md-4">
                  <label class="form-label small fw-medium">Passing (%)</label>
                  <input type="number" id="cat-pass" class="form-control" value="${cat.passing_threshold}" min="10" max="100" />
                </div>
              </div>
              <button type="submit" class="btn btn-primary w-100 mt-4">Save Configuration</button>
            </form>
          `
        );

        document.getElementById('edit-cat-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await apiFetch(`/admin/categories/${cat.id}`, {
              method: 'PUT',
              body: JSON.stringify({
                title: document.getElementById('cat-title').value.trim(),
                instructions: document.getElementById('cat-inst').value.trim(),
                duration_minutes: Number(document.getElementById('cat-dur').value),
                difficulty: document.getElementById('cat-diff').value,
                passing_threshold: Number(document.getElementById('cat-pass').value),
              }),
            });
            closeModal();
            showToast('Assessment configuration updated.', 'success');
            renderManageAssessments();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    });
  }

  // ==================== 4. MANAGE QUESTIONS ====================
  let qSkillFilter = '';

  async function renderManageQuestions() {
    const [{ questions }, { skills }] = await Promise.all([
      apiFetch(`/admin/questions?skill_id=${encodeURIComponent(qSkillFilter)}`),
      apiFetch('/skills'),
    ]);

    renderShell(`
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div class="d-flex align-items-center gap-2">
          <select id="q-skill-filter" class="form-select">
            <option value="">All Skills (${questions.length} Qs)</option>
            ${skills
              .map(
                (s) =>
                  `<option value="${escapeHtml(s.id)}" ${qSkillFilter === s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`
              )
              .join('')}
          </select>
        </div>
        <button type="button" class="btn btn-primary" id="add-question-btn">
          <i class="bi bi-plus-lg me-1"></i> Add Question
        </button>
      </div>

      <div class="cs-card p-4">
        <div class="table-responsive">
          <table class="table align-middle mb-0">
            <thead>
              <tr>
                <th>Skill</th>
                <th>Question</th>
                <th>Difficulty</th>
                <th>Correct Option</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${questions
                .map((q) => {
                  const corr = (q.options || []).find((o) => o.is_correct);
                  return `
                  <tr>
                    <td class="small fw-semibold">${escapeHtml(q.skill_name)}</td>
                    <td class="small">${escapeHtml(q.question_text)}</td>
                    <td class="small">${escapeHtml(q.difficulty)}</td>
                    <td class="small">${corr ? `${corr.option_key}: ${escapeHtml(corr.option_text)}` : '—'}</td>
                    <td>
                      <div class="d-flex gap-2">
                        <button type="button" class="btn btn-outline-primary btn-sm" data-edit-q="${escapeHtml(q.id)}">Edit</button>
                        <button type="button" class="btn btn-outline-danger btn-sm" data-del-q="${escapeHtml(q.id)}">Delete</button>
                      </div>
                    </td>
                  </tr>
                `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `);

    document.getElementById('q-skill-filter')?.addEventListener('change', (e) => {
      qSkillFilter = e.target.value;
      renderManageQuestions();
    });

    document.getElementById('add-question-btn')?.addEventListener('click', () => {
      openQuestionModal(null, skills);
    });

    root.querySelectorAll('[data-edit-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = questions.find((x) => x.id === btn.getAttribute('data-edit-q'));
        if (q) openQuestionModal(q, skills);
      });
    });

    root.querySelectorAll('[data-del-q]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-del-q');
        try {
          await apiFetch(`/admin/questions/${id}`, { method: 'DELETE' });
          showToast('Question deleted.', 'success');
          renderManageQuestions();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function openQuestionModal(existing, skills) {
    const optMap = {};
    let corrKey = 'A';
    if (existing?.options) {
      for (const o of existing.options) {
        optMap[o.option_key] = o.option_text;
        if (o.is_correct) corrKey = o.option_key;
      }
    }

    openModal(
      existing ? 'Edit Question' : 'Add Assessment Question',
      `
        <form id="q-modal-form">
          <div class="row g-3 mb-3">
            <div class="col-md-8">
              <label class="form-label small fw-medium">Skill Category</label>
              <select id="qm-skill" class="form-select" ${existing ? 'disabled' : ''}>
                ${skills
                  .map(
                    (s) =>
                      `<option value="${escapeHtml(s.id)}" ${
                        existing?.skill_id === s.id ? 'selected' : ''
                      }>${escapeHtml(s.name)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="form-label small fw-medium">Difficulty</label>
              <select id="qm-diff" class="form-select">
                <option ${existing?.difficulty === 'Easy' ? 'selected' : ''}>Easy</option>
                <option ${existing?.difficulty === 'Medium' ? 'selected' : ''}>Medium</option>
                <option ${existing?.difficulty === 'Hard' ? 'selected' : ''}>Hard</option>
              </select>
            </div>
          </div>
          <div class="mb-3">
            <label class="form-label small fw-medium">Question Text</label>
            <textarea id="qm-text" class="form-control" rows="2" required>${escapeHtml(existing?.question_text || '')}</textarea>
          </div>
          <div class="row g-2 mb-3">
            <div class="col-md-6"><label class="small">Option A</label><input id="qm-a" class="form-control" value="${escapeHtml(optMap.A || '')}" required /></div>
            <div class="col-md-6"><label class="small">Option B</label><input id="qm-b" class="form-control" value="${escapeHtml(optMap.B || '')}" required /></div>
            <div class="col-md-6"><label class="small">Option C</label><input id="qm-c" class="form-control" value="${escapeHtml(optMap.C || '')}" required /></div>
            <div class="col-md-6"><label class="small">Option D</label><input id="qm-d" class="form-control" value="${escapeHtml(optMap.D || '')}" required /></div>
          </div>
          <div class="row g-3 mb-3">
            <div class="col-md-4">
              <label class="form-label small fw-medium">Correct Option</label>
              <select id="qm-corr" class="form-select">
                ${['A', 'B', 'C', 'D']
                  .map((k) => `<option value="${k}" ${corrKey === k ? 'selected' : ''}>Option ${k}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="col-md-8">
              <label class="form-label small fw-medium">Explanation</label>
              <input id="qm-exp" class="form-control" value="${escapeHtml(existing?.explanation || '')}" placeholder="Why is this option correct?" />
            </div>
          </div>
          <button type="submit" class="btn btn-primary w-100">${existing ? 'Save Changes' : 'Create Question'}</button>
        </form>
      `
    );

    document.getElementById('q-modal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        skill_id: document.getElementById('qm-skill').value,
        difficulty: document.getElementById('qm-diff').value,
        question_text: document.getElementById('qm-text').value.trim(),
        options: {
          A: document.getElementById('qm-a').value.trim(),
          B: document.getElementById('qm-b').value.trim(),
          C: document.getElementById('qm-c').value.trim(),
          D: document.getElementById('qm-d').value.trim(),
        },
        correct_option: document.getElementById('qm-corr').value,
        explanation: document.getElementById('qm-exp').value.trim(),
      };
      try {
        if (existing) {
          await apiFetch(`/admin/questions/${existing.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
          showToast('Question updated.', 'success');
        } else {
          await apiFetch('/admin/questions', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          showToast('Question added.', 'success');
        }
        closeModal();
        renderManageQuestions();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // ==================== 5. MANAGE SKILLS ====================
  async function renderManageSkills() {
    const { skills } = await apiFetch('/skills');
    renderShell(`
      <div class="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h4 class="fw-bold mb-0">Skills Catalog (${skills.length})</h4>
          <div class="small text-muted">Technical and soft skills used across quizzes and career requirements.</div>
        </div>
        <button type="button" class="btn btn-primary" id="add-skill-btn">
          <i class="bi bi-plus-lg me-1"></i> Add Skill
        </button>
      </div>

      <div class="cs-card p-4">
        <div class="table-responsive">
          <table class="table align-middle mb-0">
            <thead>
              <tr>
                <th>Code</th>
                <th>Skill Name</th>
                <th>Type</th>
                <th>Category</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              ${skills
                .map(
                  (s) => `
                <tr>
                  <td class="font-mono-num small">${escapeHtml(s.code)}</td>
                  <td class="fw-semibold">${escapeHtml(s.name)}</td>
                  <td class="small">${escapeHtml(s.skill_type)}</td>
                  <td class="small text-muted">${escapeHtml(s.category)}</td>
                  <td class="small text-muted">${escapeHtml(s.description)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `);

    document.getElementById('add-skill-btn')?.addEventListener('click', () => {
      openModal(
        'Add New Skill & Assessment Category',
        `
          <form id="add-skill-form">
            <div class="mb-3">
              <label class="form-label small fw-medium">Skill Name</label>
              <input id="ns-name" class="form-control" required placeholder="e.g., Docker" />
            </div>
            <div class="row g-3 mb-3">
              <div class="col-md-6">
                <label class="form-label small fw-medium">Type</label>
                <select id="ns-type" class="form-select">
                  <option value="Technical">Technical</option>
                  <option value="Soft">Soft</option>
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-medium">Category</label>
                <input id="ns-cat" class="form-control" required placeholder="DevOps" />
              </div>
            </div>
            <div class="mb-3">
              <label class="form-label small fw-medium">Description</label>
              <textarea id="ns-desc" class="form-control" rows="2"></textarea>
            </div>
            <button type="submit" class="btn btn-primary w-100">Create Skill</button>
          </form>
        `
      );

      document.getElementById('add-skill-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await apiFetch('/admin/skills', {
            method: 'POST',
            body: JSON.stringify({
              name: document.getElementById('ns-name').value.trim(),
              skill_type: document.getElementById('ns-type').value,
              category: document.getElementById('ns-cat').value.trim(),
              description: document.getElementById('ns-desc').value.trim(),
            }),
          });
          closeModal();
          showToast('Skill and assessment category created.', 'success');
          renderManageSkills();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  // ==================== 6. MANAGE CAREER ROLES ====================
  async function renderManageCareers() {
    const [{ careers }, { skills }] = await Promise.all([apiFetch('/careers'), apiFetch('/skills')]);

    renderShell(`
      <div class="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h4 class="fw-bold mb-0">Career Roles &amp; Skill Requirements (${careers.length})</h4>
          <div class="small text-muted">Configure target proficiency levels (1–5) and career metadata.</div>
        </div>
        <button type="button" class="btn btn-primary" id="add-career-btn">
          <i class="bi bi-plus-lg me-1"></i> Add Career Role
        </button>
      </div>

      <div class="row g-3">
        ${careers
          .map(
            (c) => `
          <div class="col-lg-6">
            <div class="cs-card p-4 h-100 d-flex flex-column justify-content-between">
              <div>
                <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                  <div>
                    <div class="small text-primary-cs fw-semibold">${escapeHtml(c.domain)}</div>
                    <h5 class="fw-bold mb-1">${escapeHtml(c.title)}</h5>
                  </div>
                  <button type="button" class="btn btn-outline-primary btn-sm" data-edit-career="${escapeHtml(c.id)}">Edit</button>
                </div>
                <p class="small text-muted mb-3">${escapeHtml(c.description)}</p>
              </div>
              <div class="pt-3 border-top small">
                <strong>Required Skills:</strong>
                <div class="text-muted mt-1">
                  ${(c.required_skills || [])
                    .map((r) => `${escapeHtml(r.skill_name)} (L${r.required_level})`)
                    .join(' · ')}
                </div>
              </div>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    `);

    document.getElementById('add-career-btn')?.addEventListener('click', () => openCareerModal(null, skills));
    root.querySelectorAll('[data-edit-career]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = careers.find((x) => x.id === btn.getAttribute('data-edit-career'));
        if (c) openCareerModal(c, skills);
      });
    });
  }

  function openCareerModal(existing, skills) {
    const reqMap = new Map((existing?.required_skills || []).map((r) => [r.skill_id, r.required_level]));

    openModal(
      existing ? `Edit ${existing.title}` : 'Add Career Role',
      `
        <form id="career-modal-form">
          <div class="row g-3 mb-3">
            <div class="col-md-6">
              <label class="form-label small fw-medium">Role Title</label>
              <input id="cm-title" class="form-control" value="${escapeHtml(existing?.title || '')}" required />
            </div>
            <div class="col-md-6">
              <label class="form-label small fw-medium">Domain</label>
              <input id="cm-domain" class="form-control" value="${escapeHtml(existing?.domain || '')}" required />
            </div>
          </div>
          <div class="mb-3">
            <label class="form-label small fw-medium">Description</label>
            <textarea id="cm-desc" class="form-control" rows="2" required>${escapeHtml(existing?.description || '')}</textarea>
          </div>
          <div class="row g-3 mb-3">
            <div class="col-md-6">
              <label class="form-label small fw-medium">Qualifications</label>
              <input id="cm-qual" class="form-control" value="${escapeHtml(existing?.qualifications || '')}" />
            </div>
            <div class="col-md-6">
              <label class="form-label small fw-medium">Salary Outlook</label>
              <input id="cm-sal" class="form-control" value="${escapeHtml(existing?.salary_outlook || '')}" />
            </div>
          </div>
          <label class="form-label small fw-medium">Required Skill Target Levels (0 = Not Required, 1–5 = Target Level)</label>
          <div class="row g-2 mb-3" style="max-height: 220px; overflow-y: auto;">
            ${skills
              .map(
                (s) => `
              <div class="col-md-6">
                <div class="d-flex justify-content-between align-items-center border rounded-2 px-2 py-1">
                  <span class="small">${escapeHtml(s.name)}</span>
                  <select class="form-select form-select-sm w-auto cm-skill-lvl" data-sid="${escapeHtml(s.id)}">
                    ${[0, 1, 2, 3, 4, 5]
                      .map((l) => `<option value="${l}" ${(reqMap.get(s.id) || 0) === l ? 'selected' : ''}>${l}</option>`)
                      .join('')}
                  </select>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
          <button type="submit" class="btn btn-primary w-100">${existing ? 'Save Role' : 'Create Role'}</button>
        </form>
      `
    );

    document.getElementById('career-modal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const requirements = [];
      document.querySelectorAll('.cm-skill-lvl').forEach((sel) => {
        const lvl = Number(sel.value);
        if (lvl > 0) {
          requirements.push({
            skill_id: sel.getAttribute('data-sid'),
            required_level: lvl,
            weight: 1.0,
            is_mandatory: lvl >= 4,
          });
        }
      });

      const payload = {
        title: document.getElementById('cm-title').value.trim(),
        domain: document.getElementById('cm-domain').value.trim(),
        description: document.getElementById('cm-desc').value.trim(),
        qualifications: document.getElementById('cm-qual').value.trim(),
        salary_outlook: document.getElementById('cm-sal').value.trim(),
        requirements,
      };

      try {
        if (existing) {
          await apiFetch(`/admin/careers/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
          showToast('Career role updated.', 'success');
        } else {
          await apiFetch('/admin/careers', { method: 'POST', body: JSON.stringify(payload) });
          showToast('Career role created.', 'success');
        }
        closeModal();
        renderManageCareers();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // ==================== 7. MANAGE LEARNING RESOURCES ====================
  async function renderManageResources() {
    const [{ resources }, { skills }] = await Promise.all([
      apiFetch('/admin/resources'),
      apiFetch('/skills'),
    ]);

    renderShell(`
      <div class="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h4 class="fw-bold mb-0">Verified Learning Resources (${resources.length})</h4>
          <div class="small text-muted">Curated URLs mapped to skills for AI roadmap recommendations.</div>
        </div>
        <button type="button" class="btn btn-primary" id="add-res-btn">
          <i class="bi bi-plus-lg me-1"></i> Add Resource
        </button>
      </div>

      <div class="cs-card p-4">
        <div class="table-responsive">
          <table class="table align-middle mb-0">
            <thead>
              <tr>
                <th>Title</th>
                <th>Skill</th>
                <th>Level</th>
                <th>Type</th>
                <th>URL</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${resources
                .map(
                  (r) => `
                <tr>
                  <td class="fw-semibold small">${escapeHtml(r.title)}</td>
                  <td class="small">${escapeHtml(r.skill_name)}</td>
                  <td class="small text-muted">${escapeHtml(r.level)}</td>
                  <td class="small text-muted">${escapeHtml(r.resource_type)}</td>
                  <td class="small"><a href="${safeUrl(r.url)}" target="_blank" rel="noopener noreferrer" class="text-primary-cs">${escapeHtml(r.url)}</a></td>
                  <td>
                    <div class="d-flex gap-2">
                      <button type="button" class="btn btn-outline-danger btn-sm" data-del-res="${escapeHtml(r.id)}">Delete</button>
                    </div>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `);

    document.getElementById('add-res-btn')?.addEventListener('click', () => {
      openModal(
        'Add Verified Learning Resource',
        `
          <form id="add-res-form">
            <div class="mb-3">
              <label class="form-label small fw-medium">Resource Title</label>
              <input id="res-title" class="form-control" required placeholder="e.g., FastAPI Official Tutorial" />
            </div>
            <div class="mb-3">
              <label class="form-label small fw-medium">Resource URL (https://...)</label>
              <input id="res-url" type="url" class="form-control" required placeholder="https://fastapi.tiangolo.com/tutorial/" />
            </div>
            <div class="row g-3 mb-3">
              <div class="col-md-4">
                <label class="form-label small fw-medium">Mapped Skill</label>
                <select id="res-skill" class="form-select">
                  ${skills.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-medium">Level</label>
                <select id="res-level" class="form-select">
                  <option>Beginner</option>
                  <option>Intermediate</option>
                  <option>Advanced</option>
                </select>
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-medium">Format</label>
                <input id="res-type" class="form-control" value="Course" required />
              </div>
            </div>
            <button type="submit" class="btn btn-primary w-100">Save Resource</button>
          </form>
        `
      );

      document.getElementById('add-res-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await apiFetch('/admin/resources', {
            method: 'POST',
            body: JSON.stringify({
              title: document.getElementById('res-title').value.trim(),
              url: document.getElementById('res-url').value.trim(),
              skill_id: document.getElementById('res-skill').value,
              level: document.getElementById('res-level').value,
              resource_type: document.getElementById('res-type').value.trim(),
            }),
          });
          closeModal();
          showToast('Learning resource saved.', 'success');
          renderManageResources();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    root.querySelectorAll('[data-del-res]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiFetch(`/admin/resources/${btn.getAttribute('data-del-res')}`, { method: 'DELETE' });
          showToast('Resource removed.', 'success');
          renderManageResources();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  // ==================== 8. KAGGLE CSV DATASET IMPORT ====================
  let csvPreviewState = null; // { filename, csv_content, preview }

  async function renderKaggleCsvImport() {
    const { imports } = await apiFetch('/admin/datasets/imports');

    const targetFields = [
      { key: 'student_identifier', label: 'Student ID (Required)', required: true },
      { key: 'course_or_major', label: 'Course / Major', required: false },
      { key: 'cgpa', label: 'CGPA / GPA (Required)', required: true },
      { key: 'programming_skill', label: 'Programming Skill Score', required: false },
      { key: 'communication_skill', label: 'Communication Skill Score', required: false },
      { key: 'teamwork', label: 'Teamwork Score', required: false },
      { key: 'internships', label: 'Internships Count', required: false },
      { key: 'career_field', label: 'Career Field / Target Role', required: false },
      { key: 'employment_class', label: 'Employment / Placement Status', required: false },
    ];

    const guessMapping = (columns, targetKey) => {
      const lowerCols = columns.map((c) => ({ raw: c, norm: c.toLowerCase() }));
      const patterns = {
        student_identifier: ['student_id', 'student_no', 'id'],
        course_or_major: ['major', 'course', 'degree'],
        cgpa: ['cgpa', 'gpa'],
        programming_skill: ['programming_skill', 'coding'],
        communication_skill: ['communication_skill', 'communication_skills'],
        teamwork: ['teamwork'],
        internships: ['internships', 'internship_count'],
        career_field: ['career_field', 'career_interest', 'career'],
        employment_class: ['employment_class', 'placement_status'],
      };
      const hints = patterns[targetKey] || [targetKey];
      for (const h of hints) {
        const hit = lowerCols.find((c) => c.norm === h || c.norm.includes(h));
        if (hit) return hit.raw;
      }
      return '';
    };

    renderShell(`
      <div class="cs-card p-4 mb-4">
        <h4 class="fw-bold mb-1">External Kaggle Dataset CSV Import</h4>
        <p class="text-muted small mb-4">
          Upload student career prediction or graduate employment CSV datasets. Records are validated, audited for missing values and duplicates, and stored separately in research tables without exposing student PII.
        </p>

        <div class="row g-3 align-items-end">
          <div class="col-md-5">
            <label class="form-label small fw-medium">Select CSV File</label>
            <input type="file" id="kaggle-csv-file" class="form-control" accept=".csv,text/csv" />
          </div>
          <div class="col-md-4">
            <label class="form-label small fw-medium">Dataset Category</label>
            <select id="kaggle-dataset-type" class="form-select">
              <option value="student_career_success">Student Career &amp; Placement</option>
              <option value="graduate_employment">Graduate Employment Competitiveness</option>
              <option value="technical_skill_market">Career &amp; Job Market Skills</option>
            </select>
          </div>
          <div class="col-md-3">
            <button type="button" id="preview-csv-btn" class="btn btn-primary w-100">
              Preview &amp; Audit CSV
            </button>
          </div>
        </div>
      </div>

      ${
        csvPreviewState
          ? `
        <div class="cs-card p-4 mb-4">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
            <div>
              <h5 class="fw-bold mb-0">Preview: ${escapeHtml(csvPreviewState.filename)}</h5>
              <div class="small text-muted">
                ${csvPreviewState.preview.total_rows} rows · ${csvPreviewState.preview.columns.length} columns ·
                Missing cells: <strong>${csvPreviewState.preview.missing_value_count}</strong> ·
                Duplicate rows: <strong>${csvPreviewState.preview.duplicate_count}</strong>
              </div>
            </div>
            <button type="button" id="cancel-csv-preview" class="btn btn-outline-secondary btn-sm">Clear Preview</button>
          </div>

          <h6 class="fw-bold mt-3 mb-2">Map CSV Columns to Database Fields</h6>
          <div class="row g-2 mb-4">
            ${targetFields
              .map((tf) => {
                const autoSelected = guessMapping(csvPreviewState.preview.columns, tf.key);
                return `
                <div class="col-md-4">
                  <label class="small fw-medium mb-1">${escapeHtml(tf.label)}</label>
                  <select class="form-select form-select-sm csv-col-map" data-target-field="${tf.key}" data-required="${tf.required}">
                    <option value="">-- Skip / Unmapped --</option>
                    ${csvPreviewState.preview.columns
                      .map(
                        (col) =>
                          `<option value="${escapeHtml(col)}" ${col === autoSelected ? 'selected' : ''}>${escapeHtml(col)}</option>`
                      )
                      .join('')}
                  </select>
                </div>
              `;
              })
              .join('')}
          </div>

          <h6 class="fw-bold mb-2">First 10 Rows Preview</h6>
          <div class="table-responsive mb-4" style="max-height: 280px;">
            <table class="table table-sm align-middle mb-0">
              <thead>
                <tr>
                  ${csvPreviewState.preview.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${csvPreviewState.preview.preview_rows
                  .map(
                    (row) => `
                  <tr>
                    ${csvPreviewState.preview.columns
                      .map((c) => `<td class="small">${escapeHtml(row[c] ?? '')}</td>`)
                      .join('')}
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>

          <div class="d-flex justify-content-end">
            <button type="button" id="confirm-csv-import-btn" class="btn btn-primary px-4">
              Confirm &amp; Save Validated Records
            </button>
          </div>
        </div>
      `
          : ''
      }

      <div class="cs-card p-4">
        <h5 class="fw-bold mb-3">Imported Research Datasets (${imports.length})</h5>
        ${
          imports.length === 0
            ? '<p class="text-muted small mb-0">No external Kaggle datasets have been imported yet. Upload a CSV file above to inspect and import research records.</p>'
            : `<div class="table-responsive">
                <table class="table align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Filename</th>
                      <th>Dataset Type</th>
                      <th>Total / Imported</th>
                      <th>Missing / Dupes</th>
                      <th>Summary</th>
                      <th>Imported At</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${imports
                      .map(
                        (imp) => `
                      <tr>
                        <td class="fw-semibold small">${escapeHtml(imp.filename)}</td>
                        <td class="small text-muted">${escapeHtml(imp.dataset_type)}</td>
                        <td class="tabular-nums small">${imp.total_rows} / ${imp.imported_rows}</td>
                        <td class="tabular-nums small">${imp.missing_value_count} / ${imp.duplicate_count}</td>
                        <td class="small text-muted">
                          ${
                            imp.aggregate_summary?.average_cgpa
                              ? `Avg CGPA: ${imp.aggregate_summary.average_cgpa}`
                              : ''
                          }
                          ${
                            imp.aggregate_summary?.top_categories?.length
                              ? ` · Top: ${imp.aggregate_summary.top_categories
                                  .slice(0, 2)
                                  .map((x) => `${escapeHtml(x[0])} (${x[1]})`)
                                  .join(', ')}`
                              : ''
                          }
                        </td>
                        <td class="small text-muted">${formatDate(imp.created_at)}</td>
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

    document.getElementById('preview-csv-btn')?.addEventListener('click', () => {
      const fileInput = document.getElementById('kaggle-csv-file');
      const file = fileInput?.files?.[0];
      if (!file) {
        showToast('Please select a CSV file first.', 'warning');
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const csv_content = String(reader.result || '');
          const preview = await apiFetch('/admin/datasets/preview', {
            method: 'POST',
            body: JSON.stringify({ filename: file.name, csv_content }),
          });
          csvPreviewState = {
            filename: file.name,
            dataset_type: document.getElementById('kaggle-dataset-type').value,
            csv_content,
            preview,
          };
          renderKaggleCsvImport();
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('cancel-csv-preview')?.addEventListener('click', () => {
      csvPreviewState = null;
      renderKaggleCsvImport();
    });

    document.getElementById('confirm-csv-import-btn')?.addEventListener('click', async () => {
      const btn = document.getElementById('confirm-csv-import-btn');
      const column_mapping = {};
      const required_fields = [];
      document.querySelectorAll('.csv-col-map').forEach((sel) => {
        const target = sel.getAttribute('data-target-field');
        const isReq = sel.getAttribute('data-required') === 'true';
        if (sel.value) column_mapping[target] = sel.value;
        if (isReq) required_fields.push(target);
      });

      btn.disabled = true;
      btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Importing...';

      try {
        const res = await apiFetch('/admin/datasets/import', {
          method: 'POST',
          body: JSON.stringify({
            filename: csvPreviewState.filename,
            dataset_type: csvPreviewState.dataset_type,
            csv_content: csvPreviewState.csv_content,
            column_mapping,
            required_fields,
          }),
        });
        csvPreviewState = null;
        showToast(
          `Successfully imported ${res.dataset_import.imported_rows} validated records!`,
          'success'
        );
        renderKaggleCsvImport();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Confirm & Save Validated Records';
      }
    });
  }

  // ==================== 9. REPORTS ====================
  async function renderReports() {
    const [dash, ds] = await Promise.all([
      apiFetch('/admin/dashboard'),
      apiFetch('/admin/datasets/imports'),
    ]);
    renderShell(`
      <div class="cs-card p-4 mb-4">
        <h4 class="fw-bold mb-2">Platform Analytics &amp; Research Reports</h4>
        <p class="text-muted small mb-4">Aggregated student performance and imported Kaggle research dataset metrics.</p>
        <div class="row g-3">
          <div class="col-md-3"><div class="p-3 border rounded-3"><div class="small text-muted">Total Students</div><div class="fs-4 fw-bold tabular-nums">${dash.stats.total_students}</div></div></div>
          <div class="col-md-3"><div class="p-3 border rounded-3"><div class="small text-muted">Completed Quizzes</div><div class="fs-4 fw-bold tabular-nums">${dash.stats.completed_assessments}</div></div></div>
          <div class="col-md-3"><div class="p-3 border rounded-3"><div class="small text-muted">Roadmap Tasks Done</div><div class="fs-4 fw-bold tabular-nums">${dash.charts.learning_progress.completed} / ${dash.charts.learning_progress.total}</div></div></div>
          <div class="col-md-3"><div class="p-3 border rounded-3"><div class="small text-muted">Research Datasets</div><div class="fs-4 fw-bold tabular-nums">${ds.imports.length}</div></div></div>
        </div>
      </div>

      <div class="cs-card p-4">
        <h5 class="fw-bold mb-3">Skill Assessment Performance Summary</h5>
        ${
          dash.charts.assessment_performance.length === 0
            ? '<p class="text-muted small mb-0">No student quiz attempts submitted yet.</p>'
            : `<div class="table-responsive">
                <table class="table align-middle mb-0">
                  <thead><tr><th>Skill</th><th>Attempts</th><th>Average Score</th></tr></thead>
                  <tbody>
                    ${dash.charts.assessment_performance
                      .map(
                        (p) => `
                      <tr>
                        <td class="fw-semibold">${escapeHtml(p.skill)}</td>
                        <td class="tabular-nums">${p.attempts}</td>
                        <td class="fw-bold text-primary-cs tabular-nums">${p.average_score}%</td>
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
  }

  // ==================== 10. SETTINGS ====================
  async function renderSettings() {
    const { settings } = await apiFetch('/admin/settings');

    renderShell(`
      <div class="row g-4">
        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <h5 class="fw-bold mb-1">Algorithm &amp; Scoring Settings</h5>
            <p class="small text-muted mb-4">Configure weighted skill-matching ratios and score-to-skill-level thresholds.</p>
            <form id="adm-settings-form">
              <div class="row g-3 mb-3">
                <div class="col-4">
                  <label class="form-label small fw-medium">Technical Weight</label>
                  <input type="number" step="0.05" min="0" max="1" id="set-tw" class="form-control" value="${settings.technical_weight}" />
                </div>
                <div class="col-4">
                  <label class="form-label small fw-medium">Soft Weight</label>
                  <input type="number" step="0.05" min="0" max="1" id="set-sw" class="form-control" value="${settings.soft_weight}" />
                </div>
                <div class="col-4">
                  <label class="form-label small fw-medium">Interest Weight</label>
                  <input type="number" step="0.05" min="0" max="1" id="set-iw" class="form-control" value="${settings.interest_weight}" />
                </div>
              </div>
              <div class="row g-3 mb-4">
                <div class="col-6 col-md-3">
                  <label class="form-label small">L5 Proficient %</label>
                  <input type="number" id="set-l5" class="form-control" value="${settings.level_thresholds.proficient_min}" />
                </div>
                <div class="col-6 col-md-3">
                  <label class="form-label small">L4 Advanced %</label>
                  <input type="number" id="set-l4" class="form-control" value="${settings.level_thresholds.advanced_min}" />
                </div>
                <div class="col-6 col-md-3">
                  <label class="form-label small">L3 Interm. %</label>
                  <input type="number" id="set-l3" class="form-control" value="${settings.level_thresholds.intermediate_min}" />
                </div>
                <div class="col-6 col-md-3">
                  <label class="form-label small">L2 Beginner %</label>
                  <input type="number" id="set-l2" class="form-control" value="${settings.level_thresholds.beginner_min}" />
                </div>
              </div>
              <button type="submit" class="btn btn-primary w-100">Save Algorithm Settings</button>
            </form>
          </div>
        </div>

        <div class="col-lg-6">
          <div class="cs-card p-4 h-100">
            <h5 class="fw-bold mb-1">Create Additional Administrator</h5>
            <p class="small text-muted mb-4">Only authenticated administrators can provision new admin accounts.</p>
            <form id="create-admin-form">
              <div class="mb-3">
                <label class="form-label small fw-medium">Full Name</label>
                <input id="ca-name" class="form-control" required placeholder="Faculty Advisor Name" />
              </div>
              <div class="mb-3">
                <label class="form-label small fw-medium">Email</label>
                <input id="ca-email" type="email" class="form-control" required placeholder="advisor@college.edu" />
              </div>
              <div class="mb-3">
                <label class="form-label small fw-medium">Password (min 8 chars)</label>
                <input id="ca-pw" type="password" class="form-control" minlength="8" required />
              </div>
              <button type="submit" class="btn btn-outline-primary w-100">Provision Admin Account</button>
            </form>
          </div>
        </div>
      </div>
    `);

    document.getElementById('adm-settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({
            technical_weight: Number(document.getElementById('set-tw').value),
            soft_weight: Number(document.getElementById('set-sw').value),
            interest_weight: Number(document.getElementById('set-iw').value),
            level_thresholds: {
              proficient_min: Number(document.getElementById('set-l5').value),
              advanced_min: Number(document.getElementById('set-l4').value),
              intermediate_min: Number(document.getElementById('set-l3').value),
              beginner_min: Number(document.getElementById('set-l2').value),
            },
          }),
        });
        showToast('Algorithm & scoring settings saved.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('create-admin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/admin/admins', {
          method: 'POST',
          body: JSON.stringify({
            full_name: document.getElementById('ca-name').value.trim(),
            email: document.getElementById('ca-email').value.trim(),
            password: document.getElementById('ca-pw').value,
          }),
        });
        e.target.reset();
        showToast('New administrator account created.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  async function paintActiveTab() {
    try {
      if (activeTab === 'admin-dashboard') await renderAdminDashboard();
      else if (activeTab === 'admin-students') await renderManageStudents();
      else if (activeTab === 'admin-assessments') await renderManageAssessments();
      else if (activeTab === 'admin-questions') await renderManageQuestions();
      else if (activeTab === 'admin-skills') await renderManageSkills();
      else if (activeTab === 'admin-careers') await renderManageCareers();
      else if (activeTab === 'admin-resources') await renderManageResources();
      else if (activeTab === 'admin-datasets') await renderKaggleCsvImport();
      else if (activeTab === 'admin-reports') await renderReports();
      else if (activeTab === 'admin-settings') await renderSettings();
      else {
        activeTab = 'admin-dashboard';
        await renderAdminDashboard();
      }
    } catch (err) {
      showToast(err.message || 'Failed to load admin section.', 'error');
    }
  }

  await paintActiveTab();
}
