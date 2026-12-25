(() => {
  "use strict";

  // =========================================
  // CONFIGURATION
  // =========================================

  const CONFIG = {
    links: {
      history: "", // Handled inline on this page so it never opens an empty page
      catalog: "tracks.html",
      syllabus: "",
    },
    lessonPage: "", // Kept empty for single-page inline video theater
  };

  const FALLBACK_USER_ID = "u1";
  const PROGRESS_KEY = "courselab_completed_lessons_v1";

  const $ = (id) => document.getElementById(id);

  let activeCourseId = null;
  let historyExpanded = false;

  // =========================================
  // HELPERS
  // =========================================

  const esc = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#039;",
        })[char],
    );

  function getPagePath(page) {
    if (!page) return "#";

    const inPages = window.location.pathname.includes("/pages/");
    if (page === "index.html") {
      return inPages ? "../index.html" : "./index.html";
    }
    return inPages ? `./${page}` : `./pages/${page}`;
  }

  function getAllLessons(track) {
    return (track.modules || [])
      .flatMap((module) =>
        (module.lessons || []).map((lesson) => ({
          ...lesson,
          moduleTitle: module.title,
        })),
      )
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  function getVideoEmbed(lesson) {
    const raw =
      lesson.videoUrl || lesson.video || lesson.embedUrl || lesson.url || "";
    const ytId = lesson.youtubeId || "";

    if (ytId) {
      return {
        type: "iframe",
        src: `https://www.youtube.com/embed/${encodeURIComponent(ytId)}?autoplay=1&rel=0`,
      };
    }

    if (!raw) return null;

    const ytMatch = raw.match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
    );
    if (ytMatch) {
      return {
        type: "iframe",
        src: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0`,
      };
    }

    const vimeoMatch = raw.match(/vimeo\.com\/(\d+)/);
    if (vimeoMatch) {
      return {
        type: "iframe",
        src: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
      };
    }

    if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(raw)) {
      return { type: "video", src: raw };
    }

    return { type: "iframe", src: raw };
  }

  // =========================================
  // LESSON PROGRESS (SEEDED BY PORTAL ENROLLMENTS)
  // =========================================

  function getSavedDoneIds(userId, trackId, initialIds = []) {
    try {
      const store = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}");
      const key = `${userId}_${trackId}`;
      if (Array.isArray(store[key])) return store[key];

      store[key] = [...initialIds];
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(store));
      return store[key];
    } catch {
      return [...initialIds];
    }
  }

  function syncEnrollmentDoneIds(userId, trackId, doneIds) {
    if (
      typeof getEnrollments !== "function" ||
      typeof saveEnrollments !== "function"
    ) {
      return;
    }
    const enrollments = getEnrollments();
    const updated = enrollments.map((entry) =>
      entry.userId === userId && entry.trackId === trackId
        ? { ...entry, doneLessonIds: [...doneIds] }
        : entry,
    );
    saveEnrollments(updated);
  }

  function toggleLessonDone(userId, trackId, lessonId, initialIds = []) {
    try {
      const store = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}");
      const key = `${userId}_${trackId}`;
      const base = Array.isArray(store[key]) ? store[key] : initialIds;
      const current = new Set(base);

      if (current.has(lessonId)) {
        current.delete(lessonId);
      } else {
        current.add(lessonId);
      }

      const nextIds = [...current];
      store[key] = nextIds;
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(store));
      syncEnrollmentDoneIds(userId, trackId, nextIds);
      return nextIds;
    } catch {
      return [...initialIds];
    }
  }

  // =========================================
  // COURSE DATA
  // =========================================

  function buildCourse(enrollment, track) {
    const lessons = getAllLessons(track);
    const seedIds = enrollment.initialDoneIds || enrollment.doneLessonIds || [];
    const completedIds = getSavedDoneIds(enrollment.userId, track.id, seedIds);

    const completed = lessons.filter((lesson) =>
      completedIds.includes(lesson.id),
    ).length;

    const total = lessons.length;
    const percentage = total ? Math.round((completed / total) * 100) : 0;

    const next =
      lessons.find((lesson) => !completedIds.includes(lesson.id)) || null;

    return {
      enrollment: {
        ...enrollment,
        initialDoneIds: seedIds,
        doneLessonIds: completedIds,
      },
      track,
      lessons,
      completed,
      total,
      percentage,
      next,
    };
  }

  // =========================================
  // INLINE COMPLETED LESSONS HISTORY DRAWER
  // =========================================

  function renderHistoryDrawer(courses, forceOpen = null) {
    const host = $("timelinePanel");
    if (!host) return;

    if (typeof forceOpen === "boolean") {
      historyExpanded = forceOpen;
    }

    host.querySelectorAll('[data-link="history"]').forEach((btn) => {
      btn.textContent = historyExpanded
        ? "Hide Completed History"
        : "View Full Submission History";
    });

    let drawer = $("inlineHistoryDrawer");
    if (!historyExpanded) {
      if (drawer) drawer.hidden = true;
      return;
    }

    if (!drawer) {
      drawer = document.createElement("div");
      drawer.id = "inlineHistoryDrawer";
      drawer.className = "history-drawer";
      const anchorBtn = host.querySelector('[data-link="history"]');
      if (anchorBtn) {
        anchorBtn.insertAdjacentElement("afterend", drawer);
      } else {
        host.append(drawer);
      }
    }

    const rows = [];

    courses.forEach((course) => {
      course.enrollment.doneLessonIds.forEach((lessonId) => {
        const lesson = course.lessons.find((l) => l.id === lessonId);
        if (!lesson) return;

        rows.push({
          title: lesson.title,
          trackCode: (course.track.id || "COURSE").toUpperCase(),
          trackTitle: course.track.title,
          status: "completed",
          date: "Synced",
        });
      });
    });

    drawer.innerHTML = `
      <div class="history-drawer-head">
        <span>Completed Lessons Log</span>
        <strong>${rows.length} ${rows.length === 1 ? "entry" : "entries"}</strong>
      </div>
      ${
        rows.length
          ? `<div class="history-drawer-list">
              ${rows
                .map(
                  (row) => `
                <div class="history-row">
                  <div class="history-row-main">
                    <span class="course-code">${esc(row.trackCode)}</span>
                    <div>
                      <div class="history-row-title">${esc(row.title)}</div>
                      <div class="history-row-sub">${esc(row.trackTitle)} · ${esc(row.date)}</div>
                    </div>
                  </div>
                  <div class="history-row-badges">
                    <span class="course-category">${esc(row.status)}</span>
                  </div>
                </div>
              `,
                )
                .join("")}
            </div>`
          : `<p class="history-empty">No completed lessons yet.</p>`
      }
    `;

    drawer.hidden = false;
  }

  // =========================================
  // INLINE VIDEO THEATER DOCK (BELOW TIMELINE)
  // =========================================

  function closeLessonTheater() {
    const dock = $("lessonTheater");
    if (!dock) return;
    dock.hidden = true;
    const player = $("theaterPlayer");
    if (player) player.innerHTML = "";
  }

  function openLessonTheater(course, lesson, onToggleComplete) {
    const host =
      $("timelinePanel") || $("brief") || document.querySelector("main");
    if (!host) return;

    let dock = $("lessonTheater");
    if (!dock) {
      dock = document.createElement("section");
      dock.id = "lessonTheater";
      dock.className = "lesson-theater";
      dock.innerHTML = `
        <div class="theater-topbar">
          <div class="theater-heading">
            <span class="course-category" id="theaterModule"></span>
            <h3 id="theaterTitle"></h3>
            <p class="theater-meta" id="theaterMeta"></p>
          </div>
          <button type="button" class="round" id="theaterClose" aria-label="Close video">✕</button>
        </div>

        <div class="theater-body">
          <div class="theater-player" id="theaterPlayer"></div>
          <aside class="theater-side">
            <p class="theater-desc" id="theaterDesc"></p>
            <button type="button" class="btn btn-primary" id="theaterCompleteBtn"></button>
          </aside>
        </div>
      `;
      host.append(dock);
      $("theaterClose").addEventListener("click", closeLessonTheater);
    }

    const isDone = course.enrollment.doneLessonIds.includes(lesson.id);

    $("theaterModule").textContent =
      `${course.track.title} • ${lesson.moduleTitle || "Module"}`;
    $("theaterTitle").textContent = lesson.title;
    $("theaterMeta").textContent = [
      lesson.type ? lesson.type.toUpperCase() : "VIDEO LESSON",
      lesson.duration || "20 min",
      isDone ? "Completed" : "Not yet completed",
    ].join(" · ");

    const player = $("theaterPlayer");
    const media = getVideoEmbed(lesson);

    if (media?.type === "video") {
      player.innerHTML = `<video controls autoplay playsinline preload="metadata" src="${esc(media.src)}"></video>`;
    } else if (media?.type === "iframe") {
      player.innerHTML = `
        <iframe
          src="${esc(media.src)}"
          title="${esc(lesson.title)}"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen></iframe>`;
    } else {
      player.innerHTML = `<div class="theater-empty">No video URL found on this lesson yet.</div>`;
    }

    $("theaterDesc").textContent =
      lesson.description ||
      lesson.summary ||
      `Watch "${lesson.title}" and mark it complete once you finish.`;

    const completeBtn = $("theaterCompleteBtn");
    completeBtn.textContent = isDone
      ? "✓ Completed (Mark Not Yet)"
      : "Mark as Completed";
    completeBtn.onclick = () => {
      onToggleComplete(lesson.id);
      closeLessonTheater();
    };

    dock.hidden = false;
    dock.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // =========================================
  // CENTRAL DASHBOARD SYNC
  // =========================================

  function applyLessonToggle(course, lessonId, courses) {
    const updatedIds = toggleLessonDone(
      course.enrollment.userId,
      course.track.id,
      lessonId,
      course.enrollment.initialDoneIds,
    );

    course.enrollment.doneLessonIds = updatedIds;

    const rebuilt = buildCourse(course.enrollment, course.track);
    Object.assign(course, rebuilt);

    const nextActiveId = course.next
      ? course.track.id
      : courses.find((c) => c.next)?.track.id || course.track.id;

    syncDashboard(nextActiveId, courses);
  }

  function syncDashboard(selectedTrackId, courses) {
    const current =
      courses.find((c) => c.track.id === selectedTrackId) ||
      courses.find((c) => c.next) ||
      courses[0];

    if (!current) return;
    activeCourseId = current.track.id;

    renderTimeline(current, courses);
    renderBrief(current, courses);
    renderCourses(courses);
    if (historyExpanded) {
      renderHistoryDrawer(courses, true);
    }
  }

  // =========================================
  // NAVIGATION / OPEN TASK
  // =========================================

  function openLesson(course, specificLesson, courses) {
    const targetLesson = specificLesson || course.next || course.lessons[0];
    if (!targetLesson) return;

    if (CONFIG.lessonPage) {
      const url = new URL(getPagePath(CONFIG.lessonPage), window.location.href);
      url.searchParams.set("trackId", course.track.id);
      url.searchParams.set("lessonId", targetLesson.id);
      window.location.href = url.href;
      return;
    }

    openLessonTheater(course, targetLesson, (lessonId) =>
      applyLessonToggle(course, lessonId, courses),
    );
  }

  // =========================================
  // TIMELINE
  // =========================================

  function renderTimeline(course, courses) {
    const timeline = $("timeline");
    if (!timeline) return;

    timeline.innerHTML = course.lessons
      .map((lesson, index) => {
        const isDone = course.enrollment.doneLessonIds.includes(lesson.id);
        const isNext = course.next?.id === lesson.id;
        const statusText = isDone
          ? "Completed"
          : isNext
            ? "Up next"
            : "Not started";
        const marker = isDone ? "✓" : isNext ? "▶" : index + 1;

        return `
        <div
          class="timeline-item ${isDone ? "completed" : ""} ${isNext ? "current" : ""}"
          data-lesson-id="${esc(lesson.id)}"
          role="button"
          tabindex="0">
          <span
            class="timeline-marker"
            title="${isDone ? "Mark as not completed" : "Mark as completed"}"
            aria-label="${isDone ? "Mark as not completed" : "Mark as completed"}">${marker}</span>
          <span class="timeline-title">${esc(lesson.title)}</span>
          <div class="timeline-meta">
            <span class="timeline-status">${statusText}</span>
          </div>
        </div>
      `;
      })
      .join("");

    if ($("taskCount")) {
      $("taskCount").textContent =
        `${course.completed}/${course.total} lessons completed`;
    }

    timeline.querySelectorAll(".timeline-item").forEach((item) => {
      const lessonId = item.dataset.lessonId;
      const markerBtn = item.querySelector(".timeline-marker");

      markerBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        applyLessonToggle(course, lessonId, courses);
      });

      const activate = () => {
        const lesson = course.lessons.find((l) => l.id === lessonId);
        if (!lesson) return;
        openLesson(course, lesson, courses);
      };

      item.addEventListener("click", activate);
      item.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activate();
        }
      });
    });
  }

  // =========================================
  // BRIEF FOR TODAY
  // =========================================

  function renderBrief(course, courses) {
    if ($("briefTitle")) {
      $("briefTitle").textContent = course.next
        ? `You're ${course.percentage}% through ${course.track.title}`
        : `You completed ${course.track.title}!`;
    }

    if ($("briefText")) {
      $("briefText").textContent = course.next
        ? `Complete ${course.next.title} to stay ahead of the cohort milestone and unlock the next module.`
        : `Congratulations! You have finished every lesson and lab in ${course.track.title}.`;
    }

    if ($("briefBtn")) {
      $("briefBtn").innerHTML = course.next
        ? `Continue Learning <span>▷</span>`
        : `Completed`;

      $("briefBtn").disabled = !course.next;

      $("briefBtn").onclick = () => openLesson(course, course.next, courses);
    }
  }

  // =========================================
  // COURSE CARDS
  // =========================================

  function renderCourses(courses) {
    const container = $("courseList");
    if (!container) return;

    container.innerHTML = courses
      .map((course) => {
        const track = course.track;
        const code = (track.code || track.id || "T1").toUpperCase();
        const status = course.percentage === 100 ? "Completed" : "In Progress";
        const isActive = course.track.id === activeCourseId;

        return `
        <article
          class="course-card ${isActive ? "is-active" : ""}"
          data-course-id="${esc(track.id)}">
          <div class="course-card-top">
            <div class="course-card-meta-row">
              <span class="course-code">${esc(code)}</span>
              <span class="course-category">${status}</span>
            </div>

            <h3>${esc(track.title)}</h3>

            <p class="course-next">
              ${
                course.next
                  ? `Next: ${esc(course.next.title)}`
                  : "All lessons completed"
              }
            </p>
          </div>

          <div class="course-progress">
            <div class="progress-info">
              <span>Progress</span>
              <strong>${course.percentage}%</strong>
            </div>

            <div class="progress-bar">
              <div
                class="progress-fill"
                style="width: ${course.percentage}%">
              </div>
            </div>

            <button
              class="continue-btn"
              data-continue="${esc(track.id)}"
              ${course.next ? "" : "disabled"}>
              ${course.next ? "Continue Learning →" : "Completed"}
            </button>
          </div>
        </article>
      `;
      })
      .join("");

    container.querySelectorAll("[data-continue]").forEach((button) => {
      button.addEventListener("click", () => {
        const course = courses.find(
          (item) => item.track.id === button.dataset.continue,
        );
        if (!course) return;

        const wasAlreadyActive = activeCourseId === course.track.id;
        closeLessonTheater();
        syncDashboard(course.track.id, courses);

        if (wasAlreadyActive && course.next) {
          openLesson(course, course.next, courses);
        } else {
          $("timelinePanel")?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        }
      });
    });
  }

  // =========================================
  // SEARCH
  // =========================================

  function setupSearch(courses) {
    const search = $("search");
    if (!search) return;

    search.addEventListener("input", () => {
      const query = search.value.trim().toLowerCase();

      const filtered = courses.filter(
        (course) =>
          course.track.title.toLowerCase().includes(query) ||
          (course.track.topic || "").toLowerCase().includes(query) ||
          course.lessons.some((lesson) =>
            lesson.title.toLowerCase().includes(query),
          ),
      );

      renderCourses(filtered);

      if ($("noMatch")) {
        $("noMatch").hidden = filtered.length !== 0;
      }
    });
  }

  // =========================================
  // USER INTERFACE
  // =========================================

  function setupPage(user, courses) {
    if ($("today")) {
      $("today").textContent = new Date().toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      });
    }

    document.querySelectorAll("[data-link]").forEach((link) => {
      const key = link.dataset.link;
      if (key === "history") {
        link.href = "#history";
        link.addEventListener("click", (e) => {
          e.preventDefault();
          renderHistoryDrawer(courses, !historyExpanded);
          $("inlineHistoryDrawer")?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        });
        return;
      }

      const page = CONFIG.links[key];
      if (page) {
        link.href = getPagePath(page);
      }
    });

    const name = user.name || "Student";

    if ($("userName")) $("userName").textContent = name;
    if ($("userRole")) $("userRole").textContent = user.role || "student";
    if ($("welcome")) $("welcome").textContent = `Welcome back, ${name.split(" ")[0]}`;

    if ($("avatar")) {
      $("avatar").textContent = name
        .split(" ")
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
    }

    if (typeof window.logout === "function" && $("signOut")) {
      $("signOut").addEventListener("click", window.logout);
    }

    if (typeof window.toggleTheme === "function" && $("themeBtn")) {
      $("themeBtn").addEventListener("click", window.toggleTheme);
    }
  }

  // =========================================
  // INITIALIZATION
  // =========================================

  async function init() {
    try {
      await initData();

      const sessionUser =
        typeof getCurrentUser === "function" ? getCurrentUser() : null;
      const users = typeof getUsers === "function" ? getUsers() : [];
      const user =
        users.find((item) => item.id === (sessionUser?.id || FALLBACK_USER_ID)) ||
        users.find((item) => item.id === FALLBACK_USER_ID);

      if (!user) {
        throw new Error("Student account not found in portal_users");
      }

      const tracks = typeof getTracks === "function" ? getTracks(false) : [];
      const enrollments =
        typeof getEnrollments === "function" ? getEnrollments() : [];

      const myEnrollments = enrollments.filter(
        (enrollment) => enrollment.userId === user.id,
      );

      const courses = myEnrollments.flatMap((enrollment) => {
        const track = tracks.find((item) => item.id === enrollment.trackId);
        return track ? [buildCourse(enrollment, track)] : [];
      });

      setupPage(user, courses);

      if (!courses.length) {
        if ($("empty")) $("empty").hidden = false;
        return;
      }

      if ($("empty")) $("empty").hidden = true;

      const initialCourse =
        courses.find((course) => course.next) || courses[0];

      syncDashboard(initialCourse.track.id, courses);
      setupSearch(courses);

      if ($("timelinePanel")) $("timelinePanel").hidden = false;
      if ($("brief")) $("brief").hidden = false;
      if ($("coursesSection")) $("coursesSection").hidden = false;
    } catch (error) {
      console.error("Courses page error:", error);

      if ($("errorText")) {
        $("errorText").textContent =
          error.message || "Unable to load your courses.";
      }

      if ($("error")) {
        $("error").hidden = false;
      }
    } finally {
      if ($("loading")) {
        $("loading").hidden = true;
      }
    }
  }

  init();
})();