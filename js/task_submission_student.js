const DRAFTS_KEY = "portal_submission_drafts";

const state = {
  user: null,
  tasks: [],
  submissions: [],
  drafts: {},
  search: "",
  activeTaskId: null
};

function loadDrafts() {
  try {
    return JSON.parse(localStorage.getItem(DRAFTS_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveDrafts() {
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(state.drafts));
}

function showAlert(message, type = "success") {
  const el = document.getElementById("page-alert");
  if (!el) return;
  el.innerHTML = `<div class="state-box state-${type}">${message}</div>`;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
}

function scrollToEditor() {
  document.getElementById("editor-panel").scrollIntoView({ behavior: "smooth", block: "start" });
}

// Labs only: quizzes have their own page
function buildTasksForUser(user, tracks, enrollments) {
  const enrolledTrackIds = new Set(
    enrollments.filter(e => e.userId === user.id).map(e => e.trackId)
  );
  const sourceTracks = enrolledTrackIds.size
    ? tracks.filter(t => enrolledTrackIds.has(t.id))
    : tracks.filter(t => t.published);

  const items = [];
  sourceTracks.forEach((track, tIdx) => {
    (track.modules || []).forEach(mod => {
      (mod.lessons || []).forEach(lesson => {
        if (lesson.type === "lesson" || lesson.type === "quiz") return;
        items.push({
          id: lesson.id,
          trackId: track.id,
          trackCode: `TRK-${String(tIdx + 1).padStart(2, "0")}`,
          trackTitle: track.title,
          moduleTitle: mod.title,
          title: lesson.title,
          points: 100
        });
      });
    });
  });
  return items;
}

function getTaskStatus(task) {
  const draftKey = `${state.user.id}:${task.id}`;
  const sub = state.submissions.find(
    s => s.userId === state.user.id && s.lessonId === task.id
  );
  if (sub) {
    if (sub.status === "approved") return { label: "Approved", cls: "badge-approved", pending: false };
    if (sub.status === "changes requested") return { label: "Changes Requested", cls: "badge-changes", pending: true };
    return { label: "Submitted", cls: "badge-pending", pending: true };
  }
  if (state.drafts[draftKey]) {
    return { label: "Draft Saved", cls: "badge-draft", pending: true };
  }
  return { label: "Not Started", cls: "badge-idle", pending: true };
}

function renderTaskList() {
  const q = state.search.trim().toLowerCase();
  const visible = state.tasks.filter(
    t => !q || `${t.title} ${t.trackTitle} ${t.moduleTitle}`.toLowerCase().includes(q)
  );

  const pendingCount = state.tasks.filter(t => getTaskStatus(t).pending).length;
  document.getElementById("pending-counter").textContent = `${pendingCount} Pending`;

  const list = document.getElementById("task-list");
  if (!visible.length) {
    list.innerHTML = `<div class="state-box">No matching labs.</div>`;
    return;
  }

  list.innerHTML = visible
    .map(task => {
      const status = getTaskStatus(task);
      const active = task.id === state.activeTaskId ? "active" : "";
      return `
        <button type="button" class="sub-task-item ${active}" data-task-id="${task.id}">
          <div>
            <div class="sub-task-meta">
              <span class="sub-task-code">${task.trackCode}</span>
              <span>Lab</span>
              <span>&bull; ${task.trackTitle}</span>
            </div>
            <strong>${task.title}</strong>
            <div class="sub-muted">${task.moduleTitle} &bull; ${task.points} pts</div>
          </div>
          <span class="sub-badge ${status.cls}">${status.label}</span>
        </button>
      `;
    })
    .join("");

  list.querySelectorAll("[data-task-id]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.activeTaskId = btn.dataset.taskId;
      renderTaskList();
      renderEditor();
      scrollToEditor();
    });
  });
}

function renderEditor() {
  const task = state.tasks.find(t => t.id === state.activeTaskId);
  if (!task) return;

  const draftKey = `${state.user.id}:${task.id}`;
  const existingSub = state.submissions.find(
    s => s.userId === state.user.id && s.lessonId === task.id
  );
  const draft = state.drafts[draftKey];

  document.getElementById("active-track-code").textContent = task.trackCode;
  document.getElementById("active-meta").textContent = `${task.trackTitle} • ${task.moduleTitle}`;
  document.getElementById("active-task-title").textContent = task.title;
  document.getElementById("active-points").textContent = `${task.points} pts`;
  document.getElementById("active-instructions").textContent =
    `Complete "${task.title}" in ${task.trackTitle}. Submit a GitHub repository URL, code snippet, or written response.`;

  document.getElementById("solution-code").value = draft?.content ?? existingSub?.content ?? "";
  document.getElementById("instructor-note").value = draft?.note ?? "";
  document.getElementById("attached-file-label").textContent = draft?.fileName || "No file attached";

  const footerMeta = document.getElementById("footer-meta");
  if (existingSub) {
    const scoreText = existingSub.score !== null && existingSub.score !== undefined ? ` • Score: ${existingSub.score}/20` : "";
    footerMeta.textContent = `Last submitted ${existingSub.date} (${existingSub.status}${scoreText})`;
  } else {
    footerMeta.textContent = `Student: ${state.user.name}`;
  }
}

