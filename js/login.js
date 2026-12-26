const loadingBox = document.getElementById('login-loading');
const errorBox = document.getElementById('login-error');
const errorBoxText = document.getElementById('login-error-text');
const retryLoadBtn = document.getElementById('retry-load-btn');
const emptyBox = document.getElementById('login-empty');
const emptyRegisterBtn = document.getElementById('empty-register-btn');
const loginContent = document.getElementById('login-content');

const authHeading = document.getElementById('auth-heading');
const authSubtitle = document.getElementById('auth-subtitle');
const sessionBanner = document.getElementById('session-banner');
const sessionBannerText = document.getElementById('session-banner-text');
const sessionContinueLink = document.getElementById('session-continue-link');
const sessionLogoutBtn = document.getElementById('session-logout-btn');

const loginTab = document.getElementById('tab-login');
const registerTab = document.getElementById('tab-register');
const form = document.getElementById('auth-form');

const nameGroup = document.getElementById('name-group');
const nameInput = document.getElementById('name');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const confirmGroup = document.getElementById('confirm-group');
const confirmInput = document.getElementById('confirm-password');
const togglePassBtn = document.getElementById('toggle-pass');
const submitBtn = document.getElementById('submit-btn');
const formStatus = document.getElementById('form-status');
const demoBox = document.getElementById('demo-box');

const PASSWORD_RULE_MSG = 'Use at least 8 characters, including letters and numbers.';
let isRegisterMode = false;

function setViewState(state) {
  loadingBox.hidden = state !== 'loading';
  errorBox.hidden = state !== 'error';
  emptyBox.hidden = state !== 'empty';
  loginContent.hidden = state !== 'ready';
}

function getSafeReturnUrl(user) {
  const params = new URLSearchParams(window.location.search);
  const redirect = params.get('redirect') || params.get('returnUrl');

  if (redirect && !/^https?:\/\//i.test(redirect) && !redirect.startsWith('//')) {
    return redirect;
  }

  const trackId = params.get('id') || params.get('track') || params.get('trackId');
  if (trackId) {
    return `${getPagePath('syllabus.html')}?id=${encodeURIComponent(trackId)}`;
  }

  if (user && user.role === 'admin') {
    return getPagePath('stats.html');
  }
  return getPagePath('courses.html');
}

function showFieldError(inputEl, errorId, text) {
  const errorEl = document.getElementById(errorId);
  if (errorEl) errorEl.textContent = text;
  if (inputEl) inputEl.setAttribute('aria-invalid', 'true');
}

function clearFieldError(inputEl, errorId) {
  const errorEl = document.getElementById(errorId);
  if (errorEl) errorEl.textContent = '';
  if (inputEl) inputEl.removeAttribute('aria-invalid');
}

function showFormStatus(type, text) {
  formStatus.textContent = text;
  formStatus.className = `form-status ${type === 'success' ? 'is-success' : 'is-error'}`;
  formStatus.hidden = false;
}

function clearMessages() {
  clearFieldError(nameInput, 'name-error');
  clearFieldError(emailInput, 'email-error');
  clearFieldError(passwordInput, 'password-error');
  clearFieldError(confirmInput, 'confirm-password-error');
  formStatus.textContent = '';
  formStatus.className = 'form-status';
  formStatus.hidden = true;
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isStrongPassword(value) {
  return value.length >= 8 && /[a-zA-Z]/.test(value) && /[0-9]/.test(value);
}

function setMode(registerMode) {
  isRegisterMode = registerMode;

  nameGroup.hidden = !registerMode;
  confirmGroup.hidden = !registerMode;
  demoBox.hidden = registerMode;

  loginTab.classList.toggle('active', !registerMode);
  registerTab.classList.toggle('active', registerMode);
  loginTab.setAttribute('aria-selected', String(!registerMode));
  registerTab.setAttribute('aria-selected', String(registerMode));
  loginTab.tabIndex = registerMode ? -1 : 0;
  registerTab.tabIndex = registerMode ? 0 : -1;

  authHeading.textContent = registerMode ? 'Create your account' : 'Welcome back';
  authSubtitle.textContent = registerMode
    ? 'Register as a student to enroll in tracks and submit labs.'
    : 'Sign in to follow courses, take quizzes, and submit labs.';

  passwordInput.setAttribute('autocomplete', registerMode ? 'new-password' : 'current-password');
  passwordInput.placeholder = registerMode ? 'At least 8 chars (letters & numbers)' : 'Enter your password';
  submitBtn.textContent = registerMode ? 'Create account' : 'Sign in';

  clearMessages();
}

function checkExistingSession() {
  const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  if (!currentUser) {
    sessionBanner.hidden = true;
    return;
  }

  sessionBannerText.textContent = `Signed in as ${currentUser.name} (${currentUser.role}).`;
  sessionContinueLink.href = getSafeReturnUrl(currentUser);
  sessionBanner.hidden = false;
}

async function bootLoginPage() {
  setViewState('loading');

  try {
    await initData();
    const users = getUsers();

    if (!Array.isArray(users) || users.length === 0) {
      setViewState('empty');
      return;
    }

    setViewState('ready');
    checkExistingSession();

    const params = new URLSearchParams(window.location.search);
    setMode(params.get('mode') === 'register');
  } catch (err) {
    errorBoxText.textContent =
      (err && err.message) || 'Failed to load portal data. Please check your connection and retry.';
    setViewState('error');
  }
}

/* Tab clicks & keyboard navigation (ArrowLeft / ArrowRight) */
loginTab.addEventListener('click', () => setMode(false));
registerTab.addEventListener('click', () => setMode(true));

[loginTab, registerTab].forEach((tab) => {
  tab.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const nextIsRegister = tab === loginTab;
      setMode(nextIsRegister);
      (nextIsRegister ? registerTab : loginTab).focus();
    }
  });
});

