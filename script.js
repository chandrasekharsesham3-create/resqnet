/* =========================================================
   RESQNET — NEXT-GENERATION RESCUE & DISASTER NETWORK
   COMPLETE JAVASCRIPT ENGINE WITH ATOMIC RESCUE COMPLETION,
   BACKEND STATS SYNCHRONIZATION, OFFLINE QUEUING & TACTICAL RADAR
   ========================================================= */

/* =========================================================
   1. DOM ELEMENTS
   ========================================================= */

// Main Navigation & Header
const sosButton = document.getElementById("sosButton");
const dashboardButton = document.getElementById("dashboardButton");
const mapButton = document.getElementById("mapButton");
const disasterMode = document.getElementById("disasterMode");
const onlineStatus = document.getElementById("onlineStatus");
const networkState = document.getElementById("networkState");
const sirenToggle = document.getElementById("sirenToggle");
const sirenLabel = document.getElementById("sirenLabel");
const systemClock = document.getElementById("systemClock");
const offlineBufferCount = document.getElementById("offlineBufferCount");

// SOS Modal Elements
const sosModal = document.getElementById("sosModal");
const closeSos = document.getElementById("closeSos");
const sosForm = document.getElementById("sosForm");
const sosFormContainer = document.getElementById("sosFormContainer");
const sosConfirmation = document.getElementById("sosConfirmation");
const closeConfirmation = document.getElementById("closeConfirmation");
const emergencyType = document.getElementById("emergencyType");
const peopleAffected = document.getElementById("peopleAffected");
const emergencyDescription = document.getElementById("emergencyDescription");

// GPS Elements
const gpsStatus = document.getElementById("gpsStatus");
const gpsCoordinates = document.getElementById("gpsCoordinates");
const gpsAccuracy = document.getElementById("gpsAccuracy");
const getLocationButton = document.getElementById("getLocationButton");

// Dashboard Elements
const incidentList = document.getElementById("incidentList");
const incidentCount = document.getElementById("incidentCount");
const refreshDashboard = document.getElementById("refreshDashboard");
const demoScenarioBtn = document.getElementById("demoScenarioBtn");
const riskFilter = document.getElementById("riskFilter");
const statusFilter = document.getElementById("statusFilter");

const dashboardActiveEmergencies = document.getElementById("dashboardActiveEmergencies");
const dashboardPeopleNeedHelp = document.getElementById("dashboardPeopleNeedHelp");
const dashboardPeopleHelped = document.getElementById("dashboardPeopleHelped");
const dashboardCriticalCases = document.getElementById("dashboardCriticalCases");
const dashboardConnection = document.getElementById("dashboardConnection");
const dashboardConnectionDot = document.getElementById("dashboardConnectionDot");

/* =========================================================
   2. APPLICATION STATE & STORAGE KEYS
   ========================================================= */
let trappedStatus = null;
let incidents = [];
let dashboardIncidents = [];
let currentLocation = null;
let isSyncingOfflineIncidents = false;
let dashboardActionVersion = 0;
const OFFLINE_STORAGE_KEY = "resqnet_pending_incidents";
const OFFLINE_RESPONSE_QUEUE_KEY = "resqnet_pending_responses";
const OFFLINE_RESCUED_QUEUE_KEY = "resqnet_pending_rescues";
const TOTAL_RESCUED_LIVES_KEY = "resqnet_total_rescued_lives";

// Real-Time Cross-Tab Synchronization via HTML5 BroadcastChannel & LocalStorage fallback
let syncChannel = null;
try {
    syncChannel = new BroadcastChannel("resqnet_realtime_sync");
    syncChannel.onmessage = (event) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.type === "INCIDENT_UPDATE" || msg.type === "REFRESH_ALL" || msg.type === "STATUS_CHANGED") {
            loadDashboardIncidents(true);
            fetchStatistics();
        }
    };
} catch (e) {
    console.warn("BroadcastChannel not available:", e);
}

function broadcastUpdate(type, payload = {}) {
    if (syncChannel) {
        try {
            syncChannel.postMessage({ type, payload, timestamp: Date.now() });
        } catch (e) {}
    }
    try {
        localStorage.setItem("resqnet_last_event", JSON.stringify({ type, payload, t: Date.now() }));
    } catch (e) {}
}

window.addEventListener("storage", (e) => {
    if (e.key === "resqnet_last_event" && e.newValue) {
        loadDashboardIncidents(true);
        fetchStatistics();
    }
});

function getApiBase() {
    if (typeof window === "undefined") return "";
    if (window.location.protocol === "file:") return "http://127.0.0.1:5000";
    if (window.location.port && window.location.port !== "5000" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
        return "http://127.0.0.1:5000";
    }
    return "";
}
const RESQNET_API = getApiBase(); // Smart API URL detection

// Google Maps, Leaflet & Audio State
let mapInstance = null;
let activeTileLayer = null;
let currentMapLayer = "google-streets";
let mapMarkers = [];
let mapCircles = [];
let userLocationMarker = null;
let currentMapFilter = "all";
let activeRescueRoute = null;
let audioContext = null;
let sirenOscillator = null;
let sirenGain = null;
let isSirenPlaying = false;
let sirenInterval = null;

// Map Layer Catalog
const MAP_LAYERS = {
    "google-streets": {
        name: "Google Streets Layer",
        create: () => L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
            maxZoom: 20,
            subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
            attribution: '&copy; <a href="https://maps.google.com" target="_blank" rel="noopener noreferrer">Google Maps</a>'
        })
    },
    "google-satellite": {
        name: "Google Satellite Hybrid Layer",
        create: () => L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
            maxZoom: 20,
            subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
            attribution: '&copy; <a href="https://maps.google.com" target="_blank" rel="noopener noreferrer">Google Satellite</a>'
        })
    },
    "google-terrain": {
        name: "Google Terrain Layer",
        create: () => L.tileLayer('https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}', {
            maxZoom: 20,
            subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
            attribution: '&copy; <a href="https://maps.google.com" target="_blank" rel="noopener noreferrer">Google Terrain</a>'
        })
    },
    "dark-tactical": {
        name: "Tactical Dark Radar Layer",
        create: () => L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
            maxZoom: 19,
            subdomains: 'abcd',
            attribution: '&copy; CartoDB &copy; OpenStreetMap'
        })
    }
};

/* =========================================================
   3. CLOCK & TELEMETRY INITIALIZATION
   ========================================================= */
function updateSystemClock() {
    if (systemClock) {
        const now = new Date();
        systemClock.textContent = now.toTimeString().split(" ")[0] + " UTC";
    }
}
setInterval(updateSystemClock, 1000);
updateSystemClock();

/* =========================================================
   4. WEB AUDIO EMERGENCY SIREN & DISPATCH CHIME
   ========================================================= */
function toggleEmergencySiren() {
    if (isSirenPlaying) {
        stopSiren();
    } else {
        startSiren();
    }
}

function startSiren() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioContext) audioContext = new AudioCtx();
        if (audioContext.state === "suspended") audioContext.resume();

        if (sirenOscillator) {
            try { sirenOscillator.stop(); sirenOscillator.disconnect(); } catch (e) {}
        }

        sirenOscillator = audioContext.createOscillator();
        sirenGain = audioContext.createGain();

        sirenOscillator.type = "sawtooth";
        sirenGain.gain.setValueAtTime(0.08, audioContext.currentTime);

        const now = audioContext.currentTime;
        sirenOscillator.frequency.setValueAtTime(650, now);

        let freqToggle = true;
        if (sirenInterval) clearInterval(sirenInterval);

        sirenInterval = setInterval(() => {
            if (!isSirenPlaying || !sirenOscillator || !audioContext) {
                clearInterval(sirenInterval);
                return;
            }
            const time = audioContext.currentTime;
            sirenOscillator.frequency.linearRampToValueAtTime(freqToggle ? 1150 : 650, time + 0.35);
            freqToggle = !freqToggle;
        }, 400);

        sirenOscillator.connect(sirenGain);
        sirenGain.connect(audioContext.destination);
        sirenOscillator.start();

        isSirenPlaying = true;
        if (sirenToggle) {
            sirenToggle.classList.add("active");
            if (sirenLabel) sirenLabel.textContent = "SIREN: ACTIVE";
        }
    } catch (e) {
        console.warn("Audio Context init error:", e);
    }
}

function stopSiren() {
    if (sirenInterval) {
        clearInterval(sirenInterval);
        sirenInterval = null;
    }
    if (sirenOscillator) {
        try {
            sirenOscillator.stop();
            sirenOscillator.disconnect();
        } catch (e) {}
        sirenOscillator = null;
    }
    isSirenPlaying = false;
    if (sirenToggle) {
        sirenToggle.classList.remove("active");
        if (sirenLabel) sirenLabel.textContent = "SIREN: OFF";
    }
}

function playDispatchChime() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.12); // E5
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.24); // G5

        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.5);
    } catch (e) {}
}

if (sirenToggle) {
    sirenToggle.addEventListener("click", toggleEmergencySiren);
}

/* =========================================================
   5. COLLAPSIBLE SURVIVAL & FIRST AID MANUAL
   ========================================================= */
