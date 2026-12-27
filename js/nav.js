const THEME_KEY = "portal_theme";

const LOGO_ICON = `<svg width="32" height="32" viewBox="0 0 36 36" fill="none"><defs><linearGradient id="portalLogoGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#8B5CF6"/><stop offset="100%" stop-color="#6D28D9"/></linearGradient></defs><rect width="36" height="36" rx="10" fill="url(#portalLogoGrad)"/><path d="M12.5 20.5 Q15.25 19.3 18 20.5 T23.5 20.5 L25.5 24 Q26.2 25.5 24.5 25.5 H11.5 Q9.8 25.5 10.5 24 Z" fill="rgba(255, 255, 255, 0.35)"/><path d="M14 9 H22" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/><path d="M16 9 V14.5 L10.2 24.2 Q9.2 26 11.2 26 H24.8 Q26.8 26 25.8 24.2 L20 14.5 V9" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="15.8" cy="23" r="1.2" fill="#FFFFFF"/><circle cx="19.6" cy="23.6" r="0.9" fill="#FFFFFF"/></svg>`;

const MOON_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;

const SUN_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;

const HAMBURGER_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>`;

const CLOSE_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
(() => {
  const FAVICON_URI =
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#6d28d9"/><path d="M12 8h8M14 8v5.5L9.5 22a1.5 1.5 0 0 0 1.3 2.2h10.4a1.5 1.5 0 0 0 1.3-2.2L18 13.5V8" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    );

  const ensureFavicon = () => {
    let link = document.querySelector('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.append(link);
    }
    link.type = "image/svg+xml";
    link.href = FAVICON_URI;
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ensureFavicon, {
      once: true,
    });
  } else {
    ensureFavicon();
  }
})();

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
      { label: "Tracks", page: "tracks.html" },
    ];
  }

  if (user.role === "admin") {
    return [
      { label: "Home", page: "index.html" },
      { label: "Tracks", page: "tracks.html" },
      { label: "My Courses", page: "courses.html" },
      { label: "Course Builder", page: "course-builder.html" },
      { label: "Submissions", page: "submissions.html" },
      { label: "Stats", page: "stats.html" },
    ];
  }

  return [
    { label: "Home", page: "index.html" },
    { label: "Tracks", page: "tracks.html" },
    { label: "My Courses", page: "courses.html" },
    { label: "Submit Lab", page: "task_submission_student.html" },
    { label: "History", page: "history.html" },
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
    .map((link) => {
      const activeClass = currentPage === link.page ? "active" : "";
      return `<li><a href="${getPagePath(link.page)}" class="${activeClass}">${link.label}</a></li>`;
    })
    .join("");

  const authHtml = user
    ? `<li><button type="button" id="logout-btn" class="btn btn-secondary">Logout</button></li>`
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
(() => {
  const LOGOUT_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>`;

  function openLogoutModal(onConfirm) {
    let modal = document.getElementById("logoutConfirmModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "logoutConfirmModal";
      modal.className = "logout-modal-backdrop";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.setAttribute("aria-labelledby", "logoutModalTitle");
      modal.innerHTML = `
        <div class="logout-modal-card">
          <div class="logout-modal-icon">${LOGOUT_ICON}</div>
          <h3 id="logoutModalTitle">Sign Out</h3>
          <p>Are you sure you want to log out of your CourseLab Portal session?</p>
          <div class="logout-modal-actions">
            <button type="button" class="logout-modal-cancel" id="logoutCancelBtn">Stay Signed In</button>
            <button type="button" class="logout-modal-confirm" id="logoutConfirmBtn">Log Out</button>
          </div>
        </div>`;
      document.body.append(modal);
    }

    const close = () => {
      modal.hidden = true;
      document.removeEventListener("keydown", onKey);
    };
    const onKey = (ev) => {
      if (ev.key === "Escape") close();
    };

    modal.hidden = false;
    document.addEventListener("keydown", onKey);
    modal.onclick = (ev) => {
      if (ev.target === modal) close();
    };
    document.getElementById("logoutCancelBtn").onclick = close;
    document.getElementById("logoutConfirmBtn").onclick = () => {
      close();
      onConfirm();
    };
    document.getElementById("logoutCancelBtn").focus();
  }

  document.addEventListener(
    "click",
    (e) => {
      const target = e.target.closest(
        "#logout-btn, [data-logout], #signOut, .side-docked-logout",
      );
      if (!target) return;

      if (target.dataset.confirmedLogout === "true") {
        delete target.dataset.confirmedLogout;
        return;
      }

      const label = target.textContent.trim().toLowerCase();
      const isLogoutEl =
        target.id === "logout-btn" ||
        target.id === "signOut" ||
        target.classList.contains("side-docked-logout") ||
        target.hasAttribute("data-logout") ||
        label === "logout" ||
        label === "sign out";

      if (!isLogoutEl) return;

      e.preventDefault();
      e.stopImmediatePropagation();

      openLogoutModal(() => {
        if (typeof window.logout === "function") {
          window.logout();
          return;
        }
        target.dataset.confirmedLogout = "true";
        target.click();
      });
    },
    true,
  );
})();

