import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  openDb,
  listTracks,
  getTrack,
  listQuestions,
  getQuestionRow,
  createSession,
  createCustomSession,
  getSessionRow,
  listAnswers,
  upsertAnswer,
  refreshSessionStats,
  finishSession,
  deleteSession,
  listSessions,
  getStats,
} from "./server/db.js";
import { scoreAnswer, REVEAL_FEEDBACK } from "./server/scoring.js";
import { normalizeTopics, generateCustomQuestions } from "./server/customTopics.js";

const CUSTOM_TRACK_SLUG = "custom-topics";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const db = openDb();
const app = express();
app.use(express.json({ limit: "256kb" }));

// ---------- helpers ----------

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function buildSession(sessionId) {
  const row = getSessionRow(db, sessionId);
  if (!row) throw httpError(404, "Session not found");
  const track = getTrack(db, row.track_slug);
  return {
    id: row.id,
    trackSlug: row.track_slug,
    trackName: track?.name ?? row.track_slug,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    overallScore: row.overall_score,
    technicalScore: row.technical_score,
    structureScore: row.structure_score,
    answeredCount: row.answered_count,
    revealedCount: row.revealed_count,
    questions: listQuestions(db, row.track_slug),
    answers: listAnswers(db, sessionId),
  };
}

// ---------- API ----------

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.get("/api/tracks", (_req, res) => {
  res.json({ tracks: listTracks(db) });
});

app.get("/api/tracks/:slug/questions", (req, res, next) => {
  try {
    if (!getTrack(db, req.params.slug)) throw httpError(404, "Track not found");
    res.json({ questions: listQuestions(db, req.params.slug) });
  } catch (err) {
    next(err);
  }
});

app.get("/api/sessions", (_req, res) => {
  res.json({ sessions: listSessions(db) });
});

app.post("/api/sessions", (req, res, next) => {
  try {
    const trackSlug = req.body?.trackSlug;

    // Custom Topics track: { trackSlug: "custom-topics", customTopics: ["Kubernetes", ...] }
    if (trackSlug === CUSTOM_TRACK_SLUG) {
      const { topics, error } = normalizeTopics(req.body?.customTopics);
      if (error) throw httpError(400, error);
      const questions = generateCustomQuestions(topics);
      const created = createCustomSession(db, topics, questions);
      return res.status(201).json({ session: buildSession(created.id) });
    }

    if (!trackSlug || !getTrack(db, trackSlug)) throw httpError(400, "Unknown trackSlug");
    const id = createSession(db, trackSlug);
    res.status(201).json({ session: buildSession(id) });
  } catch (err) {
    next(err);
  }
});

app.get("/api/sessions/:id", (req, res, next) => {
  try {
    res.json({ session: buildSession(Number(req.params.id)) });
  } catch (err) {
    next(err);
  }
});

app.delete("/api/sessions/:id", (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!getSessionRow(db, id)) throw httpError(404, "Session not found");
    deleteSession(db, id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// Record or score an answer. Body: { questionId, transcript } or { questionId, simulate: true }
app.post("/api/sessions/:id/answers", (req, res, next) => {
  try {
    const sessionId = Number(req.params.id);
    if (!getSessionRow(db, sessionId)) throw httpError(404, "Session not found");

    const questionId = Number(req.body?.questionId);
    const question = questionId ? getQuestionRow(db, questionId) : null;
    if (!question) throw httpError(400, "Unknown questionId");

    const simulate = req.body?.simulate === true;
    let transcript = simulate ? question.sample : String(req.body?.transcript ?? "").trim();
    if (!transcript) throw httpError(400, "transcript is required");

    const score = scoreAnswer(question, transcript);

    upsertAnswer(db, {
      sessionId,
      questionId,
      transcript,
      overall: score.overall,
      technical: score.technical,
      structure: score.structure,
      matchedLabels: score.matchedLabels,
      matchedTerms: score.matchedTerms,
      coverage: score.coverage,
      revealed: false,
      feedback: score.feedback,
    });
    refreshSessionStats(db, sessionId);

    res.status(201).json({
      answer: {
        questionId,
        question: question.question,
        transcript,
        simulated: simulate,
        revealed: false,
        ...score,
      },
      session: buildSession(sessionId),
    });
  } catch (err) {
    next(err);
  }
});

// Reveal the verified model answer. Body: { questionId }
app.post("/api/sessions/:id/reveal", (req, res, next) => {
  try {
    const sessionId = Number(req.params.id);
    if (!getSessionRow(db, sessionId)) throw httpError(404, "Session not found");

    const questionId = Number(req.body?.questionId);
    const question = questionId ? getQuestionRow(db, questionId) : null;
    if (!question) throw httpError(400, "Unknown questionId");

    const allLabels = question.verifiedPoints.map((p) => p.label);
    const allTerms = question.verifiedPoints.map((p) => p.terms[0]);

    upsertAnswer(db, {
      sessionId,
      questionId,
      transcript: question.modelAnswer,
      overall: 100,
      technical: 100,
      structure: 100,
      matchedLabels: allLabels,
      matchedTerms: allTerms,
      coverage: 1,
      revealed: true,
      feedback: REVEAL_FEEDBACK,
    });
    refreshSessionStats(db, sessionId);

    res.json({
      revealed: {
        questionId,
        question: question.question,
        modelAnswer: question.modelAnswer,
        verifiedPoints: allLabels,
        overall: 100,
        technical: 100,
        structure: 100,
        totalPoints: allLabels.length,
        feedback: REVEAL_FEEDBACK,
      },
      session: buildSession(sessionId),
    });
  } catch (err) {
    next(err);
  }
});

app.post("/api/sessions/:id/finish", (req, res, next) => {
  try {
    const sessionId = Number(req.params.id);
    if (!getSessionRow(db, sessionId)) throw httpError(404, "Session not found");
    finishSession(db, sessionId);
    res.json({ session: buildSession(sessionId) });
  } catch (err) {
    next(err);
  }
});

app.get("/api/stats", (_req, res) => {
  res.json({ stats: getStats(db) });
});

// ---------- static frontend ----------

app.use(express.static(path.join(__dirname, "public")));

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || "Server error" });
});

app.listen(PORT, () => {
  console.log(`Mock Interview Simulator running at http://localhost:${PORT}`);
});
