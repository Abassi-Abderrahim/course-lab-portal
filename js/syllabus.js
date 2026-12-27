const params = new URLSearchParams(window.location.search);
const trackId = params.get("id") || params.get("trackId");
const content = document.getElementById("content");
const message = document.getElementById("message");

const TRACK_IMAGES = {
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
  t12: "../assets/images/tracks/frontend.jpg"
};

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text ?? "";
  return div.innerHTML;
}

function findEnrollment(user) {
  if (!user) return null;
  return getEnrollments().find(e => e.userId === user.id && e.trackId === trackId) || null;
}

function showState(text, linkText, href, isError) {
  content.innerHTML = `
    <div class="state-box ${isError ? "state-error" : ""}">
      <p>${text}</p>
      <a class="btn btn-primary" href="${href}">${linkText}</a>
    </div>`;
}

function lessonHtml(lesson, enrollment) {
  let status = `<span class="status">&#128274; Locked</span>`;
  if (enrollment) {
    status = enrollment.doneLessonIds.includes(lesson.id)
      ? `<span class="status done">&#10003; Done</span>`
      : `<span class="status">Unlocked</span>`;
  }
  return `
    <li class="lesson">
      <span>${escapeHtml(lesson.title)}<small>${escapeHtml(lesson.type)}</small></span>
      ${status}
    </li>`;
}

function moduleHtml(module, index, enrollment) {
  const lessons = [...module.lessons].sort((a, b) => a.order - b.order);
  const isOpen = index === 0;
  return `
    <div class="card module ${isOpen ? "open" : ""}">
      <button type="button" class="module-toggle" aria-expanded="${isOpen}" aria-controls="panel-${index}">
        <span>Module ${index + 1}: ${escapeHtml(module.title)}</span>
        <span class="module-meta">${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"}
          <span class="chevron" aria-hidden="true">&#9662;</span></span>
      </button>
      <div class="panel" id="panel-${index}">
        <ul>${lessons.map(l => lessonHtml(l, enrollment)).join("")}</ul>
      </div>
    </div>`;
}

function buttonHtml(user, enrollment) {
  if (user && user.role === "admin") return "";
  const label = enrollment ? "Continue" : "Enroll Now";
  return `<button type="button" id="action-btn" class="btn btn-primary action-btn">${label}</button>`;
}

function addRipple(event) {
  const button = event.currentTarget;
  const box = button.getBoundingClientRect();
  const ripple = document.createElement("span");
  ripple.className = "ripple";
  ripple.style.left = `${event.clientX ? event.clientX - box.left : box.width / 2}px`;
  ripple.style.top = `${event.clientY ? event.clientY - box.top : box.height / 2}px`;
  button.appendChild(ripple);
  setTimeout(() => ripple.remove(), 600);
}

function handleAction() {
  const user = getCurrentUser();

  if (!user) {
    const back = encodeURIComponent(`syllabus.html?id=${trackId}`);
    window.location.href = `${getPagePath("login.html")}?redirect=${back}`;
    return;
  }

  if (findEnrollment(user)) {
    window.location.href = getPagePath("courses.html");
    return;
  }

  try {
    const enrollments = getEnrollments();
    enrollments.push({ id: "e" + Date.now(), userId: user.id, trackId, doneLessonIds: [] });
    saveEnrollments(enrollments);
    render();
    message.innerHTML = `<div class="state-box state-success fade-in">You are enrolled. The lessons are now unlocked.</div>`;
    document.getElementById("action-btn").focus();
  } catch (error) {
    message.innerHTML = `<div class="state-box state-error">Your enrollment was not saved. Free some browser storage and try again.</div>`;
  }
}

function render() {
  const track = getTrackById(trackId);

  if (!track || !track.published) {
    showState("This track was not found.", "Browse tracks", "tracks.html");
    return;
  }

  const user = getCurrentUser();
  const enrollment = findEnrollment(user);
  const lessons = track.modules.flatMap(m => m.lessons);
  const labs = lessons.filter(l => l.type === "lab").length;
  const list = items => items.map(i => `<li>${escapeHtml(i)}</li>`).join("");
  const coverImage = track.image || TRACK_IMAGES[track.id] || "../assets/images/tracks/frontend.jpg";
  document.title = `${track.title} | CourseLab Portal`;

  content.innerHTML = `
    <div class="course page">
      <header class="band">
        <h1>${escapeHtml(track.title)}</h1>
        <div class="tags">
          <span class="tag">${escapeHtml(track.topic)}</span>
          <span class="tag">&#9650; ${escapeHtml(track.level)}</span>
          <span class="tag">${escapeHtml(track.duration)}</span>
        </div>
        <p>${escapeHtml(track.description)}</p>
      </header>

      <aside class="side">
        <div class="card side-card">
          <img src="${escapeHtml(coverImage)}" alt="${escapeHtml(track.title)}" width="400" height="220" style="width:100%;height:200px;object-fit:cover;">
          <div class="side-body">
            <p>${enrollment ? "You are enrolled in this track." : "Follow the lessons at your own pace."}</p>
            <p><strong>Level</strong> <span class="tag">${escapeHtml(track.level)}</span></p>
            <ul>
              <li>${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"} in total</li>
              <li>${labs} hands-on ${labs === 1 ? "lab" : "labs"}</li>
              <li>Duration: ${escapeHtml(track.duration)}</li>
            </ul>
            ${buttonHtml(user, enrollment)}
          </div>
        </div>
      </aside>

      <div class="details">
        <nav class="tabs" aria-label="Page sections">
          <a href="#learn">What you will learn</a>
          <a href="#outline">Outline</a>
          <a href="#prerequisites">Prerequisites</a>
        </nav>

        <section id="learn">
          <h2>What you will learn</h2>
          <ul class="learn-list">${list(lessons.filter(l => l.type !== "quiz").map(l => l.title))}</ul>
        </section>

        <section id="outline" class="stack">
          <h2>Outline</h2>
          ${track.modules.length
            ? track.modules.map((m, i) => moduleHtml(m, i, enrollment)).join("")
            : `<div class="state-box"><p>No modules yet.</p><a class="btn btn-secondary" href="tracks.html">Browse other tracks</a></div>`}
        </section>

        <section id="prerequisites" class="card">
          <h2>Prerequisites</h2>
          <ul>${list(track.prerequisites || [])}</ul>
        </section>
      </div>
    </div>`;

  const button = document.getElementById("action-btn");
  if (button) {
    button.addEventListener("click", event => {
      if (button.dataset.busy) return;
      button.dataset.busy = "true";
      addRipple(event);
      setTimeout(() => { delete button.dataset.busy; handleAction(); }, 300);
    });
  }

  content.querySelectorAll(".module-toggle").forEach(toggle => {
    toggle.addEventListener("click", () => {
      const isOpen = toggle.parentElement.classList.toggle("open");
      toggle.setAttribute("aria-expanded", isOpen);
    });
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  document.querySelector('.nav-links a[href$="tracks.html"]')?.classList.add("active");

  try {
    await initData();
    render();
  } catch (error) {
    showState("The course could not be loaded. Check your connection and try again.",
      "Retry", window.location.href, true);
  }
});