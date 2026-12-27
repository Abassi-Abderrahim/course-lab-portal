const revState = {
  submissions: [],
  usersById: {},
  lessonsById: {},
  search: "",
  statusFilter: "all",
  selectedId: null
};

function initials(name) {
  return (name || "?")
    .trim()
    .split(/\s+/)
    .map(p => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function statusMeta(status) {
  if (status === "approved") return { label: "Approved", cls: "badge-approved" };
  if (status === "changes requested") return { label: "Changes Requested", cls: "badge-changes" };
  return { label: "Pending", cls: "badge-pending" };
}

function showRevAlert(message, type = "error") {
  const el = document.getElementById("rev-alert");
  if (!el) return;
  el.className = type === "error" ? "rev-alert-error" : "state-box";
  el.textContent = message;
}

function clearRevAlert() {
  const el = document.getElementById("rev-alert");
  if (!el) return;
  el.className = "";
  el.textContent = "";
}

function indexCatalog(tracks, users) {
  revState.usersById = Object.fromEntries(users.map(u => [u.id, u]));
  revState.lessonsById = {};
  tracks.forEach(track => {
    (track.modules || []).forEach(mod => {
      (mod.lessons || []).forEach(lesson => {
        revState.lessonsById[lesson.id] = {
          title: lesson.title,
          trackTitle: track.title
        };
      });
    });
  });
}

function renderQueue() {
  const pending = revState.submissions.filter(s => s.status === "submitted").length;
  document.getElementById("queue-kicker").textContent = `Grading Queue • ${pending} Pending`;

  const q = revState.search.trim().toLowerCase();
  const rows = revState.submissions.filter(sub => {
    const matchesStatus = revState.statusFilter === "all" || sub.status === revState.statusFilter;
    const student = revState.usersById[sub.userId]?.name || sub.userId;
    const lesson = revState.lessonsById[sub.lessonId]?.title || sub.lessonId;
    const matchesQuery = !q || `${student} ${lesson} ${sub.content}`.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const tbody = document.getElementById("rev-tbody");
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="4">No submissions match your filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map(sub => {
      const student = revState.usersById[sub.userId]?.name || sub.userId;
      const lesson = revState.lessonsById[sub.lessonId]?.title || sub.lessonId;
      const badge = statusMeta(sub.status);
      const scoreText = sub.score === null || sub.score === undefined ? "—" : `${sub.score}/20`;
      const active = sub.id === revState.selectedId ? "rev-row active" : "rev-row";

      return `
        <tr class="${active}" data-sub-id="${sub.id}">
          <td data-label="Student">
            <div class="rev-student-cell">
              <span class="rev-avatar">${initials(student)}</span>
              <strong>${student}</strong>
            </div>
          </td>
          <td data-label="Lab / Task">${lesson}</td>
          <td data-label="Score"><span class="rev-score-pill">${scoreText}</span></td>
          <td data-label="Status"><span class="sub-badge ${badge.cls}">${badge.label}</span></td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll("[data-sub-id]").forEach(tr => {
    tr.addEventListener("click", () => {
      revState.selectedId = tr.dataset.subId;
      clearRevAlert();
      renderQueue();
      renderDetail();

      const detail = document.getElementById("rev-detail");
      if (detail && !detail.hidden) {
        detail.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });
}

function renderDetail() {
  const sub = revState.submissions.find(s => s.id === revState.selectedId);
  const detail = document.getElementById("rev-detail");
  if (!sub) {
    detail.hidden = true;
    return;
  }
  detail.hidden = false;

  const student = revState.usersById[sub.userId]?.name || sub.userId;
  const lessonInfo = revState.lessonsById[sub.lessonId] || { title: sub.lessonId, trackTitle: sub.trackId };
  const badge = statusMeta(sub.status);

  document.getElementById("rev-avatar").textContent = initials(student);
  document.getElementById("rev-title").textContent = `${student} — ${lessonInfo.title}`;
  document.getElementById("rev-subtitle").textContent = `${lessonInfo.trackTitle} • Submitted ${sub.date}`;

  const statusEl = document.getElementById("rev-status-badge");
  statusEl.textContent = badge.label;
  statusEl.className = `sub-badge ${badge.cls}`;

  document.getElementById("rev-content").textContent = sub.content || "(Empty submission)";
  document.getElementById("rev-score").value = sub.score ?? "";
  document.getElementById("rev-feedback").value = sub.feedback || "";

  const approveBtn = document.getElementById("approve-btn");
  if (sub.status === "approved") {
    approveBtn.textContent = "Remove Approval";
    approveBtn.className = "btn btn-revoke";
  } else {
    approveBtn.textContent = "Approve Submission";
    approveBtn.className = "btn btn-primary";
  }
}

function applyReview(nextStatus) {
  const sub = revState.submissions.find(s => s.id === revState.selectedId);
  if (!sub) return;

  const scoreInput = document.getElementById("rev-score");
  const rawScore = scoreInput.value.trim();
  const feedback = document.getElementById("rev-feedback").value.trim();
  let score = null;

  if (rawScore !== "") {
    const parsed = Number(rawScore);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 20) {
      showRevAlert("Score must be between 0 and 20.", "error");
      scoreInput.focus();
      scoreInput.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    score = parsed;
  }

  clearRevAlert();
  sub.score = score;
  sub.feedback = feedback;
  sub.status = nextStatus;

  saveSubmissions(revState.submissions);
  renderQueue();
  renderDetail();
}

function toggleApproval() {
  const sub = revState.submissions.find(s => s.id === revState.selectedId);
  if (!sub) return;

  if (sub.status === "approved") {
    clearRevAlert();
    sub.status = "submitted";
    sub.score = null;
    saveSubmissions(revState.submissions);
    renderQueue();
    renderDetail();
    return;
  }

  applyReview("approved");
}

document.addEventListener("DOMContentLoaded", async () => {
  const user = requireAuth(["admin"]);
  if (!user) return;

  try {
    await initData();
  } catch {
    showRevAlert("Could not load submissions data.", "error");
    return;
  }

  indexCatalog(getTracks(true), getUsers());
  revState.submissions = getSubmissions();
  revState.selectedId = revState.submissions[0]?.id || null;

  document.getElementById("rev-search").addEventListener("input", e => {
    revState.search = e.target.value;
    renderQueue();
  });

  document.getElementById("rev-status-filter").addEventListener("change", e => {
    revState.statusFilter = e.target.value;
    renderQueue();
  });

  document.getElementById("approve-btn").addEventListener("click", toggleApproval);
  document.getElementById("request-changes-btn").addEventListener("click", () => applyReview("changes requested"));

  const themeBtn = document.getElementById("rev-theme-toggle");
  if (themeBtn) {
    themeBtn.innerHTML = getSavedTheme() === "dark" ? SUN_ICON : MOON_ICON;
    themeBtn.addEventListener("click", () => {
      toggleTheme();
      themeBtn.innerHTML = getSavedTheme() === "dark" ? SUN_ICON : MOON_ICON;
    });
  }

  renderQueue();
  renderDetail();
});