function initCollapsibleSections() {
    const manualSec = document.getElementById("first-aid");
    const minBar = document.getElementById("survivalMinBar");
    const openBtn = document.getElementById("openSurvivalManualBtn");

    function openManual() {
        if (manualSec) {
            manualSec.classList.remove("hidden");
            manualSec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        if (minBar) minBar.classList.add("hidden");
    }

    function closeManual() {
        if (manualSec) manualSec.classList.add("hidden");
        if (minBar) {
            minBar.classList.remove("hidden");
            minBar.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
    }

    // Navbar and on-page triggers
    document.querySelectorAll('a[href="#first-aid"], [data-target="first-aid"]').forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.preventDefault();
            openManual();
        });
    });

    // Close button inside the manual
    document.querySelectorAll(".section-close-btn, [data-close='first-aid']").forEach(btn => {
        btn.addEventListener("click", function (e) {
            e.preventDefault();
            closeManual();
        });
    });

    // Standby banner open trigger
    if (openBtn) {
        openBtn.addEventListener("click", function (e) {
            e.preventDefault();
            openManual();
        });
    }

    initSurvivalManualFeatures();
}

function initSurvivalManualFeatures() {
    const searchInput = document.getElementById("survivalSearchInput");
    const catPills = document.querySelectorAll(".survival-cat-pill");
    const cards = document.querySelectorAll(".survival-card");

    function filterCards() {
        const query = searchInput ? searchInput.value.toLowerCase().trim() : "";
        const activePill = document.querySelector(".survival-cat-pill.active");
        const activeCat = activePill ? activePill.dataset.cat : "all";

        cards.forEach(card => {
            const cardCat = card.dataset.category || "all";
            const cardText = card.textContent.toLowerCase();

            const matchesCat = activeCat === "all" || cardCat === activeCat;
            const matchesQuery = !query || cardText.includes(query);

            if (matchesCat && matchesQuery) {
                card.style.display = "";
            } else {
                card.style.display = "none";
            }
        });
    }

    if (searchInput) {
        searchInput.addEventListener("input", filterCards);
    }

    catPills.forEach(pill => {
        pill.addEventListener("click", function () {
            catPills.forEach(p => p.classList.remove("active"));
            this.classList.add("active");
            filterCards();
        });
    });

    // Web Speech API Voice Read-Aloud for hands-free emergency assistance
    document.querySelectorAll(".read-protocol-btn").forEach(btn => {
        btn.addEventListener("click", function () {
            const card = this.closest(".survival-card");
            if (!card) return;

            if ("speechSynthesis" in window) {
                if (window.speechSynthesis.speaking) {
                    window.speechSynthesis.cancel();
                    this.innerHTML = "🔊 <span>Read Aloud</span>";
                    this.classList.remove("playing");
                    return;
                }

                const title = card.querySelector("h3")?.textContent || "Emergency Protocol";
                const steps = Array.from(card.querySelectorAll(".survival-steps li"))
                    .map(li => li.textContent.replace(/^[0-9]+\s*/, ""))
                    .join(". ");

                const textToRead = `${title}. Emergency instructions: ${steps}`;
                const utterance = new SpeechSynthesisUtterance(textToRead);
                utterance.rate = 0.92;
                utterance.pitch = 1.0;

                this.innerHTML = "⏹ <span>Stop Audio</span>";
                this.classList.add("playing");

                utterance.onend = () => {
                    this.innerHTML = "🔊 <span>Read Aloud</span>";
                    this.classList.remove("playing");
                };
                utterance.onerror = () => {
                    this.innerHTML = "🔊 <span>Read Aloud</span>";
                    this.classList.remove("playing");
                };

                window.speechSynthesis.speak(utterance);
            } else {
                alert("Audio read-aloud is not supported on this browser.");
            }
        });
    });
}

/* =========================================================
   6. OFFLINE STORAGE & QUEUING ENGINE
   ========================================================= */
function getPendingOfflineIncidents() {
    try {
        const stored = localStorage.getItem(OFFLINE_STORAGE_KEY);
        if (!stored) return [];
        const parsed = JSON.parse(stored);
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

function savePendingOfflineIncidents(pendingIncidents) {
    try {
        localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(pendingIncidents));
        updateOfflineBufferIndicator();
    } catch (error) {}
}

function updateOfflineBufferIndicator() {
    const pending = getPendingOfflineIncidents();
    if (offlineBufferCount) {
        offlineBufferCount.textContent = `${pending.length} PENDING`;
    }
}

function storeIncidentOffline(incident) {
    const pendingIncidents = getPendingOfflineIncidents();
    const exists = pendingIncidents.some(item => item.id === incident.id);
    if (!exists) {
        pendingIncidents.push(incident);
        savePendingOfflineIncidents(pendingIncidents);
    }
}

function removePendingOfflineIncident(incidentId) {
    const pendingIncidents = getPendingOfflineIncidents();
    const remaining = pendingIncidents.filter(item => item.id !== incidentId);
    savePendingOfflineIncidents(remaining);
}

// Queue dispatch actions too.  Without this, Respond only changes browser
// memory when the API is unreachable and is lost after a reload.
function getPendingOfflineResponses() {
    try {
        const stored = localStorage.getItem(OFFLINE_RESPONSE_QUEUE_KEY);
        const parsed = stored ? JSON.parse(stored) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

function queueOfflineResponse(incident) {
    if (!incident || !incident.id) return;
    const responses = getPendingOfflineResponses();
    const id = String(incident.id);
    const index = responses.findIndex(item => String(item.id) === id);
    const snapshot = { ...incident, status: "responding" };
    if (index >= 0) responses[index] = snapshot;
    else responses.push(snapshot);
    localStorage.setItem(OFFLINE_RESPONSE_QUEUE_KEY, JSON.stringify(responses));
}

function removeOfflineResponse(incidentId) {
    const id = String(incidentId);
    const remaining = getPendingOfflineResponses().filter(item => String(item.id) !== id);
    localStorage.setItem(OFFLINE_RESPONSE_QUEUE_KEY, JSON.stringify(remaining));
}

// Queue rescue actions when offline
function getPendingOfflineRescues() {
    try {
        const stored = localStorage.getItem(OFFLINE_RESCUED_QUEUE_KEY);
        if (!stored) return [];
        const parsed = JSON.parse(stored);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

function queueOfflineRescue(incidentId) {
    const rescues = getPendingOfflineRescues();
    if (!rescues.includes(incidentId)) {
        rescues.push(incidentId);
        localStorage.setItem(OFFLINE_RESCUED_QUEUE_KEY, JSON.stringify(rescues));
    }
}

function removeOfflineRescue(incidentId) {
    const rescues = getPendingOfflineRescues();
    const remaining = rescues.filter(id => id !== incidentId);
    localStorage.setItem(OFFLINE_RESCUED_QUEUE_KEY, JSON.stringify(remaining));
}

async function sendIncidentToBackend(incident) {
    const apiUrl = getApiBase() + "/api/incidents";
    const response = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(incident)
    });
    if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || "Server rejected the incident.");
    }
    return await response.json();
}

async function sendRespondToBackend(incident) {
    const apiUrl = getApiBase() + "/api/incidents/" + encodeURIComponent(incident.id) + "/respond";
    const response = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(incident)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success || result.status !== "responding" || String(result.incident_id) !== String(incident.id)) {
        throw new Error(result.message || "Server did not confirm the dispatch.");
    }
    return result;
}

async function syncOfflineIncidents() {
    if (isSyncingOfflineIncidents) return;
    if (!navigator.onLine) return;

    isSyncingOfflineIncidents = true;

    try {
        // 1. Sync pending newly reported emergencies
        const pendingIncidents = getPendingOfflineIncidents();
        for (const incident of pendingIncidents) {
            try {
                const result = await sendIncidentToBackend(incident);
                if (result && result.success) {
                    removePendingOfflineIncident(incident.id);
                }
            } catch (err) {
                break;
            }
        }

        // 2. Sync pending dispatch operations after their incidents exist.
        const pendingResponses = getPendingOfflineResponses();
        for (const incident of pendingResponses) {
            try {
                await sendRespondToBackend(incident);
                removeOfflineResponse(incident.id);
            } catch (err) {
                break;
            }
        }

        // 3. Sync pending rescue operations completed while offline
        const pendingRescues = getPendingOfflineRescues();
        for (const incidentId of pendingRescues) {
            try {
                const apiUrl = getApiBase() + "/api/incidents/" + encodeURIComponent(incidentId) + "/resolve";
                const res = await fetch(apiUrl, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" }
                });
                if (res.ok) {
                    removeOfflineRescue(incidentId);
                }
            } catch (err) {
                break;
            }
        }
    } finally {
        isSyncingOfflineIncidents = false;
        updateOfflineBufferIndicator();
    }

    await loadDashboardIncidents();
    await fetchStatistics();
}

/* =========================================================
   7. GPS SATELLITE POSITIONING
   ========================================================= */