function submitTask(task, content, note) {
  const today = new Date().toISOString().slice(0, 10);
  const submissions = getSubmissions();
  const existingIdx = submissions.findIndex(
    s => s.userId === state.user.id && s.lessonId === task.id
  );

  const record = {
    id: existingIdx >= 0 ? submissions[existingIdx].id : "s" + Date.now(),
    userId: state.user.id,
    lessonId: task.id,
    trackId: task.trackId,
    date: today,
    content: note ? `${content}\n\nNote: ${note}` : content,
    score: null,
    status: "submitted",
    feedback: ""
  };

  if (existingIdx >= 0) {
    submissions[existingIdx] = record;
  } else {
    submissions.unshift(record);
  }

  saveSubmissions(submissions);
  state.submissions = submissions;

  delete state.drafts[`${state.user.id}:${task.id}`];
  saveDrafts();

  renderTaskList();
  renderEditor();
  showAlert(`Submitted "${task.title}" to your instructor.`, "success");
}

function bindEvents() {
  document.getElementById("task-search").addEventListener("input", e => {
    state.search = e.target.value;
    renderTaskList();
  });

  document.getElementById("solution-file").addEventListener("change", e => {
    const file = e.target.files?.[0];
    const draftKey = `${state.user.id}:${state.activeTaskId}`;
    state.drafts[draftKey] = {
      ...(state.drafts[draftKey] || {}),
      fileName: file ? file.name : ""
    };
    document.getElementById("attached-file-label").textContent = file ? file.name : "No file attached";
  });

  document.getElementById("save-draft-btn").addEventListener("click", () => {
    const task = state.tasks.find(t => t.id === state.activeTaskId);
    if (!task) return;
    const draftKey = `${state.user.id}:${task.id}`;
    const fileName = document.getElementById("attached-file-label").textContent;
    state.drafts[draftKey] = {
      content: document.getElementById("solution-code").value,
      note: document.getElementById("instructor-note").value.trim(),
      fileName: fileName === "No file attached" ? "" : fileName
    };
    saveDrafts();
    renderTaskList();
    showAlert(`Draft saved for "${task.title}".`, "success");
  });

  const dialog = document.getElementById("confirm-dialog");
  let pending = null;

  document.getElementById("submission-form").addEventListener("submit", e => {
    e.preventDefault();
    const task = state.tasks.find(t => t.id === state.activeTaskId);
    if (!task) return;

    const content = document.getElementById("solution-code").value.trim();
    const note = document.getElementById("instructor-note").value.trim();
    if (!content) {
      showAlert("Please enter a solution URL, code, or answer before submitting.", "error");
      return;
    }

    pending = { task, content, note };
    document.getElementById("confirm-message").textContent =
      `Are you sure you want to submit "${task.title}" to your instructor? Please review your work before confirming.`;
    dialog.returnValue = "";
    dialog.showModal();
  });

  dialog.addEventListener("close", () => {
    if (dialog.returnValue === "confirm" && pending) {
      submitTask(pending.task, pending.content, pending.note);
    }
    pending = null;
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const user = requireAuth(["student", "admin"]);
  if (!user) return;
  state.user = user;

  document.getElementById("sub-date").textContent = new Date().toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric"
  });

  try {
    await initData();
  } catch {
    showAlert("Could not load portal data. Check your local server.", "error");
    return;
  }

  const tracks = getTracks(true);
  const enrollments = getEnrollments();
  state.submissions = getSubmissions();
  state.drafts = loadDrafts();
  state.tasks = buildTasksForUser(user, tracks, enrollments);

  const requestedLesson = new URLSearchParams(window.location.search).get("lessonId");
  const requested = state.tasks.find(t => t.id === requestedLesson);
  state.activeTaskId = requested?.id || state.tasks[0]?.id || null;

  bindEvents();
  renderTaskList();
  renderEditor();
  if (requested) scrollToEditor();
});