let selectedLevel = "All";
let selectedTopic = "All";
let searchText = "";

const tracksGrid = document.getElementById("tracks-grid");
const searchInput = document.getElementById("search-input");
const resultsCount = document.getElementById("results-count");


const trackImages = {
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

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[character];
    });
}

function countLabs(track) {
    let total = 0;

    track.modules.forEach(module => {
        module.lessons.forEach(lesson => {
            if (lesson.type === "lab") {
                total++;
            }
        });
    });

    return total;
}

function createTrackCard(track) {
    const image = track.image || trackImages[track.id] ||
        "../assets/images/tracks/frontend.jpg";

    return `
        <article class="track-card">

            <img
                class="track-image"
                src="${image}"
                alt="${escapeHTML(track.title)}"
                loading="lazy"
            >

            <div class="track-card-content">

                <div class="track-card-top">
                    <span class="level-badge">
                        ${escapeHTML(track.level)}
                    </span>

                    <span class="topic-name">
                        ${escapeHTML(track.topic)}
                    </span>
                </div>

                <h2>${escapeHTML(track.title)}</h2>

                <p class="track-description">
                    ${escapeHTML(track.description)}
                </p>

                <div class="track-card-bottom">

                    <div>
                        <span class="track-stat">
                            ◷ ${escapeHTML(track.duration)}
                        </span>

                        <span class="track-stat">
                            · ${countLabs(track)} Labs
                        </span>
                    </div>

                    <button
                        class="preview-btn"
                        data-track-id="${escapeHTML(track.id)}"
                    >
                        Preview →
                    </button>

                </div>

            </div>
        </article>
    `;
}

function renderTracks() {
    const tracks = getTracks();

    const filteredTracks = tracks.filter(track => {

        const matchesLevel =
            selectedLevel === "All" ||
            track.level === selectedLevel;

        const matchesTopic =
            selectedTopic === "All" ||
            track.topic === selectedTopic;

        const searchableText = (
            track.title + " " +
            track.description + " " +
            track.topic + " " +
            track.level
        ).toLowerCase();

        const matchesSearch =
            searchableText.includes(searchText);

        return matchesLevel && matchesTopic && matchesSearch;
    });

    resultsCount.textContent =
        `${filteredTracks.length} tracks available`;

    if (filteredTracks.length === 0) {
        tracksGrid.innerHTML = `
            <div class="no-results">
                <h2>No tracks found</h2>
                <p>Try another search or change your filters.</p>
            </div>
        `;

        return;
    }

    tracksGrid.innerHTML = filteredTracks
        .map(createTrackCard)
        .join("");
}

function setupFilters() {

    document.querySelectorAll("[data-level]").forEach(button => {

        button.addEventListener("click", () => {

            selectedLevel = button.dataset.level;

            document.querySelectorAll("[data-level]")
                .forEach(btn => btn.classList.remove("active"));

            button.classList.add("active");

            renderTracks();
        });
    });

    document.querySelectorAll("[data-topic]").forEach(button => {

        button.addEventListener("click", () => {

            selectedTopic = button.dataset.topic;

            document.querySelectorAll("[data-topic]")
                .forEach(btn => btn.classList.remove("active"));

            button.classList.add("active");

            renderTracks();
        });
    });
}

function setupSearch() {

    searchInput.addEventListener("input", () => {

        searchText = searchInput.value.trim().toLowerCase();

        renderTracks();
    });
}

// Navigate to the Syllabus Preview page
function setupPreview() {

    tracksGrid.addEventListener("click", event => {

        const button = event.target.closest(".preview-btn");

        if (!button) return;

        const trackId = button.dataset.trackId;

        window.location.href =
            `syllabus.html?id=${encodeURIComponent(trackId)}`;
    });
}

async function initializeTracksPage() {

    try {
        await initData();

        renderTracks();
        setupFilters();
        setupSearch();
        setupPreview();

    } catch (error) {

        console.error(error);

        tracksGrid.innerHTML = `
            <div class="no-results">
                <h2>Unable to load tracks</h2>
                <p>Check your data files and try again.</p>
            </div>
        `;
    }
}

document.addEventListener(
    "DOMContentLoaded",
    initializeTracksPage
);