function renderSidebar() {
  const user = getCurrentUser();
if (!user) return;

  const side = document.createElement("aside");
  side.className = "app-side";
  side.innerHTML = `
    <div class="app-side-profile">
      <div class="app-side-avatar"></div>
      <strong></strong>
      <small></small>
    </div>
    <div class="app-side-dock">
      <nav class="app-side-links"></nav>
      <div class="app-side-footer">
        <button type="button" class="app-side-logout" data-logout>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
          <span>Logout</span>
        </button>
      </div>
    </div>`;

  const parts = user.name.trim().split(/\s+/);
  const hasTitle = parts.length > 1 && /^(prof|professor|dr|mr|mrs|ms)\.?$/i.test(parts[0]);
  side.querySelector(".app-side-avatar").textContent =
    (hasTitle ? parts.slice(1) : parts).map(p => p[0]).join("").slice(0, 2).toUpperCase();
  side.querySelector("strong").textContent = user.name;
  side.querySelector("small").textContent = user.role || "student";

  const nav = side.querySelector("nav");
  const icons = {
    "index.html": '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    "tracks.html": '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    "syllabus.html": '<path d="M12 6c-2-1.5-5-2-9-1v13c4-1 7-.5 9 1 2-1.5 5-2 9-1V5c-4-1-7-.5-9 1z"/><path d="M12 6v13"/>',
    "courses.html": '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 3 9 3 12 0v-5"/><path d="M22 9v6"/>',
    "history.html": '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 13l2 2 4-4"/>',
    "course-builder.html": '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
    "submissions.html": '<path d="M4 13l3-8h10l3 8v6H4z"/><path d="M4 13h5l1 3h4l1-3h5"/>',
    "task_submission_student.html": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><polyline points="9 15 12 12 15 15"/>',
    "stats.html": '<path d="M5 20V10M12 20V4M19 20v-7"/>'
  };
  getNavLinks(user).forEach(link => {
    const a = document.createElement("a");
    a.href = getPagePath(link.page);
    a.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[link.page] || ""}</svg><span>${link.label}</span>`;
    if (link.page === getCurrentPageName()) a.className = "active";
    nav.append(a);
  });

  document.body.append(side);
  document.body.classList.add("has-app-side");

  const header = document.getElementById("navbar");
  if (header) {
    const update = () => {
      const bottom = header.getBoundingClientRect().bottom;
      side.style.top = Math.max(bottom, 0) + "px";
      side.classList.toggle("show-links", bottom <= 36);
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
  }
   }
document.addEventListener("DOMContentLoaded", () => {
  renderNavbar();
  setupMobileNavbar(); 
  renderSidebar();
  renderFooter();
});

function setupMobileNavbar() {
  const header = document.getElementById("navbar");
  if (!header) return;
  let lastY = window.scrollY;

  window.addEventListener("scroll", () => {
    const y = window.scrollY;
    if (Math.abs(y - lastY) < 8) return;
    const menuOpen = header.querySelector(".nav-links.open");
    header.classList.toggle("nav-hidden", !menuOpen && y > lastY && y > header.offsetHeight);
    lastY = y;
  }, { passive: true });
}