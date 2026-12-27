(() => {
  "use strict";

  const CONFIG = {
    links: { catalog: "tracks.html", syllabus: "tracks.html" },
    lessonPage: "", // empty = inline video theater
    labPage: "task_submission_student_1.html",
    quizPage: "history.html",
  };
  const PROGRESS_KEY = "courselab_completed_lessons_v1";
  const VIDEO_DB_NAME = "courselab_videos_db";
  const VIDEO_STORE = "videos";

  const TRACK_IMAGES = {
    t1: "assets/images/tracks/frontend.jpg",
    t2: "assets/images/tracks/javascript.jpg",
    t3: "assets/images/tracks/c-programming.jpg",
    t4: "assets/images/tracks/java.jpg",
    t5: "assets/images/tracks/git.jpg",
    t6: "assets/images/tracks/design.jpg",
    t7: "assets/images/tracks/python.jpg",
    t8: "assets/images/tracks/nodejs.jpg",
    t9: "assets/images/tracks/linux.jpg",
    t10: "assets/images/tracks/sql.jpg",
    t11: "assets/images/tracks/machine-learning.jpg",
    t12: "assets/images/tracks/frontend.jpg",
  };

  let activeCourseId = null;
  let courseFilter = "enrolled";
  let historyExpanded = false;
  let allCourses = [];
  let currentUser = null;
  let currentTracks = [];
  let currentEnrollments = [];
  let currentSubmissions = [];
  let activeBlobUrl = null;
  let theaterToken = 0;

  // ---------- IndexedDB Video Loader ----------
  function revokeActiveBlob() {
    if (activeBlobUrl) {
      URL.revokeObjectURL(activeBlobUrl);
      activeBlobUrl = null;
    }
  }

  function loadVideoBlob(id) {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const req = indexedDB.open(VIDEO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VIDEO_STORE)) {
          db.createObjectStore(VIDEO_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(VIDEO_STORE, "readonly");
        const getReq = tx.objectStore(VIDEO_STORE).get(id);
        getReq.onsuccess = () => { db.close(); resolve(getReq.result || null); };
        getReq.onerror = () => { db.close(); reject(getReq.error); };
      };
      req.onerror = () => reject(req.error);
    });
  }

  // ---------- Helpers ----------
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c]);
  const nid = (v) => String(v ?? "").trim();
  const low = (v) => nid(v).toLowerCase();
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const isQuiz = (l) => ["quiz", "quizzes", "exam", "test"].includes(low(l?.type));
  const isLab = (l) => low(l?.type) === "lab";
  const typeLabel = (l) =>
    isQuiz(l) ? "Quiz" : { lab: "Lab", reading: "Reading" }[low(l?.type)] || "Lesson";
  const call = (name, ...args) =>
    typeof window[name] === "function" ? window[name](...args) : undefined;
  const scrollTo = (el) => el?.scrollIntoView({ behavior: "smooth", block: "nearest" });

  function trackImage(track) {
    if (track?.image) return track.image;
    const rel = TRACK_IMAGES[nid(track?.id)] || "assets/images/tracks/frontend.jpg";
    return location.pathname.includes("/pages/") ? `../${rel}` : `./${rel}`;
  }

  function pagePath(page) {
    if (!page) return "#";
    if (typeof window.getPagePath === "function") return window.getPagePath(page);
    const inPages = location.pathname.includes("/pages/");
    if (page === "index.html") return inPages ? "../index.html" : "./index.html";
    return inPages ? `./${page}` : `./pages/${page}`;
  }

  function syllabusUrl(trackId) {
    return `${pagePath("syllabus.html")}?id=${encodeURIComponent(trackId)}`;
  }

  function lessonUrl(page, course, lesson, extra = {}) {
    const url = new URL(pagePath(page), location.href);
    url.searchParams.set("trackId", course.track.id);
    url.searchParams.set("lessonId", lesson.id);
    Object.entries(extra).forEach(([k, v]) => url.searchParams.set(k, v));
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
        _modOrder: mi,
        _order: l.order ?? li,
      })))
      .sort((a, b) => (a._modOrder - b._modOrder) || (a._order - b._order));
  }

  function missingBefore(course, lesson) {
    if (!course?.lessons || !lesson) return [];
    const idx = course.lessons.findIndex((l) => nid(l.id) === nid(lesson.id));
    if (idx <= 0) return [];
    const done = course.enrollment?.doneLessonIds || [];
    return course.lessons.slice(0, idx).filter((l) => !done.includes(nid(l.id)));
  }

  /* Strict sequential lock: every lesson, lab, and quiz requires all previous items to be completed */
  function isItemLocked(course, lesson) {
    if (!course || !lesson) return false;
    const done = course.enrollment?.doneLessonIds || [];
    if (done.includes(nid(lesson.id))) return false;
    return missingBefore(course, lesson).length > 0;
  }

  function showTimelineNotice(text) {
    const panel = $("timelinePanel");
    if (!panel) return;
    let note = $("timelineLockNotice");
    if (!note) {
      note = document.createElement("div");
      note.id = "timelineLockNotice";
      note.setAttribute("role", "status");
      note.style.cssText =
        "margin-bottom:14px;padding:12px 16px;border-radius:14px;border:1px solid var(--warning);background:var(--warning-bg);color:var(--warning);font-size:13px;font-weight:700;";
      $("timeline")?.before(note);
    }
    note.textContent = text;
    note.hidden = false;
    clearTimeout(note._timer);
    note._timer = setTimeout(() => { note.hidden = true; }, 4500);
  }

  const YT = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/;

  function videoEmbed(lesson) {
    const raw = String(lesson.videoUrl || lesson.video || lesson.embedUrl || lesson.url || "").trim();
    if (raw.startsWith("idb://")) return { type: "idb", id: raw.slice(6) };
    const yt = lesson.youtubeId || raw.match(YT)?.[1];
    if (yt) return { type: "iframe", src: `https://www.youtube.com/embed/${encodeURIComponent(yt)}?autoplay=1&rel=0` };
    if (!raw || /^\s*(javascript|data|vbscript):/i.test(raw)) return null;
    const vimeo = raw.match(/vimeo\.com\/(\d+)/);
    if (vimeo) return { type: "iframe", src: `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1` };
    if (/\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(raw)) return { type: "video", src: raw };
    return { type: "iframe", src: raw };
  }

  // ---------- User and progress ----------
  function resolveUser(users) {
    const session = typeof requireAuth === "function"
      ? requireAuth(["student", "admin"])
      : (typeof getCurrentUser === "function" ? getCurrentUser() : null);
    if (!session) return null;
    const id = nid(session.id), email = low(session.email);
    return users.find((u) => (id && nid(u.id) === id) || (email && low(u.email) === email)) || session;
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

  function buildCourse(enrollment, track) {
    const lessons = allLessons(track);
    const base = {
      track,
      lessons,
      total: lessons.length,
      modulesCount: (track.modules || []).length,
      isEnrolled: true,
      isLocked: false,
      enrollment: null,
      completed: 0,
      percentage: 0,
      next: lessons[0] || null,
    };

    if (!enrollment) return { ...base, isEnrolled: false, isLocked: true };

    const seed = enrollment.initialDoneIds || enrollment.doneLessonIds || [];
    const done = doneIdsFor(enrollment.userId, track.id, seed);
    const completed = lessons.filter((l) => done.includes(nid(l.id))).length;
    return {
      ...base,
      enrollment: { ...enrollment, initialDoneIds: seed, doneLessonIds: done },
      completed,
      percentage: lessons.length ? Math.round((completed / lessons.length) * 100) : 0,
      next: lessons.find((l) => !done.includes(nid(l.id))) || null,
    };
  }

  function rebuildCourses() {
    const mine = new Map(studentEnrollments(currentEnrollments, currentUser.id).map((e) => [e.trackId, e]));
    return currentTracks
      .filter((t) => t?.published)
      .map((t) => buildCourse(mine.get(nid(t.id)) || null, t))
      .sort((a, b) => b.isEnrolled - a.isEnrolled);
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
    if (!course || !course.isEnrolled || course.isLocked) return;
    closeTheater();
    if ($("search")) $("search").value = "";
    syncDashboard(course.track.id);
    openLesson(course, course.lessons.find((l) => nid(l.id) === lesson));
  }

  // ---------- Theater ----------
  function closeTheater() {
    theaterToken++;
    revokeActiveBlob();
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
    if (!course || !course.isEnrolled || course.isLocked || !course.enrollment || !lesson) return;

    if (isItemLocked(course, lesson)) {
      const missing = missingBefore(course, lesson);
      const nextNeeded = missing[0];
      showTimelineNotice(
        `🔒 Complete "${nextNeeded.title}" first to unlock "${lesson.title}".`
      );
      return;
    }

    const quiz = isQuiz(lesson);
    const lab = isLab(lesson);
    const page = quiz
      ? (window.onOpenQuizSlot ? "" : CONFIG.quizPage)
      : lab
        ? CONFIG.labPage
        : CONFIG.lessonPage;
    if (page) {
      location.href = lessonUrl(page, course, lesson, quiz ? { openQuiz: "1" } : {});
      return;
    }

    const token = ++theaterToken;
    revokeActiveBlob();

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

    if (media?.type === "idb") {
      player.innerHTML = `<div class="theater-empty">Loading uploaded video...</div>`;
      loadVideoBlob(media.id)
        .then((blob) => {
          if (token !== theaterToken) return;
          if (!blob) {
            player.innerHTML = `<div class="theater-empty">Uploaded video not found on this browser. Re-upload it in Course Builder or add a YouTube URL.</div>`;
            return;
          }
          activeBlobUrl = URL.createObjectURL(blob);
          player.innerHTML = `<video controls autoplay playsinline src="${activeBlobUrl}"></video>`;
        })
        .catch(() => {
          if (token !== theaterToken) return;
          player.innerHTML = `<div class="theater-empty">Unable to load local video.</div>`;
        });
    } else if (media?.type === "video") {
      player.innerHTML = `<video controls autoplay playsinline src="${esc(media.src)}"></video>`;
    } else if (media) {
      player.innerHTML = `<iframe src="${esc(media.src)}" title="${esc(lesson.title)}" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
    } else {
      player.innerHTML = `<div class="theater-empty">${quiz ? "Quiz module slot reserved." : "No video URL on this lesson yet."}</div>`;
    }

    if (quiz) call("onOpenQuizSlot", {
      course, lesson, mountEl: player, onComplete: () => toggleLesson(course, lesson.id),
    });

    const btn = $("theaterCompleteBtn");
    btn.disabled = false;
    btn.textContent = done ? "✓ Completed (Mark Not Yet)" : "Mark as Completed";
    btn.onclick = () => { toggleLesson(course, lesson.id); closeTheater(); };
    dock.hidden = false;
    scrollTo(dock);
  }

  // ---------- Dashboard ----------
  function toggleLesson(course, lessonId) {
    if (!course?.enrollment) return;
    const target = course.lessons.find((l) => nid(l.id) === nid(lessonId));
    if (target && isItemLocked(course, target)) {
      const missing = missingBefore(course, target);
      showTimelineNotice(
        `🔒 Complete "${missing[0].title}" first to unlock "${target.title}".`
      );
      return;
    }
    course.enrollment.doneLessonIds = toggleDone(
      course.enrollment.userId, course.track.id, lessonId, course.enrollment.initialDoneIds);
    Object.assign(course, buildCourse(course.enrollment, course.track));
    syncDashboard(course.track.id);
  }

  function syncDashboard(trackId) {
    const open = allCourses.filter((c) => c.isEnrolled && !c.isLocked);
    const current = open.find((c) => nid(c.track.id) === nid(trackId)) || open[0];
    activeCourseId = current?.track.id ?? null;

    if (current) {
      renderTimeline(current);
      renderBrief(current);
      if (historyExpanded) renderHistory();
    }
    renderFilters();
    applySearch();
  }

  function renderTimeline(course) {
    const timeline = $("timeline");
    if (!timeline) return;
    const done = course.enrollment?.doneLessonIds || [];
    let lastModKey = null;

    timeline.innerHTML = course.lessons.map((l, i) => {
      const id = nid(l.id);
      const isDone = done.includes(id);
      const isNext = nid(course.next?.id) === id;
      const lockedItem = isItemLocked(course, l);
      const label = typeLabel(l);
      const status = isDone ? `${label} Completed`
        : lockedItem ? "Locked · Finish previous item"
        : isNext ? `${label} up next`
        : label;
      const marker = isDone ? "✓" : lockedItem ? "🔒" : isNext ? "▶" : i + 1;
      const style = lockedItem ? ' style="opacity:0.55;cursor:not-allowed;"' : "";

      const modKey = `${l._modOrder}_${l.moduleId}`;
      let headerHtml = "";
      if (modKey !== lastModKey) {
        lastModKey = modKey;
        headerHtml = `<li class="timeline-module-header">
          <span class="timeline-module-badge">Module ${l._modOrder + 1}</span>
          <span class="timeline-module-title">${esc(l.moduleTitle)}</span>
        </li>`;
      }

      return `${headerHtml}<li class="timeline-item ${isDone ? "completed" : ""} ${isNext ? "current" : ""}" data-lesson-id="${esc(id)}" role="button" tabindex="0"${style}>
        <span class="timeline-marker">${marker}</span>
        <span class="timeline-title">${esc(l.title)}</span>
        <div class="timeline-meta">
          <span class="timeline-status">${esc(status)}</span>
        </div>
      </li>`;
    }).join("");

    timeline.onclick = (e) => {
      const row = e.target.closest(".timeline-item");
      if (!row) return;
      const id = row.dataset.lessonId;
      if (e.target.closest(".timeline-marker")) toggleLesson(course, id);
      else openLesson(course, course.lessons.find((l) => nid(l.id) === id));
    };
    timeline.onkeydown = (e) => {
      if (!e.target.classList.contains("timeline-item") || !["Enter", " "].includes(e.key)) return;
      e.preventDefault();
      openLesson(course, course.lessons.find((l) => nid(l.id) === e.target.dataset.lessonId));
    };

    if ($("taskCount")) {
      $("taskCount").textContent = `${plural(course.modulesCount, "Module")} · ${plural(course.total, "Task")}`;
    }
  }

  function renderBrief(course) {
    const title = $("briefTitle"), text = $("briefText"), btn = $("briefBtn");
    if (!title || !text || !btn) return;
    const { track, next } = course;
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
      enrolled: course.isEnrolled,
      locked: course.isLocked,
      completed: course.isEnrolled && course.percentage === 100,
    };
    if (!filters[courseFilter]) return false;
    const status = course.isEnrolled ? "enrolled" : "locked not enrolled";
    return !q || [t.id, t.code, t.title, t.topic, t.level, t.description,
      prereqText(t.prerequisites), status, ...course.lessons.map((l) => l.title)]
      .some((v) => low(v).includes(q));
  }

  function applySearch() {
    const q = query();
    const list = allCourses.filter((c) => matches(c, q));
    renderCourses(list);
    if ($("noMatch")) {
      $("noMatch").textContent = !q && courseFilter === "enrolled"
        ? "You have not enrolled in any courses yet. Switch to All or visit Tracks Catalog to enroll."
        : "No courses match your search.";
      $("noMatch").hidden = list.length > 0 || !allCourses.length;
    }
    const hasOpen = allCourses.some((c) => c.isEnrolled && !c.isLocked);
    ["brief", "timelinePanel"].forEach((id) => { if ($(id)) $(id).hidden = !!q || !hasOpen; });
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
    const pills = [
      ["enrolled", "Enrolled", count((c) => c.isEnrolled)],
      ["all", "All", allCourses.length],
      ["locked", "Not Enrolled", count((c) => c.isLocked)],
      ["completed", "Completed", count((c) => c.isEnrolled && c.percentage === 100)],
    ];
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
      const t = c.track, locked = c.isLocked;
      const status = locked ? "Not Enrolled" : c.percentage === 100 ? "Completed" : "In Progress";
      const width = locked ? 0 : c.percentage;
      const cover = trackImage(t);
      return `
      <article class="course-card ${!locked && nid(t.id) === nid(activeCourseId) ? "is-active" : ""} ${locked ? "is-locked" : ""}" data-course="${esc(t.id)}">
        <div>
          <div class="course-card-meta-row">
            <span class="course-code">${esc(nid(t.code || t.id).toUpperCase())}</span>
            <span class="course-category ${locked ? "is-locked" : ""}">${status}</span>
          </div>
          ${cover ? `<img class="course-cover" src="${esc(cover)}" alt="${esc(t.title)}" loading="lazy" />` : ""}
          <h3>${esc(t.title)}</h3>
          <div class="course-meta-tags">
            ${[t.topic, t.level, t.duration, `${plural(c.modulesCount, "module")} · ${plural(c.total, "lesson")}`]
              .filter(Boolean).map((v) => `<span class="course-meta-pill">${esc(v)}</span>`).join("")}
          </div>
          ${t.description ? `<p class="course-desc">${esc(t.description)}</p>` : ""}
          <p class="course-prereqs">Prerequisites: ${esc(prereqText(t.prerequisites))}</p>
          <p class="course-next">${locked ? "Preview the syllabus and enroll to unlock lessons."
            : c.next ? `Next: ${esc(c.next.title)}` : "All lessons completed"}</p>
        </div>
        <div class="course-progress">
          <div class="progress-info">
            <span>${locked ? "Enrollment Status" : `Progress (${c.completed}/${c.total})`}</span>
            <strong>${locked ? "Open to Enroll" : `${c.percentage}%`}</strong>
          </div>
          <div class="progress-bar"><div class="progress-fill" style="width: ${width}%"></div></div>
          <button type="button" class="continue-btn" data-continue="${esc(t.id)}">
            ${locked ? "Preview & Enroll →" : c.next ? "Continue Learning →" : "Review Course →"}
          </button>
        </div>
      </article>`;
    }).join("");

    box.onclick = (e) => {
      const btn = e.target.closest("[data-continue]");
      const card = e.target.closest("[data-course]");
      const course = card && allCourses.find((c) => nid(c.track.id) === nid(card.dataset.course));
      if (!course) return;
      if (!course.isEnrolled || course.isLocked) {
        location.href = syllabusUrl(course.track.id);
        return;
      }
      const wasActive = nid(activeCourseId) === nid(course.track.id);
      closeTheater();
      if ($("search")) $("search").value = "";
      syncDashboard(course.track.id);
      if (btn && wasActive && course.next) openLesson(course);
      else scrollTo($("timelinePanel"));
    };
  }

  // ---------- Page setup ----------
  function setupPage() {
    const user = currentUser, name = user.name || "Student";
    const set = (id, value) => { if ($(id)) $(id).textContent = value; };
    set("today", new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }));
    const parts = name.trim().split(/\s+/);
    const hasTitle = parts.length > 1 && /^(prof|professor|dr|mr|mrs|ms)\.?$/i.test(parts[0]);
    set("welcome", `Welcome back, ${hasTitle ? name.trim() : parts[0]}`);

    document.querySelectorAll("[data-link]").forEach((link) => {
      const key = link.dataset.link;
      if (key === "history") {
        link.addEventListener("click", (e) => {
          e.preventDefault();
          renderHistory(!historyExpanded);
          scrollTo($("inlineHistoryDrawer"));
        });
      } else if (CONFIG.links[key]) link.href = pagePath(CONFIG.links[key]);
    });

    $("search")?.addEventListener("input", applySearch);
    setupSuggestions();
  }

  // ---------- Notifications ----------
  function notifications() {
    return allCourses.filter((c) => c.enrollment).map((c) => c.next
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
      if (!currentUser) return;

      currentTracks = typeof getTracks === "function" ? getTracks(true) : [];
      currentEnrollments = typeof getEnrollments === "function" ? getEnrollments() : [];
      currentSubmissions = typeof getSubmissions === "function" ? getSubmissions() : [];
      allCourses = rebuildCourses();
      courseFilter = allCourses.some((c) => c.isEnrolled) ? "enrolled" : "all";

      setupPage();
      setupNotifications();
      if (!allCourses.length) { if ($("empty")) $("empty").hidden = false; return; }

      const open = allCourses.filter((c) => c.isEnrolled && !c.isLocked);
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