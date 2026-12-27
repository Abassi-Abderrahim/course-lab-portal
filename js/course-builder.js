(() => {
  "use strict";

  const currentUser = requireAuth(["admin"]);
  if (!currentUser) return;

  const VIDEO_DB_NAME = "courselab_videos_db";
  const VIDEO_STORE = "videos";

  function openVideoDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("Your browser does not support local video storage."));
        return;
      }
      const req = indexedDB.open(VIDEO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VIDEO_STORE)) {
          db.createObjectStore(VIDEO_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Could not open video storage."));
    });
  }

  async function saveVideoBlob(id, file) {
    const db = await openVideoDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(VIDEO_STORE, "readwrite");
      tx.objectStore(VIDEO_STORE).put(file, id);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error("Failed to store video.")); };
    });
  }

  async function deleteVideoBlob(id) {
    if (!id) return;
    try {
      const db = await openVideoDB();
      await new Promise((resolve) => {
        const tx = db.transaction(VIDEO_STORE, "readwrite");
        tx.objectStore(VIDEO_STORE).delete(id);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); resolve(); };
      });
    } catch { /* ignore */ }
  }

  function normalizeVideoUrl(raw) {
    const val = String(raw || "").trim();
    if (!val) return "";
    if (/^\s*(javascript|data|vbscript):/i.test(val)) return null;
    if (/^(https?:\/\/|\.\.?\/|\/)/i.test(val)) return val;
    if (/^(www\.)?(youtube\.com|youtu\.be|vimeo\.com)\//i.test(val)) return `https://${val}`;
    return null;
  }

  const $ = (id) => document.getElementById(id);

  const loadingBox = $("cb-loading");
  const errorBox = $("cb-error");
  const errorText = $("cb-error-text");
  const retryBtn = $("cb-retry-btn");
  const emptyBox = $("cb-empty");
  const emptyCreateBtn = $("cb-empty-create-btn");
  const workspace = $("cb-workspace");
  const feedbackBanner = $("cb-feedback");

  const toggleStatusBtn = $("cb-toggle-status-btn");
  const createCourseBtn = $("cb-create-course-btn");
  const trackSelect = $("cb-track-select");
  const enrolledBadge = $("cb-enrolled-badge");
  const previewLink = $("cb-preview-link");
  const statusBadge = $("cb-status-badge");

  const detailsForm = $("cb-details-form");
  const titleInput = $("cb-title");
  const topicInput = $("cb-topic");
  const levelSelect = $("cb-level");
  const durationInput = $("cb-duration");
  const prereqsInput = $("cb-prereqs");
  const descInput = $("cb-description");
  const photoPreview = $("cb-photo-preview");
  const photoInput = $("cb-photo-input");
  const photoLabelText = $("cb-photo-label-text");
  const photoResetBtn = $("cb-photo-reset-btn");
  const savedInfo = $("cb-saved-info");
  const deleteCourseBtn = $("cb-delete-course-btn");

  const addModuleBtn = $("cb-add-module-btn");
  const newModuleForm = $("cb-new-module-form");
  const newModuleTitle = $("cb-new-module-title");
  const cancelModuleBtn = $("cb-cancel-module-btn");
  const modulesList = $("cb-modules-list");

  const DEFAULT_TRACK_IMAGES = {
    t1: "../assets/images/tracks/frontend.jpg",
    t2: "../assets/images/tracks/javascript.jpg",
    t3: "../assets/images/tracks/c-programming.jpg",
    t4: "../assets/images/tracks/java.jpg",
    t5: "../assets/images/tracks/git.jpg",
    t6: "../assets/images/tracks/design.jpg",
    t7: "../assets/images/tracks/python.jpg",
    t8: "../assets/images/tracks/nodejs.jpg",
    t9: "../assets/images/tracks/linux.jpg",
    t10: "../assets/images/tracks/sql.jpg",
    t11: "../assets/images/tracks/machine-learning.jpg",
    t12: "../assets/images/tracks/security.jpg"
  };

  let tracks = [];
  let enrollments = [];
  let activeTrackId = null;
  let editingModuleId = null;
  let editingLessonKey = null; // "moduleId::lessonId"
  let addingItemState = null;  // { moduleId, type }
  let feedbackTimer = null;
  let quizCardSeq = 0;

  const ICONS = {
    lesson: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>`,
    lab: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6M10 3v6l-5 9a2 2 0 001.7 3h10.6a2 2 0 001.7-3l-5-9V3"/></svg>`,
    quiz: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9.5 9.5a2.5 2.5 0 014.5 1.5c0 1.5-2 2-2 3"/><circle cx="12" cy="17.2" r="0.6" fill="currentColor"/></svg>`
  };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[ch]);
  }

  function setViewState(state) {
    loadingBox.hidden = state !== "loading";
    errorBox.hidden = state !== "error";
    emptyBox.hidden = state !== "empty";
    workspace.hidden = state !== "ready";
    toggleStatusBtn.hidden = state !== "ready";
  }

  function showFeedback(type, text) {
    clearTimeout(feedbackTimer);
    feedbackBanner.textContent = text;
    feedbackBanner.className = `cb-feedback ${type === "error" ? "is-error" : "is-success"}`;
    feedbackBanner.hidden = false;
    feedbackTimer = setTimeout(() => {
      feedbackBanner.hidden = true;
    }, 4500);
  }

  function showFieldError(inputEl, errorId, message) {
    const errEl = $(errorId);
    if (errEl) errEl.textContent = message;
    if (inputEl) inputEl.setAttribute("aria-invalid", "true");
  }

  function clearFieldError(inputEl, errorId) {
    const errEl = $(errorId);
    if (errEl) errEl.textContent = "";
    if (inputEl) inputEl.removeAttribute("aria-invalid");
  }

  function clearDetailsErrors() {
    clearFieldError(titleInput, "cb-title-error");
    clearFieldError(topicInput, "cb-topic-error");
    clearFieldError(durationInput, "cb-duration-error");
    clearFieldError(descInput, "cb-description-error");
    clearFieldError(null, "cb-photo-error");
  }

  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      if (!file.type || !file.type.startsWith("image/")) {
        reject(new Error("Please select a valid image file (JPG, PNG, or WebP)."));
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      const img = new Image();

      img.onload = () => {
        const maxSide = 800;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);

        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        URL.revokeObjectURL(objectUrl);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };

      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Could not read this image. Try another file."));
      };

      img.src = objectUrl;
    });
  }

  function getActiveTrack() {
    return tracks.find((t) => t.id === activeTrackId) || null;
  }

  function getEnrolledCount(trackId) {
    const uniqueUsers = new Set(
      enrollments
        .filter((e) => e.trackId === trackId)
        .map((e) => e.userId)
    );
    return uniqueUsers.size;
  }

  function normalizeTrackOrders(track) {
    track.modules = (track.modules || []).map((mod, mIdx) => {
      const modId = mod.id || `m_${Date.now()}_${mIdx}`;
      const lessons = (mod.lessons || []).map((lesson, lIdx) => ({
        ...lesson,
        moduleId: modId,
        order: lIdx + 1
      }));
      return { ...mod, id: modId, lessons };
    });
  }

  function persistTracks(statusMsg) {
    try {
      saveTracks(tracks);
      savedInfo.textContent = `Saved at ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
      if (statusMsg) showFeedback("success", statusMsg);
      return true;
    } catch {
      showFeedback("error", "Browser storage is full. Try a smaller photo or clear unused drafts.");
      return false;
    }
  }

  function nextTrackId() {
    const maxNum = tracks.reduce((max, t) => {
      const n = Number(String(t.id).replace(/\D/g, "")) || 0;
      return Math.max(max, n);
    }, 0);
    return `t${maxNum + 1}`;
  }

  function createNewCourse() {
    const newId = nextTrackId();
    const firstModId = `m${Date.now()}`;
    const newTrack = {
      id: newId,
      title: "Untitled New Course",
      level: "Beginner",
      topic: "Web",
      duration: "4 weeks",
      published: false,
      description: "",
      prerequisites: ["None"],
      image: "",
      modules: [
        {
          id: firstModId,
          title: "Getting Started",
          lessons: []
        }
      ]
    };

    tracks.push(newTrack);
    activeTrackId = newId;
    editingModuleId = null;
    editingLessonKey = null;
    addingItemState = null;

    persistTracks("New draft course created. Fill in the details and click Save Changes.");
    setViewState("ready");
    renderAll();
    titleInput.focus();
    titleInput.select();
  }

  /* ---------- Lab & Quiz Sub-Builders ---------- */

  function buildLabFieldsHtml(lesson, isHidden) {
    return `
      <div class="cb-lab-field" ${isHidden ? "hidden" : ""}>
        <div class="cb-field">
          <label>Lab instructions &amp; tasks</label>
          <textarea
            class="cb-textarea"
            name="labInstructions"
            rows="3"
            placeholder="Describe what students need to build, requirements, and grading steps..."
          >${esc(lesson?.labInstructions || "")}</textarea>
        </div>
        <div class="cb-row-2">
          <div class="cb-field">
            <label>Expected deliverable</label>
            <input
              type="text"
              class="cb-input"
              name="labDeliverable"
              value="${esc(lesson?.labDeliverable || "")}"
              placeholder="e.g. GitHub repo URL, ZIP, or Live link"
            />
          </div>
          <div class="cb-field">
            <label>Due / Estimated time</label>
            <input
              type="text"
              class="cb-input"
              name="labDue"
              value="${esc(lesson?.labDue || "")}"
              placeholder="e.g. End of Week 1 (2 hours)"
            />
          </div>
        </div>
      </div>
    `;
  }

  function buildQuizQuestionHtml(q, index) {
    const uid = ++quizCardSeq;
    const opts = Array.isArray(q?.options) ? q.options : [];
    const correctIdx = Number.isInteger(q?.correctIndex) ? q.correctIndex : 0;
    const letters = ["A", "B", "C", "D"];

    const optionsHtml = letters
      .map((letter, idx) => `
        <div class="cb-quiz-opt-row">
          <input
            type="radio"
            class="cb-q-radio"
            name="cb_q_correct_${uid}"
            value="${idx}"
            ${correctIdx === idx ? "checked" : ""}
            title="Mark option ${letter} as the correct answer"
            aria-label="Mark option ${letter} as correct"
          />
          <span class="cb-quiz-opt-letter">${letter}</span>
          <input
            type="text"
            class="cb-input cb-q-opt-input"
            value="${esc(opts[idx] || "")}"
            placeholder="Option ${letter}${idx >= 2 ? " (optional)" : ""}"
            aria-label="Option ${letter}"
          />
        </div>
      `)
      .join("");

    return `
      <div class="cb-quiz-q">
        <div class="cb-quiz-q-head">
          <span class="cb-quiz-q-label">Question ${index + 1}</span>
          <button
            type="button"
            class="cb-danger-btn"
            data-action="remove-quiz-question"
            title="Remove question"
          >Remove</button>
        </div>
        <input
          type="text"
          class="cb-input cb-q-text"
          value="${esc(q?.prompt || "")}"
          placeholder="Enter your question..."
          aria-label="Question text"
        />
        <div class="cb-quiz-opts">
          <span class="cb-quiz-hint">Select the circle next to the correct answer (at least 2 options):</span>
          ${optionsHtml}
        </div>
      </div>
    `;
  }

    function buildQuizFieldsHtml(lesson, isHidden) {
    const existingQs = Array.isArray(lesson?.questions) ? lesson.questions : [];
    const passing = Number.isFinite(Number(lesson?.passingScore)) ? Number(lesson.passingScore) : 70;
    const initialCards = existingQs.length
      ? existingQs.map((q, idx) => buildQuizQuestionHtml(q, idx)).join("")
      : (!isHidden ? buildQuizQuestionHtml(null, 0) : "");

    return `
      <div class="cb-quiz-field" ${isHidden ? "hidden" : ""}>
        <div class="cb-quiz-top">
          <label class="cb-quiz-score-wrap">
            <span>Passing score (%)</span>
            <input
              type="number"
              class="cb-input cb-quiz-score-input"
              name="passingScore"
              min="1"
              max="100"
              value="${esc(passing)}"
            />
          </label>
          <button type="button" class="btn btn-secondary cb-sm-btn" data-action="add-quiz-question">
            + Add Question
          </button>
        </div>
        <div class="cb-quiz-questions">${initialCards}</div>
      </div>
    `;
  }

  function renumberQuizQuestions(container) {
    if (!container) return;
    container.querySelectorAll(".cb-quiz-q").forEach((card, idx) => {
      const label = card.querySelector(".cb-quiz-q-label");
      if (label) label.textContent = `Question ${idx + 1}`;
    });
  }

  function extractLabData(form) {
    return {
      labInstructions: (form.elements.labInstructions?.value || "").trim(),
      labDeliverable: (form.elements.labDeliverable?.value || "").trim(),
      labDue: (form.elements.labDue?.value || "").trim()
    };
  }

  function extractQuizData(form) {
    const rawVal = form.elements.passingScore?.value;
    const rawScore = rawVal === "" || rawVal == null ? 70 : Number(rawVal);
    const passingScore = Number.isFinite(rawScore)
      ? Math.min(100, Math.max(1, Math.round(rawScore)))
      : 70;

    const cards = Array.from(form.querySelectorAll(".cb-quiz-q"));
    const questions = [];

    cards.forEach((card, idx) => {
      const prompt = (card.querySelector(".cb-q-text")?.value || "").trim();
      const rawOpts = Array.from(card.querySelectorAll(".cb-q-opt-input")).map((el) => el.value.trim());
      const hasAnyContent = prompt.length > 0 || rawOpts.some(Boolean);

      if (!hasAnyContent) return;

      if (prompt.length < 3) {
        throw new Error(`Question ${idx + 1}: enter a question (at least 3 characters).`);
      }

      const checkedRadio = card.querySelector(".cb-q-radio:checked");
      const rawCorrect = checkedRadio ? Number(checkedRadio.value) : 0;

      const options = [];
      let correctIndex = -1;
      rawOpts.forEach((optText, optIdx) => {
        if (optText) {
          if (optIdx === rawCorrect) correctIndex = options.length;
          options.push(optText);
        }
      });

      if (options.length < 2) {
        throw new Error(`Question ${idx + 1}: fill in at least 2 answer options.`);
      }
      if (correctIndex < 0) {
        throw new Error(`Question ${idx + 1}: mark a non-empty option as the correct answer.`);
      }

      questions.push({
        id: `q_${Date.now()}_${idx}`,
        prompt,
        options,
        correctIndex
      });
    });

    return { passingScore, questions };
  }

  /* ---------- Renderers ---------- */

  function renderTrackSelector() {
    trackSelect.innerHTML = tracks
      .map((t) => {
        const badge = t.published ? "Published" : "Draft";
        return `<option value="${esc(t.id)}" ${t.id === activeTrackId ? "selected" : ""}>${esc(t.title)} — [${badge}]</option>`;
      })
      .join("");
  }

  function renderCoverPhoto(track) {
    const src = track.image || DEFAULT_TRACK_IMAGES[track.id] || "../assets/images/tracks/default.png";
    photoPreview.src = src;
    photoPreview.alt = `${track.title || "Course"} cover photo`;
    photoLabelText.textContent = track.image ? "Change Photo" : "Add Photo";
    photoResetBtn.hidden = !track.image;
  }

  function renderCourseDetails(track) {
    const enrolled = getEnrolledCount(track.id);
    const isPub = !!track.published;

    statusBadge.textContent = isPub ? "Published" : "Draft";
    statusBadge.className = `cb-status-pill ${isPub ? "is-published" : "is-draft"}`;

    toggleStatusBtn.textContent = isPub ? "⇄ Switch to Draft" : "⇄ Switch to Published";
    enrolledBadge.textContent = `${enrolled} ${enrolled === 1 ? "enrolled student" : "enrolled students"}`;

    previewLink.href = isPub
      ? `${getPagePath("syllabus.html")}?id=${encodeURIComponent(track.id)}`
      : getPagePath("tracks.html");
    previewLink.textContent = isPub ? "Preview Syllabus →" : "View Public Catalog →";

    titleInput.value = track.title || "";
    topicInput.value = track.topic || "";
    levelSelect.value = ["Beginner", "Intermediate", "Advanced"].includes(track.level)
      ? track.level
      : "Beginner";
    durationInput.value = track.duration || "";
    prereqsInput.value = Array.isArray(track.prerequisites)
      ? track.prerequisites.join(", ")
      : (track.prerequisites || "None");
    descInput.value = track.description || "";

    renderCoverPhoto(track);

    if (enrolled > 0) {
      deleteCourseBtn.textContent = isPub ? "Hide Course (Enrolled)" : "Hidden (Draft)";
      deleteCourseBtn.className = "cb-danger-btn is-hide";
      deleteCourseBtn.disabled = !isPub;
      deleteCourseBtn.title = "Courses with enrolled students can be hidden (switched to Draft), not deleted.";
    } else {
      deleteCourseBtn.textContent = "Delete Course";
      deleteCourseBtn.className = "cb-danger-btn";
      deleteCourseBtn.disabled = false;
      deleteCourseBtn.title = "Permanently delete this course (no students enrolled).";
    }

    clearDetailsErrors();
  }

  function lessonTypeLabel(type) {
    const t = String(type || "lesson").toLowerCase();
    if (t === "lab") return { label: "Lab", cls: "is-lab", icon: ICONS.lab };
    if (t === "quiz") return { label: "Quiz", cls: "is-quiz", icon: ICONS.quiz };
    return { label: "Lesson", cls: "", icon: ICONS.lesson };
  }

  function renderModules(track) {
    const modules = track.modules || [];

    if (modules.length === 0) {
      modulesList.innerHTML = `
        <div class="cb-empty-modules">
          <p>No modules yet. Click <strong>+ Add Module</strong> to start structuring this course.</p>
        </div>
      `;
      return;
    }

    const statusClass = track.published ? "is-published" : "is-draft";
    const statusText = track.published ? "Published" : "Draft";

    modulesList.innerHTML = modules
      .map((mod, mIdx) => {
        const lessons = mod.lessons || [];
        const isEditingMod = editingModuleId === mod.id;
        const isAddingHere = addingItemState && addingItemState.moduleId === mod.id;

        const modHeaderHtml = isEditingMod
          ? `
            <form class="cb-module-edit-form" data-module-edit-form="${esc(mod.id)}" novalidate>
              <input
                type="text"
                class="cb-input"
                name="moduleTitle"
                value="${esc(mod.title)}"
                aria-label="Edit module title"
              />
              <button type="submit" class="btn btn-primary cb-sm-btn">Save</button>
              <button type="button" class="btn btn-secondary cb-sm-btn" data-action="cancel-module-edit">Cancel</button>
            </form>
          `
          : `
            <div class="cb-module-title-wrap">
              <span class="cb-module-badge">Module ${mIdx + 1}</span>
              <span class="cb-module-title">${esc(mod.title)}</span>
            </div>
            <div class="cb-module-controls">
              <span class="cb-status-pill ${statusClass}">${statusText}</span>
              <div class="cb-action-group">
                <button type="button" class="cb-icon-action" data-action="move-mod-up" data-mod="${esc(mod.id)}" title="Move module up" aria-label="Move module up" ${mIdx === 0 ? "disabled" : ""}>↑</button>
                <button type="button" class="cb-icon-action" data-action="move-mod-down" data-mod="${esc(mod.id)}" title="Move module down" aria-label="Move module down" ${mIdx === modules.length - 1 ? "disabled" : ""}>↓</button>
                <button type="button" class="cb-icon-action" data-action="edit-mod" data-mod="${esc(mod.id)}" title="Rename module" aria-label="Rename module">✎</button>
                <button type="button" class="cb-icon-action is-danger" data-action="delete-mod" data-mod="${esc(mod.id)}" title="Delete module" aria-label="Delete module">🗑</button>
              </div>
            </div>
          `;

        const lessonsHtml = lessons.length
          ? lessons
              .map((lesson, lIdx) => {
                const key = `${mod.id}::${lesson.id}`;
                const meta = lessonTypeLabel(lesson.type);
                const typeVal = String(lesson.type || "lesson").toLowerCase();
                const hasVideo = Boolean(lesson.videoUrl) && typeVal === "lesson";
                const hasLabBrief = typeVal === "lab" && Boolean(lesson.labInstructions || lesson.labDeliverable);
                const quizCount = typeVal === "quiz" && Array.isArray(lesson.questions) ? lesson.questions.length : 0;

                if (editingLessonKey === key) {
                  const isUploaded = String(lesson.videoUrl || "").startsWith("idb://");
                  const urlVal = isUploaded ? "" : (lesson.videoUrl || "");
                  const statusLabel = isUploaded
                    ? `Uploaded: ${lesson.videoName || "Local video"}`
                    : urlVal
                      ? "YouTube / URL linked"
                      : "No video attached";

                  return `
                    <li class="cb-lesson-row">
                      <form class="cb-lesson-edit-form" data-lesson-edit-form="${esc(mod.id)}" data-lesson-id="${esc(lesson.id)}" novalidate>
                        <div class="cb-lesson-edit-top">
                          <input
                            type="text"
                            class="cb-input"
                            name="lessonTitle"
                            value="${esc(lesson.title)}"
                            aria-label="Edit item title"
                          />
                          <select class="cb-input" name="lessonType" aria-label="Edit item type">
                            <option value="lesson" ${typeVal === "lesson" ? "selected" : ""}>Lesson</option>
                            <option value="lab" ${typeVal === "lab" ? "selected" : ""}>Lab</option>
                            <option value="quiz" ${typeVal === "quiz" ? "selected" : ""}>Quiz</option>
                          </select>
                        </div>

                        <div class="cb-video-field" ${typeVal !== "lesson" ? "hidden" : ""}>
                          <input
                            type="text"
                            class="cb-input"
                            name="videoUrl"
                            value="${esc(urlVal)}"
                            placeholder="${isUploaded ? "Paste YouTube URL to replace uploaded video" : "YouTube URL or .mp4 link (optional)"}"
                            aria-label="Video URL"
                          />
                          <div class="cb-video-row">
                            <label class="btn btn-secondary cb-sm-btn cb-video-upload">
                              Upload Video
                              <input type="file" name="videoFile" accept="video/*" hidden />
                            </label>
                            <span class="cb-video-status">${esc(statusLabel)}</span>
                            <button type="button" class="cb-danger-btn" data-action="clear-video" ${lesson.videoUrl ? "" : "hidden"}>Remove</button>
                            <input type="hidden" name="clearVideo" value="0" />
                          </div>
                        </div>

                        ${buildLabFieldsHtml(lesson, typeVal !== "lab")}
                        ${buildQuizFieldsHtml(lesson, typeVal !== "quiz")}

                        <div class="cb-inline-actions">
                          <button type="submit" class="btn btn-primary cb-sm-btn">Save</button>
                          <button type="button" class="btn btn-secondary cb-sm-btn" data-action="cancel-lesson-edit">Cancel</button>
                        </div>
                      </form>
                    </li>
                  `;
                }

                let extraBadge = "";
                if (hasVideo) {
                  extraBadge = `<span class="cb-video-badge">Video</span>`;
                } else if (hasLabBrief) {
                  extraBadge = `<span class="cb-video-badge">Brief</span>`;
                } else if (quizCount > 0) {
                  extraBadge = `<span class="cb-video-badge">${quizCount} ${quizCount === 1 ? "Q" : "Qs"}</span>`;
                }

                return `
                  <li class="cb-lesson-row">
                    <div class="cb-lesson-main">
                      <span class="cb-lesson-icon">${meta.icon}</span>
                      <span class="cb-lesson-title">${esc(lesson.title)}</span>
                    </div>
                    <div class="cb-lesson-right">
                      ${extraBadge}
                      <span class="cb-lesson-type ${meta.cls}">${meta.label}</span>
                      <div class="cb-action-group">
                        <button type="button" class="cb-icon-action" data-action="move-lesson-up" data-mod="${esc(mod.id)}" data-lesson="${esc(lesson.id)}" title="Move up" aria-label="Move item up" ${lIdx === 0 ? "disabled" : ""}>↑</button>
                        <button type="button" class="cb-icon-action" data-action="move-lesson-down" data-mod="${esc(mod.id)}" data-lesson="${esc(lesson.id)}" title="Move down" aria-label="Move item down" ${lIdx === lessons.length - 1 ? "disabled" : ""}>↓</button>
                        <button type="button" class="cb-icon-action" data-action="edit-lesson" data-mod="${esc(mod.id)}" data-lesson="${esc(lesson.id)}" title="Edit item" aria-label="Edit item">✎</button>
                        <button type="button" class="cb-icon-action is-danger" data-action="delete-lesson" data-mod="${esc(mod.id)}" data-lesson="${esc(lesson.id)}" title="Delete item" aria-label="Delete item">🗑</button>
                      </div>
                    </div>
                  </li>
                `;
              })
              .join("")
          : `<li class="cb-no-lessons">No lessons, labs, or quizzes in this module yet.</li>`;

        const addItemFormHtml = isAddingHere
          ? `
            <form class="cb-inline-form" data-add-item-form="${esc(mod.id)}" novalidate>
              <div class="cb-row-2">
                <div class="cb-field">
                  <label for="cb-add-item-title">New ${esc(addingItemState.type)} title</label>
                  <input
                    type="text"
                    id="cb-add-item-title"
                    name="itemTitle"
                    class="cb-input"
                    placeholder="Example: ${addingItemState.type === "lab" ? "Lab 01: Build Layout" : addingItemState.type === "quiz" ? "Module Quiz" : "Lesson 1.1: Core Concepts"}"
                    aria-describedby="cb-add-item-error"
                  />
                  <small id="cb-add-item-error" class="cb-field-error" role="alert"></small>
                </div>
                <div class="cb-field">
                  <label for="cb-add-item-type">Type</label>
                  <select id="cb-add-item-type" name="itemType" class="cb-input">
                    <option value="lesson" ${addingItemState.type === "lesson" ? "selected" : ""}>Lesson</option>
                    <option value="lab" ${addingItemState.type === "lab" ? "selected" : ""}>Lab</option>
                    <option value="quiz" ${addingItemState.type === "quiz" ? "selected" : ""}>Quiz</option>
                  </select>
                </div>
              </div>

              <div class="cb-video-field" ${addingItemState.type !== "lesson" ? "hidden" : ""}>
                <label for="cb-add-item-video">Video (YouTube URL or upload from device)</label>
                <input
                  type="text"
                  id="cb-add-item-video"
                  name="videoUrl"
                  class="cb-input"
                  placeholder="https://www.youtube.com/watch?v=... or .mp4 link"
                />
                <div class="cb-video-row">
                  <label class="btn btn-secondary cb-sm-btn cb-video-upload">
                    Upload Video
                    <input type="file" name="videoFile" accept="video/*" hidden />
                  </label>
                  <span class="cb-video-status">Optional: MP4, WebM, MOV</span>
                  <button type="button" class="cb-danger-btn" data-action="clear-video" hidden>Remove</button>
                  <input type="hidden" name="clearVideo" value="0" />
                </div>
              </div>

              ${buildLabFieldsHtml(null, addingItemState.type !== "lab")}
              ${buildQuizFieldsHtml(null, addingItemState.type !== "quiz")}

              <div class="cb-inline-actions">
                <button type="submit" class="btn btn-primary cb-sm-btn">Save Item</button>
                <button type="button" class="btn btn-secondary cb-sm-btn" data-action="cancel-add-item">Cancel</button>
              </div>
            </form>
          `
          : "";

        return `
          <article class="cb-module-card" data-module-id="${esc(mod.id)}">
            <div class="cb-module-head">${modHeaderHtml}</div>
            <ul class="cb-lessons-list">${lessonsHtml}</ul>
            ${addItemFormHtml}
            <div class="cb-module-add-bar">
              <button type="button" class="cb-add-pill" data-action="open-add-item" data-mod="${esc(mod.id)}" data-type="lesson">+ Add Lesson</button>
              <button type="button" class="cb-add-pill" data-action="open-add-item" data-mod="${esc(mod.id)}" data-type="lab">+ Add Lab</button>
              <button type="button" class="cb-add-pill" data-action="open-add-item" data-mod="${esc(mod.id)}" data-type="quiz">+ Add Quiz</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderAll() {
    if (!tracks.length) {
      setViewState("empty");
      return;
    }

    if (!getActiveTrack()) {
      activeTrackId = tracks[0].id;
    }

    const active = getActiveTrack();
    setViewState("ready");
    renderTrackSelector();
    renderCourseDetails(active);
    renderModules(active);
  }

  /* ---------- Event Listeners ---------- */

  trackSelect.addEventListener("change", () => {
    activeTrackId = trackSelect.value;
    editingModuleId = null;
    editingLessonKey = null;
    addingItemState = null;
    newModuleForm.hidden = true;
    renderAll();
  });

  createCourseBtn.addEventListener("click", createNewCourse);
  emptyCreateBtn.addEventListener("click", createNewCourse);
  retryBtn.addEventListener("click", boot);

  /* Upload / Change Cover Photo */
  photoInput.addEventListener("change", async () => {
    const file = photoInput.files?.[0];
    const track = getActiveTrack();
    photoInput.value = "";
    if (!file || !track) return;

    clearFieldError(null, "cb-photo-error");
    const prevImage = track.image || "";

    try {
      const resized = await shrinkImage(file);
      track.image = resized;
      if (persistTracks(`Updated cover photo for "${track.title}".`)) {
        renderCoverPhoto(track);
      } else {
        track.image = prevImage;
      }
    } catch (err) {
      showFieldError(null, "cb-photo-error", (err && err.message) || "Failed to process image.");
    }
  });

  /* Reset Cover Photo */
  photoResetBtn.addEventListener("click", () => {
    const track = getActiveTrack();
    if (!track || !track.image) return;

    if (!confirm("Remove the custom cover photo and restore the default image?")) {
      return;
    }

    track.image = "";
    persistTracks(`Restored default cover photo for "${track.title}".`);
    renderCoverPhoto(track);
  });

  toggleStatusBtn.addEventListener("click", () => {
    const track = getActiveTrack();
    if (!track) return;

    const nextPublished = !track.published;
    if (!nextPublished && !confirm(`Switch "${track.title}" to Draft? It will be hidden from the public Tracks Catalog.`)) {
      return;
    }

    track.published = nextPublished;
    persistTracks(
      nextPublished
        ? `"${track.title}" is now Published and visible in the Tracks Catalog.`
        : `"${track.title}" is now a Draft and hidden from the public catalog.`
    );
    renderAll();
  });

  deleteCourseBtn.addEventListener("click", () => {
    const track = getActiveTrack();
    if (!track) return;

    const enrolled = getEnrolledCount(track.id);
    if (enrolled > 0) {
      if (!track.published) return;
      if (!confirm(`"${track.title}" has ${enrolled} enrolled student(s), so it cannot be deleted. Hide it as a Draft instead?`)) {
        return;
      }
      track.published = false;
      persistTracks(`"${track.title}" was hidden (set to Draft) to protect enrolled students.`);
      renderAll();
      return;
    }

    if (!confirm(`Delete "${track.title}" permanently? This cannot be undone.`)) {
      return;
    }

    (track.modules || []).forEach((m) =>
      (m.lessons || []).forEach((l) => {
        if (String(l.videoUrl || "").startsWith("idb://")) {
          deleteVideoBlob(l.videoUrl.slice(6));
        }
      })
    );

    tracks = tracks.filter((t) => t.id !== track.id);
    activeTrackId = tracks[0]?.id || null;
    persistTracks(`Deleted "${track.title}".`);
    renderAll();
  });

  /* Save Course Details */
  [titleInput, topicInput, durationInput, descInput].forEach((el) => {
    el.addEventListener("input", () => clearFieldError(el, `${el.id}-error`));
  });

  detailsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const track = getActiveTrack();
    if (!track) return;

    clearDetailsErrors();
    let firstInvalid = null;

    const titleVal = titleInput.value.trim();
    const topicVal = topicInput.value.trim();
    const durationVal = durationInput.value.trim();
    const descVal = descInput.value.trim();

    if (titleVal.length < 3) {
      showFieldError(titleInput, "cb-title-error", "Please enter a course title (at least 3 characters).");
      firstInvalid = firstInvalid || titleInput;
    }

    if (!topicVal) {
      showFieldError(topicInput, "cb-topic-error", "Please specify a topic (e.g. Web, CS Core, Backend).");
      firstInvalid = firstInvalid || topicInput;
    }

    if (!durationVal) {
      showFieldError(durationInput, "cb-duration-error", "Please enter an estimated duration (e.g. 4 weeks).");
      firstInvalid = firstInvalid || durationInput;
    }

    if (descVal.length < 10) {
      showFieldError(descInput, "cb-description-error", "Please write a short description (at least 10 characters).");
      firstInvalid = firstInvalid || descInput;
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    const prereqList = prereqsInput.value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    track.title = titleVal;
    track.topic = topicVal;
    track.level = levelSelect.value;
    track.duration = durationVal;
    track.description = descVal;
    track.prerequisites = prereqList.length ? prereqList : ["None"];

    persistTracks(`Saved changes to "${track.title}".`);
    renderAll();
  });

  /* Add Module */
  addModuleBtn.addEventListener("click", () => {
    newModuleForm.hidden = false;
    newModuleTitle.value = "";
    clearFieldError(newModuleTitle, "cb-new-module-error");
    newModuleTitle.focus();
  });

  cancelModuleBtn.addEventListener("click", () => {
    newModuleForm.hidden = true;
    clearFieldError(newModuleTitle, "cb-new-module-error");
  });

  newModuleTitle.addEventListener("input", () => clearFieldError(newModuleTitle, "cb-new-module-error"));

  newModuleForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const track = getActiveTrack();
    if (!track) return;

    const title = newModuleTitle.value.trim();
    if (title.length < 2) {
      showFieldError(newModuleTitle, "cb-new-module-error", "Enter a module title (at least 2 characters).");
      newModuleTitle.focus();
      return;
    }

    track.modules = track.modules || [];
    track.modules.push({
      id: `m${Date.now()}`,
      title,
      lessons: []
    });
    normalizeTrackOrders(track);
    newModuleForm.hidden = true;
    persistTracks(`Added module "${title}".`);
    renderModules(track);
  });

  /* Dynamic Field Toggle (Lesson / Lab / Quiz) & Video Input */
  modulesList.addEventListener("change", (event) => {
    const target = event.target;
    const form = target.closest("form");
    if (!form) return;

    if (target.name === "itemType" || target.name === "lessonType") {
      const selectedType = target.value;
      const videoBox = form.querySelector(".cb-video-field");
      const labBox = form.querySelector(".cb-lab-field");
      const quizBox = form.querySelector(".cb-quiz-field");

      if (videoBox) videoBox.hidden = selectedType !== "lesson";
      if (labBox) labBox.hidden = selectedType !== "lab";
      if (quizBox) {
        quizBox.hidden = selectedType !== "quiz";
        const qList = quizBox.querySelector(".cb-quiz-questions");
        if (selectedType === "quiz" && qList && !qList.querySelector(".cb-quiz-q")) {
          qList.insertAdjacentHTML("beforeend", buildQuizQuestionHtml(null, 0));
        }
      }
      return;
    }

    if (target.name === "videoFile") {
      const file = target.files?.[0];
      if (!file) return;
      if (!file.type || !file.type.startsWith("video/")) {
        showFeedback("error", "Please select a valid video file (MP4, WebM, MOV).");
        target.value = "";
        return;
      }
      if (form.elements.videoUrl) form.elements.videoUrl.value = "";
      if (form.elements.clearVideo) form.elements.clearVideo.value = "0";
      const statusEl = form.querySelector(".cb-video-status");
      if (statusEl) {
        statusEl.textContent = `Selected: ${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)`;
      }
      const removeBtn = form.querySelector('[data-action="clear-video"]');
      if (removeBtn) removeBtn.hidden = false;
    }
  });

  /* Modules & Lessons Actions (Delegation) */
  modulesList.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-action]");
    if (!btn) return;

    const { action, mod: modId, lesson: lessonId, type } = btn.dataset;

    if (action === "clear-video") {
      const form = btn.closest("form");
      if (!form) return;
      if (form.elements.videoUrl) form.elements.videoUrl.value = "";
      if (form.elements.videoFile) form.elements.videoFile.value = "";
      if (form.elements.clearVideo) form.elements.clearVideo.value = "1";
      const statusEl = form.querySelector(".cb-video-status");
      if (statusEl) statusEl.textContent = "Video removed (click Save)";
      btn.hidden = true;
      return;
    }

    if (action === "add-quiz-question") {
      const quizField = btn.closest(".cb-quiz-field");
      const qList = quizField?.querySelector(".cb-quiz-questions");
      if (!qList) return;
      const count = qList.querySelectorAll(".cb-quiz-q").length;
      qList.insertAdjacentHTML("beforeend", buildQuizQuestionHtml(null, count));
      qList.lastElementChild?.querySelector(".cb-q-text")?.focus();
      return;
    }

    if (action === "remove-quiz-question") {
      const card = btn.closest(".cb-quiz-q");
      const qList = card?.parentElement;
      if (!card) return;
      card.remove();
      renumberQuizQuestions(qList);
      return;
    }

    const track = getActiveTrack();
    if (!track) return;

    const modIndex = track.modules.findIndex((m) => m.id === modId);
    const mod = modIndex >= 0 ? track.modules[modIndex] : null;

    if (action === "move-mod-up" && modIndex > 0) {
      [track.modules[modIndex - 1], track.modules[modIndex]] = [track.modules[modIndex], track.modules[modIndex - 1]];
      persistTracks("Module order updated.");
      renderModules(track);
      return;
    }

    if (action === "move-mod-down" && modIndex >= 0 && modIndex < track.modules.length - 1) {
      [track.modules[modIndex + 1], track.modules[modIndex]] = [track.modules[modIndex], track.modules[modIndex + 1]];
      persistTracks("Module order updated.");
      renderModules(track);
      return;
    }

    if (action === "edit-mod" && mod) {
      editingModuleId = mod.id;
      editingLessonKey = null;
      addingItemState = null;
      renderModules(track);
      modulesList.querySelector(`[data-module-edit-form="${mod.id}"] input`)?.focus();
      return;
    }

    if (action === "cancel-module-edit") {
      editingModuleId = null;
      renderModules(track);
      return;
    }

    if (action === "delete-mod" && mod) {
      if (!confirm(`Delete module "${mod.title}" and all its lessons?`)) return;
      (mod.lessons || []).forEach((l) => {
        if (String(l.videoUrl || "").startsWith("idb://")) {
          deleteVideoBlob(l.videoUrl.slice(6));
        }
      });
      track.modules.splice(modIndex, 1);
      editingModuleId = null;
      persistTracks(`Deleted module "${mod.title}".`);
      renderModules(track);
      return;
    }

    if (action === "open-add-item" && mod) {
      addingItemState = { moduleId: mod.id, type: type || "lesson" };
      editingModuleId = null;
      editingLessonKey = null;
      renderModules(track);
      $("cb-add-item-title")?.focus();
      return;
    }

    if (action === "cancel-add-item") {
      addingItemState = null;
      renderModules(track);
      return;
    }

    if (action === "edit-lesson" && mod) {
      editingLessonKey = `${mod.id}::${lessonId}`;
      editingModuleId = null;
      addingItemState = null;
      renderModules(track);
      modulesList.querySelector(`[data-lesson-edit-form="${mod.id}"] input`)?.focus();
      return;
    }

    if (action === "cancel-lesson-edit") {
      editingLessonKey = null;
      renderModules(track);
      return;
    }

    if (mod && lessonId) {
      const lIdx = mod.lessons.findIndex((l) => l.id === lessonId);
      if (lIdx < 0) return;

      if (action === "move-lesson-up" && lIdx > 0) {
        [mod.lessons[lIdx - 1], mod.lessons[lIdx]] = [mod.lessons[lIdx], mod.lessons[lIdx - 1]];
        normalizeTrackOrders(track);
        persistTracks("Item order updated.");
        renderModules(track);
        return;
      }

      if (action === "move-lesson-down" && lIdx < mod.lessons.length - 1) {
        [mod.lessons[lIdx + 1], mod.lessons[lIdx]] = [mod.lessons[lIdx], mod.lessons[lIdx + 1]];
        normalizeTrackOrders(track);
        persistTracks("Item order updated.");
        renderModules(track);
        return;
      }

      if (action === "delete-lesson") {
        const target = mod.lessons[lIdx];
        if (!confirm(`Delete "${target.title}"?`)) return;
        if (String(target.videoUrl || "").startsWith("idb://")) {
          deleteVideoBlob(target.videoUrl.slice(6));
        }
        mod.lessons.splice(lIdx, 1);
        normalizeTrackOrders(track);
        persistTracks(`Deleted "${target.title}".`);
        renderModules(track);
      }
    }
  });

  async function resolveFormVideo(form, existingLesson, itemType) {
    const oldIdbId = String(existingLesson?.videoUrl || "").startsWith("idb://")
      ? existingLesson.videoUrl.slice(6)
      : "";

    if (itemType !== "lesson") {
      if (oldIdbId) await deleteVideoBlob(oldIdbId);
      return { videoUrl: "", videoName: "" };
    }

    const file = form.elements.videoFile?.files?.[0];
    const rawUrl = form.elements.videoUrl?.value.trim() || "";
    const shouldClear = form.elements.clearVideo?.value === "1";

    if (file) {
      const vidId = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await saveVideoBlob(vidId, file);
      if (oldIdbId) await deleteVideoBlob(oldIdbId);
      return { videoUrl: `idb://${vidId}`, videoName: file.name };
    }

    if (rawUrl) {
      const clean = normalizeVideoUrl(rawUrl);
      if (clean === null) {
        throw new Error("Please enter a valid YouTube, Vimeo, or MP4 video URL.");
      }
      if (oldIdbId) await deleteVideoBlob(oldIdbId);
      return { videoUrl: clean, videoName: "" };
    }

    if (shouldClear) {
      if (oldIdbId) await deleteVideoBlob(oldIdbId);
      return { videoUrl: "", videoName: "" };
    }

    return {
      videoUrl: existingLesson?.videoUrl || "",
      videoName: existingLesson?.videoName || ""
    };
  }

  function applyTypeSpecificData(lessonObj, itemType, videoData, labData, quizData) {
    delete lessonObj.videoUrl;
    delete lessonObj.videoName;
    delete lessonObj.labInstructions;
    delete lessonObj.labDeliverable;
    delete lessonObj.labDue;
    delete lessonObj.passingScore;
    delete lessonObj.questions;

    if (itemType === "lesson") {
      lessonObj.videoUrl = videoData.videoUrl;
      lessonObj.videoName = videoData.videoName;
    } else if (itemType === "lab") {
      lessonObj.labInstructions = labData.labInstructions;
      lessonObj.labDeliverable = labData.labDeliverable;
      lessonObj.labDue = labData.labDue;
    } else if (itemType === "quiz") {
      lessonObj.passingScore = quizData.passingScore;
      lessonObj.questions = quizData.questions;
    }
  }

  /* Inline Form Submissions inside Modules List */
  modulesList.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    const track = getActiveTrack();
    if (!track) return;

    /* 1. Rename Module */
    if (form.dataset.moduleEditForm) {
      const mod = track.modules.find((m) => m.id === form.dataset.moduleEditForm);
      const val = form.elements.moduleTitle.value.trim();
      if (!mod || val.length < 2) {
        showFeedback("error", "Module title must be at least 2 characters.");
        return;
      }
      mod.title = val;
      editingModuleId = null;
      persistTracks(`Module renamed to "${val}".`);
      renderModules(track);
      return;
    }

    /* 2. Edit Lesson / Lab / Quiz */
    if (form.dataset.lessonEditForm) {
      const mod = track.modules.find((m) => m.id === form.dataset.lessonEditForm);
      const lesson = mod?.lessons.find((l) => l.id === form.dataset.lessonId);
      const val = form.elements.lessonTitle.value.trim();
      const itemType = form.elements.lessonType.value;

      if (!lesson || val.length < 2) {
        showFeedback("error", "Item title must be at least 2 characters.");
        return;
      }

      try {
        const labData = itemType === "lab" ? extractLabData(form) : null;
        const quizData = itemType === "quiz" ? extractQuizData(form) : null;
        const videoData = await resolveFormVideo(form, lesson, itemType);

        lesson.title = val;
        lesson.type = itemType;
        applyTypeSpecificData(lesson, itemType, videoData, labData, quizData);

        editingLessonKey = null;
        persistTracks(`Updated "${val}".`);
        renderModules(track);
      } catch (err) {
        showFeedback("error", (err && err.message) || "Could not save item.");
      }
      return;
    }

    /* 3. Add New Lesson / Lab / Quiz */
    if (form.dataset.addItemForm) {
      const mod = track.modules.find((m) => m.id === form.dataset.addItemForm);
      const inputEl = form.elements.itemTitle;
      const val = inputEl.value.trim();
      const itemType = form.elements.itemType.value;

      if (val.length < 2) {
        showFieldError(inputEl, "cb-add-item-error", "Please enter a title (at least 2 characters).");
        inputEl.focus();
        return;
      }

      if (!mod) return;

      try {
        const labData = itemType === "lab" ? extractLabData(form) : null;
        const quizData = itemType === "quiz" ? extractQuizData(form) : null;
        const videoData = await resolveFormVideo(form, null, itemType);

        const newItem = {
          id: `l${Date.now()}`,
          moduleId: mod.id,
          title: val,
          type: itemType,
          order: mod.lessons.length + 1
        };
        applyTypeSpecificData(newItem, itemType, videoData, labData, quizData);

        mod.lessons.push(newItem);
        normalizeTrackOrders(track);
        addingItemState = null;
        persistTracks(`Added ${itemType} "${val}".`);
        renderModules(track);
      } catch (err) {
        showFeedback("error", (err && err.message) || "Could not save item.");
      }
    }
  });

  async function boot() {
    setViewState("loading");
    try {
      await initData();
      tracks = getTracks(true);
      enrollments = getEnrollments();

      const params = new URLSearchParams(window.location.search);
      const requestedId = params.get("id");
      if (requestedId && tracks.some((t) => t.id === requestedId)) {
        activeTrackId = requestedId;
      } else {
        activeTrackId = tracks[0]?.id || null;
      }

      renderAll();
    } catch (err) {
      errorText.textContent = (err && err.message) || "Unable to load local tracks data.";
      setViewState("error");
    }
  }

  boot();
})();