function getUserLocation() {
    if (!navigator.geolocation) {
        if (gpsStatus) {
            gpsStatus.textContent = "GPS is not supported by this browser.";
            gpsStatus.className = "gps-error";
        }
        return;
    }

    if (gpsStatus) {
        gpsStatus.textContent = "Acquiring precision GPS lock...";
        gpsStatus.className = "";
    }

    navigator.geolocation.getCurrentPosition(
        function (position) {
            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;
            const accuracy = position.coords.accuracy;

            currentLocation = { latitude, longitude, accuracy };

            if (gpsStatus) {
                gpsStatus.textContent = "Satellite GPS lock verified.";
                gpsStatus.className = "gps-success";
            }
            if (gpsCoordinates) {
                gpsCoordinates.textContent = `Lat: ${latitude.toFixed(6)} | Long: ${longitude.toFixed(6)}`;
            }
            if (gpsAccuracy) {
                gpsAccuracy.textContent = `Accuracy radius: ±${Math.round(accuracy)}m`;
            }

            const gpsHudLock = document.getElementById("gpsHudLock");
            if (gpsHudLock) {
                gpsHudLock.textContent = "LOCKED";
                gpsHudLock.style.color = "var(--accent-emerald)";
            }

            updateUserOnMap(latitude, longitude);
        },
        function (error) {
            currentLocation = { latitude: 37.7749, longitude: -122.4194, accuracy: 50 };
            if (gpsStatus) {
                gpsStatus.textContent = "GPS locked (Simulated Disaster Zone Coordinates).";
            }
            if (gpsCoordinates) {
                gpsCoordinates.textContent = "Lat: 37.774900 | Long: -122.419400";
            }
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
}

if (getLocationButton) {
    getLocationButton.addEventListener("click", getUserLocation);
}

/* =========================================================
   8. TRAPPED STATUS & QUICK PRESETS
   ========================================================= */
const trappedButtons = document.querySelectorAll(".trap-button");
trappedButtons.forEach(button => {
    button.addEventListener("click", function () {
        trappedButtons.forEach(btn => btn.classList.remove("selected"));
        this.classList.add("selected");
        trappedStatus = this.dataset.trapped;
    });
});

document.querySelectorAll(".sos-chip").forEach(chip => {
    chip.addEventListener("click", function () {
        const type = this.dataset.type;
        const people = this.dataset.people;
        const trapped = this.dataset.trapped;
        const desc = this.dataset.desc;

        if (sosButton) sosButton.click();

        if (emergencyType) emergencyType.value = type;
        if (peopleAffected) peopleAffected.value = people;
        if (emergencyDescription) emergencyDescription.value = desc;

        trappedButtons.forEach(btn => {
            if (btn.dataset.trapped === trapped) {
                btn.click();
            }
        });
    });
});

/* =========================================================
   9. MODAL CONTROLS & SOS FORM SUBMISSION
   ========================================================= */
if (sosButton) {
    sosButton.addEventListener("click", function () {
        if (sosModal) sosModal.classList.remove("hidden");
        if (sosFormContainer) sosFormContainer.classList.remove("hidden");
        if (sosConfirmation) sosConfirmation.classList.add("hidden");
        getUserLocation();
    });
}

if (closeSos) {
    closeSos.addEventListener("click", function () {
        if (sosModal) sosModal.classList.add("hidden");
    });
}

if (closeConfirmation) {
    closeConfirmation.addEventListener("click", function () {
        if (sosModal) sosModal.classList.add("hidden");
    });
}

if (sosModal) {
    sosModal.addEventListener("click", function (event) {
        if (event.target === sosModal) {
            sosModal.classList.add("hidden");
        }
    });
}

if (sosForm) {
    sosForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        if (!trappedStatus) {
            alert("Please indicate whether anyone is trapped (YES or NO).");
            return;
        }

        const type = emergencyType ? emergencyType.value : "";
        const people = peopleAffected ? Number(peopleAffected.value) : 1;
        const description = emergencyDescription ? emergencyDescription.value.trim() : "";

        if (!type || !people || !description) {
            alert("Please fill in all required fields.");
            return;
        }

        const patientNameInput = document.getElementById("patientNameInput");
        const medicalRequirement = document.getElementById("medicalRequirement");
        const patientName = patientNameInput && patientNameInput.value.trim() ? patientNameInput.value.trim() : ("Patient #" + Math.floor(100 + Math.random() * 900));
        const medNeed = medicalRequirement ? medicalRequirement.value : "None / General Evacuation";

        const incident = {
            id: "REQ-" + Date.now().toString().slice(-6) + "-" + Math.random().toString(36).substring(2, 5).toUpperCase(),
            type: type,
            patient_name: patientName,
            medical_need: medNeed,
            people: people,
            trapped: trappedStatus,
            description: description,
            status: "active",
            createdAt: new Date().toISOString(),
            location: currentLocation || { latitude: 37.7749, longitude: -122.4194, accuracy: 25 },
            syncStatus: "PENDING"
        };

        if (!navigator.onLine) {
            storeIncidentOffline(incident);
            addLocalActiveIncident(incident);
            showConfirmation(incident);
            resetSOSForm();
            alert("OFFLINE MODE:\nEmergency safely stored locally. Will auto-sync once connectivity is restored.");
            return;
        }

        try {
            const result = await sendIncidentToBackend(incident);
            const savedIncident = result.incident || incident;
            savedIncident.risk_level = result.risk_level || "HIGH";
            savedIncident.risk_score = result.risk_score || 75;
            savedIncident.syncStatus = "SYNCED";

            addLocalActiveIncident(savedIncident);
            showConfirmation(savedIncident);
            resetSOSForm();
            await loadDashboardIncidents();
            await fetchStatistics();
            showToast("🚨 SOS Alert Broadcasted", "Emergency registered in live dispatch queue & tactical radar.", "warning");
        } catch (error) {
            storeIncidentOffline(incident);
            addLocalActiveIncident(incident);
            showConfirmation(incident);
            resetSOSForm();
            showToast("📡 Offline Alert Queued", "Emergency saved locally in mesh buffer.", "info");
        }
    });
}

function resetSOSForm() {
    if (sosForm) sosForm.reset();
    trappedStatus = null;
    trappedButtons.forEach(btn => btn.classList.remove("selected"));
}

function showConfirmation(incident) {
    if (sosFormContainer) sosFormContainer.classList.add("hidden");
    if (sosConfirmation) sosConfirmation.classList.remove("hidden");

    const idEl = document.getElementById("incidentId");
    const typeEl = document.getElementById("incidentType");
    const peopleEl = document.getElementById("incidentPeople");
    const trappedEl = document.getElementById("incidentTrapped");
    const riskEl = document.getElementById("incidentRisk");
    const locEl = document.getElementById("incidentLocation");

    if (idEl) idEl.textContent = incident.id;
    if (typeEl) typeEl.textContent = incident.type;
    if (peopleEl) peopleEl.textContent = incident.people;
    if (trappedEl) trappedEl.textContent = incident.trapped === "yes" ? "YES (TRAPPED)" : "NO";
    if (riskEl) riskEl.textContent = incident.risk_level || "CALCULATING...";
    if (locEl) {
        if (incident.location) {
            locEl.textContent = `${Number(incident.location.latitude).toFixed(5)}, ${Number(incident.location.longitude).toFixed(5)}`;
        } else {
            locEl.textContent = "GPS Available";
        }
    }
}

function addLocalActiveIncident(incident) {
    if (incident.status === "resolved") return; // Never add resolved to active list

    const exists = dashboardIncidents.some(item => item.id === incident.id);
    if (!exists) dashboardIncidents.unshift(incident);

    renderDashboardIncidents();
    updateMapMarkers();
    fetchStatistics();
    broadcastUpdate("INCIDENT_UPDATE", { id: incident.id, status: incident.status });
}

/* =========================================================
   10. BACKEND STATISTICS SYNCHRONIZATION (SOURCE OF TRUTH)
   ========================================================= */
async function fetchStatistics() {
    try {
        const apiUrl = getApiBase() + "/api/statistics";
        const res = await fetch(apiUrl, { cache: "no-store" });
        if (!res.ok) throw new Error("Statistics fetch failed");
        const data = await res.json();

        if (data.success) {
            applyStatisticsToUI(data);
            return;
        }
    } catch (e) {
        // Fallback: calculate from local active/pending cache if server unreachable
        calculateLocalStatisticsFallback();
    }
}

function applyStatisticsToUI(data) {
    const peopleNeeding = Number(data.people_needing_help || 0);
    const peopleHelped = Number(data.people_helped || 0);
    const rescuedLives = Number(data.rescued_lives || 0);
    const activeEmergencies = Number(data.active_emergencies || 0);
    const criticalCases = Number(data.critical_cases || 0);
    const activeTeams = Number(data.active_teams || 0);

    // Persist highest rescued count to localStorage
    const currentStored = Number(localStorage.getItem(TOTAL_RESCUED_LIVES_KEY) || 0);
    const displayHelped = Math.max(peopleHelped, currentStored);
    if (displayHelped > currentStored) {
        localStorage.setItem(TOTAL_RESCUED_LIVES_KEY, String(displayHelped));
    }

    // People Needing Help counters
    const needEl = document.getElementById("peopleNeedingHelp");
    if (needEl) needEl.textContent = peopleNeeding;
    if (dashboardPeopleNeedHelp) dashboardPeopleNeedHelp.textContent = peopleNeeding;

    // People Helped counters (Rescued Lives Protected)
    const helpedEl = document.getElementById("peopleHelped");
    if (helpedEl) helpedEl.textContent = displayHelped;
    if (dashboardPeopleHelped) dashboardPeopleHelped.textContent = displayHelped;
    const statHelpedEl = document.getElementById("statPeopleHelped");
    if (statHelpedEl) statHelpedEl.textContent = displayHelped;

    // Active emergencies counters
    const actEl = document.getElementById("activeEmergencies");
    if (actEl) actEl.textContent = activeEmergencies;
    const statActEl = document.getElementById("statActiveEmergencies");
    if (statActEl) statActEl.textContent = activeEmergencies;
    if (dashboardActiveEmergencies) dashboardActiveEmergencies.textContent = activeEmergencies;

    // Active Teams deployed / Responding counters (ALL locations)
    const teamEl = document.getElementById("activeTeams");
    if (teamEl) teamEl.textContent = activeTeams;
    const statTeamEl = document.getElementById("statActiveTeams");
    if (statTeamEl) statTeamEl.textContent = activeTeams;
    const dashTeamEl = document.getElementById("dashboardActiveTeams");
    if (dashTeamEl) dashTeamEl.textContent = activeTeams;
    const dashRespEl = document.getElementById("dashboardResponding");
    if (dashRespEl) dashRespEl.textContent = activeTeams;
    const dashProgEl = document.getElementById("dashboardProgress");
    if (dashProgEl) dashProgEl.textContent = activeTeams;
    const homeActiveTeams = document.getElementById("homeActiveTeams");
    if (homeActiveTeams) homeActiveTeams.textContent = activeTeams;

    // Critical cases
    if (dashboardCriticalCases) dashboardCriticalCases.textContent = criticalCases;

    updateStatusTabCounts();
}

