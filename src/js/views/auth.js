import { apiFetch, setAuthToken } from '../api.js';
import { escapeHtml, openModal, closeModal, showToast } from '../utils.js';

function attachLiveEmailValidator(inputEl, hintEl) {
  if (!inputEl || !hintEl) return;
  let lastChecked = '';
  inputEl.addEventListener('blur', async () => {
    const email = inputEl.value.trim().toLowerCase();
    if (!email) {
      hintEl.className = 'small mt-1 d-none';
      hintEl.textContent = '';
      return;
    }
    if (email === lastChecked) return;
    lastChecked = email;
    hintEl.className = 'small mt-1 text-muted';
    hintEl.textContent = 'Checking email...';
    try {
      const res = await apiFetch('/validate-email', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (!res.valid) {
        hintEl.className = 'small mt-1 cs-status-error';
        hintEl.textContent = res.message;
      } else if (res.did_you_mean) {
        hintEl.className = 'small mt-1 cs-status-warning';
        hintEl.textContent = res.message;
      } else if (res.source === 'mailboxlayer') {
        hintEl.className = 'small mt-1 cs-status-success';
        hintEl.textContent = 'Email verified.';
      } else {
        hintEl.className = 'small mt-1 d-none';
        hintEl.textContent = '';
      }
    } catch {
      hintEl.className = 'small mt-1 d-none';
      hintEl.textContent = '';
    }
  });
}

export async function renderRegisterPage(root, navigate, onAuthenticated) {
  root.innerHTML = `
    <div class="cs-auth-wrapper d-flex flex-column">
      <div class="container py-3 d-flex justify-content-between align-items-center">
        <a href="#/" class="cs-brand-mark" data-nav="/">
          <span class="cs-brand-icon"><i class="bi bi-mortarboard-fill"></i></span>
          <span>CampusSkill AI</span>
        </a>
        <button type="button" class="btn btn-outline-primary btn-sm" data-nav="/">Back to Home</button>
      </div>

      <div class="container flex-grow-1 d-flex align-items-center justify-content-center py-4">
        <div class="cs-auth-card row g-0">
          <div class="col-lg-5 cs-auth-visual p-4 p-lg-5 d-flex flex-column justify-content-between">
            <div>
              <h2 class="text-white fw-bold mb-2">Join CampusSkill AI</h2>
              <p class="text-white-50 mb-4">
                Build your academic skill profile, take structured assessments, and discover careers aligned with your strengths.
              </p>
            </div>
            <div class="rounded-4 overflow-hidden my-3" style="max-height: 290px;">
              <img
                src="/src/assets/images/auth_learning_illustration_1797263925512.jpg"
                alt="Student analytics and skill roadmap illustration"
                class="w-100 h-100 object-fit-cover"
                referrerpolicy="no-referrer"
              />
            </div>
            <div class="small text-white-50">
              Student accounts · Instant skill radar · Personalized AI roadmaps
            </div>
          </div>

          <div class="col-lg-7 p-4 p-lg-5 bg-white">
            <h3 class="fw-bold mb-1">Create Student Account</h3>
            <p class="text-muted small mb-4">Complete your academic registration to access your dashboard.</p>

            <div id="reg-alert" class="alert alert-danger d-none py-2 small" role="alert"></div>

            <form id="register-form" novalidate>
              <div class="row g-3">
                <div class="col-md-6">
                  <label class="form-label fw-medium" for="reg-name">Full Name</label>
                  <input type="text" id="reg-name" class="form-control" placeholder="e.g., Aarav Sharma" required />
                </div>
                <div class="col-md-6">
                  <label class="form-label fw-medium" for="reg-email">Email Address</label>
                  <input type="email" id="reg-email" class="form-control" placeholder="you@college.edu" required />
                  <div id="reg-email-hint" class="small mt-1 d-none"></div>
                </div>
                <div class="col-md-6">
                  <label class="form-label fw-medium" for="reg-college">College Name</label>
                  <input type="text" id="reg-college" class="form-control" placeholder="Institute of Technology" required />
                </div>
                <div class="col-md-4">
                  <label class="form-label fw-medium" for="reg-course">Course</label>
                  <input type="text" id="reg-course" class="form-control" placeholder="B.Tech AI &amp; DS" required />
                </div>
                <div class="col-md-2">
                  <label class="form-label fw-medium" for="reg-year">Year</label>
                  <select id="reg-year" class="form-select">
                    <option value="1">1</option>
                    <option value="2">2</option>
                    <option value="3" selected>3</option>
                    <option value="4">4</option>
                  </select>
                </div>
                <div class="col-md-6">
                  <label class="form-label fw-medium" for="reg-password">Password</label>
                  <div class="input-group">
                    <input type="password" id="reg-password" class="form-control" placeholder="Min. 8 characters" minlength="8" required />
                    <button class="btn btn-outline-secondary" type="button" id="toggle-reg-pw" aria-label="Toggle password visibility">
                      <i class="bi bi-eye"></i>
                    </button>
                  </div>
                </div>
                <div class="col-md-6">
                  <label class="form-label fw-medium" for="reg-confirm">Confirm Password</label>
                  <div class="input-group">
                    <input type="password" id="reg-confirm" class="form-control" placeholder="Re-enter password" minlength="8" required />
                    <button class="btn btn-outline-secondary" type="button" id="toggle-reg-cpw" aria-label="Toggle confirm password visibility">
                      <i class="bi bi-eye"></i>
                    </button>
                  </div>
                </div>
              </div>

              <button type="submit" id="reg-submit-btn" class="btn btn-primary w-100 mt-4 py-2">
                Create Account
              </button>
            </form>

            <div class="text-center mt-4 small text-muted">
              Already have an account?
              <a href="#/login" class="text-primary-cs fw-semibold text-decoration-none" data-nav="/login">Sign In</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  root.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(el.getAttribute('data-nav'));
    });
  });

  const wireToggle = (btnId, inputId) => {
    const btn = document.getElementById(btnId);
    const inp = document.getElementById(inputId);
    if (btn && inp) {
      btn.addEventListener('click', () => {
        const isPw = inp.type === 'password';
        inp.type = isPw ? 'text' : 'password';
        btn.innerHTML = isPw ? '<i class="bi bi-eye-slash"></i>' : '<i class="bi bi-eye"></i>';
      });
    }
  };
  wireToggle('toggle-reg-pw', 'reg-password');
  wireToggle('toggle-reg-cpw', 'reg-confirm');
  attachLiveEmailValidator(
    document.getElementById('reg-email'),
    document.getElementById('reg-email-hint')
  );

  const form = document.getElementById('register-form');
  const alertBox = document.getElementById('reg-alert');
  const submitBtn = document.getElementById('reg-submit-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.classList.add('d-none');

    const full_name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const college = document.getElementById('reg-college').value.trim();
    const course = document.getElementById('reg-course').value.trim();
    const year_of_study = Number(document.getElementById('reg-year').value);
    const password = document.getElementById('reg-password').value;
    const confirm_password = document.getElementById('reg-confirm').value;

    if (!full_name || !email.includes('@') || !college || !course) {
      alertBox.textContent = 'Please complete all required academic and contact fields.';
      alertBox.classList.remove('d-none');
      return;
    }
    if (password.length < 8) {
      alertBox.textContent = 'Password must be at least 8 characters long.';
      alertBox.classList.remove('d-none');
      return;
    }
    if (password !== confirm_password) {
      alertBox.textContent = 'Passwords do not match.';
      alertBox.classList.remove('d-none');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Creating Account...';

    try {
      const data = await apiFetch('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name,
          email,
          college,
          course,
          year_of_study,
          password,
          confirm_password,
        }),
      });
      setAuthToken(data.token);
      showToast('Welcome to CampusSkill AI! Your student account is ready.', 'success');
      await onAuthenticated(data.user);
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.classList.remove('d-none');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Account';
    }
  });
}

export async function renderLoginPage(root, navigate, onAuthenticated) {
  let adminStatus = { hasAdmin: true, usesEnvPasscode: false };
  try {
    adminStatus = await apiFetch('/auth/admin-status');
  } catch {
    // ignore
  }

  let activeMode = 'student'; // 'student' | 'admin'
  let preferPasscodeLogin = false;

  function renderFormSection() {
    const showFirstRunSetup = activeMode === 'admin' && !adminStatus.hasAdmin && !preferPasscodeLogin;

    if (showFirstRunSetup) {
      return `
        <h3 class="fw-bold mb-1">Claim Administrator Access</h3>
        <p class="text-muted small mb-4">
          No administrator account exists yet. Set your primary administrator credentials below (one-time setup).
        </p>
        <div id="login-alert" class="alert alert-danger d-none py-2 small" role="alert"></div>
        <form id="admin-setup-form" novalidate>
          <div class="mb-3">
            <label class="form-label fw-medium" for="setup-name">Administrator Name</label>
            <input type="text" id="setup-name" class="form-control" placeholder="Dr. Priya Nair" required />
          </div>
          <div class="mb-3">
            <label class="form-label fw-medium" for="setup-email">Admin Email</label>
            <input type="email" id="setup-email" class="form-control" placeholder="admin@college.edu" required />
            <div id="setup-email-hint" class="small mt-1 d-none"></div>
          </div>
          <div class="mb-3">
            <label class="form-label fw-medium" for="setup-password">Set Admin Password</label>
            <div class="input-group">
              <input type="password" id="setup-password" class="form-control" placeholder="Min. 8 characters" minlength="8" required />
              <button class="btn btn-outline-secondary" type="button" id="toggle-setup-pw" aria-label="Toggle password visibility">
                <i class="bi bi-eye"></i>
              </button>
            </div>
          </div>
          <button type="submit" id="setup-submit-btn" class="btn btn-primary w-100 py-2">
            Create Administrator Account
          </button>
        </form>
        ${
          adminStatus.usesEnvPasscode
            ? `<div class="text-center mt-3">
                <button type="button" id="switch-to-passcode-btn" class="btn btn-link btn-sm p-0 text-decoration-none text-primary-cs">
                  Have an environment passcode? Sign in with ADMIN_PASSCODE
                </button>
              </div>`
            : ''
        }
      `;
    }

    return `
      <h3 class="fw-bold mb-1">${activeMode === 'admin' ? 'Administrator Sign In' : 'Welcome Back'}</h3>
      <p class="text-muted small mb-4">
        ${
          activeMode === 'admin'
            ? 'Authorized faculty and platform administrators only.'
            : 'Sign in to view your skill assessments, career matches, and roadmap.'
        }
      </p>
      <div id="login-alert" class="alert alert-danger d-none py-2 small" role="alert"></div>

      <form id="login-form" novalidate>
        <div class="mb-3">
          <label class="form-label fw-medium" for="login-email">Email Address</label>
          <input type="email" id="login-email" class="form-control" placeholder="${
            activeMode === 'admin' ? 'admin@college.edu' : 'you@college.edu'
          }" required />
        </div>
        <div class="mb-3">
          <label class="form-label fw-medium" for="login-password">${
            activeMode === 'admin' && !adminStatus.hasAdmin ? 'Admin Passcode' : 'Password'
          }</label>
          <div class="input-group">
            <input type="password" id="login-password" class="form-control" placeholder="Enter your password" required />
            <button class="btn btn-outline-secondary" type="button" id="toggle-login-pw" aria-label="Toggle password visibility">
              <i class="bi bi-eye"></i>
            </button>
          </div>
        </div>

        <div class="d-flex justify-content-between align-items-center mb-4">
          <div class="form-check">
            <input class="form-check-input" type="checkbox" id="login-remember" />
            <label class="form-check-label small text-muted" for="login-remember">Remember me</label>
          </div>
          <button type="button" id="forgot-pw-btn" class="btn btn-link btn-sm p-0 text-decoration-none text-primary-cs fw-semibold">
            Forgot password?
          </button>
        </div>

        <button type="submit" id="login-submit-btn" class="btn btn-primary w-100 py-2">
          Sign In
        </button>
      </form>
      ${
        activeMode === 'admin' && !adminStatus.hasAdmin
          ? `<div class="text-center mt-3">
              <button type="button" id="switch-to-setup-btn" class="btn btn-link btn-sm p-0 text-decoration-none text-primary-cs fw-semibold">
                Create Administrator Account instead
              </button>
            </div>`
          : ''
      }
    `;
  }

  function paint() {
    root.innerHTML = `
      <div class="cs-auth-wrapper d-flex flex-column">
        <div class="container py-3 d-flex justify-content-between align-items-center">
          <a href="#/" class="cs-brand-mark" data-nav="/">
            <span class="cs-brand-icon"><i class="bi bi-mortarboard-fill"></i></span>
            <span>CampusSkill AI</span>
          </a>
          <button type="button" class="btn btn-outline-primary btn-sm" data-nav="/">Back to Home</button>
        </div>

        <div class="container flex-grow-1 d-flex align-items-center justify-content-center py-4">
          <div class="cs-auth-card row g-0">
            <div class="col-lg-5 cs-auth-visual p-4 p-lg-5 d-flex flex-column justify-content-between">
              <div>
                <h2 class="text-white fw-bold mb-2">Continue Your Journey</h2>
                <p class="text-white-50 mb-4">
                  Track verified skill levels, inspect role skill gaps, and advance through your personalized roadmap.
                </p>
              </div>
              <div class="rounded-4 overflow-hidden my-3" style="max-height: 290px;">
                <img
                  src="/src/assets/images/auth_learning_illustration_1797263925512.jpg"
                  alt="CampusSkill AI analytics visual"
                  class="w-100 h-100 object-fit-cover"
                  referrerpolicy="no-referrer"
                />
              </div>
              <div class="small text-white-50">
                Role-protected dashboards · Scrypt password security
              </div>
            </div>

            <div class="col-lg-7 p-4 p-lg-5 bg-white">
              <div class="mb-4">
                <div class="cs-segmented" role="tablist">
                  <button type="button" class="${activeMode === 'student' ? 'active' : ''}" id="mode-student-btn">
                    Student Login
                  </button>
                  <button type="button" class="${activeMode === 'admin' ? 'active' : ''}" id="mode-admin-btn">
                    Admin Login
                  </button>
                </div>
              </div>

              ${renderFormSection()}

              <div class="text-center mt-4 small text-muted">
                New to CampusSkill AI?
                <a href="#/register" class="text-primary-cs fw-semibold text-decoration-none" data-nav="/register">Create Student Account</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    root.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(el.getAttribute('data-nav'));
      });
    });

    document.getElementById('mode-student-btn')?.addEventListener('click', () => {
      activeMode = 'student';
      paint();
    });
    document.getElementById('mode-admin-btn')?.addEventListener('click', () => {
      activeMode = 'admin';
      preferPasscodeLogin = false;
      paint();
    });
    document.getElementById('switch-to-passcode-btn')?.addEventListener('click', () => {
      preferPasscodeLogin = true;
      paint();
    });
    document.getElementById('switch-to-setup-btn')?.addEventListener('click', () => {
      preferPasscodeLogin = false;
      paint();
    });

    const wireToggle = (btnId, inpId) => {
      const btn = document.getElementById(btnId);
      const inp = document.getElementById(inpId);
      if (btn && inp) {
        btn.addEventListener('click', () => {
          const isPw = inp.type === 'password';
          inp.type = isPw ? 'text' : 'password';
          btn.innerHTML = isPw ? '<i class="bi bi-eye-slash"></i>' : '<i class="bi bi-eye"></i>';
        });
      }
    };
    wireToggle('toggle-login-pw', 'login-password');
    wireToggle('toggle-setup-pw', 'setup-password');
    attachLiveEmailValidator(
      document.getElementById('setup-email'),
      document.getElementById('setup-email-hint')
    );

    document.getElementById('forgot-pw-btn')?.addEventListener('click', () => {
      openForgotPasswordModal();
    });

    const loginForm = document.getElementById('login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const alertBox = document.getElementById('login-alert');
        const submitBtn = document.getElementById('login-submit-btn');
        alertBox.classList.add('d-none');

        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        const remember_me = document.getElementById('login-remember').checked;

        if (!email || !password) {
          alertBox.textContent = 'Please enter both email and password.';
          alertBox.classList.remove('d-none');
          return;
        }

        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Signing In...';

        try {
          const data = await apiFetch('/auth/login', {
            method: 'POST',
            body: JSON.stringify({
              email,
              password,
              remember_me,
              admin_mode: activeMode === 'admin',
            }),
          });
          setAuthToken(data.token);
          showToast(`Signed in as ${escapeHtml(data.user.full_name)}`, 'success');
          await onAuthenticated(data.user);
        } catch (err) {
          alertBox.textContent = err.message;
          alertBox.classList.remove('d-none');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Sign In';
        }
      });
    }

    const setupForm = document.getElementById('admin-setup-form');
    if (setupForm) {
      setupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const alertBox = document.getElementById('login-alert');
        const btn = document.getElementById('setup-submit-btn');
        alertBox.classList.add('d-none');

        const full_name = document.getElementById('setup-name').value.trim();
        const email = document.getElementById('setup-email').value.trim();
        const password = document.getElementById('setup-password').value;

        if (!full_name || !email.includes('@') || password.length < 8) {
          alertBox.textContent = 'Enter administrator name, valid email, and password (at least 8 characters).';
          alertBox.classList.remove('d-none');
          return;
        }

        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Setting Up...';

        try {
          const data = await apiFetch('/auth/admin-setup', {
            method: 'POST',
            body: JSON.stringify({ full_name, email, password }),
          });
          setAuthToken(data.token);
          showToast('Administrator account created!', 'success');
          await onAuthenticated(data.user);
        } catch (err) {
          alertBox.textContent = err.message;
          alertBox.classList.remove('d-none');
          btn.disabled = false;
          btn.textContent = 'Create Administrator Account';
        }
      });
    }
  }

  paint();
}

