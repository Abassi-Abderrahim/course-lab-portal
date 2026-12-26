function esc(text) {
  return String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
}

// المعدل، ويرجع null إذا القائمة فارغة
function average(numbers) {
  return numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null;
}

function renderStats() {
  const tracks = getTracks(true);
  // نحسبو غير المسارات اللي مازالها موجودة
  const trackIds = tracks.map(t => t.id);
  const enrollments = getEnrollments().filter(e => trackIds.includes(e.trackId));
  const submissions = getSubmissions().filter(s => trackIds.includes(s.trackId));
  const students = getUsers().filter(u => u.role === "student");

  const rows = tracks.map(track => {
    const lessonIds = track.modules.flatMap(m => m.lessons.map(l => l.id));
    const enrolled = enrollments.filter(e => e.trackId === track.id);
    const progress = enrolled.map(e =>
      lessonIds.length ? lessonIds.filter(id => e.doneLessonIds.includes(id)).length / lessonIds.length * 100 : 0
    );
    const scores = submissions.filter(s => s.trackId === track.id && s.score != null).map(s => s.score);
    return { title: track.title, count: enrolled.length, completion: average(progress), score: average(scores) };
  });

  const overall = average(submissions.filter(s => s.score != null).map(s => s.score));
  const cards = [
    ["Students", students.length],
    ["Enrollments", enrollments.length],
    ["Waiting for review", submissions.filter(s => s.status === "submitted").length],
    ["Average score", overall === null ? "-" : overall.toFixed(1) + " / 20"]
  ];

  document.getElementById("app").innerHTML = `
    <div class="grid">
      ${cards.map(([label, value]) => `<div class="card"><p>${label}</p><p class="big">${value}</p></div>`).join("")}
    </div>
    <h2 style="margin-top:24px">By track</h2>
    <table class="responsive-table">
      <thead><tr><th>Track</th><th>Students</th><th>Completion</th><th>Average score</th></tr></thead>
      <tbody>
        ${rows.map(r => `
          <tr>
            <td data-label="Track">${esc(r.title)}</td>
            <td data-label="Students">${r.count}</td>
            <td data-label="Completion">${r.completion === null ? "-" : `<div>${Math.round(r.completion)}%<progress max="100" value="${r.completion}"></progress></div>`}</td>
            <td data-label="Average score">${r.score === null ? "-" : r.score.toFixed(1)}</td>
          </tr>`).join("")}
      </tbody>
    </table>`;
}

document.addEventListener("DOMContentLoaded", async () => {
  if (!requireAuth(["admin"])) return;
  try {
    await initData();
    renderStats();
  } catch (error) {
    console.error(error);
    document.getElementById("app").innerHTML = `<div class="state-box state-error">Could not load the data. Open the project with Live Server and reload.</div>`;
  }
});