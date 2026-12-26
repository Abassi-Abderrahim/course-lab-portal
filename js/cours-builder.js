let selectedId = null;
let draft = null; // يحفظ ما كتبتيه في الاستمارة قبل الحفظ

// يحمي النصوص اللي يكتبها المستخدم قبل ما تدخل في HTML
function esc(text) {
  return String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
}

function btn(action, label, ids = "") {
  return `<button type="button" class="btn btn-secondary" data-action="${action}" ${ids}>${label}</button>`;
}

function options(list, current) {
  return list.map(v => `<option ${v === current ? "selected" : ""}>${v}</option>`).join("");
}

function render() {
  const tracks = getTracks(true);
  const track = tracks.find(t => t.id === selectedId);

  const list = tracks.map(t => `
    <article class="card">
      <h3>${esc(t.title)}</h3>
      <span class="tag">${t.published ? "Published" : "Draft"}</span>
      <div class="row">
        ${btn("edit", "Edit", `data-id="${t.id}"`)}
        ${btn("publish", t.published ? "Unpublish" : "Publish", `data-id="${t.id}"`)}
        ${btn("delete", "Delete", `data-id="${t.id}"`)}
      </div>
    </article>`).join("");

  const saved = track || { title: "", level: "Beginner", topic: "", duration: "", description: "", prerequisites: [] };
  const t = { ...saved, prerequisites: (saved.prerequisites || []).join(", "), ...draft };

  const form = `
    <h2>${track ? "Edit track" : "New track"}</h2>
    <form id="track-form" class="card form">
      <input name="title" placeholder="Title" value="${esc(t.title)}" required>
      <select name="level">${options(["Beginner", "Intermediate", "Advanced"], t.level)}</select>
      <input name="topic" placeholder="Topic" value="${esc(t.topic)}" required>
      <input name="duration" placeholder="Duration (4 weeks)" value="${esc(t.duration)}" required>
      <textarea name="description" placeholder="Description" required>${esc(t.description)}</textarea>
      <input name="prerequisites" placeholder="Prerequisites, separated by commas" value="${esc(t.prerequisites)}">
      <button class="btn btn-primary">Save track</button>
      ${track ? btn("new", "Cancel") : ""}
    </form>`;

  const modules = !track ? "" : `
    <section class="card">
      <h2>Modules and lessons</h2>
      ${track.modules.map(m => `
        <div class="module">
          <div class="row"><span><strong>${esc(m.title)}</strong></span>
            ${btn("rename-module", "Rename", `data-m="${m.id}"`)}
            ${btn("delete-module", "Delete", `data-m="${m.id}"`)}</div>
          ${m.lessons.map(l => `
            <div class="row"><span>${esc(l.title)} <span class="tag">${l.type}</span></span>
              ${btn("rename-lesson", "Rename", `data-m="${m.id}" data-l="${l.id}"`)}
              ${btn("delete-lesson", "Delete", `data-m="${m.id}" data-l="${l.id}"`)}</div>`).join("") || "<p>No lessons yet.</p>"}
          <form class="row lesson-form" data-m="${m.id}">
            <input name="title" placeholder="Lesson title" required>
            <select name="type">${options(["lesson", "lab", "quiz"], "lesson")}</select>
            <button class="btn btn-primary">Add lesson</button>
          </form>
        </div>`).join("")}
      <form id="module-form" class="form module">
        <input name="title" placeholder="Module title" required>
        <button class="btn btn-primary">Add module</button>
      </form>
    </section>`;

  document.getElementById("app").innerHTML = form + modules + `<h2>All tracks</h2><div class="grid">${list}</div>`;
}

// يطبق التغيير على المسار المختار ثم يحفظ
function updateTrack(id, change) {
  const tracks = getTracks(true);
  change(tracks.find(t => t.id === id));
  saveTracks(tracks);
  render();
}

function handleClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id, m, l } = button.dataset;

  if (action === "new") { selectedId = null; draft = null; render(); }
  if (action === "edit") { selectedId = id; draft = null; render(); window.scrollTo(0, 0); }
  if (action === "publish") updateTrack(id, t => t.published = !t.published);

  if (action === "delete" && confirm("Delete this track?")) {
    saveTracks(getTracks(true).filter(t => t.id !== id));
    if (selectedId === id) { selectedId = null; draft = null; }
    render();
  }

  const findModule = t => t.modules.find(x => x.id === m);

  if (action === "delete-module" && confirm("Delete this module and its lessons?")) {
    updateTrack(selectedId, t => t.modules = t.modules.filter(x => x.id !== m));
  }
  if (action === "delete-lesson" && confirm("Delete this lesson?")) {
    updateTrack(selectedId, t => {
      const mod = findModule(t);
      mod.lessons = mod.lessons.filter(x => x.id !== l);
      mod.lessons.forEach((x, i) => x.order = i + 1);
    });
  }
  if (action === "rename-module" || action === "rename-lesson") {
    const title = (prompt("New title") || "").trim();
    if (!title) return;
    updateTrack(selectedId, t => {
      const mod = findModule(t);
      const item = action === "rename-module" ? mod : mod.lessons.find(x => x.id === l);
      item.title = title;
    });
  }
}

function handleSubmit(event) {
  event.preventDefault(); // باش الصفحة ما تعاودش تتحمل
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  Object.keys(data).forEach(key => data[key] = data[key].trim());
  // الحقول المملوءة بالفراغات فقط مرفوضة (ما عدا prerequisites)
  if (Object.entries(data).some(([key, value]) => key !== "prerequisites" && !value)) {
    alert("Please fill in all required fields.");
    return;
  }

  if (form.id === "track-form") {
    data.prerequisites = data.prerequisites.split(",").map(s => s.trim()).filter(Boolean);
    draft = null;
    if (selectedId) {
      updateTrack(selectedId, t => Object.assign(t, data));
    } else {
      const track = { id: "t" + Date.now(), ...data, published: false, modules: [] };
      saveTracks([...getTracks(true), track]);
      selectedId = track.id;
      render();
    }
  } else if (form.id === "module-form") {
    updateTrack(selectedId, t => t.modules.push({ id: "m" + Date.now(), title: data.title, lessons: [] }));
  } else {
    const moduleId = form.dataset.m;
    updateTrack(selectedId, t => {
      const mod = t.modules.find(x => x.id === moduleId);
      mod.lessons.push({ id: "l" + Date.now(), moduleId, title: data.title, type: data.type, order: mod.lessons.length + 1 });
    });
  }
}

function handleInput(event) {
  const form = event.target.closest("#track-form");
  if (form) draft = Object.fromEntries(new FormData(form));
}

document.addEventListener("DOMContentLoaded", async () => {
  if (!requireAuth(["admin"])) return;
  const app = document.getElementById("app");
  try {
    await initData();
    app.addEventListener("click", handleClick);
    app.addEventListener("submit", handleSubmit);
    app.addEventListener("input", handleInput);
    render();
  } catch (error) {
    console.error(error);
    app.innerHTML = `<div class="state-box state-error">Could not load the data. Open the project with Live Server and reload.</div>`;
  }
});