(() => {
  "use strict";

  const currentUser = requireAuth(["student", "admin"]);
  if (!currentUser) return;

  const ATTEMPTS_KEY = "portal_quiz_attempts_v1";
  const PROGRESS_KEY = "courselab_completed_lessons_v1";
  const MAX_QUIZ_ATTEMPTS = 3;

  const $ = (id) => document.getElementById(id);

  const todayEl = $("hs-today");
  const searchInput = $("hs-search");
  const openQuizBtn = $("hs-open-quiz-btn");
  const openLabBtn = $("hs-open-lab-btn");

  const feedbackBanner = $("hs-feedback");
  const loadingBox = $("hs-loading");
  const errorBox = $("hs-error");
  const errorText = $("hs-error-text");
  const retryBtn = $("hs-retry-btn");
  const workspace = $("hs-workspace");

  const avgScoreEl = $("hs-avg-score");
  const avgSubEl = $("hs-avg-sub");
  const completedCountEl = $("hs-completed-count");
  const completedSubEl = $("hs-completed-sub");
  const approvedCountEl = $("hs-approved-count");
  const approvedSubEl = $("hs-approved-sub");

  const filterBar = $("hs-filter-bar");
  const tableWrap = $("hs-table-wrap");
  const tbody = $("hs-tbody");
  const emptyBox = $("hs-empty-box");
  const emptyTitle = $("hs-empty-title");
  const emptyDesc = $("hs-empty-desc");
  const emptyQuizBtn = $("hs-empty-quiz-btn");

  const modalBackdrop = $("hs-modal-backdrop");
  const modalTitle = $("hs-modal-title");
  const modalClose = $("hs-modal-close");
  const modalBody = $("hs-modal-body");

  let tracks = [];
  let enrollments = [];
  let submissions = [];
  let activeFilter = "all";
  let searchQuery = "";
  let feedbackTimer = null;
  let lastFocusedEl = null;

  /* Built-in Quiz Question Bank (scored out of 20: 4 questions x 5 pts) */
  const QUIZ_BANK = {
    l3: [
      {
        q: "Which HTML5 element is best for the main navigation bar of a site?",
        options: ["<div class='top'>", "<nav>", "<section>", "<aside>"],
        answer: 1
      },
      {
        q: "Why should every content image include an alt attribute?",
        options: [
          "It makes images load faster",
          "It describes the image for screen readers and broken links",
          "It automatically resizes the image",
          "It is required only for SVG icons"
        ],
        answer: 1
      },
      {
        q: "Which attribute connects a <label> directly to an <input> element?",
        options: ["name", "target", "for", "aria-role"],
        answer: 2
      },
      {
        q: "How many <h1> headings should a typical single page contain for clean structure?",
        options: ["One main page heading", "At least five", "Zero", "One inside every button"],
        answer: 0
      }
    ],
    l8: [
      {
        q: "Which method attaches a click handler without overwriting existing listeners?",
        options: ["element.onclick =", "element.addEventListener('click', fn)", "document.bindClick()", "window.listen()"],
        answer: 1
      },
      {
        q: "What does event.preventDefault() do inside a form submit handler?",
        options: [
          "Deletes the form data",
          "Stops the browser from reloading the page",
          "Clears localStorage",
          "Disables CSS transitions"
        ],
        answer: 1
      },
      {
        q: "Which method converts a JavaScript array into a string for localStorage?",
        options: ["JSON.parse()", "JSON.stringify()", "Array.toJSON()", "Object.serialize()"],
        answer: 1
      },
      {
        q: "Which keyword pauses inside an async function until fetch() resolves?",
        options: ["defer", "wait", "await", "yield"],
        answer: 2
      }
    ],
    l13: [
      {
        q: "Which OOP principle hides internal fields using private access and getters/setters?",
        options: ["Polymorphism", "Encapsulation", "Overloading", "Compilation"],
        answer: 1
      },
      {
        q: "Which keyword is used in Java to inherit from a superclass?",
        options: ["implements", "inherits", "extends", "superclass"],
        answer: 2
      },
      {
        q: "What is a constructor's main role in a Java class?",
        options: [
          "Destroy unused objects",
          "Initialize a new object's state when created",
          "Import external packages",
          "Replace the main() method"
        ],
        answer: 1
      },
      {
        q: "Which annotation checks that a subclass method correctly overrides a parent method?",
        options: ["@Extend", "@Override", "@Virtual", "@Super"],
        answer: 1
      }
    ]
  };

  function getQuizQuestions(lesson, track) {
    if (Array.isArray(lesson?.questions) && lesson.questions.length) {
      return lesson.questions.map((item) => ({
        q: item.prompt || item.q || "",
        options: Array.isArray(item.options) ? item.options : [],
        answer: Number.isInteger(item.correctIndex) ? item.correctIndex : Number(item.answer || 0)
      }));
    }
    if (QUIZ_BANK[lesson.id]) return QUIZ_BANK[lesson.id];
    const title = track?.title || "this track";
    return [
      {
        q: `What is the main goal of "${lesson.title}" in ${title}?`,
        options: [
          "Verify core concepts through practice",
          "Skip hands-on labs completely",
          "Disable version control",
          "Remove semantic structure"
        ],
        answer: 0
      },
      {
        q: "What should you check before submitting a lab or assessment?",
        options: [
          "Only desktop layout",
          "Console errors, keyboard navigation, and mobile responsiveness",
          "Nothing if it looks okay once",
          "Delete all labels"
        ],
        answer: 1
      },
      {
        q: "According to CourseLab rules, how many times can a quiz be attempted?",
        options: ["1 time only", "Up to 3 times, keeping the best score", "Unlimited, keeping the last score", "2 times"],
        answer: 1
      },
      {
        q: "Where are your local progress and quiz results saved in this portal?",
        options: ["In browser localStorage", "Inside CSS comments", "In the page title", "Nowhere"],
        answer: 0
      }
    ];
  }

  function esc(val) {
    return String(val ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[ch]);
  }

  function nid(val) {
    return String(val ?? "").trim();
  }

  function low(val) {
    return nid(val).toLowerCase();
  }

  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function formatDate(iso) {
    if (!iso) return "—";
    const parsed = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function showFeedback(type, text) {
    clearTimeout(feedbackTimer);
    feedbackBanner.textContent = text;
    feedbackBanner.className = `hs-feedback ${type === "error" ? "is-error" : "is-success"}`;
    feedbackBanner.hidden = false;
    feedbackTimer = setTimeout(() => {
      feedbackBanner.hidden = true;
    }, 4500);
  }

  function setViewState(state) {
    loadingBox.hidden = state !== "loading";
    errorBox.hidden = state !== "error";
    workspace.hidden = state !== "ready";
  }

  /* ---------- Progress & Quiz Unlock Helpers ---------- */
  function readProgressStore() {
    try {
      return JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function writeProgressStore(trackId, ids) {
    try {
      const store = readProgressStore();
      store[`${nid(currentUser.id)}_${nid(trackId)}`] = ids;
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(store));
    } catch { /* ignore */ }
  }

  function getDoneLessonIds(trackId) {
    const key = `${nid(currentUser.id)}_${nid(trackId)}`;
    const saved = readProgressStore()[key];
    const fromEnroll = enrollments
      .filter((e) => nid(e.userId) === nid(currentUser.id) && nid(e.trackId) === nid(trackId))
      .flatMap((e) => e.doneLessonIds || []);
    const base = Array.isArray(saved) ? saved : fromEnroll;
    return new Set(base.map(nid).filter(Boolean));
  }

  function getOrderedTrackItems(track) {
    return (Array.isArray(track?.modules) ? track.modules : [])
      .flatMap((mod, mi) =>
        (mod.lessons || []).map((lesson, li) => ({
          ...lesson,
          moduleTitle: mod.title || `Module ${mi + 1}`,
          _modOrder: mi,
          _order: lesson.order ?? li
        }))
      )
      .sort((a, b) => (a._modOrder - b._modOrder) || (a._order - b._order));
  }

  function getMissingBefore(track, lessonId) {
    const ordered = getOrderedTrackItems(track);
    const idx = ordered.findIndex((item) => nid(item.id) === nid(lessonId));
    if (idx <= 0) return [];
    const done = getDoneLessonIds(track.id);
    return ordered.slice(0, idx).filter((item) => !done.has(nid(item.id)));
  }

  /* ---------- Quiz Attempts Store (Business Rule #3) ---------- */
  function readAttemptsStore() {
    try {
      return JSON.parse(localStorage.getItem(ATTEMPTS_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function writeAttemptsStore(store) {
    try {
      localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(store));
    } catch { /* ignore */ }
  }

  function getQuizAttemptRecord(lessonId) {
    const key = `${currentUser.id}_${lessonId}`;
    const store = readAttemptsStore();
    if (store[key]) return store[key];

    const existing = submissions.find(
      (s) => s.userId === currentUser.id && s.lessonId === lessonId
    );
    if (existing) {
      const seeded = {
        attempts: 1,
        bestScore: typeof existing.score === "number" ? existing.score : 0,
        lastAnswers: null,
        history: [{ date: existing.date || todayISO(), score: existing.score ?? 0, answers: null }]
      };
      store[key] = seeded;
      writeAttemptsStore(store);
      return seeded;
    }

    return { attempts: 0, bestScore: null, lastAnswers: null, history: [] };
  }

  function saveQuizAttemptRecord(lessonId, record) {
    const key = `${currentUser.id}_${lessonId}`;
    const store = readAttemptsStore();
    store[key] = record;
    writeAttemptsStore(store);
  }

  /* ---------- Data Lookups ---------- */
  function findTrack(trackId) {
    return tracks.find((t) => t.id === trackId) || null;
  }

  function findLesson(trackId, lessonId) {
    const track = findTrack(trackId);
    if (track) {
      for (const mod of track.modules || []) {
        const hit = (mod.lessons || []).find((l) => l.id === lessonId);
        if (hit) return { track, module: mod, lesson: hit };
      }
    }
    for (const t of tracks) {
      for (const mod of t.modules || []) {
        const hit = (mod.lessons || []).find((l) => l.id === lessonId);
        if (hit) return { track: t, module: mod, lesson: hit };
      }
    }
    return { track, module: null, lesson: null };
  }

  function getUserEnrollments() {
    return enrollments.filter((e) => nid(e.userId) === nid(currentUser.id));
  }

  function getUserSubmissions() {
    return submissions
      .filter((s) => nid(s.userId) === nid(currentUser.id))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  }

  /* STRICT: Only return quizzes/labs from tracks the user is actually enrolled in */
  function getEnrolledAssessments(typeFilter) {
    const enrolledIds = new Set(getUserEnrollments().map((e) => nid(e.trackId)));
    if (!enrolledIds.size) return [];

    const sourceTracks = tracks.filter((t) => enrolledIds.has(nid(t.id)) && t.published);
    const list = [];

    for (const track of sourceTracks) {
      const ordered = getOrderedTrackItems(track);
      for (const lesson of ordered) {
        const t = low(lesson.type);
        if (!typeFilter || t === typeFilter) {
          const mod = (track.modules || []).find((m) => m.id === lesson.moduleId) || null;
          list.push({ track, module: mod, lesson });
        }
      }
    }
    return list;
  }

  function statusMeta(status) {
    const s = low(status);
    if (s === "approved") return { key: "approved", label: "Approved", cls: "is-approved" };
    if (s === "changes requested") return { key: "changes", label: "Changes Requested", cls: "is-changes" };
    return { key: "submitted", label: "Submitted", cls: "is-submitted" };
  }

  function markLessonDone(trackId, lessonId) {
    let updatedIds = null;
    enrollments = enrollments.map((e) => {
      if (nid(e.userId) === nid(currentUser.id) && nid(e.trackId) === nid(trackId)) {
        const set = getDoneLessonIds(trackId);
        set.add(nid(lessonId));
        updatedIds = [...set];
        return { ...e, doneLessonIds: updatedIds };
      }
      return e;
    });
    if (updatedIds) {
      saveEnrollments(enrollments);
      writeProgressStore(trackId, updatedIds);
    }
  }

  /* ---------- Header ---------- */
  function setupChrome() {
    todayEl.textContent = new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric"
    });
  }

  /* ---------- Rendering ---------- */
  function renderKPIs(userSubs) {
    const graded = userSubs.filter((s) => typeof s.score === "number");
    if (graded.length) {
      const avg = graded.reduce((sum, s) => sum + s.score, 0) / graded.length;
      const pct = Math.round((avg / 20) * 100);
      avgScoreEl.textContent = `${avg.toFixed(1)} / 20`;
      avgSubEl.textContent = `${pct}% across ${graded.length} graded ${graded.length === 1 ? "item" : "items"}`;
    } else {
      avgScoreEl.textContent = "—";
      avgSubEl.textContent = "No graded items yet";
    }

    const myEnrollments = getUserEnrollments();
    const enrolledAssessments = myEnrollments.length
      ? tracks
          .filter((t) => myEnrollments.some((e) => nid(e.trackId) === nid(t.id)))
          .flatMap((t) => (t.modules || []).flatMap((m) => (m.lessons || []).filter((l) => ["lab", "quiz"].includes(low(l.type)))))
      : [];
    const submittedLessonIds = new Set(userSubs.map((s) => s.lessonId));
    const totalAssessments = Math.max(enrolledAssessments.length, submittedLessonIds.size);
    completedCountEl.textContent = `${submittedLessonIds.size} / ${totalAssessments}`;
    completedSubEl.textContent = myEnrollments.length
      ? `Across ${myEnrollments.length} enrolled ${myEnrollments.length === 1 ? "track" : "tracks"}`
      : "Enroll in a track to unlock labs & quizzes";

    const approved = userSubs.filter((s) => statusMeta(s.status).key === "approved").length;
    const pending = userSubs.filter((s) => statusMeta(s.status).key === "submitted").length;
    const changes = userSubs.filter((s) => statusMeta(s.status).key === "changes").length;
    approvedCountEl.textContent = `${approved} Approved`;
    approvedSubEl.textContent = `${pending} submitted · ${changes} changes requested`;
  }

  function renderFilters(userSubs) {
    const count = (fn) => userSubs.filter(fn).length;
    const items = [
      ["all", "All", userSubs.length],
      ["approved", "Approved", count((s) => statusMeta(s.status).key === "approved")],
      ["changes", "Changes Requested", count((s) => statusMeta(s.status).key === "changes")],
      ["submitted", "Submitted", count((s) => statusMeta(s.status).key === "submitted")],
      ["quiz", "Quizzes", count((s) => low(findLesson(s.trackId, s.lessonId).lesson?.type) === "quiz")]
    ];

    filterBar.innerHTML = items
      .map(([key, label, n]) => `
        <button
          type="button"
          class="hs-filter-pill ${activeFilter === key ? "is-active" : ""}"
          data-filter="${key}"
        >
          ${label} (${n})
        </button>
      `)
      .join("");
  }

  function renderTable() {
    const userSubs = getUserSubmissions();
    renderKPIs(userSubs);
    renderFilters(userSubs);

    const filtered = userSubs.filter((sub) => {
      const info = findLesson(sub.trackId, sub.lessonId);
      const st = statusMeta(sub.status);
      const isQuiz = low(info.lesson?.type) === "quiz";

      if (activeFilter === "approved" && st.key !== "approved") return false;
      if (activeFilter === "changes" && st.key !== "changes") return false;
      if (activeFilter === "submitted" && st.key !== "submitted") return false;
      if (activeFilter === "quiz" && !isQuiz) return false;

      if (!searchQuery) return true;
      const haystack = [
        info.lesson?.title,
        info.track?.title,
        sub.trackId,
        sub.status,
        sub.feedback,
        sub.content
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(searchQuery);
    });

    if (!filtered.length) {
      tableWrap.hidden = true;
      emptyBox.hidden = false;
      if (!userSubs.length) {
        emptyTitle.textContent = "No submissions or quiz attempts yet";
        emptyDesc.textContent = "Enroll in a track, finish the lessons before a quiz, then take the quiz or submit a lab to view your results here.";
      } else {
        emptyTitle.textContent = "No matching records";
        emptyDesc.textContent = "Try clearing your search or switching status filters.";
      }
      return;
    }

    emptyBox.hidden = true;
    tableWrap.hidden = false;

    tbody.innerHTML = filtered
      .map((sub) => {
        const { track, lesson } = findLesson(sub.trackId, sub.lessonId);
        const st = statusMeta(sub.status);
        const isQuiz = low(lesson?.type) === "quiz";
        const typeTag = isQuiz ? "Quiz" : "Lab";
        const title = lesson?.title || `Task ${sub.lessonId}`;
        const courseCode = (track?.id || sub.trackId || "").toUpperCase();
        const courseName = track?.title || courseCode;
        const scoreText = typeof sub.score === "number" ? `${sub.score} / 20` : "Pending";
        const fbText = sub.feedback?.trim()
          ? sub.feedback
          : (st.key === "submitted" ? "Awaiting instructor review..." : "No comment provided.");

        return `
          <tr tabindex="0" data-sub-id="${esc(sub.id)}" title="Open submission details">
            <td data-label="Assessment">
              <span class="hs-cell-title">${esc(title)}</span>
              <span class="hs-cell-type">${typeTag}</span>
            </td>
            <td data-label="Course">
              <span class="hs-cell-course" title="${esc(courseName)}">${esc(courseCode)} · ${esc(track?.topic || "Track")}</span>
            </td>
            <td data-label="Submitted">${esc(formatDate(sub.date))}</td>
            <td data-label="Score"><span class="hs-cell-score">${esc(scoreText)}</span></td>
            <td data-label="Status"><span class="hs-status ${st.cls}">${esc(st.label)}</span></td>
            <td data-label="Instructor Feedback"><span class="hs-cell-feedback">${esc(fbText)}</span></td>
          </tr>
        `;
      })
      .join("");
  }

  /* ---------- Modal Helpers ---------- */
  function openModal(title, htmlContent) {
    lastFocusedEl = document.activeElement;
    modalTitle.textContent = title;
    modalBody.innerHTML = htmlContent;
    modalBackdrop.hidden = false;
    document.body.style.overflow = "hidden";
    modalClose.focus();
  }

  function closeModal() {
    modalBackdrop.hidden = true;
    modalBody.innerHTML = "";
    document.body.style.overflow = "";
    if (lastFocusedEl && typeof lastFocusedEl.focus === "function") {
      lastFocusedEl.focus();
    }
  }

  /* ---------- Quiz Review Renderer (Correct / Incorrect Answers) ---------- */
  function renderAnswerReviewView(track, lesson, answers, rec, onBack) {
    const questions = getQuizQuestions(lesson, track);
    const correctCount = questions.reduce(
      (sum, item, idx) => sum + (Number(answers[idx]) === item.answer ? 1 : 0),
      0
    );
    const score = Math.round((correctCount / questions.length) * 20);
    const remaining = Math.max(0, MAX_QUIZ_ATTEMPTS - rec.attempts);

    modalTitle.textContent = `Answer Review — ${lesson.title}`;
    modalBody.innerHTML = `
      <div class="hs-detail-meta">
        <span class="tag">${esc(track.title)}</span>
        <span class="hs-status ${correctCount >= Math.ceil(questions.length / 2) ? "is-approved" : "is-wrong"}">
          ${correctCount} / ${questions.length} Correct (${score}/20)
        </span>
        <span class="hs-kpi-sub">Best score kept: <strong>${rec.bestScore ?? score} / 20</strong></span>
      </div>

      ${questions.map((item, qIdx) => {
        const picked = Number(answers[qIdx]);
        const isRight = picked === item.answer;
        return `
          <div class="hs-quiz-card">
            <div class="hs-quiz-q-head">
              <div class="hs-quiz-q-title">
                <span class="hs-quiz-num">Q${qIdx + 1}</span>
                <span>${esc(item.q)}</span>
              </div>
              <span class="hs-status ${isRight ? "is-approved" : "is-wrong"}">
                ${isRight ? "✓ Correct" : "✕ Incorrect"}
              </span>
            </div>
            <div class="hs-quiz-options">
              ${item.options.map((opt, oIdx) => {
                const isCorrectOpt = oIdx === item.answer;
                const isUserOpt = oIdx === picked;
                let cls = "";
                let badge = "";
                if (isCorrectOpt && isUserOpt) {
                  cls = "is-correct";
                  badge = "✓ Your Answer";
                } else if (isCorrectOpt) {
                  cls = "is-correct";
                  badge = "✓ Correct Answer";
                } else if (isUserOpt) {
                  cls = "is-wrong";
                  badge = "✕ Your Answer";
                }
                return `
                  <div class="hs-review-option ${cls}">
                    <span>${esc(opt)}</span>
                    ${badge ? `<span class="hs-review-tag">${badge}</span>` : ""}
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        `;
      }).join("")}

      <div class="hs-modal-actions">
        ${onBack ? `<button type="button" class="btn btn-secondary" id="hs-review-back-btn">← Back</button>` : ""}
        ${remaining > 0
          ? `<button type="button" class="btn btn-secondary" id="hs-review-retake-btn">Retake Quiz (${remaining} left)</button>`
          : ""}
        <button type="button" class="btn btn-primary" data-close-modal>Close</button>
      </div>
    `;

    $("hs-review-back-btn")?.addEventListener("click", () => onBack?.());
    $("hs-review-retake-btn")?.addEventListener("click", () => openQuizModal(track.id, lesson.id));
  }

  /* ---------- 1. Open Submission / Result Details Modal ---------- */
  function openSubmissionModal(subId) {
    const sub = submissions.find((s) => s.id === subId && nid(s.userId) === nid(currentUser.id));
    if (!sub) return;

    const { track, lesson } = findLesson(sub.trackId, sub.lessonId);
    const st = statusMeta(sub.status);
    const isQuiz = low(lesson?.type) === "quiz";
    const isUrl = /^https?:\/\//i.test(String(sub.content || "").trim());
    const scoreText = typeof sub.score === "number" ? `${sub.score} / 20` : "Not graded yet";

    let extraHtml = "";
    let quizRec = null;
    let savedAnswers = null;

    if (isQuiz && lesson) {
      quizRec = getQuizAttemptRecord(lesson.id);
      savedAnswers = Array.isArray(quizRec.lastAnswers)
        ? quizRec.lastAnswers
        : (quizRec.history?.slice().reverse().find((h) => Array.isArray(h.answers))?.answers || null);
      const remaining = Math.max(0, MAX_QUIZ_ATTEMPTS - quizRec.attempts);

      extraHtml = `
        <div class="hs-detail-box">
          <strong>Quiz Attempts (Rule: Max 3, Best Score Kept)</strong>
          <p>Used: <strong>${quizRec.attempts} / ${MAX_QUIZ_ATTEMPTS}</strong> · Best score: <strong>${quizRec.bestScore ?? sub.score ?? 0} / 20</strong></p>
        </div>
        <div class="hs-modal-actions">
          ${savedAnswers
            ? `<button type="button" class="btn btn-secondary" id="hs-view-answers-btn">View My Answers</button>`
            : ""}
          ${remaining > 0
            ? `<button type="button" class="btn btn-primary" id="hs-retake-quiz-btn">Retake Quiz (${remaining} left)</button>`
            : `<span class="hs-kpi-sub">Maximum 3 attempts reached. Best score kept.</span>`}
          <button type="button" class="btn btn-secondary" data-close-modal>Close</button>
        </div>
      `;
    } else if (!isQuiz && st.key === "changes") {
      extraHtml = `
        <form id="hs-resubmit-form" class="hs-form" novalidate>
          <div class="hs-field">
            <label for="hs-resubmit-url">Updated submission link or notes</label>
            <input
              type="text"
              id="hs-resubmit-url"
              class="hs-input"
              value="${esc(sub.content || "")}"
              placeholder="https://github.com/username/project"
              aria-describedby="hs-resubmit-error"
            />
            <small id="hs-resubmit-error" class="hs-field-error" role="alert"></small>
          </div>
          <div class="hs-modal-actions">
            <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary">Resubmit Task</button>
          </div>
        </form>
      `;
    } else {
      extraHtml = `
        <div class="hs-modal-actions">
          <a href="${getPagePath("courses.html")}" class="btn btn-secondary">Go to My Courses</a>
          <button type="button" class="btn btn-primary" data-close-modal>Close</button>
        </div>
      `;
    }

    openModal(
      lesson?.title || `Submission ${sub.id}`,
      `
        <div class="hs-detail-meta">
          <span class="tag">${esc(track?.title || sub.trackId)}</span>
          <span class="hs-status ${st.cls}">${esc(st.label)}</span>
          <span class="hs-kpi-sub">Submitted ${esc(formatDate(sub.date))}</span>
        </div>

        <div class="hs-detail-box">
          <strong>Score</strong>
          <p><strong>${esc(scoreText)}</strong></p>
        </div>

        <div class="hs-detail-box">
          <strong>Submitted Work</strong>
          <p>
            ${isUrl
              ? `<a href="${esc(sub.content)}" target="_blank" rel="noopener noreferrer" class="hs-detail-link">${esc(sub.content)}</a>`
              : esc(sub.content || "No link provided")}
          </p>
        </div>

        <div class="hs-detail-box">
          <strong>Instructor Feedback</strong>
          <p>${esc(sub.feedback?.trim() || "No instructor comment yet.")}</p>
        </div>

        ${extraHtml}
      `
    );

    $("hs-view-answers-btn")?.addEventListener("click", () => {
      if (track && lesson && savedAnswers && quizRec) {
        renderAnswerReviewView(track, lesson, savedAnswers, quizRec, () => openSubmissionModal(subId));
      }
    });

    const retakeBtn = $("hs-retake-quiz-btn");
    if (retakeBtn && lesson && track) {
      retakeBtn.addEventListener("click", () => openQuizModal(track.id, lesson.id));
    }

    const resubmitForm = $("hs-resubmit-form");
    if (resubmitForm) {
      const inputEl = $("hs-resubmit-url");
      const errEl = $("hs-resubmit-error");
      inputEl.addEventListener("input", () => {
        errEl.textContent = "";
        inputEl.removeAttribute("aria-invalid");
      });
      resubmitForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const val = inputEl.value.trim();
        if (val.length < 5) {
          errEl.textContent = "Please enter a valid GitHub URL or updated submission details.";
          inputEl.setAttribute("aria-invalid", "true");
          inputEl.focus();
          return;
        }
        sub.content = val;
        sub.date = todayISO();
        sub.status = "submitted";
        sub.feedback = "";
        saveSubmissions(submissions);
        closeModal();
        renderTable();
        showFeedback("success", `Resubmitted "${lesson?.title || sub.lessonId}" for instructor review.`);
      });
    }
  }

  /* ---------- 2. Interactive Quiz Modal (Enrolled Only + Unlock Order + Result Review) ---------- */
  function openQuizModal(preTrackId = "", preLessonId = "") {
    const myEnrollments = getUserEnrollments();
    if (!myEnrollments.length) {
      showFeedback("error", "You are not enrolled in any courses yet. Enroll in a course from Tracks Catalog first.");
      return;
    }

    const quizzes = getEnrolledAssessments("quiz");
    if (!quizzes.length) {
      showFeedback("error", "Your enrolled courses do not have any quizzes yet.");
      return;
    }

    let selected =
      quizzes.find((q) => q.lesson.id === preLessonId && q.track.id === preTrackId) ||
      quizzes.find((q) => getMissingBefore(q.track, q.lesson.id).length === 0) ||
      quizzes[0];

    function renderQuizResultView(score, correct, total, answers, updatedRec) {
      const pct = Math.round((score / 20) * 100);
      const remaining = Math.max(0, MAX_QUIZ_ATTEMPTS - updatedRec.attempts);

      modalTitle.textContent = `Quiz Result — ${selected.lesson.title}`;
      modalBody.innerHTML = `
        <div class="hs-result-hero">
          <span class="tag">${esc(selected.track.title)}</span>
          <div class="hs-result-score">${score} / 20</div>
          <p class="hs-result-sub">You answered <strong>${correct} out of ${total}</strong> questions correctly (${pct}%).</p>
          <div class="hs-result-stats">
            <span class="hs-status is-submitted">Attempt ${updatedRec.attempts} / ${MAX_QUIZ_ATTEMPTS}</span>
            <span class="hs-status is-approved">Best Score Kept: ${updatedRec.bestScore} / 20</span>
          </div>
        </div>

        <div class="hs-modal-actions">
          <button type="button" class="btn btn-secondary" id="hs-result-review-btn">View My Answers</button>
          ${remaining > 0
            ? `<button type="button" class="btn btn-secondary" id="hs-result-retake-btn">Retake Quiz (${remaining} left)</button>`
            : ""}
          <button type="button" class="btn btn-primary" data-close-modal>Done</button>
        </div>
      `;

      $("hs-result-review-btn")?.addEventListener("click", () => {
        renderAnswerReviewView(
          selected.track,
          selected.lesson,
          answers,
          updatedRec,
          () => renderQuizResultView(score, correct, total, answers, updatedRec)
        );
      });

      $("hs-result-retake-btn")?.addEventListener("click", () => {
        modalTitle.textContent = "Take a Quiz";
        renderQuizView();
      });
    }

    function renderQuizView() {
      const rec = getQuizAttemptRecord(selected.lesson.id);
      const remaining = Math.max(0, MAX_QUIZ_ATTEMPTS - rec.attempts);
      const questions = getQuizQuestions(selected.lesson, selected.track);
      const missing = rec.attempts > 0 ? [] : getMissingBefore(selected.track, selected.lesson.id);

      const selectorHtml = `
        <div class="hs-field">
          <label for="hs-quiz-select">Select Quiz (Enrolled Courses Only)</label>
          <select id="hs-quiz-select" class="hs-input">
            ${quizzes.map((item) => {
              const r = getQuizAttemptRecord(item.lesson.id);
              const m = r.attempts > 0 ? [] : getMissingBefore(item.track, item.lesson.id);
              const isSel = item.lesson.id === selected.lesson.id;
              const suffix = m.length
                ? `🔒 Locked — finish ${m.length} previous ${m.length === 1 ? "item" : "items"}`
                : `${r.attempts}/${MAX_QUIZ_ATTEMPTS} attempts`;
              return `<option value="${esc(item.track.id)}::${esc(item.lesson.id)}" ${isSel ? "selected" : ""}>${esc(item.lesson.title)} — ${esc(item.track.title)} (${suffix})</option>`;
            }).join("")}
          </select>
        </div>
      `;

      if (missing.length > 0) {
        modalBody.innerHTML = `
          ${selectorHtml}
          <div class="hs-locked-box">
            <h3 class="hs-locked-title">🔒 Quiz Locked</h3>
            <p class="hs-locked-desc">
              You need to complete the previous ${missing.length === 1 ? "item" : `${missing.length} items`} in
              <strong>${esc(selected.track.title)}</strong> before taking <strong>${esc(selected.lesson.title)}</strong>:
            </p>
            <ul class="hs-prereq-list">
              ${missing.map((item, i) => `
                <li class="hs-prereq-item">
                  <span>${i + 1}. ${esc(item.title)}</span>
                  <span class="hs-cell-type">${esc(low(item.type) === "lab" ? "Lab" : "Lesson")}</span>
                </li>
              `).join("")}
            </ul>
          </div>
          <div class="hs-modal-actions">
            <a href="${getPagePath("courses.html")}" class="btn btn-primary">Go to My Courses →</a>
            <button type="button" class="btn btn-secondary" data-close-modal>Close</button>
          </div>
        `;
      } else if (remaining === 0) {
        const savedAnswers = Array.isArray(rec.lastAnswers)
          ? rec.lastAnswers
          : (rec.history?.slice().reverse().find((h) => Array.isArray(h.answers))?.answers || null);
        modalBody.innerHTML = `
          ${selectorHtml}
          <div class="hs-detail-box">
            <strong>Attempts Limit Reached</strong>
            <p>You have already used all <strong>${MAX_QUIZ_ATTEMPTS} / ${MAX_QUIZ_ATTEMPTS}</strong> attempts for <strong>${esc(selected.lesson.title)}</strong>. Your best score of <strong>${rec.bestScore ?? 0} / 20</strong> is permanently kept.</p>
          </div>
          <div class="hs-modal-actions">
            ${savedAnswers ? `<button type="button" class="btn btn-secondary" id="hs-limit-review-btn">View My Answers</button>` : ""}
            <button type="button" class="btn btn-primary" data-close-modal>Close</button>
          </div>
        `;
        $("hs-limit-review-btn")?.addEventListener("click", () => {
          renderAnswerReviewView(selected.track, selected.lesson, savedAnswers, rec, () => {
            modalTitle.textContent = "Take a Quiz";
            renderQuizView();
          });
        });
      } else {
        modalBody.innerHTML = `
          ${selectorHtml}
          <div class="hs-detail-meta">
            <span class="tag">Attempt ${rec.attempts + 1} of ${MAX_QUIZ_ATTEMPTS}</span>
            ${rec.bestScore !== null ? `<span class="hs-kpi-sub">Current best: <strong>${rec.bestScore} / 20</strong></span>` : `<span class="hs-kpi-sub">Best score out of 3 attempts is kept</span>`}
          </div>

          <form id="hs-quiz-form" class="hs-form" novalidate>
            ${questions.map((item, qIdx) => `
              <div class="hs-quiz-card" role="group" aria-labelledby="hs-q-label-${qIdx}">
                <div class="hs-quiz-q-title" id="hs-q-label-${qIdx}">
                  <span class="hs-quiz-num">Q${qIdx + 1}</span>
                  <span>${esc(item.q)}</span>
                </div>
                <div class="hs-quiz-options">
                  ${item.options.map((opt, oIdx) => `
                    <label class="hs-quiz-option">
                      <input type="radio" name="q_${qIdx}" value="${oIdx}" />
                      <span>${esc(opt)}</span>
                    </label>
                  `).join("")}
                </div>
              </div>
            `).join("")}
            <small id="hs-quiz-error" class="hs-field-error" role="alert"></small>
            <div class="hs-modal-actions">
              <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
              <button type="submit" class="btn btn-primary">Submit Quiz</button>
            </div>
          </form>
        `;
      }

      const selectEl = $("hs-quiz-select");
      selectEl?.addEventListener("change", () => {
        const [tid, lid] = selectEl.value.split("::");
        selected = quizzes.find((q) => q.track.id === tid && q.lesson.id === lid) || quizzes[0];
        renderQuizView();
      });

      const quizForm = $("hs-quiz-form");
      if (quizForm) {
        quizForm.addEventListener("submit", (e) => {
          e.preventDefault();
          const errEl = $("hs-quiz-error");
          const userAnswers = [];
          let correct = 0;

          for (let i = 0; i < questions.length; i++) {
            const chosen = quizForm.querySelector(`input[name="q_${i}"]:checked`);
            if (!chosen) {
              errEl.textContent = `Please answer Question ${i + 1} before submitting.`;
              quizForm.querySelector(`#hs-q-label-${i}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
              return;
            }
            const picked = Number(chosen.value);
            userAnswers.push(picked);
            if (picked === questions[i].answer) correct++;
          }

          const score = Math.round((correct / questions.length) * 20);
          const nextAttempts = rec.attempts + 1;
          const bestScore = rec.bestScore === null ? score : Math.max(rec.bestScore, score);
          const updatedRec = {
            attempts: nextAttempts,
            bestScore,
            lastAnswers: userAnswers,
            history: [...(rec.history || []), { date: todayISO(), score, answers: userAnswers }]
          };
          saveQuizAttemptRecord(selected.lesson.id, updatedRec);

          const feedbackMsg = bestScore >= 16
            ? `Excellent work! Scored ${score}/20 on attempt #${nextAttempts} (Best kept: ${bestScore}/20).`
            : bestScore >= 12
              ? `Good job! Scored ${score}/20 on attempt #${nextAttempts} (Best kept: ${bestScore}/20).`
              : `Scored ${score}/20 on attempt #${nextAttempts}. Review your answers and try again.`;

          const existingIdx = submissions.findIndex(
            (s) => nid(s.userId) === nid(currentUser.id) && nid(s.lessonId) === nid(selected.lesson.id)
          );

          if (existingIdx >= 0) {
            submissions[existingIdx] = {
              ...submissions[existingIdx],
              date: todayISO(),
              content: `Quiz attempt #${nextAttempts} (Last: ${score}/20 · Best: ${bestScore}/20)`,
              score: bestScore,
              status: "approved",
              feedback: feedbackMsg
            };
          } else {
            submissions.push({
              id: `s${Date.now()}`,
              userId: currentUser.id,
              lessonId: selected.lesson.id,
              trackId: selected.track.id,
              date: todayISO(),
              content: `Quiz attempt #${nextAttempts} (Best: ${bestScore}/20)`,
              score: bestScore,
              status: "approved",
              feedback: feedbackMsg
            });
          }

          saveSubmissions(submissions);
          markLessonDone(selected.track.id, selected.lesson.id);
          renderTable();
          showFeedback("success", `Quiz completed! You scored ${score}/20 — Best score kept: ${bestScore}/20.`);
          renderQuizResultView(score, correct, questions.length, userAnswers, updatedRec);
        });
      }
    }

    openModal("Take a Quiz", "");
    renderQuizView();
  }

  /* ---------- 3. Submit Lab Modal (Enrolled Only) ---------- */
  function openLabSubmitModal() {
    const myEnrollments = getUserEnrollments();
    if (!myEnrollments.length) {
      showFeedback("error", "You are not enrolled in any courses yet. Enroll in a course from Tracks Catalog first.");
      return;
    }

    const labs = getEnrolledAssessments("lab");
    if (!labs.length) {
      showFeedback("error", "No labs found in your enrolled tracks yet.");
      return;
    }

    openModal(
      "Submit a Lab Task",
      `
        <form id="hs-lab-form" class="hs-form" novalidate>
          <div class="hs-field">
            <label for="hs-lab-select">Lab assessment</label>
            <select id="hs-lab-select" class="hs-input">
              ${labs.map((item) => `
                <option value="${esc(item.track.id)}::${esc(item.lesson.id)}">
                  ${esc(item.lesson.title)} — ${esc(item.track.title)}
                </option>
              `).join("")}
            </select>
          </div>

          <div class="hs-field">
            <label for="hs-lab-content">GitHub repository URL or solution notes</label>
            <input
              type="text"
              id="hs-lab-content"
              class="hs-input"
              placeholder="https://github.com/username/lab-project"
              aria-describedby="hs-lab-error"
            />
            <small id="hs-lab-error" class="hs-field-error" role="alert"></small>
          </div>

          <div class="hs-modal-actions">
            <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary">Submit for Review</button>
          </div>
        </form>
      `
    );

    const form = $("hs-lab-form");
    const selectEl = $("hs-lab-select");
    const inputEl = $("hs-lab-content");
    const errEl = $("hs-lab-error");

    inputEl.addEventListener("input", () => {
      errEl.textContent = "";
      inputEl.removeAttribute("aria-invalid");
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = inputEl.value.trim();
      if (val.length < 5) {
        errEl.textContent = "Please provide a valid URL or short description (at least 5 characters).";
        inputEl.setAttribute("aria-invalid", "true");
        inputEl.focus();
        return;
      }

      const [trackId, lessonId] = selectEl.value.split("::");
      const info = findLesson(trackId, lessonId);
      const existingIdx = submissions.findIndex(
        (s) => nid(s.userId) === nid(currentUser.id) && nid(s.lessonId) === nid(lessonId)
      );

      if (existingIdx >= 0) {
        submissions[existingIdx] = {
          ...submissions[existingIdx],
          trackId,
          date: todayISO(),
          content: val,
          score: null,
          status: "submitted",
          feedback: ""
        };
      } else {
        submissions.push({
          id: `s${Date.now()}`,
          userId: currentUser.id,
          lessonId,
          trackId,
          date: todayISO(),
          content: val,
          score: null,
          status: "submitted",
          feedback: ""
        });
      }

      saveSubmissions(submissions);
      closeModal();
      renderTable();
      showFeedback("success", `Submitted "${info.lesson?.title || lessonId}". Status set to Submitted.`);
    });
  }

  /* ---------- Event Delegation ---------- */
  searchInput.addEventListener("input", () => {
    searchQuery = low(searchInput.value);
    renderTable();
  });

  filterBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-filter]");
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    renderTable();
  });

  tbody.addEventListener("click", (e) => {
    const row = e.target.closest("tr[data-sub-id]");
    if (row) openSubmissionModal(row.dataset.subId);
  });

  tbody.addEventListener("keydown", (e) => {
    if (!["Enter", " "].includes(e.key)) return;
    const row = e.target.closest("tr[data-sub-id]");
    if (!row) return;
    e.preventDefault();
    openSubmissionModal(row.dataset.subId);
  });

  openQuizBtn.addEventListener("click", () => openQuizModal());
  emptyQuizBtn.addEventListener("click", () => openQuizModal());
  openLabBtn.addEventListener("click", () => openLabSubmitModal());
  retryBtn.addEventListener("click", boot);

  modalClose.addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", (e) => {
    if (e.target === modalBackdrop || e.target.closest("[data-close-modal]")) {
      closeModal();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modalBackdrop.hidden) closeModal();
  });

  /* ---------- Boot ---------- */
  async function boot() {
    setViewState("loading");
    try {
      await initData();
      tracks = getTracks(true);
      enrollments = getEnrollments();
      submissions = getSubmissions();

      setViewState("ready");
      renderTable();

      const params = new URLSearchParams(window.location.search);
      if (params.get("openQuiz") === "1") {
        openQuizModal(params.get("trackId") || "", params.get("lessonId") || "");
      }
    } catch (err) {
      errorText.textContent = (err && err.message) || "Unable to load submissions data.";
      setViewState("error");
    }
  }

  setupChrome();
  boot();
})();