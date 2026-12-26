const CLOCK_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`;

const LAB_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6"></path><path d="M10 3v6l-4.5 9A2 2 0 0 0 7.3 21h9.4a2 2 0 0 0 1.8-3L14 9V3"></path></svg>`;

function countTrackItems(track) {
  const modules = Array.isArray(track.modules) ? track.modules : [];
  let lessons = 0;
  let labs = 0;

  modules.forEach(mod => {
    const items = Array.isArray(mod.lessons) ? mod.lessons : [];
    items.forEach(item => {
      lessons += 1;
      if (item.type === "lab") labs += 1;
    });
  });

  return { lessons, labs };
}

function updateHeroAuthCta() {
  const cta = document.getElementById("hero-secondary-cta");
  if (!cta) return;

  const user = getCurrentUser();
  if (!user) return;

  if (user.role === "admin") {
    cta.textContent = "Open Admin Stats";
    cta.href = "pages/stats.html";
  } else {
    cta.textContent = "Go to My Courses";
    cta.href = "pages/courses.html";
  }
}

function renderLoading(container) {
  container.innerHTML = `
    <div class="grid">
      <div class="skeleton"></div>
      <div class="skeleton"></div>
      <div class="skeleton"></div>
    </div>
  `;
}

function renderEmpty(container) {
  container.innerHTML = `
    <div class="state-box">
      <h3>No tracks available yet</h3>
      <p>Published learning tracks will appear here once they are ready.</p>
      <a href="pages/tracks.html" class="btn btn-primary">Open Catalog</a>
    </div>
  `;
}

function renderError(container) {
  container.innerHTML = `
    <div class="state-box state-error">
      <h3>Could not load tracks</h3>
      <p>Something went wrong while fetching the learning catalog.</p>
      <button type="button" id="retry-tracks" class="btn btn-secondary">Retry</button>
    </div>
  `;

  const retryBtn = document.getElementById("retry-tracks");
  if (retryBtn) {
    retryBtn.addEventListener("click", loadLandingData);
  }
}

function renderTracks(container, tracks) {
  const popular = tracks.slice(0, 3);

  const cardsHtml = popular
    .map(track => {
      const { lessons, labs } = countTrackItems(track);
      const description =
        track.description ||
        "Structured modules, practical labs, and quizzes designed to build real skills.";

      return `
        <article class="card track-card">
          <div class="track-card-top">
            <span class="tag">${track.level || "All Levels"}</span>
            <span class="track-topic">${track.topic || "General"}</span>
          </div>
          <h3 class="track-title">${track.title}</h3>
          <p class="track-desc">${description}</p>
          <div class="track-meta">
            <span class="track-meta-item">${CLOCK_ICON} ${track.duration || "Self-paced"}</span>
            <span class="track-meta-item">${LAB_ICON} ${labs} Labs &bull; ${lessons} Items</span>
          </div>
          <a href="pages/syllabus.html?id=${encodeURIComponent(track.id)}" class="btn btn-secondary">Preview Syllabus</a>
        </article>
      `;
    })
    .join("");

  container.innerHTML = `<div class="grid">${cardsHtml}</div>`;
}

function updateStats(tracks) {
  const tracksEl = document.getElementById("stat-tracks");
  const labsEl = document.getElementById("stat-labs");
  if (!tracksEl || !labsEl) return;

  const totalLabs = tracks.reduce((sum, track) => sum + countTrackItems(track).labs, 0);
  tracksEl.textContent = `${tracks.length}+`;
  labsEl.textContent = `${totalLabs}+`;
}

async function loadLandingData() {
  const container = document.getElementById("popular-tracks");
  if (!container) return;

  renderLoading(container);

  try {
    await initData();
    const tracks = getTracks();

    if (!Array.isArray(tracks) || tracks.length === 0) {
      renderEmpty(container);
      updateStats([]);
      return;
    }

    updateStats(tracks);
    renderTracks(container, tracks);
  } catch (err) {
    renderError(container);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  updateHeroAuthCta();
  loadLandingData();
});