const DATA_KEYS = {
  users: "portal_users",
  tracks: "portal_tracks",
  enrollments: "portal_enrollments",
  submissions: "portal_submissions"
};

function getDataPath(file) {
  const inPages = window.location.pathname.includes("/pages/");
  return `${inPages ? "../data/" : "./data/"}${file}`;
}

async function initData() {
  for (const [key, storageKey] of Object.entries(DATA_KEYS)) {
    if (!localStorage.getItem(storageKey)) {
      const res = await fetch(getDataPath(`${key}.json`));
      if (!res.ok) throw new Error(`Failed to load ${key}.json`);
      const json = await res.json();
      localStorage.setItem(storageKey, JSON.stringify(json));
    }
  }
}

function getUsers() {
  return JSON.parse(localStorage.getItem(DATA_KEYS.users) || "[]");
}

function saveUsers(users) {
  localStorage.setItem(DATA_KEYS.users, JSON.stringify(users));
}

function getTracks(includeDrafts = false) {
  const tracks = JSON.parse(localStorage.getItem(DATA_KEYS.tracks) || "[]");
  return includeDrafts ? tracks : tracks.filter(t => t.published);
}

function getTrackById(id) {
  const tracks = JSON.parse(localStorage.getItem(DATA_KEYS.tracks) || "[]");
  return tracks.find(t => t.id === id) || null;
}

function saveTracks(tracks) {
  localStorage.setItem(DATA_KEYS.tracks, JSON.stringify(tracks));
}

function getEnrollments() {
  return JSON.parse(localStorage.getItem(DATA_KEYS.enrollments) || "[]");
}

function saveEnrollments(enrollments) {
  localStorage.setItem(DATA_KEYS.enrollments, JSON.stringify(enrollments));
}

function getSubmissions() {
  return JSON.parse(localStorage.getItem(DATA_KEYS.submissions) || "[]");
}

function saveSubmissions(submissions) {
  localStorage.setItem(DATA_KEYS.submissions, JSON.stringify(submissions));
}