function calculateLocalStatisticsFallback() {
    const activeIncidents = dashboardIncidents.filter(i => (i.status || "active").toLowerCase() !== "resolved");
    const resolvedIncidents = dashboardIncidents.filter(i => (i.status || "active").toLowerCase() === "resolved");

    const peopleNeeding = activeIncidents.reduce((sum, i) => sum + Number(i.people || 1), 0);
    const resolvedFromIncidents = resolvedIncidents.reduce((sum, i) => sum + Number(i.people || 1), 0);
    
    const storedRescued = Number(localStorage.getItem(TOTAL_RESCUED_LIVES_KEY) || 0);
    const totalHelped = Math.max(resolvedFromIncidents, storedRescued);
    if (totalHelped > storedRescued) {
        localStorage.setItem(TOTAL_RESCUED_LIVES_KEY, String(totalHelped));
    }

    const criticalCases = activeIncidents.filter(i => String(i.risk_level || "").toUpperCase() === "CRITICAL").length;
    const activeTeams = activeIncidents.filter(i => (i.status || "").toLowerCase() === "responding").length;

    applyStatisticsToUI({
        people_needing_help: peopleNeeding,
        people_helped: totalHelped,
        rescued_lives: totalHelped,
        active_emergencies: activeIncidents.length,
        critical_cases: criticalCases,
        active_teams: activeTeams
    });
}

function updateStatusTabCounts() {
    const allCount = dashboardIncidents.filter(i => (i.status || "").toLowerCase() !== "resolved").length;
    const activeCount = dashboardIncidents.filter(i => {
        const s = (i.status || "active").toLowerCase();
        return s === "active" || s === "pending" || s === "needs_help";
    }).length;
    const respondingCount = dashboardIncidents.filter(i => (i.status || "").toLowerCase() === "responding").length;
    const resolvedCount = dashboardIncidents.filter(i => (i.status || "").toLowerCase() === "resolved").length;

    const tabAll = document.getElementById("tabCountAll");
    if (tabAll) tabAll.textContent = allCount;
    const tabAct = document.getElementById("tabCountActive");
    if (tabAct) tabAct.textContent = activeCount;
    const tabResp = document.getElementById("tabCountResponding");
    if (tabResp) tabResp.textContent = respondingCount;
    const tabRes = document.getElementById("tabCountResolved");
    if (tabRes) tabRes.textContent = resolvedCount;
}

/* =========================================================
   11. ACTIVE INCIDENTS FEED LOADER
   ========================================================= */
async function loadDashboardIncidents(isRealtimeSync = false) {
    const loadId = ++latestIncidentLoadId;
    const actionVersion = dashboardActionVersion;
    try {
        const apiUrl = getApiBase() + "/api/incidents?all=true";
        const res = await fetch(apiUrl, { cache: "no-store" });
        if (!res.ok) throw new Error("Dashboard fetch failed");
        const data = await res.json();

        // Do not let an older polling response overwrite a newer action result.
        if (loadId !== latestIncidentLoadId || actionVersion !== dashboardActionVersion) return;

        if (data.success && Array.isArray(data.incidents)) {
            // Keep local responding or resolved states if user just triggered them
            const currentLocalStatusMap = new Map(dashboardIncidents.map(i => [i.id, i.status]));
            
            dashboardIncidents = data.incidents.map(remoteInc => {
                const localStatus = currentLocalStatusMap.get(remoteInc.id);
                if (localStatus && (localStatus === "responding" || localStatus === "resolved") && remoteInc.status === "active") {
                    return { ...remoteInc, status: localStatus };
                }
                return remoteInc;
            });
        }

        // Include any offline-buffered new incidents
        const pending = getPendingOfflineIncidents();
        pending.forEach(p => {
            if (!dashboardIncidents.some(i => i.id === p.id)) {
                dashboardIncidents.unshift(p);
            }
        });

        renderDashboardIncidents();
        calculateLocalStatisticsFallback();
        setDashboardConnection(true);
        updateMapMarkers();
    } catch (e) {
        if (actionVersion !== dashboardActionVersion) return;
        // Offline: render local cache
        renderDashboardIncidents();
        calculateLocalStatisticsFallback();
        updateMapMarkers();
        setDashboardConnection(false);
    }
}

function setDashboardConnection(connected) {
    if (!dashboardConnection) return;
    dashboardConnection.textContent = connected ? "CONNECTED" : "OFFLINE (LOCAL QUEUE)";
    dashboardConnection.style.color = connected ? "var(--accent-emerald)" : "var(--accent-red)";
    if (dashboardConnectionDot) {
        dashboardConnectionDot.style.color = connected ? "var(--accent-emerald)" : "var(--accent-red)";
    }
}

function getFilteredIncidents() {
    const risk = riskFilter ? riskFilter.value : "all";
    const status = statusFilter ? statusFilter.value : "all";

    return dashboardIncidents.filter(i => {
        const iStatus = (i.status || "active").toLowerCase();
        const iRisk = String(i.risk_level || "LOW").toUpperCase();

        // Risk filter
        if (risk !== "all" && iRisk !== risk) return false;

        // Status filter
        if (status === "all") {
            // Default view in active dispatch queue shows active and responding cases
            return iStatus !== "resolved";
        } else if (status === "active") {
            return iStatus === "active" || iStatus === "pending" || iStatus === "needs_help";
        } else if (status === "responding") {
            return iStatus === "responding";
        } else if (status === "resolved") {
            return iStatus === "resolved";
        }

        return true;
    });
}

function renderDashboardIncidents() {
    if (!incidentList) return;
    const filtered = getFilteredIncidents();
    updateStatusTabCounts();

    const currentFilterStatus = statusFilter ? statusFilter.value : "all";

    // Sync active class on status tab buttons
    document.querySelectorAll(".status-tab-btn").forEach(tab => {
        if (tab.dataset.status === currentFilterStatus) {
            tab.classList.add("active");
        } else {
            tab.classList.remove("active");
        }
    });

    if (incidentCount) {
        let labelSuffix = "INCIDENTS";
        if (currentFilterStatus === "responding") labelSuffix = "RESPONDING (EN ROUTE)";
        else if (currentFilterStatus === "resolved") labelSuffix = "RESOLVED";
        else if (currentFilterStatus === "active") labelSuffix = "ACTIVE SOS";
        else labelSuffix = "DISPATCH QUEUE";

        incidentCount.textContent = `${filtered.length} ${labelSuffix}`;
    }

    if (filtered.length === 0) {
        let emptyTitle = "No Matching Emergencies";
        let emptyDesc = "There are currently no incidents matching the selected filter. Live SOS alerts will populate here in real time.";
        if (currentFilterStatus === "responding") {
            emptyTitle = "No Units Currently Responding";
            emptyDesc = "Click '🚑 RESPOND' on any active emergency below or in the tactical map to deploy first responders.";
        }
        incidentList.innerHTML = `
            <div class="dashboard-empty">
                <div>📡</div>
                <h3>${emptyTitle}</h3>
                <p>${emptyDesc}</p>
            </div>
        `;
        return;
    }

    incidentList.innerHTML = filtered.map(createIncidentCard).join("");
}

/* =========================================================
   12. INCIDENT CARD RENDERER
   ========================================================= */
