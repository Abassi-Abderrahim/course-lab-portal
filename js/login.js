const loginTab = document.getElementById('tab-login');
const registerTab = document.getElementById('tab-register');
const registerFields = document.getElementById('register-fields');
const confirmPasswordFields = document.getElementById('confirm-password-fields');
const submitBtn = document.getElementById('submit-btn');
const form = document.getElementById('auth-form');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const togglePassBtn = document.getElementById('toggle-pass');
const message = document.getElementById('form-message');
const demoBox = document.getElementById('demo-box');

const PASSWORD_RULE_MSG = 'Use at least 8 characters, with letters and numbers.';
let isRegisterMode = false;

// Apply saved theme if user toggled dark mode on another page
const savedTheme = localStorage.getItem('portal_theme') || localStorage.getItem('theme');
if (savedTheme === 'dark') {
  document.documentElement.setAttribute('data-theme', 'dark');
}

// Preload JSON data into localStorage
initData().catch(() => {
  message.textContent = 'Failed to load portal data. Please refresh.';
});

function getNameInput() {
  return document.getElementById('name');
}

function getConfirmPasswordInput() {
  return document.getElementById('confirm-password');
}

function showError(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function clearMessages() {
  document.querySelectorAll('.error').forEach((e) => {
    e.textContent = '';
  });
  message.textContent = '';
  message.classList.remove('is-success');
}

function isStrongPassword(value) {
  return value.length >= 8 && /[a-zA-Z]/.test(value) && /[0-9]/.test(value);
}

function redirectAfterAuth(user) {
  const trackId = new URLSearchParams(window.location.search).get('id');

  if (user.role === 'admin') {
    window.location.href = getPagePath('stats.html');
  } else if (trackId) {
    window.location.href = `${getPagePath('syllabus.html')}?id=${encodeURIComponent(trackId)}`;
  } else {
    window.location.href = getPagePath('courses.html');
  }
}

function showRegister(isRegister) {
  isRegisterMode = isRegister;

  if (isRegister) {
    registerFields.innerHTML = `
      <div class="field-group">
        <label for="name">Full name</label>
        <div class="input-wrap">
          <svg class="input-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm0 2c-4.42 0-8 2.01-8 4.5V20h16v-1.5c0-2.49-3.58-4.5-8-4.5z"/>
          </svg>
          <input type="text" id="name" placeholder="Example: Lina Benali" autocomplete="name" aria-describedby="name-error">
        </div>
        <small class="error" id="name-error" role="alert"></small>
      </div>
    `;

    confirmPasswordFields.innerHTML = `
      <div class="field-group">
        <label for="confirm-password">Confirm password</label>
        <div class="input-wrap has-toggle">
          <input
            type="${passwordInput.type}"
            id="confirm-password"
            placeholder="Re-enter your password"
            autocomplete="new-password"
            aria-describedby="confirm-password-error"
          >
        </div>
        <small class="error" id="confirm-password-error" role="alert"></small>
      </div>
    `;
  } else {
    registerFields.innerHTML = '';
    confirmPasswordFields.innerHTML = '';
  }

  if (demoBox) {
    demoBox.style.display = isRegister ? 'none' : 'block';
  }

  passwordInput.setAttribute(
    'autocomplete',
    isRegister ? 'new-password' : 'current-password'
  );
  passwordInput.placeholder = isRegister ? 'Example: abcdefg8' : 'Enter your password';
  loginTab.classList.toggle('active', !isRegister);
  registerTab.classList.toggle('active', isRegister);
  loginTab.setAttribute('aria-selected', String(!isRegister));
  registerTab.setAttribute('aria-selected', String(isRegister));
  submitBtn.textContent = isRegister ? 'Create account' : 'Sign in';
  clearMessages();
}

async function handleLogin() {
  await initData();
  const result = login(emailInput.value, passwordInput.value);

  if (!result.ok) {
    message.textContent = result.error;
    return;
  }

  message.textContent = 'Signed in! Redirecting...';
  message.classList.add('is-success');

  setTimeout(() => {
    redirectAfterAuth(result.user);
  }, 350);
}

async function handleRegister() {
  await initData();
  const nameInput = getNameInput();
  const result = register(
    nameInput ? nameInput.value : '',
    emailInput.value,
    passwordInput.value
  );

  if (!result.ok) {
    showError('email-error', result.error);
    return;
  }

  message.textContent = 'Account created! Redirecting...';
  message.classList.add('is-success');

  setTimeout(() => {
    redirectAfterAuth(result.user);
  }, 350);
}

loginTab.addEventListener('click', () => showRegister(false));
registerTab.addEventListener('click', () => showRegister(true));

document.querySelectorAll('.demo-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    showRegister(false);
    emailInput.value = btn.dataset.email || '';
    passwordInput.value = btn.dataset.pass || '';
    clearMessages();
  });
});

togglePassBtn?.addEventListener('click', () => {
  const isVisible = passwordInput.type === 'text';
  const nextType = isVisible ? 'password' : 'text';
  passwordInput.type = nextType;

  const confirmInput = getConfirmPasswordInput();
  if (confirmInput) confirmInput.type = nextType;

  togglePassBtn.setAttribute('aria-pressed', String(!isVisible));
  togglePassBtn.setAttribute('aria-label', isVisible ? 'Show password' : 'Hide password');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessages();
  let valid = true;

  const nameInput = getNameInput();
  if (isRegisterMode && (!nameInput || nameInput.value.trim() === '')) {
    showError('name-error', 'Please enter your name.');
    valid = false;
  }

  if (!emailInput.value.trim().includes('@')) {
    showError('email-error', 'Please enter a valid email.');
    valid = false;
  }

  const password = passwordInput.value;
  if (isRegisterMode) {
    if (!isStrongPassword(password)) {
      showError('password-error', PASSWORD_RULE_MSG);
      valid = false;
    }

    const confirmInput = getConfirmPasswordInput();
    if (!confirmInput || confirmInput.value === '') {
      showError('confirm-password-error', 'Please confirm your password.');
      valid = false;
    } else if (confirmInput.value !== password) {
      showError('confirm-password-error', 'Passwords do not match.');
      valid = false;
    }
  } else if (password === '') {
    showError('password-error', 'Please enter your password.');
    valid = false;
  }

  if (!valid) return;

  submitBtn.disabled = true;
  const prevText = submitBtn.textContent;
  submitBtn.textContent = isRegisterMode ? 'Creating...' : 'Signing in...';

  try {
    if (isRegisterMode) await handleRegister();
    else await handleLogin();
  } catch {
    message.textContent = 'Something went wrong. Please try again.';
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = prevText;
  }
});