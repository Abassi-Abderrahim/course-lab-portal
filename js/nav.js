const THEME_KEY = "portal_theme";

const LOGO_ICON = `<svg width="32" height="32" viewBox="0 0 36 36" fill="none"><defs><linearGradient id="portalLogoGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#8B5CF6"/><stop offset="100%" stop-color="#6D28D9"/></linearGradient></defs><rect width="36" height="36" rx="10" fill="url(#portalLogoGrad)"/><path d="M12.5 20.5 Q15.25 19.3 18 20.5 T23.5 20.5 L25.5 24 Q26.2 25.5 24.5 25.5 H11.5 Q9.8 25.5 10.5 24 Z" fill="rgba(255, 255, 255, 0.35)"/><path d="M14 9 H22" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/><path d="M16 9 V14.5 L10.2 24.2 Q9.2 26 11.2 26 H24.8 Q26.8 26 25.8 24.2 L20 14.5 V9" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="15.8" cy="23" r="1.2" fill="#FFFFFF"/><circle cx="19.6" cy="23.6" r="0.9" fill="#FFFFFF"/></svg>`;

const MOON_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;

const SUN_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;

const HAMBURGER_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>`;

const CLOSE_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;

function getSavedTheme() {
  return localStorage.getItem(THEME_KEY) || "light";
}

function applyTheme(theme) {
  if (theme === "dark") {
    document.documentElement.setAttribute("data-theme", "dark");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
  localStorage.setItem(THEME_KEY, theme);

  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) {
    themeBtn.innerHTML = theme === "dark" ? SUN_ICON : MOON_ICON;
  }
}

function toggleTheme() {
  const next = getSavedTheme() === "dark" ? "light" : "dark";
  applyTheme(next);
}

applyTheme(getSavedTheme());

function getCurrentPageName() {
  const name = window.location.pathname.split("/").pop();
  return name || "index.html";
}

function getNavLinks(user) {
  if (!user) {
    return [
      { label: "Home", page: "index.html" },
      { label: "Tracks", page: "tracks.html" }
    ];
  }

  if (user.role === "admin") {
    return [
      { label: "Home", page: "index.html" },
      { label: "Tracks", page: "tracks.html" },
      { label: "Course Builder", page: "course-builder.html" },
      { label: "Submissions", page: "submissions.html" },
      { label: "Stats", page: "stats.html" }
    ];
  }

  return [
    { label: "Home", page: "index.html" },
    { label: "Tracks", page: "tracks.html" },
    { label: "My Courses", page: "courses.html" },
    { label: "History", page: "history.html" }
  ];
}

function renderNavbar() {
  const container = document.getElementById("navbar");
  if (!container) return;

  const user = getCurrentUser();
  const currentPage = getCurrentPageName();
  const links = getNavLinks(user);
  const currentTheme = getSavedTheme();

  const linksHtml = links
    .map(link => {
      const activeClass = currentPage === link.page ? "active" : "";
      return `<li><a href="${getPagePath(link.page)}" class="${activeClass}">${link.label}</a></li>`;
    })
    .join("");

  const authHtml = user
    ? `<li><span class="tag">${user.name}</span></li>
       <li><button type="button" id="logout-btn" class="btn btn-secondary">Logout</button></li>`
    : `<li><a href="${getPagePath("login.html")}" class="btn btn-primary">Login</a></li>`;

  container.innerHTML = `
    <header class="navbar">
      <div class="container">
        <a href="${getPagePath("index.html")}" class="nav-brand">${LOGO_ICON}<span>CourseLab Portal</span></a>
        <ul id="nav-links" class="nav-links">
          ${linksHtml}
          ${authHtml}
        </ul>
        <div class="nav-controls">
          <button type="button" id="theme-toggle" class="icon-btn" aria-label="Toggle theme">
            ${currentTheme === "dark" ? SUN_ICON : MOON_ICON}
          </button>
          <button type="button" id="nav-toggle" class="icon-btn nav-toggle" aria-label="Toggle menu">
            ${HAMBURGER_ICON}
          </button>
        </div>
      </div>
    </header>
  `;

  const toggleBtn = document.getElementById("nav-toggle");
  const navList = document.getElementById("nav-links");
  if (toggleBtn && navList) {
    toggleBtn.addEventListener("click", () => {
      const isOpen = navList.classList.toggle("open");
      toggleBtn.innerHTML = isOpen ? CLOSE_ICON : HAMBURGER_ICON;
    });
  }

  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) {
    themeBtn.addEventListener("click", toggleTheme);
  }

  const logoutBtn = document.getElementById("logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", logout);
  }
}

function renderFooter() {
  const container = document.getElementById("footer");
  if (!container) return;

  container.innerHTML = `
    <footer class="footer">
      <div class="container">
        <p>&copy; 2026 CourseLab Portal</p>
      </div>
    </footer>
  `;
}

document.addEventListener("DOMContentLoaded", () => {
  renderNavbar();
  renderFooter();
});