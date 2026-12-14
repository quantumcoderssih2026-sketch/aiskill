import { apiFetch } from '../api.js';
import { escapeHtml, showToast } from '../utils.js';

export async function renderLandingPage(root, navigate, currentUser) {
  let careers = [];
  try {
    const res = await apiFetch('/careers');
    careers = res.careers || [];
  } catch {
    careers = [];
  }

  const primaryCtaText = currentUser
    ? currentUser.role === 'admin'
      ? 'Admin Console'
      : 'Open Dashboard'
    : 'Sign Up';

  const primaryCtaHref = currentUser
    ? currentUser.role === 'admin'
      ? '/admin'
      : '/dashboard'
    : '/register';

  root.innerHTML = `
    <div class="d-flex flex-column min-vh-100 bg-white">
      <!-- Top Bar -->
      <header class="cs-navbar">
        <div class="container py-3 d-flex align-items-center justify-content-between gap-4">
          <a href="#home" class="cs-brand-mark">
            <span class="cs-brand-icon"><i class="bi bi-mortarboard-fill"></i></span>
            <span>CampusSkill AI</span>
          </a>

          <nav class="d-none d-lg-flex align-items-center gap-4">
            <a href="#home" class="cs-nav-link active">Home</a>
            <a href="#features" class="cs-nav-link">Features</a>
            <a href="#how-it-works" class="cs-nav-link">How It Works</a>
            <a href="#careers" class="cs-nav-link">Careers</a>
            <a href="#contact" class="cs-nav-link">Contact</a>
          </nav>

          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            ${
              currentUser
                ? `<span class="small text-muted d-none d-md-inline me-1">Signed in as <strong class="text-dark">${escapeHtml(
                    currentUser.full_name
                  )}</strong></span>
                   <button type="button" class="btn btn-primary btn-sm px-3" data-nav="${primaryCtaHref}">${escapeHtml(primaryCtaText)}</button>`
                : `<button type="button" class="btn btn-outline-primary btn-sm px-3" data-nav="/login">Login</button>
                   <button type="button" class="btn btn-primary btn-sm px-3" data-nav="/register">Sign Up</button>`
            }
          </div>
        </div>
      </header>

      <!-- Hero Section -->
      <section id="home" class="cs-hero-section py-5">
        <div class="container py-lg-4">
          <div class="row align-items-stretch g-4 g-lg-5">
            <div class="col-lg-6 d-flex flex-column justify-content-center">
              <p class="text-primary-cs fw-semibold mb-2">Student Skill &amp; Career Guidance Platform</p>
              <h1 class="cs-hero-headline mb-3">
                Discover Your Skills. <span class="text-primary-cs">Build Your Career.</span> Shape Your Future.
              </h1>
              <p class="lead text-muted mb-4" style="max-width: 56ch;">
                Evaluate your technical and soft skills through structured assessments, compare your proficiency against real industry roles, uncover missing competencies, and follow a personalized Gemini AI learning roadmap.
              </p>

              <div class="d-flex flex-wrap align-items-center gap-3 mb-4">
                <button type="button" class="btn btn-primary px-4 py-2.5" data-nav="/register">
                  Get Started <i class="bi bi-arrow-right ms-1"></i>
                </button>
                <a href="#careers" class="btn btn-outline-primary px-4 py-2.5">
                  Explore Career Paths
                </a>
              </div>

              <div class="d-flex flex-wrap gap-3 text-muted small">
                <span>18 Technical &amp; Soft Skills</span>
                <span aria-hidden="true">·</span>
                <span>9 Career Role Benchmarks</span>
                <span aria-hidden="true">·</span>
                <span>Verified Learning Resources</span>
              </div>
            </div>

            <div class="col-lg-6 d-flex">
              <div class="cs-hero-media w-100" style="min-height: 360px;">
                <img
                  src="/src/assets/images/hero_campus_career_1797263927514.jpg"
                  alt="College student reviewing career skill analytics on a laptop in a modern campus library"
                  referrerpolicy="no-referrer"
                />
              </div>
            </div>
          </div>

          <!-- 4-Column Capability Strip -->
          <div class="row g-3 mt-4 pt-2">
            <div class="col-6 col-lg-3">
              <div class="cs-card p-3 h-100 d-flex align-items-center gap-3">
                <div class="cs-icon-tile cs-icon-purple"><i class="bi bi-clipboard2-check"></i></div>
                <div>
                  <div class="fw-bold">Skill Quizzes</div>
                  <div class="small text-muted">Timed 18-skill evaluations</div>
                </div>
              </div>
            </div>
            <div class="col-6 col-lg-3">
              <div class="cs-card p-3 h-100 d-flex align-items-center gap-3">
                <div class="cs-icon-tile cs-icon-green"><i class="bi bi-briefcase"></i></div>
                <div>
                  <div class="fw-bold">Career Matching</div>
                  <div class="small text-muted">Weighted fit scoring</div>
                </div>
              </div>
            </div>
            <div class="col-6 col-lg-3">
              <div class="cs-card p-3 h-100 d-flex align-items-center gap-3">
                <div class="cs-icon-tile cs-icon-amber"><i class="bi bi-bar-chart-line"></i></div>
                <div>
                  <div class="fw-bold">Skill Gap Charts</div>
                  <div class="small text-muted">Radar &amp; target comparisons</div>
                </div>
              </div>
            </div>
            <div class="col-6 col-lg-3">
              <div class="cs-card p-3 h-100 d-flex align-items-center gap-3">
                <div class="cs-icon-tile cs-icon-purple"><i class="bi bi-map"></i></div>
                <div>
                  <div class="fw-bold">AI Roadmaps</div>
                  <div class="small text-muted">Phased weekly action plans</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Features Section -->
      <section id="features" class="py-5 bg-white">
        <div class="container py-4">
          <div class="row justify-content-between align-items-end mb-4">
            <div class="col-lg-7">
              <p class="text-primary-cs fw-semibold mb-1">Core Platform Capabilities</p>
              <h2 class="fw-bold mb-2">Built for structured student readiness</h2>
              <p class="text-muted mb-0">
                Every stage connects your academic profile and quiz performance directly to concrete career benchmarks and learning resources.
              </p>
            </div>
          </div>

          <div class="row g-4">
            <div class="col-md-6 col-lg-4">
              <div class="cs-card p-4 h-100">
                <div class="cs-icon-tile cs-icon-purple mb-3"><i class="bi bi-person-badge"></i></div>
                <h5 class="fw-bold mb-2">01. Academic &amp; Goal Profile</h5>
                <p class="text-muted mb-0">
                  Capture CGPA, coursework, certifications, internships, projects, and career goals with live profile completion tracking.
                </p>
              </div>
            </div>
            <div class="col-md-6 col-lg-4">
              <div class="cs-card p-4 h-100">
                <div class="cs-icon-tile cs-icon-green mb-3"><i class="bi bi-stopwatch"></i></div>
                <h5 class="fw-bold mb-2">02. Timed Skill Assessments</h5>
                <p class="text-muted mb-0">
                  Test 12 technical and 6 soft skills with server-graded quizzes that map your scores onto a 1–5 Novice-to-Proficient scale.
                </p>
              </div>
            </div>
            <div class="col-md-6 col-lg-4">
              <div class="cs-card p-4 h-100">
                <div class="cs-icon-tile cs-icon-amber mb-3"><i class="bi bi-stars"></i></div>
                <h5 class="fw-bold mb-2">03. Transparent Career Fit</h5>
                <p class="text-muted mb-0">
                  Weighted matching across technical skills, soft skills, and domain interests, paired with Gemini AI explanations.
                </p>
              </div>
            </div>
            <div class="col-md-6 col-lg-4">
              <div class="cs-card p-4 h-100">
                <div class="cs-icon-tile cs-icon-purple mb-3"><i class="bi bi-radar"></i></div>
                <h5 class="fw-bold mb-2">04. Visual Skill Gap Analysis</h5>
                <p class="text-muted mb-0">
                  Compare your current level against target career thresholds with interactive radar and bar charts plus priority rankings.
                </p>
              </div>
            </div>
            <div class="col-md-6 col-lg-4">
              <div class="cs-card p-4 h-100">
                <div class="cs-icon-tile cs-icon-green mb-3"><i class="bi bi-signpost-split"></i></div>
                <h5 class="fw-bold mb-2">05. Personalized AI Roadmaps</h5>
                <p class="text-muted mb-0">
                  Generate multi-phase weekly learning plans mapped to verified courses and official documentation, with task completion tracking.
                </p>
              </div>
            </div>
            <div class="col-md-6 col-lg-4">
              <div class="cs-card p-4 h-100">
                <div class="cs-icon-tile cs-icon-amber mb-3"><i class="bi bi-file-earmark-spreadsheet"></i></div>
                <h5 class="fw-bold mb-2">06. Admin &amp; Kaggle CSV Analytics</h5>
                <p class="text-muted mb-0">
                  Manage questions, careers, and resources, and import external Kaggle career datasets with validation and missing-value audits.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- How It Works -->
      <section id="how-it-works" class="py-5" style="background-color: var(--cs-lavender-soft);">
        <div class="container py-4">
          <div class="text-center mb-5">
            <p class="text-primary-cs fw-semibold mb-1">How It Works</p>
            <h2 class="fw-bold">Four clear steps from quiz to career roadmap</h2>
          </div>

          <div class="row g-4">
            <div class="col-md-6 col-lg-3">
              <div class="cs-card p-4 h-100">
                <div class="fw-bold text-primary-cs font-mono-num mb-2">Step 01</div>
                <h5 class="fw-bold mb-2">Create Student Profile</h5>
                <p class="text-muted small mb-0">Register with your college, degree, academic scores, and preferred technical domains.</p>
              </div>
            </div>
            <div class="col-md-6 col-lg-3">
              <div class="cs-card p-4 h-100">
                <div class="fw-bold text-primary-cs font-mono-num mb-2">Step 02</div>
                <h5 class="fw-bold mb-2">Complete Assessments</h5>
                <p class="text-muted small mb-0">Take timed multiple-choice evaluations in Python, SQL, ML, Web Dev, and Soft Skills.</p>
              </div>
            </div>
            <div class="col-md-6 col-lg-3">
              <div class="cs-card p-4 h-100">
                <div class="fw-bold text-primary-cs font-mono-num mb-2">Step 03</div>
                <h5 class="fw-bold mb-2">Inspect Gaps &amp; Matches</h5>
                <p class="text-muted small mb-0">View your top 5 role matches, Gemini explanations, and exact level gaps per skill.</p>
              </div>
            </div>
            <div class="col-md-6 col-lg-3">
              <div class="cs-card p-4 h-100">
                <div class="fw-bold text-primary-cs font-mono-num mb-2">Step 04</div>
                <h5 class="fw-bold mb-2">Follow Your Roadmap</h5>
                <p class="text-muted small mb-0">Track phased weekly learning tasks using verified tutorials and build portfolio projects.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Career Opportunities -->
      <section id="careers" class="py-5 bg-white">
        <div class="container py-4">
          <div class="d-flex flex-wrap justify-content-between align-items-end gap-3 mb-4">
            <div>
              <p class="text-primary-cs fw-semibold mb-1">Career Role Benchmarks</p>
              <h2 class="fw-bold mb-1">Explore 9 industry career pathways</h2>
              <p class="text-muted mb-0">Compare your current skills against explicit competency targets for each role.</p>
            </div>
            <button type="button" class="btn btn-primary" data-nav="/register">Check Your Match Score</button>
          </div>

          <div class="row g-4">
            ${careers
              .map(
                (c) => `
              <div class="col-md-6 col-lg-4">
                <div class="cs-card cs-card-interactive p-4 h-100 d-flex flex-column">
                  <div class="small text-primary-cs fw-semibold mb-1">${escapeHtml(c.domain)}</div>
                  <h5 class="fw-bold mb-2">${escapeHtml(c.title)}</h5>
                  <p class="text-muted small flex-grow-1 mb-3">${escapeHtml(c.description)}</p>
                  <div class="pt-3 border-top border-light-subtle small text-muted">
                    <div class="fw-semibold text-dark mb-1">Key Skills Required:</div>
                    <div>${(c.required_skills || [])
                      .slice(0, 5)
                      .map((r) => `${escapeHtml(r.skill_name)} (L${r.required_level})`)
                      .join(' · ')}</div>
                  </div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </section>

      <!-- Benefits & About + Contact -->
      <section id="about" class="py-5" style="background-color: var(--cs-lavender-soft);">
        <div class="container py-4">
          <div class="row g-4 align-items-center">
            <div class="col-lg-6">
              <p class="text-primary-cs fw-semibold mb-1">Why Students Choose CampusSkill AI</p>
              <h2 class="fw-bold mb-3">Actionable clarity beyond semester grades</h2>
              <p class="text-muted mb-4">
                Academic CGPA alone rarely shows which practical skills you are missing for your target role. CampusSkill AI bridges classroom learning and job-readiness in one unified workspace.
              </p>
              <div class="row g-3">
                <div class="col-sm-6">
                  <div class="cs-card p-3">
                    <div class="fw-bold mb-1">Objective Skill Baseline</div>
                    <div class="small text-muted">Replace guesswork with structured quiz evidence and instant score review.</div>
                  </div>
                </div>
                <div class="col-sm-6">
                  <div class="cs-card p-3">
                    <div class="fw-bold mb-1">Verified Learning Links</div>
                    <div class="small text-muted">Curated documentation and courses mapped straight to your missing skills.</div>
                  </div>
                </div>
              </div>
            </div>

            <div class="col-lg-6" id="contact">
              <div class="cs-card p-4 p-lg-5">
                <h4 class="fw-bold mb-2">Contact the CampusSkill Team</h4>
                <p class="text-muted small mb-4">Have questions about university onboarding or dataset research? Send us a message.</p>
                <form id="landing-contact-form" action="https://api.web3forms.com/submit" method="POST" novalidate>
                  <input type="hidden" name="access_key" value="910f4ed1-d07c-4995-90e4-48ba4834de42" />
                  <input type="hidden" name="subject" value="New Inquiry — CampusSkill AI" />
                  <input type="hidden" name="from_name" value="CampusSkill AI Contact Form" />
                  <input type="checkbox" name="botcheck" class="d-none" tabindex="-1" autocomplete="off" />

                  <div class="mb-3">
                    <label class="form-label fw-medium" for="contact-name">Full Name</label>
                    <input type="text" name="name" class="form-control" id="contact-name" value="${escapeHtml(currentUser?.full_name || '')}" placeholder="Enter your name" required />
                  </div>
                  <div class="mb-3">
                    <label class="form-label fw-medium" for="contact-email">Email Address</label>
                    <input type="email" name="email" class="form-control" id="contact-email" value="${escapeHtml(currentUser?.email || '')}" placeholder="student@university.edu" required />
                    <div id="contact-email-hint" class="small mt-1 d-none"></div>
                  </div>
                  <div class="mb-3">
                    <label class="form-label fw-medium" for="contact-message">Message</label>
                    <textarea name="message" class="form-control" id="contact-message" rows="3" placeholder="How can we help?" required></textarea>
                  </div>
                  <div id="contact-form-feedback" class="small mb-3 d-none"></div>
                  <button type="submit" id="contact-submit-btn" class="btn btn-primary w-100">Send Inquiry</button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Footer -->
      <footer class="py-4 bg-white border-top">
        <div class="container d-flex flex-wrap justify-content-between align-items-center gap-3 small text-muted">
          <div>
            <span class="fw-bold text-dark">CampusSkill AI</span> · Student Skill Assessment &amp; Career Guidance Platform
          </div>
          <div class="d-flex gap-3">
            <a href="#features" class="text-muted text-decoration-none">Features</a>
            <a href="#careers" class="text-muted text-decoration-none">Careers</a>
            <a href="#contact" class="text-muted text-decoration-none">Contact</a>
            <a href="#/login" class="text-primary-cs text-decoration-none fw-semibold" data-nav="/login">Sign In</a>
          </div>
        </div>
      </footer>
    </div>
  `;

  root.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(el.getAttribute('data-nav'));
    });
  });

  const contactForm = document.getElementById('landing-contact-form');
  const contactEmailInput = document.getElementById('contact-email');
  const contactEmailHint = document.getElementById('contact-email-hint');

  if (contactEmailInput && contactEmailHint) {
    contactEmailInput.addEventListener('blur', async () => {
      const em = contactEmailInput.value.trim().toLowerCase();
      if (!em) {
        contactEmailHint.className = 'small mt-1 d-none';
        return;
      }
      try {
        const res = await apiFetch('/validate-email', {
          method: 'POST',
          body: JSON.stringify({ email: em }),
        });
        if (!res.valid) {
          contactEmailHint.className = 'small mt-1 cs-status-error';
          contactEmailHint.textContent = res.message;
        } else if (res.did_you_mean) {
          contactEmailHint.className = 'small mt-1 cs-status-warning';
          contactEmailHint.textContent = res.message;
        } else if (res.source === 'mailboxlayer') {
          contactEmailHint.className = 'small mt-1 cs-status-success';
          contactEmailHint.textContent = 'Email verified.';
        } else {
          contactEmailHint.className = 'small mt-1 d-none';
        }
      } catch {
        contactEmailHint.className = 'small mt-1 d-none';
      }
    });
  }

  if (contactForm) {
    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('contact-name').value.trim();
      const email = document.getElementById('contact-email').value.trim();
      const msg = document.getElementById('contact-message').value.trim();
      const submitBtn = document.getElementById('contact-submit-btn');
      const feedbackEl = document.getElementById('contact-form-feedback');

      if (!name || !email.includes('@') || !email.includes('.') || !msg) {
        showToast('Please complete your name, a valid email, and a message.', 'warning');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Validating &amp; Sending...';
      feedbackEl.classList.add('d-none');

      try {
        const emailCheck = await apiFetch('/validate-email', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        if (!emailCheck.valid) {
          throw new Error(emailCheck.message || 'Please enter a valid, reachable email address.');
        }

        const formData = new FormData(contactForm);
        const response = await fetch('https://api.web3forms.com/submit', {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: formData,
        });
        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Could not submit inquiry. Please try again.');
        }

        contactForm.reset();
        if (currentUser?.full_name) {
          document.getElementById('contact-name').value = currentUser.full_name;
        }
        if (currentUser?.email) {
          document.getElementById('contact-email').value = currentUser.email;
        }
        feedbackEl.className = 'alert alert-success py-2 px-3 small mb-3';
        feedbackEl.textContent = 'Thank you! Your inquiry has been sent to the CampusSkill Team.';
        showToast('Inquiry sent successfully!', 'success');
      } catch (err) {
        feedbackEl.className = 'alert alert-danger py-2 px-3 small mb-3';
        feedbackEl.textContent = err instanceof Error ? err.message : 'Unable to send inquiry right now.';
        showToast(feedbackEl.textContent, 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send Inquiry';
      }
    });
  }
}
