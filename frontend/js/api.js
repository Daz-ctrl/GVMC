(function () {
  function getCookie(name) {
    const prefix = `${name}=`;
    const parts = document.cookie ? document.cookie.split('; ') : [];
    for (const part of parts) {
      if (part.startsWith(prefix)) {
        return decodeURIComponent(part.slice(prefix.length));
      }
    }
    return '';
  }

  async function ensureCsrfToken() {
    let token = getCookie('gvmc_csrf');
    if (token && token.length >= 32) {
      return token;
    }
    const res = await fetch('/api/auth/csrf-token', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) {
      let detail = '';
      try {
        const errData = await res.json();
        if (errData?.error) detail = `: ${errData.error}`;
      } catch {
        // Ignore non-JSON body
      }
      throw new Error(`Unable to initialize security token (HTTP ${res.status})${detail}`);
    }
    const data = await res.json();
    return data.csrfToken;
  }

  async function apiRequest(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = { ...(options.headers || {}) };

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const csrfToken = await ensureCsrfToken();
      headers['X-CSRF-Token'] = csrfToken;
    }

    if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: 'same-origin',
    });

    const contentType = response.headers.get('content-type') || '';
    let data = null;
    if (contentType.includes('application/json')) {
      data = await response.json();
    }

    if (!response.ok) {
      const err = new Error(data?.error || `Request failed (${response.status})`);
      err.status = response.status;
      err.data = data;
      err.fieldErrors = data?.fieldErrors || {};
      throw err;
    }

    return data;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateTime(isoString) {
    if (!isoString) return '—';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function showAlert(container, message, type = 'error') {
    if (!container) return;
    if (!message) {
      container.classList.add('hidden');
      container.textContent = '';
      return;
    }
    container.className = `alert alert-${type}`;
    container.textContent = message;
    container.classList.remove('hidden');
  }

  function setFieldError(fieldName, message) {
    const input = document.querySelector(`[name="${fieldName}"], #${fieldName}`);
    const errorEl = document.getElementById(`error-${fieldName}`);
    if (input && (input.tagName === 'INPUT' || input.tagName === 'SELECT')) {
      input.classList.toggle('is-invalid', Boolean(message));
    }
    if (errorEl) {
      errorEl.textContent = message || '';
    }
  }

  function clearAllFieldErrors(formEl) {
    if (!formEl) return;
    formEl.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    formEl.querySelectorAll('.field-error').forEach((el) => {
      el.textContent = '';
    });
  }

  function wirePasswordToggles() {
    document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-toggle-password');
        const input = document.getElementById(targetId);
        if (!input) return;
        const showing = input.type === 'text';
        input.type = showing ? 'password' : 'text';
        btn.textContent = showing ? 'Show' : 'Hide';
      });
    });
  }

  window.GVMC = {
    apiRequest,
    ensureCsrfToken,
    escapeHtml,
    formatDateTime,
    showAlert,
    setFieldError,
    clearAllFieldErrors,
    wirePasswordToggles,
  };
})();