function openForgotPasswordModal() {
  openModal(
    'Reset Account Password',
    `
      <ul class="nav nav-tabs mb-3" role="tablist">
        <li class="nav-item">
          <button class="nav-link active" id="tab-req-reset" type="button">Request Reset</button>
        </li>
        <li class="nav-item">
          <button class="nav-link" id="tab-apply-reset" type="button">Enter Reset Code</button>
        </li>
      </ul>

      <div id="reset-modal-msg" class="alert d-none small py-2"></div>

      <form id="req-reset-form">
        <p class="small text-muted">Submit a password reset request for your account email.</p>
        <div class="mb-3">
          <label class="form-label small fw-medium">Account Email</label>
          <input type="email" id="req-reset-email" class="form-control" required placeholder="you@college.edu" />
        </div>
        <button type="submit" class="btn btn-primary w-100">Submit Request</button>
      </form>

      <form id="apply-reset-form" class="d-none">
        <p class="small text-muted">Enter the 6-character reset code issued by your administrator and set a new password.</p>
        <div class="mb-2">
          <label class="form-label small fw-medium">Email</label>
          <input type="email" id="apply-reset-email" class="form-control" required />
        </div>
        <div class="mb-2">
          <label class="form-label small fw-medium">Reset Code</label>
          <input type="text" id="apply-reset-code" class="form-control text-uppercase" required placeholder="e.g., A1B2C3" />
        </div>
        <div class="mb-3">
          <label class="form-label small fw-medium">New Password</label>
          <input type="password" id="apply-reset-pw" class="form-control" minlength="8" required />
        </div>
        <button type="submit" class="btn btn-primary w-100">Update Password</button>
      </form>
    `
  );

  const tabReq = document.getElementById('tab-req-reset');
  const tabApply = document.getElementById('tab-apply-reset');
  const formReq = document.getElementById('req-reset-form');
  const formApply = document.getElementById('apply-reset-form');
  const msgBox = document.getElementById('reset-modal-msg');

  tabReq.addEventListener('click', () => {
    tabReq.classList.add('active');
    tabApply.classList.remove('active');
    formReq.classList.remove('d-none');
    formApply.classList.add('d-none');
  });

  tabApply.addEventListener('click', () => {
    tabApply.classList.add('active');
    tabReq.classList.remove('active');
    formApply.classList.remove('d-none');
    formReq.classList.add('d-none');
  });

  formReq.addEventListener('submit', async (e) => {
    e.preventDefault();
    msgBox.className = 'alert d-none small py-2';
    try {
      const res = await apiFetch('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: document.getElementById('req-reset-email').value.trim() }),
      });
      msgBox.className = 'alert alert-success small py-2';
      msgBox.textContent = res.message;
    } catch (err) {
      msgBox.className = 'alert alert-danger small py-2';
      msgBox.textContent = err.message;
    }
  });

  formApply.addEventListener('submit', async (e) => {
    e.preventDefault();
    msgBox.className = 'alert d-none small py-2';
    try {
      const res = await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: document.getElementById('apply-reset-email').value.trim(),
          reset_code: document.getElementById('apply-reset-code').value.trim(),
          new_password: document.getElementById('apply-reset-pw').value,
        }),
      });
      showToast(res.message, 'success');
      closeModal();
    } catch (err) {
      msgBox.className = 'alert alert-danger small py-2';
      msgBox.textContent = err.message;
    }
  });
}