/* Clear field error while typing */
nameInput.addEventListener('input', () => clearFieldError(nameInput, 'name-error'));
emailInput.addEventListener('input', () => clearFieldError(emailInput, 'email-error'));
passwordInput.addEventListener('input', () => clearFieldError(passwordInput, 'password-error'));
confirmInput.addEventListener('input', () => clearFieldError(confirmInput, 'confirm-password-error'));

/* Show / hide password */
togglePassBtn.addEventListener('click', () => {
  const showing = passwordInput.type === 'text';
  const nextType = showing ? 'password' : 'text';
  passwordInput.type = nextType;
  confirmInput.type = nextType;
  togglePassBtn.textContent = showing ? 'Show' : 'Hide';
  togglePassBtn.setAttribute('aria-pressed', String(!showing));
  togglePassBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
});

/* Demo account autofill */
document.querySelectorAll('.demo-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    setMode(false);
    emailInput.value = btn.dataset.email || '';
    passwordInput.value = btn.dataset.pass || '';
    clearMessages();
    submitBtn.focus();
  });
});

/* Retry & empty-state actions */
retryLoadBtn.addEventListener('click', () => {
  bootLoginPage();
});

emptyRegisterBtn.addEventListener('click', () => {
  setViewState('ready');
  setMode(true);
  nameInput.focus();
});

sessionLogoutBtn.addEventListener('click', () => {
  localStorage.removeItem('portal_session');
  sessionBanner.hidden = true;
  emailInput.focus();
});

/* Submit handler */
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessages();

  let firstInvalid = null;
  const emailVal = emailInput.value.trim();
  const passwordVal = passwordInput.value;

  if (isRegisterMode && nameInput.value.trim().length < 2) {
    showFieldError(nameInput, 'name-error', 'Please enter your full name (at least 2 characters).');
    firstInvalid = firstInvalid || nameInput;
  }

  if (!isValidEmail(emailVal)) {
    showFieldError(emailInput, 'email-error', 'Please enter a valid email address.');
    firstInvalid = firstInvalid || emailInput;
  }

  if (isRegisterMode) {
    if (!isStrongPassword(passwordVal)) {
      showFieldError(passwordInput, 'password-error', PASSWORD_RULE_MSG);
      firstInvalid = firstInvalid || passwordInput;
    }
    if (confirmInput.value === '') {
      showFieldError(confirmInput, 'confirm-password-error', 'Please confirm your password.');
      firstInvalid = firstInvalid || confirmInput;
    } else if (confirmInput.value !== passwordVal) {
      showFieldError(confirmInput, 'confirm-password-error', 'Passwords do not match.');
      firstInvalid = firstInvalid || confirmInput;
    }
  } else if (passwordVal === '') {
    showFieldError(passwordInput, 'password-error', 'Please enter your password.');
    firstInvalid = firstInvalid || passwordInput;
  }

  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  submitBtn.disabled = true;
  const originalLabel = submitBtn.textContent;
  submitBtn.textContent = isRegisterMode ? 'Creating account...' : 'Signing in...';

  try {
    await initData();
    const result = isRegisterMode
      ? register(nameInput.value, emailVal, passwordVal)
      : login(emailVal, passwordVal);

    if (!result.ok) {
      if (isRegisterMode && result.error.toLowerCase().includes('email')) {
        showFieldError(emailInput, 'email-error', result.error);
        emailInput.focus();
      } else {
        showFormStatus('error', result.error);
      }
      return;
    }

    const destination = getSafeReturnUrl(result.user);
    showFormStatus(
      'success',
      isRegisterMode
        ? `Account created! Welcome, ${result.user.name}. Redirecting...`
        : `Welcome back, ${result.user.name}! Redirecting...`
    );

    setTimeout(() => {
      window.location.href = destination;
    }, 500);
  } catch {
    showFormStatus('error', 'Something went wrong while signing in. Please try again.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = originalLabel;
  }
});

bootLoginPage();
