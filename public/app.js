(() => {
  "use strict";

  const STORAGE_KEY = "mockInterview.sessionId";
  const CUSTOM_TOPICS_KEY = "mockInterview.customTopics";
  const QUESTION_TIME_SECONDS = 50;
  const MAX_CUSTOM_TOPICS = 3;
  const MAX_TOPIC_LENGTH = 48;
  const CUSTOM_TRACK_SLUG = "custom-topics";

  const state = {
    baseTracks: [],
    customTopics: [],
    session: null,
    questionIndex: 0,
    isRecording: false,
    isSpeaking: false,
    timerSeconds: QUESTION_TIME_SECONDS,
    timerInterval: null,
    recognition: null,
    webcamStream: null,
    submitTimer: null,
    pendingTranscript: "",
  };

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const preOverlay = $("preInterviewOverlay");
  const startInterviewBtn = $("startInterviewBtn");
  const aiStatusDot = $("aiStatusDot");
  const aiStatusBadge = $("aiStatusBadge");
  const aiVisualizer = $("aiVisualizer");
  const questionText = $("questionText");
  const candidateStatusDot = $("candidateStatusDot");
  const candidateTranscript = $("candidateTranscript");
  const candidateBox = $("candidateBox");
  const webcamVideo = $("webcamVideo");
  const timerPill = $("timerPill");
  const trackSelect = $("trackSelect");
  const webcamToggle = $("webcamToggle");
  const voiceToggle = $("voiceToggle");
  const askQuestionBtn = $("askQuestionBtn");
  const recordAnswerBtn = $("recordAnswerBtn");
  const nextQuestionBtn = $("nextQuestionBtn");
  const revealAnswerBtn = $("revealAnswerBtn");
  const simTranscriptBtn = $("simTranscriptBtn");
  const finishInterviewBtn = $("finishInterviewBtn");
  const historyBtn = $("historyBtn");
  const overallScoreEl = $("overallScore");
  const technicalScoreEl = $("technicalScore");
  const structureScoreEl = $("structureScore");
  const feedbackSummary = $("feedbackSummary");
  const progressBarFill = $("progressBarFill");
  const chipsRow = $("chipsRow");
  const verifiedDrawer = $("verifiedDrawer");
  const modelAnswerText = $("modelAnswerText");
  const rubricGrid = $("rubricGrid");
  const speakModelAnswerBtn = $("speakModelAnswerBtn");
  const questionCounter = $("questionCounter");
  const difficultyLabel = $("difficultyLabel");
  const modeIndicator = $("modeIndicator");
  const sessionModal = $("sessionModal");
  const sessionModalTitle = $("sessionModalTitle");
  const sessionModalBody = $("sessionModalBody");
  const sessionModalClose = $("sessionModalClose");
  const historyModal = $("historyModal");
  const historyModalBody = $("historyModalBody");
  const historyModalClose = $("historyModalClose");
  const toastEl = $("toast");
  const customTopicInput = $("customTopicInput");
  const addCustomTopicBtn = $("addCustomTopicBtn");
  const customTopicsList = $("customTopicsList");
  const customTopicCounter = $("customTopicCounter");
  const preCustomTopicInput = $("preCustomTopicInput");
  const preAddCustomTopicBtn = $("preAddCustomTopicBtn");
  const preCustomTopicsList = $("preCustomTopicsList");

  // ---------- Helpers ----------
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));

  let toastTimer = null;
  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3200);
  }

  async function api(path, options = {}) {
    const res = await fetch(path, {
      headers: { "Content-Type": "application/json" },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    if (res.status === 204) return null;
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
    return data;
  }

  function getCurrentQuestion() {
    return state.session ? state.session.questions[state.questionIndex] : null;
  }

  function getSavedAnswer(questionId) {
    return state.session?.answers.find((a) => a.questionId === questionId) || null;
  }

  const REVEAL_BTN_DEFAULT = `
    <svg viewBox="0 0 24 24"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>
    I Don't Know — Say Correct Answer
  `;
  const REVEAL_BTN_ACTIVE = `
    <svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
    Verified Answer Revealed
  `;

  function resetRevealButton() {
    revealAnswerBtn.classList.remove("active");
    revealAnswerBtn.innerHTML = REVEAL_BTN_DEFAULT;
    verifiedDrawer.classList.remove("open");
    modelAnswerText.textContent = "";
    rubricGrid.innerHTML = "";
  }

  // ---------- AI status + speech ----------
  function setAIStatus(status) {
    aiStatusBadge.textContent = status;
    aiStatusDot.className = "status-dot";
    aiVisualizer.classList.remove("speaking", "studying");

    if (status === "Speaking") {
      aiStatusDot.classList.add("speaking");
      aiVisualizer.classList.add("speaking");
    } else if (status === "Studying / Verified Answer") {
      aiStatusDot.classList.add("studying");
      aiVisualizer.classList.add("studying");
    } else if (status === "Listening") {
      aiStatusDot.classList.add("listening");
    } else {
      aiStatusDot.classList.add("ready");
    }
  }

  function speakText(text, isModel = false) {
    if (!voiceToggle.checked || !("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    state.isSpeaking = true;
    setAIStatus(isModel ? "Studying / Verified Answer" : "Speaking");

    utterance.onend = () => {
      state.isSpeaking = false;
      setAIStatus(state.isRecording ? "Listening" : "Ready");
    };
    utterance.onerror = () => {
      state.isSpeaking = false;
      setAIStatus("Ready");
    };
    window.speechSynthesis.speak(utterance);
  }

  // ---------- Rubric + UI rendering ----------
  function renderRubric(labels, matched) {
    const matchedSet = new Set(matched);
    rubricGrid.innerHTML = labels
      .map((label) => {
        const isMatched = matchedSet.has(label);
        return `
          <div class="rubric-item${isMatched ? " matched" : ""}">
            <span class="rubric-icon">${isMatched ? "✓" : ""}</span>
            <span>${esc(label)}</span>
          </div>
        `;
      })
      .join("");
  }

  function resetAnswerUi() {
    overallScoreEl.textContent = "—";
    technicalScoreEl.textContent = "—";
    structureScoreEl.textContent = "—";
    progressBarFill.style.width = "0%";
    feedbackSummary.textContent = "Answer a question to get rubric-based feedback.";
    chipsRow.innerHTML = "";
    candidateStatusDot.style.background = "#34d399";
    candidateTranscript.textContent =
      "Click 'Record Answer' to speak, or 'I Don't Know — Say Correct Answer' to hear and study the verified model answer.";
    modeIndicator.textContent = "Mode: Live Voice / Verified Rubric";
  }

  function applyAnswerUi(answer) {
    overallScoreEl.textContent = `${answer.overall}%`;
    technicalScoreEl.textContent = `${answer.technical}%`;
    structureScoreEl.textContent = `${answer.structure}%`;
    progressBarFill.style.width = `${answer.overall}%`;
    feedbackSummary.textContent = answer.feedback;

    const chips = (answer.matchedTerms || []).slice(0, 7)
      .map((term) => `<span class="chip">${esc(term)}</span>`)
      .join("");
    const missed = Math.max(0, (answer.totalPoints || 0) - (answer.matchedCount || 0));
    chipsRow.innerHTML =
      chips + `<span class="chip neutral">+ ${missed} missed points</span>`;

    renderRubric(answer.matchedLabels || [], answer.matchedLabels || []);
  }

  // ---------- Timer ----------
  function resetTimer() {
    clearInterval(state.timerInterval);
    state.timerSeconds = QUESTION_TIME_SECONDS;
    updateTimerDisplay();
  }

  function updateTimerDisplay() {
    const secs = Math.max(0, state.timerSeconds);
    timerPill.textContent = `00:${String(secs).padStart(2, "0")}`;
  }

  // ---------- Recording ----------
  function startRecording() {
    if (!state.session) return;
    state.isRecording = true;
    state.pendingTranscript = "";
    recordAnswerBtn.classList.add("btn-recording");
    recordAnswerBtn.innerHTML = `
      <svg viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>
      Recording...
    `;
    candidateBox.classList.add("recording");
    candidateStatusDot.style.background = "#34d399";
    setAIStatus("Listening");

    clearInterval(state.timerInterval);
    state.timerInterval = setInterval(() => {
      state.timerSeconds--;
      updateTimerDisplay();
      if (state.timerSeconds <= 0) stopRecording(true);
    }, 1000);

    if (state.recognition) {
      try {
        state.recognition.start();
      } catch {
        /* already started */
      }
    } else {
      toast("Speech recognition is not available in this browser. Use the simulated transcript or type in the console.");
    }
  }

  function stopRecording(flush = true) {
    if (!state.isRecording) return;
    state.isRecording = false;
    clearInterval(state.timerInterval);
    recordAnswerBtn.classList.remove("btn-recording");
    recordAnswerBtn.innerHTML = `
      <svg viewBox="0 0 24 24"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.49 6-3.31 6-6.72h-1.7z"/></svg>
      Record Answer
    `;
    candidateBox.classList.remove("recording");
    setAIStatus("Ready");

    if (state.recognition) {
      try {
        state.recognition.stop();
      } catch {
        /* not started */
      }
    }

    if (flush) flushTranscriptNow();
  }

  function flushTranscriptNow() {
    clearTimeout(state.submitTimer);
    const text = state.pendingTranscript.trim();
    if (text) submitAnswer({ transcript: text });
  }

  // ---------- Speech recognition ----------
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition) {
    state.recognition = new SpeechRecognition();
    state.recognition.continuous = true;
    state.recognition.interimResults = true;
    state.recognition.lang = "en-US";

    state.recognition.onresult = (event) => {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      const text = transcript.trim();
      if (!text) return;

      state.pendingTranscript = text;
      candidateTranscript.textContent = text;

      // Score on the server after a short pause in speech.
      clearTimeout(state.submitTimer);
      state.submitTimer = setTimeout(() => submitAnswer({ transcript: text }), 900);
    };

    state.recognition.onerror = () => {};
    state.recognition.onend = () => {
      if (state.isRecording) {
        try {
          state.recognition.start();
        } catch {
          /* ignore */
        }
      }
    };
  }

  // ---------- Custom topics (max 3) ----------
  function saveCustomTopics() {
    try {
      localStorage.setItem(CUSTOM_TOPICS_KEY, JSON.stringify(state.customTopics));
    } catch {
      /* storage unavailable */
    }
  }

  function loadCustomTopics() {
    try {
      const raw = JSON.parse(localStorage.getItem(CUSTOM_TOPICS_KEY) || "[]");
      if (Array.isArray(raw)) {
        state.customTopics = raw
          .filter((t) => typeof t === "string" && t.trim())
          .slice(0, MAX_CUSTOM_TOPICS);
      }
    } catch {
      state.customTopics = [];
    }
  }

  function renderCustomTopicsUi() {
    const full = state.customTopics.length >= MAX_CUSTOM_TOPICS;
    customTopicCounter.textContent = `${state.customTopics.length} / ${MAX_CUSTOM_TOPICS}`;
    addCustomTopicBtn.disabled = full;
    preAddCustomTopicBtn.disabled = full;

    const chip = (cls, topic, idx) =>
      `<span class="${cls}"><span>${esc(topic)}</span>` +
      `<button type="button" data-remove-topic="${idx}" title="Remove topic">×</button></span>`;

    customTopicsList.innerHTML = state.customTopics
      .map((topic, idx) => chip("topic-chip", topic, idx))
      .join("");
    preCustomTopicsList.innerHTML = state.customTopics
      .map((topic, idx) => chip("pre-custom-chip", topic, idx))
      .join("");

    renderCustomTrackOption();
  }

  // The "Custom Topics" track option appears only while at least one topic is added.
  function renderCustomTrackOption() {
    let option = trackSelect.querySelector(`option[value="${CUSTOM_TRACK_SLUG}"]`);
    if (state.customTopics.length > 0) {
      if (!option) {
        option = document.createElement("option");
        option.value = CUSTOM_TRACK_SLUG;
        trackSelect.appendChild(option);
      }
      option.textContent = `Custom Topics (${state.customTopics.length}/${MAX_CUSTOM_TOPICS}): ${state.customTopics.join(", ")}`;
    } else if (option) {
      if (trackSelect.value === CUSTOM_TRACK_SLUG) {
        trackSelect.value = state.baseTracks[0]?.slug || "software-engineering";
      }
      option.remove();
    }
  }

  function isCustomSession() {
    return Boolean(state.session?.trackSlug?.startsWith("custom-"));
  }

  async function addCustomTopic(raw) {
    const topic = String(raw || "").trim().replace(/\s+/g, " ");
    if (!topic) return false;
    if (topic.length > MAX_TOPIC_LENGTH) {
      toast(`Topic is too long. Use ${MAX_TOPIC_LENGTH} characters or fewer.`);
      return false;
    }
    if (state.customTopics.length >= MAX_CUSTOM_TOPICS) {
      toast("You can add a maximum of 3 custom topics. Remove one first.");
      return false;
    }
    if (state.customTopics.some((t) => t.toLowerCase() === topic.toLowerCase())) {
      toast("That custom topic is already added.");
      return false;
    }
    state.customTopics.push(topic);
    saveCustomTopics();
    renderCustomTopicsUi();
    await syncCustomSession();
    return true;
  }

  async function removeCustomTopic(index) {
    state.customTopics.splice(index, 1);
    saveCustomTopics();
    renderCustomTopicsUi();
    await syncCustomSession();
  }

  // Custom questions live on the server per session, so a topic change during a
  // custom interview starts a fresh session with the new topic set.
  async function syncCustomSession() {
    if (!state.session || !isCustomSession()) return;
    if (state.isRecording) stopRecording(false);
    clearTimeout(state.submitTimer);
    try {
      if (state.customTopics.length === 0) {
        const fallback = state.baseTracks[0]?.slug || "software-engineering";
        trackSelect.value = fallback;
        await createSession(fallback);
        loadQuestion(0, true);
        toast("No custom topics left. Switched back to the default track.");
      } else {
        trackSelect.value = CUSTOM_TRACK_SLUG;
        await createSession(CUSTOM_TRACK_SLUG);
        loadQuestion(0, true);
        toast("Started a new Custom Topics interview with the updated topics.");
      }
    } catch (err) {
      toast(`Could not update the custom interview: ${err.message}`);
    }
  }

  // ---------- API actions ----------
  async function submitAnswer({ transcript, simulate = false }) {
    const question = getCurrentQuestion();
    if (!question || !state.session) return;
    const questionId = question.id;

    try {
      const data = await api(`/api/sessions/${state.session.id}/answers`, {
        method: "POST",
        body: simulate ? { questionId, simulate: true } : { questionId, transcript },
      });
      state.session = data.session;
      const current = getCurrentQuestion();
      if (current && current.id === questionId) {
        applyAnswerUi(data.answer);
        candidateTranscript.textContent = data.answer.transcript;
        modeIndicator.textContent = simulate
          ? "Mode: Simulated Voice Transcript"
          : "Mode: Live Voice / Verified Rubric";
      }
    } catch (err) {
      toast(`Could not save answer: ${err.message}`);
    }
  }

  async function revealModelAnswer() {
    const question = getCurrentQuestion();
    if (!question || !state.session) return;
    if (state.isRecording) stopRecording(false);

    try {
      const data = await api(`/api/sessions/${state.session.id}/reveal`, {
        method: "POST",
        body: { questionId: question.id },
      });
      state.session = data.session;
      const r = data.revealed;

      verifiedDrawer.classList.add("open");
      revealAnswerBtn.classList.add("active");
      revealAnswerBtn.innerHTML = REVEAL_BTN_ACTIVE;

      modelAnswerText.textContent = r.modelAnswer;
      renderRubric(r.verifiedPoints, r.verifiedPoints);

      overallScoreEl.textContent = "Verified";
      technicalScoreEl.textContent = "100%";
      structureScoreEl.textContent = "100%";
      progressBarFill.style.width = "100%";
      feedbackSummary.textContent = r.feedback;

      chipsRow.innerHTML =
        r.verifiedPoints
          .slice(0, 7)
          .map((label) => `<span class="chip">${esc(String(label).split(" ")[0].toLowerCase())}</span>`)
          .join("") +
        `<span class="chip neutral">+ ${r.totalPoints} verified points</span>`;

      candidateTranscript.textContent = `[Verified Model Answer] ${r.modelAnswer}`;
      candidateStatusDot.style.background = "#fbbf24";
      modeIndicator.textContent = "Mode: Studying Verified Model Answer";
      speakText(r.modelAnswer, true);
    } catch (err) {
      toast(`Could not reveal answer: ${err.message}`);
    }
  }

  async function createSession(trackSlug) {
    const body = { trackSlug };
    if (trackSlug === CUSTOM_TRACK_SLUG) body.customTopics = [...state.customTopics];
    const data = await api("/api/sessions", {
      method: "POST",
      body,
    });
    state.session = data.session;
    state.questionIndex = 0;
    try {
      localStorage.setItem(STORAGE_KEY, String(state.session.id));
    } catch {
      /* storage unavailable */
    }
    return state.session;
  }

  // ---------- Question loading ----------
  function loadQuestion(index, shouldSpeak = true) {
    const questions = state.session.questions;
    if (!questions.length) return;

    state.questionIndex = ((index % questions.length) + questions.length) % questions.length;
    const item = getCurrentQuestion();

    questionText.textContent = `"${item.question}"`;
    questionCounter.textContent = `Question ${state.questionIndex + 1} of ${questions.length}`;
    difficultyLabel.textContent = `Difficulty: ${item.difficulty || "Intermediate"}`;

    resetRevealButton();
    resetAnswerUi();
    resetTimer();

    const saved = getSavedAnswer(item.id);
    if (saved) {
      if (saved.revealed) {
        // Restore a previously revealed answer (model answer + full rubric).
        verifiedDrawer.classList.add("open");
        revealAnswerBtn.classList.add("active");
        revealAnswerBtn.innerHTML = REVEAL_BTN_ACTIVE;
        modelAnswerText.textContent = saved.modelAnswer || "";
        renderRubric(saved.matchedLabels, saved.matchedLabels);

        overallScoreEl.textContent = "Verified";
        technicalScoreEl.textContent = "100%";
        structureScoreEl.textContent = "100%";
        progressBarFill.style.width = "100%";
        feedbackSummary.textContent = saved.feedback;
        chipsRow.innerHTML =
          saved.matchedTerms
            .slice(0, 7)
            .map((term) => `<span class="chip">${esc(term)}</span>`)
            .join("") +
          `<span class="chip neutral">+ ${saved.matchedLabels.length} verified points</span>`;
        candidateTranscript.textContent = `[Verified Model Answer] ${saved.modelAnswer || ""}`;
        candidateStatusDot.style.background = "#fbbf24";
        modeIndicator.textContent = "Mode: Studying Verified Model Answer";
      } else {
        applyAnswerUi(saved);
        candidateTranscript.textContent = saved.transcript;
        modeIndicator.textContent = "Mode: Live Voice / Verified Rubric";
      }
    }

    if (shouldSpeak) speakText(item.question, false);
  }

  // ---------- Modals ----------
  function openModal(modal) {
    modal.classList.remove("hidden");
  }
  function closeModal(modal) {
    modal.classList.add("hidden");
  }

  function renderResultsBody(session) {
    const answers = [...(session.answers || [])].sort((a, b) => a.position - b.position);
    const byQuestion = new Map(answers.map((a) => [a.questionId, a]));
    const date = new Date(session.createdAt).toLocaleString();
    const overall = session.overallScore;
    const averageText = overall == null ? "—" : `${overall}%`;

    const summary = `
      <div class="result-summary">
        <div class="stat-card">
          <div class="stat-value">${averageText}</div>
          <div class="stat-label">Overall Score</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${session.technicalScore == null ? "—" : `${session.technicalScore}%`}</div>
          <div class="stat-label">Technical Depth</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${session.structureScore == null ? "—" : `${session.structureScore}%`}</div>
          <div class="stat-label">Structure</div>
        </div>
      </div>
      <p class="history-meta" style="margin-bottom:14px;">
        ${esc(session.trackName)} • ${esc(date)} • ${session.answeredCount} answered • ${session.revealedCount} revealed
      </p>
    `;

    const questionRows = session.questions
      .map((q, idx) => {
        const a = byQuestion.get(q.id);
        let scoreHtml = `<span class="result-q-score unanswered">Not answered</span>`;
        let feedbackHtml = "";
        let answerHtml = "";

        if (a) {
          if (a.revealed) {
            scoreHtml = `<span class="result-q-score revealed">Verified Answer Revealed</span>`;
          } else {
            scoreHtml = `<span class="result-q-score">${a.overall}%</span>`;
          }
          feedbackHtml = `<div class="result-q-feedback">${esc(a.feedback)}</div>`;
          const label = a.revealed ? "Model answer" : "Your answer";
          answerHtml = `<div class="result-q-answer${a.revealed ? " revealed" : ""}"><strong>${label}:</strong> ${esc(
            a.revealed ? a.modelAnswer : a.transcript
          )}</div>`;
        }

        return `
          <div class="result-question">
            <div class="result-q-head">
              <div class="result-q-title">${idx + 1}. ${esc(q.question)}</div>
              ${scoreHtml}
            </div>
            ${feedbackHtml}
            ${answerHtml}
          </div>
        `;
      })
      .join("");

    return summary + questionRows;
  }

  function showSessionResults(session, title = "Interview Results") {
    sessionModalTitle.textContent = title;
    sessionModalBody.innerHTML = renderResultsBody(session);
    openModal(sessionModal);
  }

  async function refreshHistory() {
    historyModalBody.innerHTML = `<p class="loading">Loading history…</p>`;
    try {
      const [{ sessions }, { stats }] = await Promise.all([
        api("/api/sessions"),
        api("/api/stats"),
      ]);

      const statsHtml = `
        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-value">${stats.sessions}</div>
            <div class="stat-label">Interviews</div>
          </div>
          <div class="stat-card">
            <div class="stat-value">${stats.avgOverall == null ? "—" : `${stats.avgOverall}%`}</div>
            <div class="stat-label">Average Score</div>
          </div>
          <div class="stat-card">
            <div class="stat-value">${stats.bestOverall == null ? "—" : `${stats.bestOverall}%`}</div>
            <div class="stat-label">Best Score</div>
          </div>
          <div class="stat-card">
            <div class="stat-value">${stats.answersGiven}</div>
            <div class="stat-label">Answers Given</div>
          </div>
        </div>
      `;

      const listHtml = sessions.length
        ? sessions
            .map((s) => {
              const date = new Date(s.createdAt).toLocaleString();
              const scoreClass =
                s.overallScore == null ? "none" : s.overallScore < 60 ? "low" : "";
              const scoreText =
                s.overallScore == null ? "In progress" : `${s.overallScore}%`;
              const statusClass = s.finishedAt ? "finished" : "";
              return `
                <div class="history-item" data-session-id="${s.id}">
                  <div class="history-main">
                    <span class="history-track">${esc(s.trackName)}</span>
                    <span class="history-meta">${esc(date)} • ${s.answeredCount} answered • ${s.revealedCount} revealed</span>
                  </div>
                  <div class="history-side">
                    <span class="history-score ${scoreClass}">${scoreText}</span>
                    <span class="history-status ${statusClass}">${s.finishedAt ? "Finished" : "Open"}</span>
                    <button class="btn btn-danger delete-session-btn" data-session-id="${s.id}" style="padding:4px 10px;font-size:0.72rem;">Delete</button>
                  </div>
                </div>
              `;
            })
            .join("")
        : `<div class="empty-state">No interviews yet. Finish one and it will appear here.</div>`;

      historyModalBody.innerHTML = statsHtml + `<div class="history-list">${listHtml}</div>`;
    } catch (err) {
      historyModalBody.innerHTML = `<div class="empty-state">Could not load history: ${esc(err.message)}</div>`;
    }
  }

  function resetToPreInterview() {
    state.session = null;
    state.questionIndex = 0;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* storage unavailable */
    }
    resetRevealButton();
    resetAnswerUi();
    resetTimer();
    questionText.textContent = "Start a mock interview to load your first question.";
    questionCounter.textContent = "Question — of —";
    difficultyLabel.textContent = "Difficulty: —";
    preOverlay.classList.remove("hidden");
  }

  // ---------- Webcam ----------
  async function enableWebcam() {
    try {
      state.webcamStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      webcamVideo.srcObject = state.webcamStream;
      candidateBox.classList.add("cam-active");
    } catch {
      webcamToggle.checked = false;
      toast("Webcam preview unavailable or permission denied. Using avatar placeholder.");
    }
  }

  function disableWebcam() {
    if (state.webcamStream) {
      state.webcamStream.getTracks().forEach((t) => t.stop());
      state.webcamStream = null;
    }
    webcamVideo.srcObject = null;
    candidateBox.classList.remove("cam-active");
  }

  // ---------- Event listeners ----------
  startInterviewBtn.addEventListener("click", async () => {
    if (trackSelect.value === CUSTOM_TRACK_SLUG && state.customTopics.length === 0) {
      toast("Add at least one custom topic first (maximum 3).");
      trackSelect.value = state.baseTracks[0]?.slug || "software-engineering";
      return;
    }
    startInterviewBtn.disabled = true;
    startInterviewBtn.textContent = "Starting…";
    try {
      await createSession(trackSelect.value);
      preOverlay.classList.add("hidden");
      loadQuestion(0, true);
    } catch (err) {
      toast(`Could not start interview: ${err.message}`);
    } finally {
      startInterviewBtn.disabled = false;
      startInterviewBtn.textContent = "Start Mock Interview";
    }
  });

  askQuestionBtn.addEventListener("click", () => {
    const q = getCurrentQuestion();
    if (q) speakText(q.question, false);
  });

  aiVisualizer.addEventListener("click", () => {
    const q = getCurrentQuestion();
    if (q) speakText(q.question, false);
  });

  recordAnswerBtn.addEventListener("click", () => {
    if (state.isRecording) stopRecording(true);
    else startRecording();
  });

  nextQuestionBtn.addEventListener("click", () => {
    if (!state.session) return;
    if (state.isRecording) stopRecording(false);
    clearTimeout(state.submitTimer);
    loadQuestion(state.questionIndex + 1, true);
  });

  revealAnswerBtn.addEventListener("click", revealModelAnswer);

  speakModelAnswerBtn.addEventListener("click", () => {
    if (modelAnswerText.textContent) speakText(modelAnswerText.textContent, true);
  });

  simTranscriptBtn.addEventListener("click", () => {
    if (!state.session) return;
    if (state.isRecording) stopRecording(false);
    submitAnswer({ simulate: true });
  });

  finishInterviewBtn.addEventListener("click", async () => {
    if (!state.session) {
      toast("Start an interview first.");
      return;
    }
    if (state.isRecording) stopRecording(false);
    clearTimeout(state.submitTimer);
    const finishWith = async () => {
      try {
        const data = await api(`/api/sessions/${state.session.id}/finish`, {
          method: "POST",
        });
        state.session = data.session;
        showSessionResults(data.session, "Interview Results");
      } catch (err) {
        toast(`Could not finish interview: ${err.message}`);
      }
    };
    await finishWith();
  });

  trackSelect.addEventListener("change", async () => {
    if (trackSelect.value === CUSTOM_TRACK_SLUG && state.customTopics.length === 0) {
      toast("Add at least one custom topic first (maximum 3).");
      trackSelect.value = state.baseTracks[0]?.slug || "software-engineering";
      return;
    }
    if (!state.session) return;
    if (state.isRecording) stopRecording(false);
    clearTimeout(state.submitTimer);
    try {
      await createSession(trackSelect.value);
      loadQuestion(0, true);
      toast("Started a new interview on the selected track.");
    } catch (err) {
      toast(`Could not switch track: ${err.message}`);
    }
  });

  // Custom topic inputs: pre-interview screen + live controls bar
  addCustomTopicBtn.addEventListener("click", async () => {
    if (await addCustomTopic(customTopicInput.value)) customTopicInput.value = "";
  });
  customTopicInput.addEventListener("keydown", async (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (await addCustomTopic(customTopicInput.value)) customTopicInput.value = "";
    }
  });
  preAddCustomTopicBtn.addEventListener("click", async () => {
    if (await addCustomTopic(preCustomTopicInput.value)) preCustomTopicInput.value = "";
  });
  preCustomTopicInput.addEventListener("keydown", async (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (await addCustomTopic(preCustomTopicInput.value)) preCustomTopicInput.value = "";
    }
  });
  for (const list of [customTopicsList, preCustomTopicsList]) {
    list.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-topic]");
      if (btn) removeCustomTopic(Number(btn.dataset.removeTopic));
    });
  }

  webcamToggle.addEventListener("change", (e) => {
    if (e.target.checked) enableWebcam();
    else disableWebcam();
  });

  voiceToggle.addEventListener("change", (e) => {
    if (!e.target.checked && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setAIStatus("Ready");
    }
  });

  historyBtn.addEventListener("click", () => {
    openModal(historyModal);
    refreshHistory();
  });

  historyModalClose.addEventListener("click", () => closeModal(historyModal));
  sessionModalClose.addEventListener("click", () => {
    closeModal(sessionModal);
    if (state.session?.finishedAt) resetToPreInterview();
  });

  historyModal.addEventListener("click", async (e) => {
    if (e.target === historyModal) {
      closeModal(historyModal);
      return;
    }
    const deleteBtn = e.target.closest(".delete-session-btn");
    if (deleteBtn) {
      e.stopPropagation();
      const id = deleteBtn.dataset.sessionId;
      if (!confirm("Delete this interview session?")) return;
      try {
        await api(`/api/sessions/${id}`, { method: "DELETE" });
        if (state.session && String(state.session.id) === id) {
          closeModal(historyModal);
          resetToPreInterview();
        } else {
          refreshHistory();
        }
      } catch (err) {
        toast(`Could not delete session: ${err.message}`);
      }
      return;
    }

    const item = e.target.closest(".history-item");
    if (item) {
      const id = item.dataset.sessionId;
      try {
        const { session } = await api(`/api/sessions/${id}`);
        closeModal(historyModal);
        showSessionResults(session, "Interview Details");
      } catch (err) {
        toast(`Could not load session: ${err.message}`);
      }
    }
  });

  sessionModal.addEventListener("click", (e) => {
    if (e.target === sessionModal) {
      closeModal(sessionModal);
      if (state.session?.finishedAt) resetToPreInterview();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!sessionModal.classList.contains("hidden")) {
        closeModal(sessionModal);
        if (state.session?.finishedAt) resetToPreInterview();
      }
      if (!historyModal.classList.contains("hidden")) closeModal(historyModal);
    }
  });

  // ---------- Init ----------
  async function init() {
    // Populate tracks from the API.
    try {
      const { tracks } = await api("/api/tracks");
      state.baseTracks = tracks;
      if (tracks.length) {
        trackSelect.innerHTML = tracks
          .map((t) => `<option value="${esc(t.slug)}">${esc(t.name)}</option>`)
          .join("");
      }
    } catch {
      toast("Could not load interview tracks from the server.");
    }

    // Restore saved custom topics and show the Custom Topics track option.
    loadCustomTopics();

    // Resume an unfinished session after a page reload.
    let savedId = null;
    try {
      savedId = localStorage.getItem(STORAGE_KEY);
    } catch {
      /* storage unavailable */
    }
    if (savedId) {
      try {
        const { session } = await api(`/api/sessions/${savedId}`);
        if (session && !session.finishedAt) {
          state.session = session;
          if (session.trackSlug.startsWith("custom-") && state.customTopics.length === 0) {
            const prefix = "Custom Topics: ";
            if (session.trackName?.startsWith(prefix)) {
              state.customTopics = session.trackName
                .slice(prefix.length)
                .split(", ")
                .filter(Boolean)
                .slice(0, MAX_CUSTOM_TOPICS);
              saveCustomTopics();
            }
          }
          renderCustomTopicsUi();
          trackSelect.value = session.trackSlug.startsWith("custom-")
            ? CUSTOM_TRACK_SLUG
            : session.trackSlug;
          preOverlay.classList.add("hidden");
          const firstUnanswered = session.questions.findIndex(
            (q) => !session.answers.some((a) => a.questionId === q.id)
          );
          loadQuestion(firstUnanswered === -1 ? 0 : firstUnanswered, false);
          toast("Resumed your open interview session.");
          return;
        }
      } catch {
        /* session no longer exists */
      }
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* storage unavailable */
      }
    }
  }

      renderCustomTopicsUi();
    init();
  })();