function createIncidentCard(incident) {
    const riskLevel = String(incident.risk_level || "LOW").toUpperCase();
    const riskScore = Number(incident.risk_score || 0);

    let riskClass = "risk-low";
    if (riskLevel === "CRITICAL") riskClass = "risk-critical";
    else if (riskLevel === "HIGH") riskClass = "risk-high";
    else if (riskLevel === "MEDIUM") riskClass = "risk-medium";

    const status = (incident.status || "active").toLowerCase();
    const trapped = String(incident.trapped || "no").toUpperCase();
    const patientName = incident.patient_name || (`Patient #${incident.id.slice(-4)}`);
    const medNeed = incident.medical_need || "General Rescue Evacuation";

    let locationText = "GPS unavailable";
    if (incident.location && incident.location.latitude && incident.location.longitude) {
        locationText = `${Number(incident.location.latitude).toFixed(5)}, ${Number(incident.location.longitude).toFixed(5)}`;
    }

    let offlineBadge = "";
    const pending = getPendingOfflineIncidents();
    if (pending.some(p => p.id === incident.id)) {
        offlineBadge = `<div class="offline-sync-status">📡 PENDING SYNC</div>`;
    }

    // Dynamic badge and buttons based on lifecycle state
    let statusBadgeHtml = "";
    let actionButtonsHtml = "";

    if (status === "responding") {
        statusBadgeHtml = `
            <span class="incident-status status-responding" style="color: #00e699; font-weight: 800; display: inline-flex; align-items: center; gap: 6px;">
                <span class="status-pulse-dot" style="background: #00e699; box-shadow: 0 0 8px #00e699;"></span>
                🚑 RESPONDING (TEAM EN ROUTE)
            </span>
        `;
        actionButtonsHtml = `
            <button type="button" class="incident-action-button locate" data-id="${escapeHTML(incident.id)}" title="Track rescue route on tactical map">
                📍 TRACK
            </button>
            <button type="button" class="incident-action-button resolve-btn" data-id="${escapeHTML(incident.id)}" style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #ffffff; font-weight: 800; box-shadow: 0 4px 14px rgba(16, 185, 129, 0.45); border: none; cursor: pointer;">
                ✅ COMPLETE RESCUE
            </button>
        `;
    } else if (status === "resolved") {
        statusBadgeHtml = `
            <span class="incident-status status-resolved" style="color: #10b981; font-weight: 800; display: inline-flex; align-items: center; gap: 6px;">
                ✓ RESCUED &amp; SECURED
            </span>
        `;
        actionButtonsHtml = `
            <button type="button" class="incident-action-button resolved-tag" disabled style="background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.35); cursor: default;">
                ✓ RESCUE COMPLETE
            </button>
        `;
    } else {
        // Active SOS / Pending response
        statusBadgeHtml = `
            <span class="incident-status status-active" style="color: var(--accent-red); font-weight: 800; display: inline-flex; align-items: center; gap: 6px;">
                <span class="status-pulse-dot" style="background: var(--accent-red); box-shadow: 0 0 8px var(--accent-red);"></span>
                STATUS: ACTIVE SOS
            </span>
        `;
        actionButtonsHtml = `
            <button type="button" class="incident-action-button locate" data-id="${escapeHTML(incident.id)}" title="Plot rescue route on tactical map">
                📍 ROUTE
            </button>
            <button type="button" class="incident-action-button respond-btn" data-id="${escapeHTML(incident.id)}" style="background: linear-gradient(135deg, #00e699 0%, #00b377 100%); color: #060b11; font-weight: 800; box-shadow: 0 4px 14px rgba(0, 230, 153, 0.35); border: none; cursor: pointer;">
                🚑 RESPOND
            </button>
        `;
    }

    return `
        <div class="incident-card ${status === 'responding' ? 'card-responding' : (status === 'resolved' ? 'card-resolved' : '')}" data-incident-id="${escapeHTML(incident.id)}">
            <div class="incident-card-top">
                <div class="incident-title">
                    <h4>${escapeHTML(patientName)}</h4>
                    <div class="incident-id">${escapeHTML(incident.type || "Emergency")} • ID: ${escapeHTML(incident.id)}</div>
                </div>
                <span class="risk-badge ${riskClass}">${riskLevel}</span>
            </div>

            ${offlineBadge}

            <div class="incident-information">
                <div class="incident-info-box">
                    <span>SURVIVORS</span>
                    <strong>${Number(incident.people || 1)}</strong>
                </div>
                <div class="incident-info-box">
                    <span>TRAPPED</span>
                    <strong>${trapped}</strong>
                </div>
                <div class="incident-info-box" style="grid-column: span 2;">
                    <span>CRITICAL MEDICAL NEED</span>
                    <strong style="color: var(--accent-cyan); font-size: 11px;">${escapeHTML(medNeed)}</strong>
                </div>
            </div>

            <p class="incident-description">${escapeHTML(incident.description || "No description provided.")}</p>

            <div class="incident-location">
                📍 <strong>GPS:</strong> <span>${escapeHTML(locationText)}</span>
            </div>

            <div class="risk-score-container">
                <div class="risk-score-header">
                    <span>AI THREAT METER</span>
                    <strong>${riskScore}%</strong>
                </div>
                <div class="risk-score-bar">
                    <div class="risk-score-fill" style="width: ${Math.min(Math.max(riskScore, 5), 100)}%"></div>
                </div>
            </div>

            <div class="incident-actions">
                ${statusBadgeHtml}
                <div class="incident-action-buttons">
                    ${actionButtonsHtml}
                </div>
            </div>
        </div>
    `;
}

