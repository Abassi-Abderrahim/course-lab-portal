function redirectForUser(user) {
  const page = user.role === "admin" ? "stats.html" : "tracks.html";
  window.location.href = getPagePath(page);
}

function setMessage(message, isError = true) {
  const target = document.getElementById("auth-message");
  target.textContent = message;
  target.className = message
    ? `auth-message ${isError ? "state-error" : "state-success"}`
    : "auth-message";
}

function switchMode(mode) {
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  const loginTab = document.getElementById("login-tab");
  const registerTab = document.getElementById("register-tab");

  const isLogin = mode === "login";
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  loginTab.classList.toggle("active", isLogin);
  registerTab.classList.toggle("active", !isLogin);
  loginTab.setAttribute("aria-selected", String(isLogin));
  registerTab.setAttribute("aria-selected", String(!isLogin));
  setMessage("");
}

function handleLogin(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const result = login(data.get("email"), data.get("password"));

  if (!result.ok) {
    setMessage(result.error);
    return;
  }

  setMessage("Signed in successfully. Redirecting...", false);
  window.setTimeout(() => redirectForUser(result.user), 300);
}

function handleRegister(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const password = data.get("password");
  const name = data.get("name").trim();

  if (name.length < 2) {
    setMessage("Name must be at least 2 characters.");
    return;
  }

  if (password !== data.get("confirmPassword")) {
    setMessage("Passwords do not match.");
    return;
  }

  if (password.length < 6) {
    setMessage("Password must be at least 6 characters.");
    return;
  }

  const result = register(name, data.get("email"), password);
  if (!result.ok) {
    setMessage(result.error);
    return;
  }

  setMessage("Account created successfully. Redirecting...", false);
  window.setTimeout(() => redirectForUser(result.user), 300);
}

document.addEventListener("DOMContentLoaded", async () => {
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  const loginTab = document.getElementById("login-tab");
  const registerTab = document.getElementById("register-tab");

  loginTab.addEventListener("click", () => switchMode("login"));
  registerTab.addEventListener("click", () => switchMode("register"));
  loginForm.addEventListener("submit", handleLogin);
  registerForm.addEventListener("submit", handleRegister);

  try {
    await initData();
    const user = getCurrentUser();
    if (user) redirectForUser(user);
  } catch (error) {
    console.error(error);
    setMessage("Could not load account data. Open the project with Live Server and reload.");
  }
});
