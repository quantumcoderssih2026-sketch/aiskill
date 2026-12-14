import { apiFetch } from './api.js';
import { renderLandingPage } from './views/landing.js';
import { renderLoginPage, renderRegisterPage } from './views/auth.js';
import { renderStudentApp } from './views/student.js';
import { renderAdminApp } from './views/admin.js';

let currentUser = null;

function getCurrentRoute() {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash && hash.startsWith('/')) return hash;
  const path = window.location.pathname || '/';
  return path;
}

function navigate(route) {
  const normalized = route.startsWith('/') ? route : `/${route}`;
  window.location.hash = `#${normalized}`;
}

async function renderRoute() {
  const root = document.getElementById('app-root');
  if (!root) return;

  const route = getCurrentRoute();

  if (route === '/register') {
    await renderRegisterPage(root, navigate, async (user) => {
      currentUser = user;
      const target = user.role === 'admin' ? '/admin-dashboard' : '/dashboard';
      if (getCurrentRoute() === target) {
        await renderRoute();
      } else {
        navigate(target);
      }
    });
    return;
  }

  if (route === '/login') {
    await renderLoginPage(root, navigate, async (user) => {
      currentUser = user;
      const target = user.role === 'admin' ? '/admin-dashboard' : '/dashboard';
      if (getCurrentRoute() === target) {
        await renderRoute();
      } else {
        navigate(target);
      }
    });
    return;
  }

  const studentRoutes = [
    '/dashboard',
    '/profile',
    '/assessments',
    '/careers',
    '/skill-gaps',
    '/roadmap',
  ];

  const adminRoutes = [
    '/admin',
    '/admin-dashboard',
    '/admin-students',
    '/admin-assessments',
    '/admin-questions',
    '/admin-skills',
    '/admin-careers',
    '/admin-resources',
    '/admin-datasets',
    '/admin-reports',
    '/admin-settings',
  ];

  if (studentRoutes.includes(route)) {
    if (!currentUser) {
      navigate('/login');
      return;
    }
    if (currentUser.role === 'admin') {
      navigate('/admin-dashboard');
      return;
    }
    await renderStudentApp(
      root,
      navigate,
      currentUser,
      route.slice(1),
      () => {
        currentUser = null;
        navigate('/');
        renderRoute();
      },
      (updatedUser) => {
        if (updatedUser) {
          currentUser = { ...currentUser, ...updatedUser };
        }
      }
    );
    return;
  }

  if (adminRoutes.includes(route)) {
    if (!currentUser) {
      navigate('/login');
      return;
    }
    if (currentUser.role !== 'admin') {
      navigate('/dashboard');
      return;
    }
    await renderAdminApp(root, navigate, currentUser, route.slice(1), () => {
      currentUser = null;
      navigate('/');
      renderRoute();
    });
    return;
  }

  // Default: Landing Page
  await renderLandingPage(root, navigate, currentUser);
}

export async function bootstrapCampusSkillApp() {
  try {
    const me = await apiFetch('/auth/me');
    currentUser = me.user;
  } catch {
    currentUser = null;
  }

  window.addEventListener('hashchange', () => {
    renderRoute();
  });

  await renderRoute();
}
