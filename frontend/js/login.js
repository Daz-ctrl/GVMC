document.addEventListener('DOMContentLoaded', () => {
  const { apiRequest, ensureCsrfToken, showAlert, setFieldError, clearAllFieldErrors, wirePasswordToggles } =
    window.GVMC;

  wirePasswordToggles();
  ensureCsrfToken().catch(() => {});

  const form = document.getElementById('voter-login-form');
  const alertEl = document.getElementById('login-alert');
  const submitBtn = document.getElementById('login-submit-btn');

  function normalizePhone(raw) {
    let digits = String(raw || '').replace(/[\s()-]/g, '');
    if (digits.startsWith('+91') && digits.length === 13) digits = digits.slice(3);
    else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
    else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
    return digits;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearAllFieldErrors(form);
    showAlert(alertEl, '');

    const rawPhone = document.getElementById('phoneNumber').value.trim();
    const phone = normalizePhone(rawPhone);
    const password = document.getElementById('password').value;

    let hasError = false;
    if (!phone) {
      setFieldError('phoneNumber', 'Phone number is required.');
      hasError = true;
    } else if (!/^\d{10}$/.test(phone)) {
      setFieldError('phoneNumber', 'Enter a valid 10-digit phone number.');
      hasError = true;
    }

    if (!password) {
      setFieldError('password', 'Password is required.');
      hasError = true;
    }

    if (hasError) return;

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';

    try {
      await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phoneNumber: phone, password }),
      });
      window.location.href = '/dashboard.html';
    } catch (err) {
      if (err.fieldErrors) {
        Object.entries(err.fieldErrors).forEach(([field, msg]) => setFieldError(field, msg));
      }
      showAlert(alertEl, err.message || 'Login failed. Check your credentials.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Login';
    }
  });
});
