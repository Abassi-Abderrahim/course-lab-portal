const SESSION_KEY = "portal_session";

function getPagePath(page) {
  const inPages = window.location.pathname.includes("/pages/");
  if (page === "index.html") {
    return inPages ? "../index.html" : "./index.html";
  }
  return inPages ? `./${page}` : `./pages/${page}`;
}

function getCurrentUser() {
  const raw = localStorage.getItem(SESSION_KEY);
  return raw ? JSON.parse(raw) : null;
}

function setCurrentUser(user) {
  const safeUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(safeUser));
  return safeUser;
}

function login(email, password) {
  const cleanEmail = email.trim().toLowerCase();
  const users = getUsers();
  const found = users.find(
    u => u.email.toLowerCase() === cleanEmail && u.password === password
  );

  if (!found) {
    return { ok: false, error: "Invalid email or password." };
  }

  const user = setCurrentUser(found);
  return { ok: true, user };
}

function register(name, email, password) {
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  const users = getUsers();

  if (users.some(u => u.email.toLowerCase() === cleanEmail)) {
    return { ok: false, error: "This email is already registered." };
  }

  const newUser = {
    id: "u" + Date.now(),
    name: cleanName,
    email: cleanEmail,
    password: password,
    role: "student"
  };

  users.push(newUser);
  saveUsers(users);

  const user = setCurrentUser(newUser);
  return { ok: true, user };
}

function logout() {
  localStorage.removeItem(SESSION_KEY);
  window.location.href = getPagePath("index.html");
}

function requireAuth(allowedRoles = []) {
  const user = getCurrentUser();

  if (!user) {
    window.location.href = getPagePath("login.html");
    return null;
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    window.location.href = getPagePath("access-denied.html");
    return null;
  }

  return user;
}