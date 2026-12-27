(() => {
  "use strict";

  const CONFIG = {
    links: { catalog: "tracks.html", syllabus: "syllabus.html" },
    lessonPage: "", // empty = inline video theater
    quizPage: "",   // teammate quiz page (if window.onOpenQuizSlot is not set)
    devRole: "", // test without login, localhost only: "admin", "student" or "" (off)
  };
  const PROGRESS_KEY = "courselab_completed_lessons_v1";

  const LOGOUT_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>`;

  let activeCourseId = null;
  let courseFilter = "all";
  let historyExpanded = false;
  let instructorTab = "cohort";
  let editingLessonId = null;
  let editingTrackId = null;
  let allCourses = [];
  let currentUser = null;
  let currentTracks = [];
  let currentEnrollments = [];
  let currentSubmissions = [];

  // ---------- Helpers ----------
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c]);
  const nid = (v) => String(v ?? "").trim();
  const low = (v) => nid(v).toLowerCase();
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const isAdmin = (u) => low(u?.role) === "admin";
  const isQuiz = (l) => ["quiz", "quizzes", "exam", "test"].includes(low(l?.type));
  const typeLabel = (l) =>
    isQuiz(l) ? "Quiz" : { lab: "Lab", reading: "Reading" }[low(l?.type)] || "Lesson";
  const call = (name, ...args) =>
    typeof window[name] === "function" ? window[name](...args) : undefined;
  const scrollTo = (el) => el?.scrollIntoView({ behavior: "smooth", block: "nearest" });

  function pagePath(page) {
    if (!page) return "#";
    if (typeof window.getPagePath === "function") return window.getPagePath(page);
    const inPages = location.pathname.includes("/pages/");
    if (page === "index.html") return inPages ? "../index.html" : "./index.html";
    return inPages ? `./${page}` : `./pages/${page}`;
  }

  function syllabusUrl(trackId) {
    const base = pagePath(CONFIG.links.syllabus || "syllabus.html");
    if (base === "#") return "#";
    const url = new URL(base, location.href);
    if (trackId) {
      url.searchParams.set("id", nid(trackId));
      url.searchParams.set("trackId", nid(trackId));
    }
    return url.href;
  }

  function confirmLogout(fn) {
    return (e) => {
      if (e) e.preventDefault();

      let modal = $("logoutConfirmModal");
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
      $("logoutCancelBtn").onclick = close;
      $("logoutConfirmBtn").onclick = () => {
        close();
        if (typeof fn === "function") fn();
      };

      $("logoutCancelBtn").focus();
    };
  }

  function performLogout() {
    if (typeof window.logout === "function") {
      window.logout();
      return;
    }
    const fallback = document.querySelector("#navbar #logout-btn, #navbar [data-logout]");
    if (fallback) {
      fallback.dataset.confirmedLogout = "true";
      fallback.click();
    }
  }

  function setupLogoutInterception() {
    document.addEventListener(
      "click",
      (e) => {
        const target = e.target.closest("#logout-btn, [data-logout], #signOut, .side-docked-logout");
        if (!target) return;

        if (target.dataset.confirmedLogout === "true") {
          delete target.dataset.confirmedLogout;
          return;
        }

        const label = low(target.textContent);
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

        confirmLogout(() => {
          if (target.classList.contains("side-docked-logout")) {
            performLogout();
            return;
          }
          if (typeof window.logout === "function") {
            window.logout();
            return;
          }
          target.dataset.confirmedLogout = "true";
          target.click();
        })(e);
      },
      true
    );
  }

  function lessonUrl(page, course, lesson) {
    const url = new URL(pagePath(page), location.href);
    url.searchParams.set("trackId", course.track.id);
    url.searchParams.set("lessonId", lesson.id);
    return url.href;
  }

  function prereqText(p) {
    const list = Array.isArray(p) ? p : [p];
    return list.map(nid).filter(Boolean).join(", ") || "None";
  }

  function allLessons(track) {
    return (Array.isArray(track?.modules) ? track.modules : [])
      .flatMap((m, mi) => (m.lessons || []).map((l, li) => ({
        ...l,
        moduleId: m.id || `mod_${mi}`,
        moduleTitle: m.title || `Module ${mi + 1}`,
        _order: l.order ?? li,
      })))
      .sort((a, b) => a._order - b._order);
  }

  const YT = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/;

  function videoEmbed(lesson) {
    const raw = lesson.videoUrl || lesson.video || lesson.embedUrl || lesson.url || "";
    const yt = lesson.youtubeId || raw.match(YT)?.[1];
    if (yt) return { type: "iframe", src: `https://www.youtube.com/embed/${encodeURIComponent(yt)}?autoplay=1&rel=0` };
    if (!raw || /^\s*(javascript|data|vbscript):/i.test(raw)) return null;
    const vimeo = raw.match(/vimeo\.com\/(\d+)/);
    if (vimeo) return { type: "iframe", src: `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1` };
    if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(raw)) return { type: "video", src: raw };
    return { type: "iframe", src: raw };
  }

  // ---------- User and progress ----------
  function resolveUser(users) {
    const session = typeof getCurrentUser === "function" ? getCurrentUser() : null;
    if (session) {
      const id = nid(session.id), email = low(session.email);
      return users.find((u) => (id && nid(u.id) === id) || (email && low(u.email) === email)) || session;
    }
    const local = ["localhost", "127.0.0.1"].includes(location.hostname);
    return local && CONFIG.devRole ? users.find((u) => low(u.role) === CONFIG.devRole) : null;
  }

  function readStore() {
    try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}"); } catch { return {}; }
  }
  function writeStore(userId, trackId, ids) {
    try {
      const store = readStore();
      store[`${nid(userId)}_${nid(trackId)}`] = ids;
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(store));
    } catch { /* storage full or blocked */ }
  }
  const cleanIds = (ids) => [...new Set((Array.isArray(ids) ? ids : []).map(nid).filter(Boolean))];

  function doneIdsFor(userId, trackId, initial = []) {
    const saved = readStore()[`${nid(userId)}_${nid(trackId)}`];
    if (Array.isArray(saved)) return cleanIds(saved);
    const seed = cleanIds(initial);
    writeStore(userId, trackId, seed);
    return seed;
  }

  function toggleDone(userId, trackId, lessonId, initial) {
    const set = new Set(doneIdsFor(userId, trackId, initial));
    const lid = nid(lessonId);
    set.has(lid) ? set.delete(lid) : set.add(lid);
    const ids = [...set];
    writeStore(userId, trackId, ids);
    if (typeof getEnrollments === "function" && typeof saveEnrollments === "function") {
      currentEnrollments = getEnrollments().map((e) =>
        nid(e.userId) === nid(userId) && nid(e.trackId) === nid(trackId) ? { ...e, doneLessonIds: ids } : e);
      saveEnrollments(currentEnrollments);
    }
    return ids;
  }

  // ---------- Course data ----------
  function studentEnrollments(enrollments, userId) {
    const map = new Map();
    for (const e of enrollments) {
      const tid = nid(e.trackId);
      if (nid(e.userId) !== nid(userId) || !tid) continue;
      const prev = map.get(tid);
      map.set(tid, {
        ...(prev || e),
        userId: nid(userId),
        trackId: tid,
        doneLessonIds: cleanIds([...(prev?.doneLessonIds || []), ...(e.doneLessonIds || [])]),
      });
    }
    return [...map.values()];
  }

  function buildCourse(enrollment, track, adminView = false) {
    const lessons = allLessons(track);
    const base = {
      track, lessons, total: lessons.length, modulesCount: (track.modules || []).length,
      isAdminView: adminView, isEnrolled: true, isLocked: false,
      enrollment: null, enrolledCount: 0, completed: 0, percentage: 0, next: lessons[0] || null,
    };
    if (adminView) {
      base.enrolledCount = new Set(currentEnrollments
        .filter((e) => nid(e.trackId) === nid(track.id)).map((e) => nid(e.userId))).size;
      return base;
    }
    if (!enrollment) return { ...base, isEnrolled: false, isLocked: true };

    const seed = enrollment.initialDoneIds || enrollment.doneLessonIds || [];
    const done = doneIdsFor(enrollment.userId, track.id, seed);
    const completed = lessons.filter((l) => done.includes(nid(l.id))).length;
    return {
      ...base,
      enrolledCount: 1,
      enrollment: { ...enrollment, initialDoneIds: seed, doneLessonIds: done },
      completed,
      percentage: lessons.length ? Math.round((completed / lessons.length) * 100) : 0,
      next: lessons.find((l) => !done.includes(nid(l.id))) || null,
    };
  }

  function applyLocks(courses) {
    let blocker = null;
    for (const c of courses) {
      if (c.isAdminView || !c.isEnrolled) continue;
      c.waitingFor = blocker;
      if (!blocker && c.completed < c.total) blocker = c.track.title;
    }
    return courses;
  }

  function rebuildCourses() {
    if (isAdmin(currentUser)) return currentTracks.map((t) => buildCourse(null, t, true));
    const mine = new Map(studentEnrollments(currentEnrollments, currentUser.id).map((e) => [e.trackId, e]));
    return applyLocks(currentTracks
      .filter((t) => t?.published)
      .map((t) => buildCourse(mine.get(nid(t.id)) || null, t))
      .sort((a, b) => b.isEnrolled - a.isEnrolled));
  }

  // ---------- Admin changes ----------
  function orderTrack(track) {
    let seq = 1;
    const modules = (track.modules || []).map((m, i) => ({
      ...m,
      id: m.id || `mod_${i}`,
      lessons: [...(m.lessons || [])]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((l) => ({ ...l, order: seq++ })),
    }));
    return { ...track, modules };
  }

  function persist(tracks, focusId) {
    if (typeof saveTracks === "function") saveTracks(tracks);
    currentTracks = tracks;
    allCourses = rebuildCourses();
    syncDashboard(focusId || activeCourseId);
    renderConsole();
  }

  const changeTrack = (trackId, fn) =>
    currentTracks.map((t) => (nid(t.id) === nid(trackId) ? orderTrack(fn(orderTrack(t))) : t));

  const mapModules = (track, fn) => ({
    ...track,
    modules: track.modules.map((m) => ({ ...m, lessons: fn(m.lessons) })),
  });

  function updateLesson(trackId, lessonId, { title, type }) {
    editingLessonId = null;
    persist(changeTrack(trackId, (t) => mapModules(t, (ls) => ls.map((l) =>
      nid(l.id) === nid(lessonId) ? { ...l, title: title.trim() || l.title, type: type || l.type } : l))), trackId);
  }

  function deleteLesson(trackId, lessonId) {
    if (!confirm("Delete this lesson?")) return;
    editingLessonId = null;
    closeTheater();
    persist(changeTrack(trackId, (t) => mapModules(t, (ls) =>
      ls.filter((l) => nid(l.id) !== nid(lessonId)))), trackId);
  }

  function moveLesson(trackId, lessonId, step) {
    const tracks = currentTracks.map((track) => {
      if (nid(track.id) !== nid(trackId)) return track;
      const t = orderTrack(track);
      const flat = allLessons(t);
      const from = flat.findIndex((l) => nid(l.id) === nid(lessonId));
      const to = from + step;
      if (from < 0 || to < 0 || to >= flat.length) return track;
      const [moved] = flat.splice(from, 1);
      moved.moduleId = flat[from < to ? to - 1 : to].moduleId;
      flat.splice(to, 0, moved);
      const clean = flat.map(({ moduleTitle, _order, ...l }, i) => ({ ...l, order: i + 1 }));
      return { ...t, modules: t.modules.map((m) => ({
        ...m, lessons: clean.filter((l) => nid(l.moduleId) === nid(m.id)),
      })) };
    });
    persist(tracks, trackId);
  }

  function addLesson(trackId, data) {
    return changeTrack(trackId, (t) => {
      let mod = t.modules.find((m) => nid(m.id) === nid(data.moduleId));
      if (!mod) {
        mod = { id: `mod_${Date.now()}`, title: nid(data.newModuleTitle) || "New Module", lessons: [] };
        t.modules.push(mod);
      }
      const url = nid(data.videoUrl);
      mod.lessons.push({
        id: `l_${Date.now()}`,
        moduleId: mod.id,
        title: nid(data.title),
        type: data.type || "lesson",
        duration: nid(data.duration) || "20 min",
        videoUrl: url,
        youtubeId: url.match(YT)?.[1] || "",
        description: nid(data.description),
        order: allLessons(t).length + 1,
      });
      return t;
    });
  }

  // ---------- History drawer ----------
  function renderHistory(open = historyExpanded) {
    const host = $("timelinePanel");
    if (!host) return;
    historyExpanded = open;
    const btn = host.querySelector('[data-link="history"]');
    if (btn) btn.textContent = open ? "Hide Submission History" : "View Full Submission History";

    let drawer = $("inlineHistoryDrawer");
    if (!open) { if (drawer) drawer.hidden = true; return; }
    if (!drawer) {
      drawer = document.createElement("div");
      drawer.id = "inlineHistoryDrawer";
      drawer.className = "history-drawer";
      btn ? btn.after(drawer) : host.append(drawer);
    }

    const subs = new Map(currentSubmissions
      .filter((s) => nid(s.userId) === nid(currentUser.id))
      .map((s) => [`${nid(s.trackId)}_${nid(s.lessonId)}`, s]));

    const rows = allCourses.filter((c) => c.enrollment).flatMap((c) =>
      c.enrollment.doneLessonIds.map((id) => {
        const lesson = c.lessons.find((l) => nid(l.id) === id);
        if (!lesson) return "";
        const sub = subs.get(`${nid(c.track.id)}_${id}`);
        return `
          <div class="history-row" role="button" tabindex="0" title="Open this item"
            data-track="${esc(c.track.id)}" data-lesson="${esc(id)}">
            <div class="history-row-main">
              <span class="course-code">${esc(nid(c.track.code || c.track.id).toUpperCase())}</span>
              <div>
                <div class="history-row-title">${esc(lesson.title)}</div>
                <div class="history-row-sub">${esc(c.track.title)} · ${esc(sub?.date || "Synced")}</div>
              </div>
            </div>
            <div class="history-row-badges">
              ${typeof sub?.score === "number" ? `<span class="history-score">${sub.score}/20</span>` : ""}
              <span class="course-category">${esc(sub?.status || "completed")}</span>
            </div>
          </div>`;
      })).filter(Boolean);

    drawer.innerHTML = `
      <div class="history-drawer-head">
        <span>Completed Lessons Log</span>
        <strong>${rows.length} ${rows.length === 1 ? "entry" : "entries"}</strong>
      </div>
      ${rows.length ? `<div class="history-drawer-list">${rows.join("")}</div>`
        : `<p class="history-empty">No completed lessons yet.</p>`}`;
    drawer.hidden = false;
    drawer.onclick = (e) => openFromHistory(e.target.closest(".history-row"));
    drawer.onkeydown = (e) => {
      if (!["Enter", " "].includes(e.key) || !e.target.matches(".history-row")) return;
      e.preventDefault();
      openFromHistory(e.target);
    };
  }

  function openFromHistory(row) {
    if (!row) return;
    const { track, lesson } = row.dataset;
    const course = allCourses.find((c) => nid(c.track.id) === nid(track));
    if (!course) return;
    editingLessonId = null;
    closeTheater();
    if ($("search")) $("search").value = "";
    syncDashboard(course.track.id);
    openLesson(course, course.lessons.find((l) => nid(l.id) === lesson));
  }

  // ---------- Instructor console ----------
  function cohortHtml(users) {
    const students = users.filter((u) => low(u.role || "student") === "student");
    if (!students.length) return `<p class="history-empty">No students found.</p>`;
    return `<div class="instructor-list">${students.map((s) => {
      const list = studentEnrollments(currentEnrollments, s.id);
      const lines = list.map((e) => {
        const track = currentTracks.find((t) => nid(t.id) === e.trackId);
        const lessons = track ? allLessons(track) : [];
        const done = doneIdsFor(s.id, e.trackId, e.doneLessonIds);
        const n = lessons.filter((l) => done.includes(nid(l.id))).length;
        const pct = lessons.length ? Math.round((n / lessons.length) * 100) : 0;
        return `<div class="history-row-sub">
          <strong>${esc(nid(track?.code || e.trackId).toUpperCase())}</strong> — ${esc(track?.title || e.trackId)}
          (${n}/${lessons.length} lessons · <strong>${pct}%</strong>)</div>`;
      }).join("");
      return `<article class="instructor-row">
        <div>
          <strong>${esc(s.name)}</strong>
          <span class="history-row-sub"> · ${esc(s.email || s.id)}</span>
          ${lines || `<div class="history-row-sub">Not enrolled in any course yet</div>`}
        </div>
        <span class="course-category">${plural(list.length, "course")}</span>
      </article>`;
    }).join("")}</div>`;
  }

  function tracksHtml(users) {
    const names = new Map(users.map((u) => [nid(u.id), u.name]));
    const levels = ["Beginner", "Intermediate", "Advanced"];

    return `<div class="instructor-list">${currentTracks.map((t) => {
      const id = nid(t.id);
      const who = [...new Set(currentEnrollments
        .filter((e) => nid(e.trackId) === id)
        .map((e) => names.get(nid(e.userId)) || e.userId))];

      if (editingTrackId === id) {
        return `<article class="instructor-row is-editing-track" data-edit-track-box="${esc(id)}">
          <div class="track-edit-grid">
            ${field("Title", `<input name="title" class="instructor-input" value="${esc(t.title)}" required />`)}
            ${field("Topic", `<input name="topic" class="instructor-input" value="${esc(t.topic || "")}" />`)}
            ${field("Level", `<select name="level" class="instructor-input">${levels.map((v) =>
              `<option value="${v}" ${low(t.level) === low(v) ? "selected" : ""}>${v}</option>`).join("")}</select>`)}
            ${field("Duration", `<input name="duration" class="instructor-input" value="${esc(t.duration || "")}" />`)}
            ${field("Prerequisites", `<input name="prerequisites" class="instructor-input" value="${esc(prereqText(t.prerequisites))}" />`, "instructor-field-wide")}
            ${field("Description", `<textarea name="description" class="instructor-textarea" rows="2">${esc(t.description || "")}</textarea>`, "instructor-field-wide")}
          </div>
          <div class="track-edit-actions">
            <button type="button" class="track-action-btn is-danger" data-delete-track="${esc(id)}">Delete Track</button>
            <div class="track-edit-actions-right">
              <button type="button" class="track-action-btn is-ghost" data-cancel-track>Cancel</button>
              <button type="button" class="btn btn-primary" data-save-track="${esc(id)}">Save Changes</button>
            </div>
          </div>
        </article>`;
      }

      const statusClass = t.published ? "is-published" : "is-draft";
      const statusLabel = t.published ? "Published" : "Draft";
      const roster = who.length ? ` · ${esc(who.join(", "))}` : "";

      return `<article class="instructor-row">
        <div>
          <strong>${esc(t.title)}</strong>
          <div class="track-row-meta">
            <span class="track-row-code">${esc(id.toUpperCase())}</span>
            <span>${esc(t.level || "General")}</span>
            <span>·</span>
            <span>${plural(allLessons(t).length, "lesson")}</span>
            <span>·</span>
            <span><strong>${plural(who.length, "student")}</strong>${roster}</span>
          </div>
        </div>
        <div class="track-row-actions">
          <span class="status-badge ${statusClass}">${statusLabel}</span>
          <a class="track-action-btn is-ghost" href="${esc(syllabusUrl(id))}">Syllabus</a>
          <button type="button" class="track-action-btn" data-edit-track="${esc(id)}">Edit</button>
          <label class="track-action-btn is-ghost">${t.image ? "Photo ✓" : "Photo"}
            <input type="file" accept="image/*" data-photo="${esc(id)}" hidden /></label>
          <button type="button" class="track-action-btn is-ghost" data-publish="${esc(id)}">${t.published ? "Unpublish" : "Publish"}</button>
        </div>
      </article>`;
    }).join("")}</div>`;
  }

  const field = (label, control, extra = "") =>
    `<label class="instructor-field ${extra}"><span>${label}</span>${control}</label>`;
  const input = (name, attrs = "") => `<input name="${name}" class="instructor-input" ${attrs} />`;

  function renderPushForm(body) {
    if (!currentTracks.length) {
      body.innerHTML = `<p class="history-empty">No tracks found.</p>`;
      return;
    }
    const selected = currentTracks.find((t) => nid(t.id) === nid(activeCourseId)) || currentTracks[0];
    body.innerHTML = `
      <form class="instructor-form">
        <div class="instructor-form-grid">
          ${field("Track", `<select name="trackId" class="instructor-input">${currentTracks.map((t) =>
            `<option value="${esc(t.id)}" ${t === selected ? "selected" : ""}>${esc(t.title)}</option>`).join("")}</select>`)}
          ${field("Module", `<select name="moduleId" class="instructor-input"></select>`)}
          ${field("New Module Title", input("newModuleTitle"))}
          ${field("Lesson Title", input("title", "required"))}
          ${field("Type", `<select name="type" class="instructor-input"><option value="lesson">Lesson</option><option value="lab">Lab</option><option value="quiz">Quiz</option><option value="reading">Reading</option></select>`)}
          ${field("Duration", input("duration", 'value="20 min"'))}
          ${field("Video / YouTube / MP4 URL", input("videoUrl", 'type="url"'), "instructor-field-wide")}
          ${field("Description", `<textarea name="description" class="instructor-textarea" rows="2"></textarea>`, "instructor-field-wide")}
        </div>
        <div class="instructor-form-actions">
          <button type="submit" class="btn btn-primary">Push Lesson to Track</button>
          <span id="pushLessonFeedback" class="instructor-status" aria-live="polite"></span>
        </div>
      </form>`;

    const form = body.querySelector("form");
    const { trackId, moduleId, newModuleTitle } = form.elements;
    const toggleNew = () => { newModuleTitle.closest("label").hidden = moduleId.value !== "__new__"; };
    const fillModules = () => {
      const t = currentTracks.find((x) => nid(x.id) === nid(trackId.value));
      moduleId.innerHTML = (t?.modules || []).map((m, i) =>
        `<option value="${esc(m.id || `mod_${i}`)}">${esc(m.title)}</option>`).join("") +
        `<option value="__new__">+ Create new module</option>`;
      toggleNew();
    };
    trackId.onchange = fillModules;
    moduleId.onchange = toggleNew;
    fillModules();

    form.onsubmit = (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      if (!data.title.trim()) return;
      persist(addLesson(data.trackId, data), data.trackId);
      if ($("pushLessonFeedback")) $("pushLessonFeedback").textContent = `Pushed "${data.title.trim()}".`;
    };
  }

  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 800 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("This file is not a readable image."));
      };
      img.src = url;
    });
  }

  function renderTrackForm(body) {
    const levels = ["Beginner", "Intermediate", "Advanced"];
    body.innerHTML = `
      <form class="instructor-form">
        <div class="instructor-form-grid">
          ${field("Track Title", input("title", "required"))}
          ${field("Topic", input("topic", 'value="Web"'))}
          ${field("Level", `<select name="level" class="instructor-input">${levels.map((v) => `<option>${v}</option>`).join("")}</select>`)}
          ${field("Duration", input("duration", 'value="4 weeks"'))}
          ${field("Prerequisites", input("prerequisites", 'placeholder="None"'))}
          ${field("First Module Title", input("moduleTitle", 'value="Module 1"'))}
          ${field("Description", `<textarea name="description" class="instructor-textarea" rows="2"></textarea>`, "instructor-field-wide")}
          ${field("Track Photo", input("photo", 'type="file" accept="image/*"'), "instructor-field-wide")}
        </div>
        <div class="instructor-form-actions">
          <label><input type="checkbox" name="published" /> Publish now</label>
          <button type="submit" class="btn btn-primary">Push New Track</button>
          <span class="instructor-status" aria-live="polite"></span>
        </div>
      </form>`;

    const form = body.querySelector("form");
    form.onsubmit = async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      const title = nid(data.title);
      if (!title) return;
      if (currentTracks.some((t) => low(t.title) === low(title))) {
        form.querySelector(".instructor-status").textContent = "A track with this title already exists.";
        return;
      }
      const submit = form.querySelector('[type="submit"]');
      let image = "";
      if (data.photo?.size) {
        submit.disabled = true;
        try {
          image = await shrinkImage(data.photo);
        } catch (error) {
          form.querySelector(".instructor-status").textContent = error.message;
          submit.disabled = false;
          return;
        }
      }
      const last = Math.max(0, ...currentTracks.map((t) => Number(nid(t.id).match(/\d+$/)?.[0] || 0)));
      const id = `t${last + 1}`;
      const track = {
        id, title, image,
        topic: nid(data.topic),
        level: data.level,
        duration: nid(data.duration),
        description: nid(data.description),
        prerequisites: nid(data.prerequisites) || "None",
        published: data.published === "on",
        modules: [{ id: `mod_${Date.now()}`, title: nid(data.moduleTitle) || "Module 1", lessons: [] }],
      };
      courseFilter = "all";
      instructorTab = "push";
      persist([...currentTracks, track], id);
      if ($("pushLessonFeedback")) $("pushLessonFeedback").textContent = `Track "${title}" created. Add its first lesson.`;
    };
  }

  function renderConsole() {
    $("instructorPanel")?.remove();
    const anchor = $("timelinePanel");
    if (!isAdmin(currentUser) || !anchor) return;

    const users = typeof getUsers === "function" ? getUsers() : [];
    const tab = (id, label) =>
      `<button type="button" class="btn ${instructorTab === id ? "btn-primary" : "btn-secondary"} instructor-tab" data-tab="${id}">${label}</button>`;
    const panel = document.createElement("section");
    panel.id = "instructorPanel";
    panel.className = "panel instructor-panel";
    panel.innerHTML = `
      <div class="section-heading">
        <div>
          <h2>Instructor Console</h2>
          <p class="instructor-sub">Monitor students and manage tracks</p>
        </div>
        <div class="instructor-tabs">
          ${tab("cohort", "Students")}${tab("tracks", `Tracks (${currentTracks.length})`)}${tab("push", "Push Lesson")}${tab("newtrack", "New Track")}
        </div>
      </div>
      <div></div>`;
    anchor.before(panel);

    const body = panel.lastElementChild;
    if (instructorTab === "cohort") body.innerHTML = cohortHtml(users);
    else if (instructorTab === "tracks") body.innerHTML = tracksHtml(users);
    else if (instructorTab === "newtrack") renderTrackForm(body);
    else renderPushForm(body);

    panel.onchange = async (e) => {
      const { photo } = e.target.dataset;
      const file = e.target.files?.[0];
      if (!photo || !file) return;
      try {
        const image = await shrinkImage(file);
        persist(currentTracks.map((t) => (nid(t.id) === photo ? { ...t, image } : t)));
      } catch (error) {
        alert(error.message);
      }
    };
    panel.onclick = (e) => {
      const tabBtn = e.target.closest("[data-tab]");
      const pub = e.target.closest("[data-publish]");
      const editBtn = e.target.closest("[data-edit-track]");
      const cancelBtn = e.target.closest("[data-cancel-track]");
      const saveBtn = e.target.closest("[data-save-track]");
      const delBtn = e.target.closest("[data-delete-track]");

      if (tabBtn) {
        editingTrackId = null;
        instructorTab = tabBtn.dataset.tab;
        renderConsole();
        return;
      }
      if (pub) {
        persist(currentTracks.map((t) =>
          nid(t.id) === pub.dataset.publish ? { ...t, published: !t.published } : t));
        return;
      }
      if (editBtn) {
        editingTrackId = editBtn.dataset.editTrack;
        renderConsole();
        return;
      }
      if (cancelBtn) {
        editingTrackId = null;
        renderConsole();
        return;
      }
      if (saveBtn) {
        const id = saveBtn.dataset.saveTrack;
        const box = panel.querySelector(`[data-edit-track-box="${CSS.escape(id)}"]`);
        if (!box) return;
        const val = (name) => box.querySelector(`[name="${name}"]`)?.value ?? "";
        const title = nid(val("title"));
        if (!title) return;

        editingTrackId = null;
        persist(currentTracks.map((t) => nid(t.id) === id ? {
          ...t,
          title,
          topic: nid(val("topic")),
          level: val("level"),
          duration: nid(val("duration")),
          prerequisites: nid(val("prerequisites")) || "None",
          description: nid(val("description")),
        } : t), id);
        return;
      }
      if (delBtn) {
        const id = delBtn.dataset.deleteTrack;
        if (!confirm("Delete this entire track and its lessons?")) return;
        editingTrackId = null;
        closeTheater();
        persist(currentTracks.filter((t) => nid(t.id) !== id));
      }
    };
  }

  // ---------- Theater ----------
  function closeTheater() {
    const dock = $("lessonTheater");
    if (!dock) return;
    dock.hidden = true;
    $("theaterPlayer").innerHTML = "";
  }

  function theaterDock() {
    if ($("lessonTheater")) return $("lessonTheater");
    const dock = document.createElement("section");
    dock.id = "lessonTheater";
    dock.className = "lesson-theater";
    dock.innerHTML = `
      <div class="theater-topbar">
        <div class="theater-heading">
          <span class="course-category" id="theaterModule"></span>
          <h3 id="theaterTitle"></h3>
          <p class="theater-meta" id="theaterMeta"></p>
        </div>
        <button type="button" class="round" id="theaterClose" aria-label="Close">✕</button>
      </div>
      <div class="theater-body">
        <div class="theater-player" id="theaterPlayer"></div>
        <aside class="theater-side">
          <p class="theater-desc" id="theaterDesc"></p>
          <button type="button" class="btn btn-primary" id="theaterCompleteBtn"></button>
        </aside>
      </div>`;
    $("timelinePanel")?.append(dock);
    $("theaterClose").onclick = closeTheater;
    return dock;
  }

  function openLesson(course, lesson = course?.next || course?.lessons[0]) {
    if (!course || course.isLocked || course.waitingFor || !lesson) return;
    const quiz = isQuiz(lesson);
    const page = quiz ? (window.onOpenQuizSlot ? "" : CONFIG.quizPage) : CONFIG.lessonPage;
    if (page) { location.href = lessonUrl(page, course, lesson); return; }

    const dock = theaterDock();
    const done = (course.enrollment?.doneLessonIds || []).includes(nid(lesson.id));
    $("theaterModule").textContent = `${course.track.title} • ${lesson.moduleTitle}`;
    $("theaterTitle").textContent = lesson.title;
    $("theaterMeta").textContent = [
      nid(lesson.type || "video lesson").toUpperCase(),
      lesson.duration || "20 min",
      done ? "Completed" : "Not yet completed",
    ].join(" · ");
    $("theaterDesc").textContent = lesson.description || lesson.summary ||
      (quiz ? "Take the quiz, then mark it complete." : `Watch "${lesson.title}" and mark it complete once you finish.`);

    const player = $("theaterPlayer");
    const media = quiz ? null : videoEmbed(lesson);
    player.classList.toggle("quiz-panel", quiz);
    if (media?.type === "video") {
      player.innerHTML = `<video controls autoplay playsinline src="${esc(media.src)}"></video>`;
    } else if (media) {
      player.innerHTML = `<iframe src="${esc(media.src)}" title="${esc(lesson.title)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
    } else {
      player.innerHTML = `<div class="theater-empty">${quiz ? "Quiz module slot reserved." : "No video URL on this lesson yet."}</div>`;
    }
    if (quiz) call("onOpenQuizSlot", {
      course, lesson, mountEl: player, onComplete: () => toggleLesson(course, lesson.id),
    });

    const btn = $("theaterCompleteBtn");
    btn.disabled = course.isAdminView;
    btn.textContent = course.isAdminView ? "Preview Mode (Instructor)"
      : done ? "✓ Completed (Mark Not Yet)" : "Mark as Completed";
    btn.onclick = () => { toggleLesson(course, lesson.id); closeTheater(); };
    dock.hidden = false;
    scrollTo(dock);
  }

  // ---------- Dashboard ----------
  function toggleLesson(course, lessonId) {
    if (!course?.enrollment || course.waitingFor) return;
    course.enrollment.doneLessonIds = toggleDone(
      course.enrollment.userId, course.track.id, lessonId, course.enrollment.initialDoneIds);
    Object.assign(course, buildCourse(course.enrollment, course.track));
    syncDashboard(course.track.id);
  }

  function syncDashboard(trackId) {
    applyLocks(allCourses);
    const open = allCourses.filter((c) => !c.isLocked);
    const current = open.find((c) => nid(c.track.id) === nid(trackId)) || open[0];
    activeCourseId = current?.track.id ?? null;
    if (current) {
      renderTimeline(current);
      renderBrief(current);
      if (historyExpanded) renderHistory();
    }
    syncSyllabusLinks();
    renderFilters();
    applySearch();
  }

  function syncSyllabusLinks() {
    const href = syllabusUrl(activeCourseId);
    document.querySelectorAll('[data-link="syllabus"], #syllabusReviewLink').forEach((link) => {
      if (link.tagName === "A") link.href = href;
    });
  }

  function renderTimeline(course) {
    const timeline = $("timeline");
    if (!timeline) return;
    const admin = course.isAdminView;
    const done = course.enrollment?.doneLessonIds || [];
    const btn = (action, id, icon, title, cls = "", off = false) =>
      `<button type="button" class="timeline-action-btn ${cls}" data-action="${action}" data-id="${esc(id)}" title="${title}" ${off ? "disabled" : ""}>${icon}</button>`;

    timeline.innerHTML = course.lessons.map((l, i) => {
      const id = nid(l.id);
      if (admin && editingLessonId === id) {
        const type = low(l.type || "lesson");
        return `<li class="timeline-item is-editing" data-lesson-id="${esc(id)}">
          <span class="timeline-marker">${i + 1}</span>
          <div class="timeline-edit-fields">
            <input class="instructor-input timeline-edit-title" value="${esc(l.title)}" aria-label="Lesson title" />
            <select class="instructor-input timeline-edit-type" aria-label="Lesson type">
              ${["lesson", "lab", "quiz", "reading"].map((v) => `<option value="${v}" ${v === type ? "selected" : ""}>${v}</option>`).join("")}
            </select>
          </div>
          <div class="timeline-admin-actions">${btn("save", id, "✓", "Save", "is-save")}${btn("cancel", id, "✕", "Cancel")}</div>
        </li>`;
      }
      const isDone = !admin && done.includes(id);
      const blocked = !!course.waitingFor;
      const isNext = !admin && !blocked && nid(course.next?.id) === id;
      const label = typeLabel(l);
      const status = isDone ? `${label} Completed`
        : isNext ? `${label} up next`
        : label;
      const shownStatus = blocked ? `${label} · Finish previous course to open` : status;
      return `<li class="timeline-item ${isDone ? "completed" : ""} ${isNext ? "current" : ""} ${blocked ? "is-blocked" : ""}" aria-disabled="${blocked}" data-lesson-id="${esc(id)}" role="button" tabindex="0">
        <span class="timeline-marker">${isDone ? "✓" : isNext ? "▶" : i + 1}</span>
        <span class="timeline-title">${esc(l.title)}</span>
        <div class="timeline-meta">
          <span class="timeline-status">${esc(shownStatus)}</span>
          ${admin ? `<div class="timeline-admin-actions">
            ${btn("up", id, "↑", "Move up", "", i === 0)}
            ${btn("down", id, "↓", "Move down", "", i === course.lessons.length - 1)}
            ${btn("edit", id, "✎", "Edit lesson")}
            ${btn("delete", id, "🗑", "Delete lesson", "is-danger")}
          </div>` : ""}
        </div>
      </li>`;
    }).join("");

    timeline.onclick = (e) => {
      const row = e.target.closest(".timeline-item");
      if (!row) return;
      const action = e.target.closest("[data-action]")?.dataset.action;
      const id = row.dataset.lessonId;
      const tid = course.track.id;
      if (action === "up") moveLesson(tid, id, -1);
      else if (action === "down") moveLesson(tid, id, 1);
      else if (action === "delete") deleteLesson(tid, id);
      else if (action === "edit" || action === "cancel") {
        editingLessonId = action === "edit" ? id : null;
        renderTimeline(course);
        applySearch();
      } else if (action === "save") {
        updateLesson(tid, id, {
          title: row.querySelector(".timeline-edit-title").value,
          type: row.querySelector(".timeline-edit-type").value,
        });
      } else if (!row.classList.contains("is-editing")) {
        if (!admin && e.target.closest(".timeline-marker")) toggleLesson(course, id);
        else openLesson(course, course.lessons.find((l) => nid(l.id) === id));
      }
    };
    timeline.onkeydown = (e) => {
      if (!e.target.classList.contains("timeline-item") || !["Enter", " "].includes(e.key)) return;
      e.preventDefault();
      openLesson(course, course.lessons.find((l) => nid(l.id) === e.target.dataset.lessonId));
    };

    let add = $("timelineQuickAdd");
    if (admin) {
      if (!add) {
        add = document.createElement("form");
        add.id = "timelineQuickAdd";
        add.className = "timeline-quick-add";
        timeline.after(add);
      }
      add.hidden = false;
      add.innerHTML = `
        <input name="title" class="instructor-input" placeholder="Add a new lesson or lab to ${esc(course.track.title)}..." required />
        <select name="type" class="instructor-input"><option value="lesson">Lesson</option><option value="lab">Lab</option><option value="quiz">Quiz</option></select>
        <button type="submit" class="btn btn-primary">+ Add</button>`;
      add.onsubmit = (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(add));
        if (!data.title.trim()) return;
        data.moduleId = course.track.modules?.[0]?.id || "mod_0";
        data.newModuleTitle = "Module 1";
        persist(addLesson(course.track.id, data), course.track.id);
      };
    } else if (add) add.hidden = true;

    if ($("taskCount")) $("taskCount").textContent = admin
      ? `${course.total} lessons · Editable` : `${course.total} Tasks`;
  }

  function renderBrief(course) {
    const title = $("briefTitle"), text = $("briefText"), btn = $("briefBtn");
    if (!title || !text || !btn) return;
    const { track, next } = course;

    let syllabusLink = $("syllabusReviewLink");
    if (!syllabusLink) {
      syllabusLink = document.createElement("a");
      syllabusLink.id = "syllabusReviewLink";
      syllabusLink.className = "btn btn-secondary";
      syllabusLink.textContent = "Syllabus Review";
      btn.after(syllabusLink);
    }
    syllabusLink.href = syllabusUrl(track.id);

    if (course.isAdminView) {
      title.textContent = `Editing ${track.title}`;
      text.textContent = `${plural(course.enrolledCount, "student")} enrolled · ${course.modulesCount} modules · ${course.total} lessons. Edit, reorder, or add lessons in the timeline.`;
      btn.innerHTML = `Preview First Lesson <span>▷</span>`;
      btn.disabled = !course.lessons.length;
      btn.onclick = () => openLesson(course, course.lessons[0]);
      return;
    }
    if (course.waitingFor) {
      title.textContent = `${track.title} is waiting`;
      text.textContent = `You must finish ${course.waitingFor} to open its lessons, labs and quizzes.`;
      btn.innerHTML = "Finish previous course to open";
      btn.disabled = true;
      return;
    }
    title.textContent = next ? `You're ${course.percentage}% through ${track.title}` : `You completed ${track.title}!`;
    text.textContent = next ? `Complete ${next.title} to stay ahead and unlock the next module.`
      : `You have finished every lesson and lab in ${track.title}.`;
    btn.innerHTML = next ? `Open ${typeLabel(next)} <span>▷</span>` : "Completed";
    btn.disabled = !next;
    btn.onclick = () => openLesson(course, next);
  }

  // ---------- Search, filters, cards ----------
  const query = () => low($("search")?.value);

  function matches(course, q) {
    const t = course.track;
    const filters = {
      all: true,
      published: !!t.published,
      draft: !t.published,
      enrolled: course.isEnrolled,
      locked: course.isLocked,
      completed: course.isEnrolled && course.percentage === 100,
    };
    if (!filters[courseFilter]) return false;
    const status = course.isAdminView ? (t.published ? "published" : "draft")
      : course.isEnrolled ? "enrolled" : "locked not enrolled";
    return !q || [t.id, t.code, t.title, t.topic, t.level, t.description,
      prereqText(t.prerequisites), status, ...course.lessons.map((l) => l.title)]
      .some((v) => low(v).includes(q));
  }

  function applySearch() {
    const q = query();
    const list = allCourses.filter((c) => matches(c, q));
    renderCourses(list);
    if ($("noMatch")) $("noMatch").hidden = list.length > 0 || !allCourses.length;
    const hasOpen = allCourses.some((c) => !c.isLocked);
    ["brief", "timelinePanel"].forEach((id) => { if ($(id)) $(id).hidden = !!q || !hasOpen; });
    if ($("instructorPanel")) $("instructorPanel").hidden = !!q;
  }

  function suggest(q) {
    if (!q) return [];
    const names = new Set(allCourses.filter((c) => matches(c, ""))
      .flatMap((c) => [c.track.title, ...c.lessons.map((l) => l.title)]));
    const rank = (n) => low(n).startsWith(q) ? 0
      : low(n).split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q)) ? 1
      : low(n).includes(q) ? 2 : 3;
    return [...names].filter((n) => n && rank(n) < 3).sort((x, y) => rank(x) - rank(y)).slice(0, 6);
  }

  function setupSuggestions() {
    const search = $("search");
    if (!search) return;
    const list = document.createElement("ul");
    list.className = "suggestions";
    list.setAttribute("role", "listbox");
    list.hidden = true;
    search.after(list);
    search.setAttribute("autocomplete", "off");
    let items = [], index = -1;

    const draw = () => {
      list.innerHTML = items.map((n, i) => {
        const at = low(n).indexOf(query());
        const end = at + query().length;
        const text = at < 0 ? esc(n)
          : `${esc(n.slice(0, at))}<mark>${esc(n.slice(at, end))}</mark>${esc(n.slice(end))}`;
        return `<li role="option" data-i="${i}" aria-selected="${i === index}">${text}</li>`;
      }).join("");
      list.hidden = !items.length;
    };
    const close = () => { items = []; index = -1; draw(); };
    const pick = (i) => {
      search.value = items[i];
      applySearch();
      close();
    };

    search.addEventListener("input", () => { items = suggest(query()); index = -1; draw(); });
    search.addEventListener("blur", close);
    search.addEventListener("keydown", (e) => {
      if (!items.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        index = index < 0 && step < 0 ? items.length - 1 : (index + step + items.length) % items.length;
        draw();
      } else if (e.key === "Enter" && index >= 0) {
        e.preventDefault();
        pick(index);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    });
    list.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const li = e.target.closest("li");
      if (li) pick(Number(li.dataset.i));
    });
    list.addEventListener("click", (e) => e.preventDefault());
  }

  function renderFilters() {
    const host = $("courseFilters");
    if (!host) return;
    const count = (fn) => allCourses.filter(fn).length;
    const pills = [["all", "All", allCourses.length], ...(isAdmin(currentUser)
      ? [["published", "Published", count((c) => c.track.published)],
         ["draft", "Drafts", count((c) => !c.track.published)]]
      : [["enrolled", "Enrolled", count((c) => c.isEnrolled)],
         ["locked", "Locked", count((c) => c.isLocked)],
         ["completed", "Completed", count((c) => c.isEnrolled && c.percentage === 100)]])];
    host.innerHTML = pills.map(([id, label, n]) =>
      `<button type="button" class="filter-pill ${courseFilter === id ? "is-active" : ""}" data-filter="${id}">${label} (${n})</button>`).join("");
    host.onclick = (e) => {
      const pill = e.target.closest("[data-filter]");
      if (!pill) return;
      courseFilter = pill.dataset.filter;
      renderFilters();
      applySearch();
    };
  }

  function renderCourses(courses) {
    const box = $("courseList");
    if (!box) return;
    box.innerHTML = courses.map((c) => {
      const t = c.track, locked = c.isLocked, admin = c.isAdminView;
      const status = admin ? (t.published ? "Published" : "Draft")
        : c.waitingFor ? "Finish previous course to open" : locked ? "🔒 Locked · Not Enrolled" : c.percentage === 100 ? "Completed" : "In Progress";
      const width = locked ? 0 : admin ? (c.enrolledCount ? 100 : 0) : c.percentage;
      return `
      <article class="course-card ${!locked && nid(t.id) === nid(activeCourseId) ? "is-active" : ""} ${locked ? "is-locked" : ""}" data-course="${esc(t.id)}">
        <div>
          <div class="course-card-meta-row">
            <span class="course-code">${esc(nid(t.code || t.id).toUpperCase())}</span>
            <span class="course-category ${locked ? "is-locked" : ""}">${status}</span>
          </div>
          ${t.image ? `<img class="course-cover" src="${esc(t.image)}" alt="" />` : ""}
          <h3>${esc(t.title)}</h3>
          <div class="course-meta-tags">
            ${[t.topic, t.level, t.duration, `${plural(c.modulesCount, "module")} · ${plural(c.total, "lesson")}`]
              .filter(Boolean).map((v) => `<span class="course-meta-pill">${esc(v)}</span>`).join("")}
          </div>
          ${t.description ? `<p class="course-desc">${esc(t.description)}</p>` : ""}
          <p class="course-prereqs">Prerequisites: ${esc(prereqText(t.prerequisites))}</p>
          <p class="course-next">${admin ? `${plural(c.enrolledCount, "student")} enrolled`
            : c.waitingFor ? `You must finish ${esc(c.waitingFor)} to open this course.`
            : locked ? "Enrollment required to access lessons and progress."
            : c.next ? `Next: ${esc(c.next.title)}` : "All lessons completed"}</p>
        </div>
        <div class="course-progress">
          <div class="progress-info">
            <span>${admin ? "Enrolled Students" : locked ? "Enrollment Status" : `Progress (${c.completed}/${c.total})`}</span>
            <strong>${admin ? c.enrolledCount : locked ? "Locked" : `${c.percentage}%`}</strong>
          </div>
          <div class="progress-bar"><div class="progress-fill" style="width: ${width}%"></div></div>
          <button type="button" class="continue-btn" data-continue="${esc(t.id)}" ${locked ? "disabled" : ""}>
            ${admin ? "Edit Timeline →" : c.waitingFor ? "View Timeline →" : locked ? "🔒 Not Enrolled (Locked)" : c.next ? "Continue Learning →" : "Review Course →"}
          </button>
        </div>
      </article>`;
    }).join("");

    box.onclick = (e) => {
      const btn = e.target.closest("[data-continue]");
      const card = e.target.closest("[data-course]");
      const course = card && allCourses.find((c) => nid(c.track.id) === nid(card.dataset.course));
      if (!course || course.isLocked) return;
      const wasActive = nid(activeCourseId) === nid(course.track.id);
      editingLessonId = null;
      closeTheater();
      if ($("search")) $("search").value = "";
      syncDashboard(course.track.id);
      if (btn && wasActive && course.next && !course.isAdminView) openLesson(course);
      else scrollTo($("timelinePanel"));
    };
  }

  // ---------- Page setup ----------
  function removeDuplicateSidebarSignOut() {
    const side = document.querySelector(".side");
    if (!side) return;
    side.querySelectorAll("button, a").forEach((el) => {
      if (el.classList.contains("side-docked-logout") || el.classList.contains("mobile-nav-toggle")) return;
      const txt = low(el.textContent);
      if (el.id === "signOut" || txt === "sign out" || txt === "logout") {
        el.remove();
      }
    });
  }

  function setupPage() {
    const user = currentUser, name = user.name || "Student";
    const set = (id, value) => { if ($(id)) $(id).textContent = value; };
    set("today", new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }));
    set("userName", name);
    set("userRole", user.role || "student");
    const parts = name.trim().split(/\s+/);
    const hasTitle = parts.length > 1 && /^(prof|professor|dr|mr|mrs|ms)\.?$/i.test(parts[0]);
    const realName = hasTitle ? parts.slice(1) : parts;
    set("welcome", `Welcome back, ${hasTitle ? name.trim() : parts[0]}`);
    set("avatar", realName.map((p) => p[0]).join("").slice(0, 2).toUpperCase());

    document.querySelectorAll("[data-link]").forEach((link) => {
      const key = link.dataset.link;
      if (key === "history") {
        link.addEventListener("click", (e) => {
          e.preventDefault();
          renderHistory(!historyExpanded);
          scrollTo($("inlineHistoryDrawer"));
        });
      } else if (key === "syllabus") {
        link.href = syllabusUrl(activeCourseId);
      } else if (CONFIG.links[key]) {
        link.href = pagePath(CONFIG.links[key]);
      }
    });

    const side = document.querySelector(".side");
    const profile = side?.querySelector(".profile");
    if (profile) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "mobile-nav-toggle";
      toggle.setAttribute("aria-label", "Toggle navigation");
      toggle.setAttribute("aria-expanded", "false");
      toggle.textContent = "☰";
      profile.after(toggle);
      const setOpen = (open) => {
        side.classList.toggle("is-open", open);
        toggle.setAttribute("aria-expanded", String(open));
        toggle.textContent = open ? "✕" : "☰";
      };
      toggle.onclick = () => setOpen(!side.classList.contains("is-open"));
      side.querySelectorAll(".side-nav a").forEach((a) => a.addEventListener("click", () => setOpen(false)));
    }
    if (typeof window.logout === "function") {
      $("signOut")?.addEventListener("click", confirmLogout(window.logout));
    }

    $("search")?.addEventListener("input", applySearch);
    setupSuggestions();
  }

  // ---------- Notifications ----------
  function notifications() {
    if (isAdmin(currentUser)) {
      return allCourses.flatMap((c) => !c.track.published ? [`Draft not published: ${c.track.title}`]
        : c.enrolledCount ? [`${plural(c.enrolledCount, "student")} enrolled in ${c.track.title}`] : []);
    }
    return allCourses.filter((c) => c.enrollment && !c.waitingFor).map((c) => c.next
      ? `${typeLabel(c.next)} up next: ${c.next.title} (${c.track.title})`
      : `You completed ${c.track.title}`);
  }

  function setupNotifications() {
    const btn = $("notificationBtn");
    if (!btn) return;
    const key = `courselab_seen_notifications_${nid(currentUser.id)}`;
    const panel = document.createElement("div");
    panel.className = "notifications";
    panel.hidden = true;
    btn.after(panel);

    const signature = () => JSON.stringify(notifications());
    const seen = () => { try { return localStorage.getItem(key); } catch { return null; } };
    const dot = () => btn.classList.toggle("is-read", !notifications().length || seen() === signature());
    const setOpen = (open) => {
      panel.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
    };

    btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", () => {
      if (!panel.hidden) return setOpen(false);
      const items = notifications();
      panel.innerHTML = `<strong>Notifications</strong>` + (items.length
        ? `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`
        : `<p>Nothing new.</p>`);
      setOpen(true);
      try { localStorage.setItem(key, signature()); } catch { /* storage blocked */ }
      dot();
    });
    document.addEventListener("click", (e) => {
      if (!btn.contains(e.target) && !panel.contains(e.target)) setOpen(false);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
    dot();
  }

  function setupFloatingTheme() {
    const navbar = $("navbar"), bell = $("notificationBtn");
    if (!navbar || !bell || !window.IntersectionObserver) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "round theme-float";
    btn.setAttribute("aria-label", "Toggle theme");
    btn.textContent = "☾";
    bell.before(btn);
    btn.onclick = () => {
      const main = navbar.querySelector('[id*="theme" i], [aria-label*="theme" i], [aria-label*="mode" i]')
        || navbar.querySelector(".nav-controls button:not(.nav-toggle)");
      if (main) return main.click();
      const root = document.documentElement;
      root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    };
    new IntersectionObserver(([entry]) => { btn.classList.toggle("is-shown", !entry.isIntersecting); }).observe(navbar);
  }

  
  // ---------- Start ----------
  async function init() {
    try {
      await initData();
      const users = typeof getUsers === "function" ? getUsers() : [];
      currentUser = resolveUser(users);
      if (!currentUser) { location.href = pagePath("login.html"); return; }

      currentTracks = typeof getTracks === "function" ? getTracks(true) : [];
      currentEnrollments = typeof getEnrollments === "function" ? getEnrollments() : [];
      currentSubmissions = typeof getSubmissions === "function" ? getSubmissions() : [];
      allCourses = rebuildCourses();

      setupPage();
      setupLogoutInterception();
      setupNotifications();
      renderConsole();
      if (!allCourses.length) { if ($("empty")) $("empty").hidden = false; return; }

      const open = allCourses.filter((c) => !c.isLocked);
      syncDashboard((open.find((c) => c.next) || open[0])?.track.id);
      if (open.length) {
        if ($("timelinePanel")) $("timelinePanel").hidden = false;
        if ($("brief")) $("brief").hidden = false;
      }
      if ($("coursesSection")) $("coursesSection").hidden = false;
      
    } catch (error) {
      console.error("Courses page error:", error);
      if ($("errorText")) $("errorText").textContent = error.message || "Unable to load your courses.";
      if ($("error")) $("error").hidden = false;
    } finally {
      if ($("loading")) $("loading").hidden = true;
    }
  }

  setupFloatingTheme();
  init();
})();