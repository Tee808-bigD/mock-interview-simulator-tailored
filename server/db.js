import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const DB_PATH = process.env.DB_PATH || path.join(ROOT, "data", "interview.db");

export function openDb() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA foreign_keys = ON;");
  migrate(db);
  seed(db);
  return db;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tracks (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      position INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      track_slug TEXT NOT NULL REFERENCES tracks(slug) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      difficulty TEXT NOT NULL,
      question TEXT NOT NULL,
      model_answer TEXT NOT NULL,
      sample TEXT NOT NULL,
      verified_points TEXT NOT NULL,
      UNIQUE(track_slug, position)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      track_slug TEXT NOT NULL REFERENCES tracks(slug),
      created_at TEXT NOT NULL,
      finished_at TEXT,
      overall_score INTEGER,
      technical_score INTEGER,
      structure_score INTEGER,
      answered_count INTEGER NOT NULL DEFAULT 0,
      revealed_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES questions(id),
      transcript TEXT NOT NULL,
      overall INTEGER NOT NULL,
      technical INTEGER NOT NULL,
      structure INTEGER NOT NULL,
      matched_labels TEXT NOT NULL,
      matched_terms TEXT NOT NULL,
      coverage REAL NOT NULL,
      revealed INTEGER NOT NULL DEFAULT 0,
      feedback TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(session_id, question_id)
    );
  `);
}

function seed(db) {
  const count = db.prepare("SELECT COUNT(*) AS n FROM tracks").get().n;
  if (count > 0) return;

  const dataPath = path.join(__dirname, "data", "questions.json");
  const { tracks } = JSON.parse(fs.readFileSync(dataPath, "utf8"));

  const insertTrack = db.prepare("INSERT INTO tracks (slug, name, position) VALUES (?, ?, ?)");
  const insertQuestion = db.prepare(`
    INSERT INTO questions (track_slug, position, difficulty, question, model_answer, sample, verified_points)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN");
  try {
    tracks.forEach((track, ti) => {
      insertTrack.run(track.slug, track.name, ti);
      track.questions.forEach((q, qi) => {
        insertQuestion.run(
          track.slug,
          qi,
          q.difficulty || "Intermediate",
          q.q,
          q.modelAnswer,
          q.sample,
          JSON.stringify(q.verifiedPoints || [])
        );
      });
    });
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

// ---------- query helpers ----------

export const CUSTOM_TRACK_PREFIX = "custom-";

export function listTracks(db) {
  return db
    .prepare(
      `SELECT t.slug, t.name, COUNT(q.id) AS questionCount
       FROM tracks t LEFT JOIN questions q ON q.track_slug = t.slug
       WHERE t.slug NOT LIKE '${CUSTOM_TRACK_PREFIX}%'
       GROUP BY t.slug ORDER BY t.position`
    )
    .all();
}

export function getTrack(db, slug) {
  return db.prepare("SELECT slug, name FROM tracks WHERE slug = ?").get(slug) || null;
}

export function listQuestions(db, slug) {
  return db
    .prepare(
      `SELECT id, track_slug AS trackSlug, position, difficulty, question
       FROM questions WHERE track_slug = ? ORDER BY position`
    )
    .all(slug);
}

export function getQuestionRow(db, id) {
  const row = db
    .prepare(
      `SELECT id, track_slug AS trackSlug, position, difficulty, question,
              model_answer AS modelAnswer, sample, verified_points AS verifiedPoints
       FROM questions WHERE id = ?`
    )
    .get(id);
  if (!row) return null;
  row.verifiedPoints = JSON.parse(row.verifiedPoints);
  return row;
}

export function createSession(db, trackSlug) {
  const res = db
    .prepare("INSERT INTO sessions (track_slug, created_at) VALUES (?, ?)")
    .run(trackSlug, new Date().toISOString());
  return Number(res.lastInsertRowid);
}

// Create a session for custom topics. Each session gets its own hidden track
// (`custom-<uuid>`) so generated questions and history stay tied to that session.
export function createCustomSession(db, topics, questions) {
  const slug = `${CUSTOM_TRACK_PREFIX}${randomUUID()}`;
  const name = `Custom Topics: ${topics.join(", ")}`;

  db.exec("BEGIN");
  try {
    db.prepare("INSERT INTO tracks (slug, name, position) VALUES (?, ?, 100)").run(slug, name);
    const sessionRes = db
      .prepare("INSERT INTO sessions (track_slug, created_at) VALUES (?, ?)")
      .run(slug, new Date().toISOString());

    const insertQuestion = db.prepare(`
      INSERT INTO questions (track_slug, position, difficulty, question, model_answer, sample, verified_points)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    questions.forEach((q, qi) => {
      insertQuestion.run(
        slug,
        qi,
        q.difficulty || "Custom Topic",
        q.question,
        q.modelAnswer,
        q.sample,
        JSON.stringify(q.verifiedPoints || [])
      );
    });
    db.exec("COMMIT");
    return { id: Number(sessionRes.lastInsertRowid), trackSlug: slug, trackName: name };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function getSessionRow(db, id) {
  return db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) || null;
}

export function listAnswers(db, sessionId) {
  return db
    .prepare(
      `SELECT a.id, a.question_id AS questionId, a.transcript, a.overall, a.technical,
              a.structure, a.matched_labels AS matchedLabels, a.matched_terms AS matchedTerms,
              a.coverage, a.revealed, a.feedback, a.created_at AS createdAt,
              q.position, q.difficulty, q.question, q.model_answer AS modelAnswer
       FROM answers a JOIN questions q ON q.id = a.question_id
       WHERE a.session_id = ? ORDER BY q.position`
    )
    .all(sessionId)
    .map((a) => {
      const revealed = Boolean(a.revealed);
      return {
        ...a,
        revealed,
        // Model answer is only exposed once the candidate revealed it.
        modelAnswer: revealed ? a.modelAnswer : null,
        matchedLabels: JSON.parse(a.matchedLabels),
        matchedTerms: JSON.parse(a.matchedTerms),
      };
    });
}

export function upsertAnswer(db, answer) {
  db.prepare(
    `INSERT INTO answers
       (session_id, question_id, transcript, overall, technical, structure,
        matched_labels, matched_terms, coverage, revealed, feedback, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(session_id, question_id) DO UPDATE SET
       transcript = excluded.transcript,
       overall = excluded.overall,
       technical = excluded.technical,
       structure = excluded.structure,
       matched_labels = excluded.matched_labels,
       matched_terms = excluded.matched_terms,
       coverage = excluded.coverage,
       revealed = excluded.revealed,
       feedback = excluded.feedback,
       created_at = excluded.created_at`
  ).run(
    answer.sessionId,
    answer.questionId,
    answer.transcript,
    answer.overall,
    answer.technical,
    answer.structure,
    JSON.stringify(answer.matchedLabels),
    JSON.stringify(answer.matchedTerms),
    answer.coverage,
    answer.revealed ? 1 : 0,
    answer.feedback,
    new Date().toISOString()
  );
}

// Recompute session aggregate scores from stored answers.
export function refreshSessionStats(db, sessionId) {
  const agg = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN revealed = 0 THEN 1 ELSE 0 END) AS answered,
         SUM(CASE WHEN revealed = 1 THEN 1 ELSE 0 END) AS revealed,
         AVG(CASE WHEN revealed = 0 THEN overall END) AS overall,
         AVG(CASE WHEN revealed = 0 THEN technical END) AS technical,
         AVG(CASE WHEN revealed = 0 THEN structure END) AS structure
       FROM answers WHERE session_id = ?`
    )
    .get(sessionId);

  const round = (v) => (v == null ? null : Math.round(v));
  db.prepare(
    `UPDATE sessions SET overall_score = ?, technical_score = ?, structure_score = ?,
       answered_count = ?, revealed_count = ? WHERE id = ?`
  ).run(
    round(agg.overall),
    round(agg.technical),
    round(agg.structure),
    agg.answered || 0,
    agg.revealed || 0,
    sessionId
  );
  return agg;
}

export function finishSession(db, sessionId) {
  db.prepare("UPDATE sessions SET finished_at = ? WHERE id = ? AND finished_at IS NULL").run(
    new Date().toISOString(),
    sessionId
  );
}

export function deleteSession(db, sessionId) {
  const row = getSessionRow(db, sessionId);
  db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
  // Custom sessions own a hidden track and its generated questions. Remove them too.
  if (row && row.track_slug.startsWith(CUSTOM_TRACK_PREFIX)) {
    db.prepare("DELETE FROM questions WHERE track_slug = ?").run(row.track_slug);
    db.prepare("DELETE FROM tracks WHERE slug = ?").run(row.track_slug);
  }
}

export function listSessions(db, limit = 50) {
  return db
    .prepare(
      `SELECT s.id, s.track_slug AS trackSlug, t.name AS trackName, s.created_at AS createdAt,
              s.finished_at AS finishedAt, s.overall_score AS overallScore,
              s.technical_score AS technicalScore, s.structure_score AS structureScore,
              s.answered_count AS answeredCount, s.revealed_count AS revealedCount,
              (SELECT COUNT(*) FROM questions q WHERE q.track_slug = s.track_slug) AS questionCount
       FROM sessions s JOIN tracks t ON t.slug = s.track_slug
       ORDER BY s.id DESC LIMIT ?`
    )
    .all(limit);
}

export function getStats(db) {
  const totals = db
    .prepare(
      `SELECT COUNT(*) AS sessions,
              COUNT(DISTINCT track_slug) AS tracksPracticed,
              AVG(overall_score) AS avgOverall,
              MAX(overall_score) AS bestOverall,
              SUM(answered_count) AS answersGiven,
              SUM(revealed_count) AS reveals
       FROM sessions`
    )
    .get();

  const byTrack = db
    .prepare(
      `SELECT s.track_slug AS trackSlug, t.name AS trackName,
              COUNT(*) AS sessions, AVG(s.overall_score) AS avgOverall
       FROM sessions s JOIN tracks t ON t.slug = s.track_slug
       GROUP BY s.track_slug ORDER BY sessions DESC`
    )
    .all();

  const round = (v) => (v == null ? null : Math.round(v));
  return {
    sessions: totals.sessions,
    tracksPracticed: totals.tracksPracticed,
    avgOverall: round(totals.avgOverall),
    bestOverall: totals.bestOverall,
    answersGiven: totals.answersGiven || 0,
    reveals: totals.reveals || 0,
    byTrack: byTrack.map((t) => ({ ...t, avgOverall: round(t.avgOverall) })),
  };
}
