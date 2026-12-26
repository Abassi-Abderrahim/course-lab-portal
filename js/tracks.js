function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, character =>
    `&#${character.charCodeAt(0)};`
  );
}

function getLessonCount(track) {
  return track.modules.reduce((count, module) => count + module.lessons.length, 0);
}

function getTrackCard(track, enrolled) {
  const lessonCount = getLessonCount(track);
  const modules = track.modules.map(module => `
    <li>${escapeHtml(module.title)} (${module.lessons.length})</li>
  `).join("");

  const action = enrolled
    ? '<button class="btn btn-secondary" type="button" disabled>Enrolled</button>'
    : `<button class="btn btn-primary" type="button" data-enroll="${escapeHtml(track.id)}">Enroll now</button>`;

  return `
    <article class="card track-card">
      <div class="track-meta">
        <span class="tag">${escapeHtml(track.level)}</span>
        <span class="tag">${escapeHtml(track.topic)}</span>
      </div>
      <h2>${escapeHtml(track.title)}</h2>
      <p>${escapeHtml(track.description)}</p>
      <div class="track-stats">
        <div><strong>${track.modules.length}</strong><span>Modules</span></div>
        <div><strong>${lessonCount}</strong><span>Lessons</span></div>
      </div>
      <details class="track-details">
        <summary>View modules</summary>
        <ol>${modules || "<li>No modules added yet.</li>"}</ol>
      </details>
      <div class="track-actions">
        ${action}
        <span class="tag">${escapeHtml(track.duration)}</span>
      </div>
    </article>
  `;
}

function renderTracks(tracks) {
  const container = document.getElementById("tracks-grid");
  const user = getCurrentUser();
  const enrollments = getEnrollments();
  const enrolledIds = new Set(
    user
      ? enrollments.filter(enrollment => enrollment.userId === user.id).map(enrollment => enrollment.trackId)
      : []
  );

  if (!tracks.length) {
    container.innerHTML = `
      <div class="state-box track-empty">
        <h2>No tracks found</h2>
        <p>Try changing your search or filters.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = tracks.map(track =>
    getTrackCard(track, enrolledIds.has(track.id))
  ).join("");
}

function applyFilters() {
  const search = document.getElementById("track-search").value.trim().toLowerCase();
  const level = document.getElementById("level-filter").value;
  const topic = document.getElementById("topic-filter").value;

  const filtered = getTracks().filter(track => {
    const searchable = `${track.title} ${track.description} ${track.topic}`.toLowerCase();
    return (!search || searchable.includes(search))
      && (!level || track.level === level)
      && (!topic || track.topic === topic);
  });

  document.getElementById("track-count").textContent =
    `${filtered.length} track${filtered.length === 1 ? "" : "s"} available`;
  renderTracks(filtered);
}

function populateFilters(tracks) {
  const levels = [...new Set(tracks.map(track => track.level))].sort();
  const topics = [...new Set(tracks.map(track => track.topic))].sort();
  const levelFilter = document.getElementById("level-filter");
  const topicFilter = document.getElementById("topic-filter");

  levelFilter.insertAdjacentHTML("beforeend",
    levels.map(level => `<option value="${escapeHtml(level)}">${escapeHtml(level)}</option>`).join("")
  );
  topicFilter.insertAdjacentHTML("beforeend",
    topics.map(topic => `<option value="${escapeHtml(topic)}">${escapeHtml(topic)}</option>`).join("")
  );
}

function enroll(trackId) {
  const user = getCurrentUser();
  if (!user) {
    window.location.href = getPagePath("login.html");
    return;
  }

  if (user.role !== "student") {
    window.location.href = getPagePath("access-denied.html");
    return;
  }

  const enrollments = getEnrollments();
  if (enrollments.some(enrollment =>
    enrollment.userId === user.id && enrollment.trackId === trackId
  )) {
    return;
  }

  enrollments.push({
    id: "e" + Date.now(),
    userId: user.id,
    trackId,
    doneLessonIds: []
  });
  saveEnrollments(enrollments);
  applyFilters();
}

document.addEventListener("DOMContentLoaded", async () => {
  const app = document.getElementById("tracks-app");

  try {
    await initData();
    const tracks = getTracks();
    populateFilters(tracks);
    applyFilters();

    document.getElementById("track-search").addEventListener("input", applyFilters);
    document.getElementById("level-filter").addEventListener("change", applyFilters);
    document.getElementById("topic-filter").addEventListener("change", applyFilters);
    app.addEventListener("click", event => {
      const button = event.target.closest("[data-enroll]");
      if (button) enroll(button.dataset.enroll);
    });
  } catch (error) {
    console.error(error);
    app.innerHTML = `
      <div class="state-box state-error">
        Could not load tracks. Open the project with Live Server and reload.
      </div>
    `;
  }
});