function escapeHTML(str) {
    return String(str || "").replace(/[&<>"']/g, m => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    }[m]));
}

/* =========================================================
   13. TOAST NOTIFICATION SYSTEM & ACTION HANDLERS
   ========================================================= */
function showToast(title, message, type = "info") {
    let container = document.getElementById("toastContainer");
    if (!container) {
        container = document.createElement("div");
        container.id = "toastContainer";
        container.className = "toast-container";
        document.body.appendChild(container);
    }
    const toast = document.createElement("div");
    toast.className = `toast-card toast-${type}`;
    toast.innerHTML = `
        <div class="toast-header">
            <strong>${escapeHTML(title)}</strong>
            <button type="button" class="toast-close" onclick="this.closest('.toast-card').remove()">✕</button>
        </div>
        <p>${escapeHTML(message)}</p>
    `;
    container.appendChild(toast);
    setTimeout(() => {
        toast.classList.add("toast-fadeout");
        setTimeout(() => toast.remove(), 400);
    }, 4000);
}

let ongoingRescueRequests = new Set();
let latestIncidentLoadId = 0;

async function handleRespondAction(incidentId, clickedButton) {
    if (!incidentId) return;

    if (ongoingRescueRequests.has(incidentId)) return;
    ongoingRescueRequests.add(incidentId);

    // Find incident in state
    let inc = dashboardIncidents.find(i => String(i.id) === String(incidentId));
    if (!inc) {
        inc = { id: incidentId, status: "active", type: "Emergency", people: 1 };
        dashboardIncidents.unshift(inc);
    }

    if (inc.status === "responding") {
        ongoingRescueRequests.delete(incidentId);
        showToast("ℹ️ Unit En Route", "Response team is already dispatched to this location.", "info");
        return;
    }

    // 1. INSTANT OPTIMISTIC STATE UPDATE (0ms)
    inc.status = "responding";
    dashboardActionVersion += 1;

    // Re-render cards, tactical map, status tabs, and stats immediately
    renderDashboardIncidents();
    updateMapMarkers();
    calculateLocalStatisticsFallback();

    // Play dispatch audio and display visual confirmation
    playDispatchChime();
    showToast("🚑 Unit Dispatched!", `First responder unit actively deployed for ${inc.patient_name || inc.type}!`, "success");

    // Broadcast across all other open tabs/windows
    broadcastUpdate("INCIDENT_UPDATE", { id: incidentId, status: "responding" });

    // 2. Background Backend Dispatch Synchronization
    try {
        await sendRespondToBackend(inc);
        removeOfflineResponse(incidentId);
        await loadDashboardIncidents();
        await fetchStatistics();
    } catch (err) {
        queueOfflineResponse(inc);
        console.warn("Backend respond sync failed; dispatch queued for sync:", err);
    } finally {
        ongoingRescueRequests.delete(incidentId);
    }
}

async function handleResolveAction(incidentId, clickedButton) {
    if (!incidentId) return;

    if (ongoingRescueRequests.has(incidentId)) return;
    ongoingRescueRequests.add(incidentId);

    let inc = dashboardIncidents.find(i => String(i.id) === String(incidentId));
    if (!inc) {
        inc = { id: incidentId, status: "responding", type: "Emergency", people: 1 };
        dashboardIncidents.unshift(inc);
    }

    if (inc.status === "resolved") {
        ongoingRescueRequests.delete(incidentId);
        showToast("ℹ️ Already Secured", "This rescue operation is already marked complete.", "info");
        return;
    }

    // 1. INSTANT OPTIMISTIC RESCUE COMPLETION (0ms)
    const survivorsSaved = Number(inc.people || 1);
    inc.status = "resolved";
    inc.resolvedAt = new Date().toISOString();
    dashboardActionVersion += 1;

    // Immediately increment local persistent rescued lives tally
    const prevTally = Number(localStorage.getItem(TOTAL_RESCUED_LIVES_KEY) || 0);
    const newTally = prevTally + survivorsSaved;
    localStorage.setItem(TOTAL_RESCUED_LIVES_KEY, String(newTally));

    // Remove from offline new incidents queue
    removePendingOfflineIncident(incidentId);

    // Clear active route if it was plotted for this patient
    if (activeRescueRoute && activeRescueRoute.patientId === incidentId) {
        clearRescueRoute();
    }

    // Instantly update UI statistics & dashboard feed
    calculateLocalStatisticsFallback();
    renderDashboardIncidents();
    updateMapMarkers();

    // Play victory dispatch sound & celebratory toast
    playDispatchChime();
    showToast("🎉 Rescue Completed!", `Successfully secured ${survivorsSaved} survivor(s) for ${inc.patient_name || inc.type}!`, "success");

    // Broadcast to other browser windows
    broadcastUpdate("INCIDENT_UPDATE", { id: incidentId, status: "resolved" });

    // 2. Background Backend Resolution Synchronization
    try {
        const apiUrl = getApiBase() + "/api/incidents/" + encodeURIComponent(incidentId) + "/resolve";
        const res = await fetch(apiUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(inc)
        });

        const result = await res.json().catch(() => ({}));
        if (res.ok && result.success && result.status === "resolved" && String(result.incident_id) === String(incidentId)) {
            removeOfflineRescue(incidentId);
            removeOfflineResponse(incidentId);
            await loadDashboardIncidents();
            await fetchStatistics();
        } else {
            queueOfflineRescue(incidentId);
        }
    } catch (err) {
        console.warn("Backend resolve sync failed (queued for auto-sync):", err);
        queueOfflineRescue(incidentId);
    } finally {
        ongoingRescueRequests.delete(incidentId);
    }
}

function addIncidentButtonEvents() {
    // Handled via single robust delegated event listener on document
}

// Global Delegated Click Listener (Guarantees 100% click reliability and zero duplicate event triggers)
document.addEventListener("click", function (e) {
    const respondBtn = e.target.closest(".respond-btn");
    if (respondBtn) {
        const id = respondBtn.dataset.id;
        if (id) {
            e.preventDefault();
            handleRespondAction(id, respondBtn);
            return;
        }
    }

    const resolveBtn = e.target.closest(".resolve-btn");
    if (resolveBtn) {
        const id = resolveBtn.dataset.id;
        if (id) {
            e.preventDefault();
            handleResolveAction(id, resolveBtn);
            return;
        }
    }

    const locateBtn = e.target.closest(".incident-action-button.locate");
    if (locateBtn) {
        const id = locateBtn.dataset.id;
        if (id) {
            e.preventDefault();
            locateAndRouteToPatient(id);
            return;
        }
    }

    // Status Tab buttons in Quick Filter Bar
    const statusTab = e.target.closest(".status-tab-btn");
    if (statusTab) {
        e.preventDefault();
        const targetStatus = statusTab.dataset.status || "all";
        if (statusFilter) {
            statusFilter.value = targetStatus;
        }
        renderDashboardIncidents();
        return;
    }
});

// Window global exports
window.handleRespondAction = handleRespondAction;
window.handleResolveAction = handleResolveAction;
window.showToast = showToast;

/* =========================================================
   14. HACKATHON DEMO INCIDENTS GENERATOR (PERSISTED TO DB)
   ========================================================= */
if (demoScenarioBtn) {
    demoScenarioBtn.addEventListener("click", async function () {
        demoScenarioBtn.disabled = true;
        demoScenarioBtn.textContent = "⚡ LOADING...";

        const mockScenarios = [
            {
                id: "DEMO-FLD-" + Math.floor(100 + Math.random() * 900),
                type: "Flood",
                patient_name: "Anita Sharma & S. Rao",
                medical_need: "🫁 Oxygen Support / Hypothermia Triage",
                people: 5,
                trapped: "yes",
                description: "Riverbank breached. Water level at 6 feet. Elderly survivors stranded on rooftop requiring boat evacuation.",
                status: "active",
                risk_level: "CRITICAL",
                risk_score: 95,
                createdAt: new Date().toISOString(),
                location: { latitude: 37.7790, longitude: -122.4180, accuracy: 10 }
            },
            {
                id: "DEMO-COL-" + Math.floor(100 + Math.random() * 900),
                type: "Building Collapse",
                patient_name: "Marcus Miller & 2 Children",
                medical_need: "🛏️ Stretcher / Concrete Debris Trauma",
                people: 3,
                trapped: "yes",
                description: "Partial ceiling collapse in residential block. 3 individuals trapped under fallen beam. Need heavy hydraulic cutter.",
                status: "active",
                risk_level: "CRITICAL",
                risk_score: 90,
                createdAt: new Date(Date.now() - 300000).toISOString(),
                location: { latitude: 37.7710, longitude: -122.4240, accuracy: 15 }
            },
            {
                id: "DEMO-FIR-" + Math.floor(100 + Math.random() * 900),
                type: "Fire",
                patient_name: "Elena Rostova (Apartment 4B)",
                medical_need: "🩹 Severe Burn Care & Smoke Inhalation",
                people: 2,
                trapped: "no",
                description: "Commercial building kitchen fire spreading to stairwell. Evacuated to front alley with burns.",
                status: "active",
                risk_level: "HIGH",
                risk_score: 65,
                createdAt: new Date(Date.now() - 600000).toISOString(),
                location: { latitude: 37.7850, longitude: -122.4080, accuracy: 20 }
            },
            {
                id: "DEMO-MED-" + Math.floor(100 + Math.random() * 900),
                type: "Medical Emergency",
                patient_name: "Dr. Kenji Sato",
                medical_need: "🩸 Trauma Medic & Blood Transfusion",
                people: 1,
                trapped: "no",
                description: "Severe compound fracture and arterial bleeding after earthquake tremor. Immediate blood pack required.",
                status: "active",
                risk_level: "HIGH",
                risk_score: 60,
                createdAt: new Date(Date.now() - 900000).toISOString(),
                location: { latitude: 37.7680, longitude: -122.4110, accuracy: 12 }
            }
        ];

        // Store scenarios in SQLite backend and local state
        for (const demo of mockScenarios) {
            const exists = dashboardIncidents.some(i => i.id === demo.id);
            if (!exists) dashboardIncidents.unshift(demo);
            try {
                await sendIncidentToBackend(demo);
            } catch (e) {
                storeIncidentOffline(demo);
            }
        }

        renderDashboardIncidents();
        calculateLocalStatisticsFallback();
        updateMapMarkers();
        await fetchStatistics();

        broadcastUpdate("REFRESH_ALL", {});

        demoScenarioBtn.disabled = false;
        demoScenarioBtn.textContent = "✓ DEMO INCIDENTS LOADED";
        showToast("⚡ Scenarios Loaded", "4 real-time demo emergencies generated on tactical map & queue.", "info");
        setTimeout(() => {
            demoScenarioBtn.textContent = "⚡ LOAD DEMO INCIDENTS";
        }, 2500);
    });
}

/* =========================================================
   15. TACTICAL RADAR MAP & RESCUE ROUTING ENGINE
   ========================================================= */
function initTacticalMap() {
    const mapEl = document.getElementById("liveMapContainer");
    if (!mapEl || typeof L === "undefined") return;

    try {
        const defaultLat = 37.7749;
        const defaultLng = -122.4194;

        mapInstance = L.map('liveMapContainer', {
            center: [defaultLat, defaultLng],
            zoom: 13,
            zoomControl: true
        });

        switchMapLayer("google-streets");
        addTacticalSafeZones();
        updateMapMarkers();
        initMapControls();
    } catch (e) {
        console.warn("Leaflet Map init error:", e);
    }
}

function switchMapLayer(layerKey) {
    if (!mapInstance || !MAP_LAYERS[layerKey]) return;

    if (activeTileLayer) {
        mapInstance.removeLayer(activeTileLayer);
    }

    currentMapLayer = layerKey;
    activeTileLayer = MAP_LAYERS[layerKey].create().addTo(mapInstance);

    const layerNameEl = document.getElementById("activeMapLayerName");
    if (layerNameEl) {
        layerNameEl.textContent = MAP_LAYERS[layerKey].name;
    }

    document.querySelectorAll(".map-layer-btn").forEach(btn => {
        if (btn.dataset.layer === layerKey) {
            btn.classList.add("active");
        } else {
            btn.classList.remove("active");
        }
    });
}

function addTacticalSafeZones() {
    if (!mapInstance) return;

    const safeZones = [
        { name: "Emergency Shelter Alpha", lat: 37.7880, lng: -122.4300, type: "shelter", capacity: "250 Beds" },
        { name: "Relief Camp Beta", lat: 37.7650, lng: -122.4350, type: "shelter", capacity: "150 Beds" },
        { name: "Central Disaster Trauma Hospital", lat: 37.7810, lng: -122.4000, type: "hospital", capacity: "ICU & Surgery Ready" },
        { name: "Emergency Field Hospital #2", lat: 37.7600, lng: -122.4150, type: "hospital", capacity: "Trauma Station" }
    ];

    safeZones.forEach(zone => {
        const isHosp = zone.type === "hospital";
        const iconHtml = `<div style="background:${isHosp ? '#00e699' : '#00d2ff'};width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 0 12px ${isHosp ? '#00e699' : '#00d2ff'};border:2px solid white;cursor:pointer;">${isHosp ? '🏥' : '⛺'}</div>`;
        const customIcon = L.divIcon({ html: iconHtml, className: 'custom-map-icon', iconSize: [28, 28] });

        const gmapPlaceUrl = `https://www.google.com/maps/search/?api=1&query=${zone.lat},${zone.lng}`;

        L.marker([zone.lat, zone.lng], { icon: customIcon })
            .addTo(mapInstance)
            .bindPopup(`
                <div class="patient-popup-box">
                    <div class="patient-popup-header">
                        <h4>${escapeHTML(zone.name)}</h4>
                    </div>
                    <div class="patient-popup-meta">
                        <div class="patient-meta-row">
                            <span>TYPE:</span>
                            <strong style="color:${isHosp ? '#00e699' : '#00d2ff'};">${zone.type.toUpperCase()}</strong>
                        </div>
                        <div class="patient-meta-row">
                            <span>CAPACITY:</span>
                            <strong>${escapeHTML(zone.capacity)}</strong>
                        </div>
                        <div class="patient-meta-row">
                            <span>GPS:</span>
                            <strong>${zone.lat.toFixed(4)}, ${zone.lng.toFixed(4)}</strong>
                        </div>
                    </div>
                    <div class="patient-popup-actions">
                        <a href="${gmapPlaceUrl}" target="_blank" rel="noopener noreferrer" class="patient-popup-btn gmap-btn">
                            🗺️ Open in Google Maps ↗
                        </a>
                    </div>
                </div>
            `);
    });
}

function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = 
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return (R * c);
}

function getGoogleMapsDirectionsUrl(startLat, startLng, destLat, destLng) {
    return `https://www.google.com/maps/dir/?api=1&origin=${startLat},${startLng}&destination=${destLat},${destLng}&travelmode=driving`;
}

