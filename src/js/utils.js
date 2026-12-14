import * as bootstrap from 'bootstrap';

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeUrl(url) {
  if (!url || typeof url !== 'string') return '#';
  const trimmed = url.trim();
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/webp;base64,')
  ) {
    return trimmed;
  }
  return '#';
}

export function formatDate(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function showToast(message, variant = 'primary') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const bgClass =
    variant === 'success'
      ? 'text-bg-success'
      : variant === 'danger' || variant === 'error'
      ? 'text-bg-danger'
      : variant === 'warning'
      ? 'text-bg-warning'
      : 'text-bg-dark';

  const html = `
    <div id="${id}" class="toast align-items-center ${bgClass} border-0 shadow-sm rounded-3" role="alert" aria-live="assertive" aria-atomic="true">
      <div class="d-flex">
        <div class="toast-body fw-medium">${escapeHtml(message)}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
      </div>
    </div>
  `;
  container.insertAdjacentHTML('beforeend', html);
  const el = document.getElementById(id);
  if (el) {
    const toast = new bootstrap.Toast(el, { delay: 4200 });
    el.addEventListener('hidden.bs.toast', () => el.remove());
    toast.show();
  }
}

export function openModal(title, bodyHtml, footerHtml = '') {
  const modalEl = document.getElementById('globalModal');
  if (!modalEl) return null;
  const titleEl = document.getElementById('globalModalTitle');
  const bodyEl = document.getElementById('globalModalBody');
  const footerEl = document.getElementById('globalModalFooter');
  if (titleEl) titleEl.textContent = title;
  if (bodyEl) bodyEl.innerHTML = bodyHtml;
  if (footerEl) footerEl.innerHTML = footerHtml;
  const instance = bootstrap.Modal.getOrCreateInstance(modalEl);
  instance.show();
  return instance;
}

export function closeModal() {
  const modalEl = document.getElementById('globalModal');
  if (!modalEl) return;
  const instance = bootstrap.Modal.getInstance(modalEl);
  if (instance) instance.hide();
}

export function levelLabel(level) {
  const map = {
    0: 'Unassessed',
    1: 'Novice',
    2: 'Beginner',
    3: 'Intermediate',
    4: 'Advanced',
    5: 'Proficient',
  };
  return map[level] || 'Unassessed';
}