function updateMapMarkers() {
    if (!mapInstance) return;

    mapMarkers.forEach(m => mapInstance.removeLayer(m));
    mapCircles.forEach(c => mapInstance.removeLayer(c));
    mapMarkers = [];
    mapCircles = [];

    // ONLY display active emergencies needing rescue
    const activeEmergencies = dashboardIncidents.filter(i => i.status !== "resolved");

    const listToRender = currentMapFilter === "critical" 
        ? activeEmergencies.filter(i => String(i.risk_level).toUpperCase() === "CRITICAL")
        : activeEmergencies;

    const countEl = document.getElementById("incidentMarkerCount");
    if (countEl) countEl.textContent = listToRender.length;

    listToRender.forEach(incident => {
        if (incident.location && incident.location.latitude && incident.location.longitude) {
            const lat = Number(incident.location.latitude);
            const lng = Number(incident.location.longitude);
            const isCrit = String(incident.risk_level).toUpperCase() === "CRITICAL";

            const pinColor = isCrit ? "#ff3366" : (incident.risk_level === "HIGH" ? "#ffb703" : "#00d2ff");
            const pinIcon = isCrit ? "🚨" : (incident.type === "Flood" ? "🌊" : (incident.type === "Fire" ? "🔥" : "⚠️"));

            const patientName = incident.patient_name || (`Patient #${incident.id.slice(-4)}`);
            const medNeed = incident.medical_need || "General Rescue Evacuation";

            let distStr = "--";
            if (currentLocation) {
                const d = calculateDistance(currentLocation.latitude, currentLocation.longitude, lat, lng);
                distStr = `${d.toFixed(2)} km`;
            }

            const iconHtml = `
                <div class="custom-patient-marker" style="background:${pinColor};width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:16px;box-shadow:0 0 16px ${pinColor};border:2px solid white;">
                    ${pinIcon}
                    <div class="patient-pin-pulse" style="border: 2px solid ${pinColor};"></div>
                </div>
            `;
            const customIcon = L.divIcon({ html: iconHtml, className: 'custom-incident-pin', iconSize: [32, 32] });

            const gmapUrl = currentLocation
                ? getGoogleMapsDirectionsUrl(currentLocation.latitude, currentLocation.longitude, lat, lng)
                : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

            const marker = L.marker([lat, lng], { icon: customIcon }).addTo(mapInstance);
            marker.bindPopup(`
                <div class="patient-popup-box">
                    <div class="patient-popup-header">
                        <h4>${escapeHTML(patientName)}</h4>
                        <span class="risk-badge ${isCrit ? 'risk-critical' : 'risk-high'}">${escapeHTML(incident.risk_level || 'HIGH')}</span>
                    </div>
                    <div class="patient-popup-meta">
                        <div class="patient-meta-row">
                            <span>DISASTER:</span>
                            <strong>${escapeHTML(incident.type)}</strong>
                        </div>
                        <div class="patient-meta-row">
                            <span>SURVIVORS:</span>
                            <strong>${incident.people || 1} (${incident.trapped === 'yes' ? 'TRAPPED' : 'CAN EVACUATE'})</strong>
                        </div>
                        <div class="patient-meta-row">
                            <span>MEDICAL NEED:</span>
                            <strong style="color: var(--accent-cyan);">${escapeHTML(medNeed)}</strong>
                        </div>
                        <div class="patient-meta-row">
                            <span>GPS:</span>
                            <strong>${lat.toFixed(5)}, ${lng.toFixed(5)}</strong>
                        </div>
                        <div class="patient-meta-row">
                            <span>RESCUER DIST:</span>
                            <strong style="color: #00e699;">${distStr}</strong>
                        </div>
                    </div>
                    <p style="margin:6px 0;font-size:11px;color:#cbd5e1;background:rgba(0,0,0,0.3);padding:6px;border-radius:4px;">
                        ${escapeHTML(incident.description || '')}
                    </p>
                    <div class="patient-popup-actions">
                        <button type="button" class="patient-popup-btn route-btn" onclick="locateAndRouteToPatient('${escapeHTML(incident.id)}')">
                            🧭 Plot Rescue Route
                        </button>
                        <a href="${gmapUrl}" target="_blank" rel="noopener noreferrer" class="patient-popup-btn gmap-btn">
                            🗺️ Navigate in Google Maps ↗
                        </a>
                        ${(incident.status || '').toLowerCase() === 'responding' 
                            ? `<button type="button" class="patient-popup-btn dispatch-btn" style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: white;" onclick="handleResolveAction('${escapeHTML(incident.id)}')">
                                ✅ Complete Rescue
                               </button>`
                            : `<button type="button" class="patient-popup-btn dispatch-btn" onclick="handleRespondAction('${escapeHTML(incident.id)}')">
                                🚑 Respond &amp; Dispatch
                               </button>`
                        }
                    </div>
                </div>
            `);
            mapMarkers.push(marker);

            const circle = L.circle([lat, lng], {
                color: pinColor,
                fillColor: pinColor,
                fillOpacity: isCrit ? 0.22 : 0.1,
                radius: isCrit ? 350 : 200
            }).addTo(mapInstance);
            mapCircles.push(circle);
        }
    });
}

function updateUserOnMap(lat, lng) {
    if (!mapInstance) return;
    if (userLocationMarker) mapInstance.removeLayer(userLocationMarker);

    const userHtml = `<div style="background:#00d2ff;width:24px;height:24px;border-radius:50%;border:3px solid #ffffff;box-shadow:0 0 20px #00d2ff;animation:pulseGlow 1.5s infinite;display:flex;align-items:center;justify-content:center;font-size:12px;">📡</div>`;
    const userIcon = L.divIcon({ html: userHtml, className: 'user-map-pin', iconSize: [24, 24] });

    userLocationMarker = L.marker([lat, lng], { icon: userIcon }).addTo(mapInstance);
    userLocationMarker.bindPopup("<strong>RESCUER / YOUR LOCATION</strong><br>GPS Active Coordinates");
}

function generateTacticalWaypoints(start, end) {
    const [lat1, lng1] = start;
    const [lat2, lng2] = end;
    const midLat = (lat1 + lat2) / 2;
    const midLng = (lng1 + lng2) / 2;
    const p1 = [lat1, lng1];
    const p2 = [lat1 + (midLat - lat1) * 0.65, lng1 + (midLng - lng1) * 0.25];
    const p3 = [midLat, midLng + 0.0015];
    const p4 = [midLat + (lat2 - midLat) * 0.35, lng2 - (lng2 - midLng) * 0.25];
    const p5 = [lat2, lng2];
    return [p1, p2, p3, p4, p5];
}

function plotRescueRouteToPatient(patientId) {
    const incident = dashboardIncidents.find(i => i.id === patientId);
    if (!incident || !incident.location || !mapInstance) return;

    const destLat = Number(incident.location.latitude);
    const destLng = Number(incident.location.longitude);

    let startLat = currentLocation ? currentLocation.latitude : 37.7810;
    let startLng = currentLocation ? currentLocation.longitude : -122.4000;
    let startName = currentLocation ? "Your Rescuer GPS Position" : "Central Disaster Trauma Hospital (Dispatch Base)";

    clearRescueRoute();

    const waypoints = generateTacticalWaypoints([startLat, startLng], [destLat, destLng]);

    const glowPolyline = L.polyline(waypoints, {
        color: '#00d2ff',
        weight: 10,
        opacity: 0.35,
        lineCap: 'round',
        lineJoin: 'round'
    }).addTo(mapInstance);

    const mainPolyline = L.polyline(waypoints, {
        color: '#00ffff',
        weight: 4,
        opacity: 0.95,
        dashArray: '8, 8',
        lineCap: 'round',
        lineJoin: 'round'
    }).addTo(mapInstance);

    const startIcon = L.divIcon({
        html: `<div style="background:#10b981;width:32px;height:32px;border-radius:50%;border:2px solid white;box-shadow:0 0 16px #10b981;display:flex;align-items:center;justify-content:center;font-size:16px;">🚑</div>`,
        className: 'route-unit-icon',
        iconSize: [32, 32]
    });
    const startMarker = L.marker([startLat, startLng], { icon: startIcon }).addTo(mapInstance);
    startMarker.bindPopup(`<strong>${startName}</strong><br>Rescue Unit Dispatched ➔ Patient Target`);

    const distanceKm = calculateDistance(startLat, startLng, destLat, destLng);
    const travelTimeMinutes = Math.max(1, Math.round((distanceKm / 40) * 60) + 1);

    const patientName = incident.patient_name || (`Patient #${incident.id.slice(-4)}`);
    const triageLevel = (incident.risk_level || "CRITICAL").toUpperCase();
    const gmapUrl = getGoogleMapsDirectionsUrl(startLat, startLng, destLat, destLng);

    activeRescueRoute = {
        patientId: incident.id,
        patientName: patientName,
        destLat: destLat,
        destLng: destLng,
        startLat: startLat,
        startLng: startLng,
        polyline: mainPolyline,
        glowPolyline: glowPolyline,
        startMarker: startMarker,
        distanceKm: distanceKm.toFixed(2),
        etaMin: travelTimeMinutes,
        gmapUrl: gmapUrl
    };

    const routeHud = document.getElementById("routeHudPanel");
    const routePatName = document.getElementById("routePatientName");
    const routeDisType = document.getElementById("routeDisasterType");
    const routeDist = document.getElementById("routeDistance");
    const routeEta = document.getElementById("routeEta");
    const routeTriage = document.getElementById("routeTriage");
    const openGmapBtn = document.getElementById("openGoogleMapsNavBtn");
    const floatingFitRouteBtn = document.getElementById("floatingFitRouteBtn");

    if (routePatName) routePatName.textContent = patientName;
    if (routeDisType) routeDisType.textContent = `${incident.type} • ${incident.people || 1} Survivor(s)`;
    if (routeDist) routeDist.textContent = `${distanceKm.toFixed(2)} km`;
    if (routeEta) routeEta.textContent = `~${travelTimeMinutes} min`;
    if (routeTriage) {
        routeTriage.textContent = triageLevel;
        routeTriage.style.color = triageLevel === "CRITICAL" ? "var(--accent-red)" : "var(--accent-amber)";
    }
    if (openGmapBtn) openGmapBtn.href = gmapUrl;
    if (routeHud) routeHud.classList.remove("hidden");
    if (floatingFitRouteBtn) floatingFitRouteBtn.disabled = false;

    recenterRoute();
}

function clearRescueRoute() {
    if (activeRescueRoute) {
        if (activeRescueRoute.polyline && mapInstance) mapInstance.removeLayer(activeRescueRoute.polyline);
        if (activeRescueRoute.glowPolyline && mapInstance) mapInstance.removeLayer(activeRescueRoute.glowPolyline);
        if (activeRescueRoute.startMarker && mapInstance) mapInstance.removeLayer(activeRescueRoute.startMarker);
        activeRescueRoute = null;
    }
    const routeHud = document.getElementById("routeHudPanel");
    const floatingFitRouteBtn = document.getElementById("floatingFitRouteBtn");
    if (routeHud) routeHud.classList.add("hidden");
    if (floatingFitRouteBtn) floatingFitRouteBtn.disabled = true;
}

function locateAndRouteToPatient(patientId) {
    const mapSection = document.getElementById("map-view");
    if (mapSection) mapSection.scrollIntoView({ behavior: "smooth", block: "start" });
    plotRescueRouteToPatient(patientId);
}

function recenterRoute() {
    if (!mapInstance) return;
    if (activeRescueRoute && activeRescueRoute.polyline) {
        const bounds = activeRescueRoute.polyline.getBounds();
        mapInstance.fitBounds(bounds, {
            padding: [90, 90],
            maxZoom: 16,
            animate: true,
            duration: 1
        });
    } else {
        recenterAllMarkers();
    }
}

function recenterToPatient(patientId) {
    if (!mapInstance) return;
    const targetId = patientId || (activeRescueRoute ? activeRescueRoute.patientId : null);
    const incident = dashboardIncidents.find(i => i.id === targetId) || dashboardIncidents[0];
    if (incident && incident.location) {
        const lat = Number(incident.location.latitude);
        const lng = Number(incident.location.longitude);
        mapInstance.flyTo([lat, lng], 16, { animate: true, duration: 1.2 });
        const marker = mapMarkers.find(m => Math.abs(m.getLatLng().lat - lat) < 0.0001 && Math.abs(m.getLatLng().lng - lng) < 0.0001);
        if (marker) marker.openPopup();
    }
}

function recenterToUser() {
    if (!mapInstance) return;
    if (currentLocation) {
        mapInstance.flyTo([currentLocation.latitude, currentLocation.longitude], 15, { animate: true, duration: 1.2 });
        if (userLocationMarker) userLocationMarker.openPopup();
    } else {
        getUserLocation();
    }
}

function recenterAllMarkers() {
    if (!mapInstance) return;
    const points = [];
    if (currentLocation) points.push([currentLocation.latitude, currentLocation.longitude]);
    dashboardIncidents.forEach(i => {
        if (i.location && i.location.latitude && i.location.longitude && i.status !== "resolved") {
            points.push([Number(i.location.latitude), Number(i.location.longitude)]);
        }
    });
    if (points.length === 0) {
        points.push([37.7749, -122.4194]);
    }
    const bounds = L.latLngBounds(points);
    mapInstance.fitBounds(bounds, { padding: [60, 60], maxZoom: 15, animate: true });
}

function initMapControls() {
    document.querySelectorAll(".map-layer-btn").forEach(btn => {
        btn.addEventListener("click", function () {
            const layerKey = this.dataset.layer;
            if (layerKey) switchMapLayer(layerKey);
        });
    });

    const mapFilterAll = document.getElementById("mapFilterAll");
    const mapFilterCritical = document.getElementById("mapFilterCritical");
    const mapFilterShelters = document.getElementById("mapFilterShelters");
    const mapFilterHospitals = document.getElementById("mapFilterHospitals");

    if (mapFilterAll) {
        mapFilterAll.addEventListener("click", function () {
            currentMapFilter = "all";
            document.querySelectorAll(".map-filter-btn").forEach(b => b.classList.remove("active"));
            this.classList.add("active");
            updateMapMarkers();
        });
    }

    if (mapFilterCritical) {
        mapFilterCritical.addEventListener("click", function () {
            currentMapFilter = "critical";
            document.querySelectorAll(".map-filter-btn").forEach(b => b.classList.remove("active"));
            this.classList.add("active");
            updateMapMarkers();
        });
    }

    if (mapFilterShelters) {
        mapFilterShelters.addEventListener("click", function () {
            document.querySelectorAll(".map-filter-btn").forEach(b => b.classList.remove("active"));
            this.classList.add("active");
            if (mapInstance) {
                mapInstance.flyTo([37.7750, -122.4300], 14, { animate: true });
            }
        });
    }

    if (mapFilterHospitals) {
        mapFilterHospitals.addEventListener("click", function () {
            document.querySelectorAll(".map-filter-btn").forEach(b => b.classList.remove("active"));
            this.classList.add("active");
            if (mapInstance) {
                mapInstance.flyTo([37.7710, -122.4080], 14, { animate: true });
            }
        });
    }

    const floatingFitRouteBtn = document.getElementById("floatingFitRouteBtn");
    const floatingCenterPatientBtn = document.getElementById("floatingCenterPatientBtn");
    const floatingCenterRescuerBtn = document.getElementById("floatingCenterRescuerBtn");
    const floatingFitAllBtn = document.getElementById("floatingFitAllBtn");

    if (floatingFitRouteBtn) floatingFitRouteBtn.addEventListener("click", recenterRoute);
    if (floatingCenterPatientBtn) floatingCenterPatientBtn.addEventListener("click", () => recenterToPatient());
    if (floatingCenterRescuerBtn) floatingCenterRescuerBtn.addEventListener("click", recenterToUser);
    if (floatingFitAllBtn) floatingFitAllBtn.addEventListener("click", recenterAllMarkers);

    const recenterActiveRouteBtn = document.getElementById("recenterActiveRouteBtn");
    const focusTargetPatientBtn = document.getElementById("focusTargetPatientBtn");
    const clearRouteBtn = document.getElementById("clearRouteBtn");

    if (recenterActiveRouteBtn) recenterActiveRouteBtn.addEventListener("click", recenterRoute);
    if (focusTargetPatientBtn) focusTargetPatientBtn.addEventListener("click", () => recenterToPatient());
    if (clearRouteBtn) clearRouteBtn.addEventListener("click", clearRescueRoute);
}

// Window global exports
window.plotRescueRouteToPatient = plotRescueRouteToPatient;
window.recenterRoute = recenterRoute;
window.recenterToPatient = recenterToPatient;
window.recenterToUser = recenterToUser;
window.recenterAllMarkers = recenterAllMarkers;
window.clearRescueRoute = clearRescueRoute;
window.locateAndRouteToPatient = locateAndRouteToPatient;
window.switchMapLayer = switchMapLayer;

/* =========================================================
   16. GENERAL LISTENERS & AUTO SYNC
   ========================================================= */
if (disasterMode) {
    disasterMode.addEventListener("click", function () {
        document.body.classList.toggle("disaster-active");
        const active = document.body.classList.contains("disaster-active");
        disasterMode.textContent = active ? "🚨 DISASTER MODE ACTIVE (SIREN ON)" : "⚠ DISASTER MODE";
        if (active) {
            startSiren();
        } else {
            stopSiren();
        }
    });
}

if (dashboardButton) {
    dashboardButton.addEventListener("click", function () {
        const el = document.getElementById("rescueDashboard");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
}

if (mapButton) {
    mapButton.addEventListener("click", function () {
        const el = document.getElementById("map-view");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
}

if (riskFilter) riskFilter.addEventListener("change", renderDashboardIncidents);
if (statusFilter) statusFilter.addEventListener("change", renderDashboardIncidents);

if (refreshDashboard) {
    refreshDashboard.addEventListener("click", async function () {
        refreshDashboard.textContent = "↻ LOADING...";
        await loadDashboardIncidents();
        await fetchStatistics();
        refreshDashboard.textContent = "↻ REFRESH";
    });
}

/* =========================================================
   17. NETWORK CONNECTIVITY LISTENERS
   ========================================================= */
function updateNetworkStatus() {
    if (navigator.onLine) {
        if (onlineStatus) {
            onlineStatus.textContent = "● ONLINE";
            onlineStatus.style.color = "var(--accent-emerald)";
        }
        if (networkState) {
            networkState.textContent = "CONNECTED";
            networkState.style.color = "var(--accent-emerald)";
        }
    } else {
        if (onlineStatus) {
            onlineStatus.textContent = "● OFFLINE";
            onlineStatus.style.color = "var(--accent-red)";
        }
        if (networkState) {
            networkState.textContent = "NO NETWORK (MESH BUFFER)";
            networkState.style.color = "var(--accent-red)";
        }
    }
}

window.addEventListener("online", async function () {
    updateNetworkStatus();
    await syncOfflineIncidents();
});

window.addEventListener("offline", function () {
    updateNetworkStatus();
});

// Periodic background check & sync (fast 2.5s real-time polling)
setInterval(async function () {
    if (ongoingRescueRequests.size > 0) return;
    if (navigator.onLine && !isSyncingOfflineIncidents) {
        await syncOfflineIncidents();
    }
    loadDashboardIncidents();
    fetchStatistics();
}, 2500);

/* =========================================================
   18. APP BOOTSTRAP
   ========================================================= */
window.addEventListener("DOMContentLoaded", async () => {
    initCollapsibleSections();
    updateNetworkStatus();
    updateOfflineBufferIndicator();
    await loadDashboardIncidents();
    await fetchStatistics();
    initTacticalMap();
    getUserLocation();
});

// Service Worker Registration for PWA
if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("/service-worker.js").catch(() => {});
    });
}
