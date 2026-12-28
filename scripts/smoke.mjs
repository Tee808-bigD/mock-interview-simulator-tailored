// API smoke test. Start the server first (npm start), then run: npm run smoke
const BASE = process.env.BASE_URL || "http://localhost:3000";

let failures = 0;
function check(name, cond, extra = "") {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failures++;
    console.log(`FAIL  ${name} ${extra}`);
  }
}

async function json(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json();
  return { status: res.status, data };
}

// Static frontend
const page = await fetch(BASE + "/");
const html = await page.text();
check("GET / serves the app", page.status === 200 && html.includes("app.js"));
const appJs = await fetch(BASE + "/app.js");
check("GET /app.js served", appJs.status === 200);

// Tracks
const tracks = await json("/api/tracks");
check("GET /api/tracks returns 3 tracks", tracks.data.tracks.length === 3);
const slug = tracks.data.tracks[0].slug;

// Create session
const created = await json("/api/sessions", {
  method: "POST",
  body: { trackSlug: slug },
});
check("POST /api/sessions creates a session", created.status === 201);
const session = created.data.session;
const q1 = session.questions[0];
check("session has 6 questions", session.questions.length === 6);
check("model answer is hidden in question list", !("modelAnswer" in q1));

// Score a simulated answer
const scored = await json(`/api/sessions/${session.id}/answers`, {
  method: "POST",
  body: { questionId: q1.id, simulate: true },
});
check(
  "POST answer scores the transcript",
  scored.status === 201 && scored.data.answer.overall > 80
);
check(
  "matched rubric points returned",
  scored.data.answer.matchedLabels.length > 0
);

// Reveal model answer
const revealed = await json(`/api/sessions/${session.id}/reveal`, {
  method: "POST",
  body: { questionId: session.questions[1].id },
});
check(
  "POST reveal returns model answer + rubric",
  revealed.status === 200 &&
    revealed.data.revealed.modelAnswer.length > 0 &&
    revealed.data.revealed.verifiedPoints.length > 0
);

// Finish session
const finished = await json(`/api/sessions/${session.id}/finish`, {
  method: "POST",
});
check(
  "POST finish sets finishedAt + aggregate score",
  finished.data.session.finishedAt != null &&
    finished.data.session.overallScore != null
);

// Session detail keeps model answer for revealed, hides it otherwise
const detail = await json(`/api/sessions/${session.id}`);
const revAns = detail.data.session.answers.find(
  (a) => a.questionId === session.questions[1].id
);
check("revealed answer exposes modelAnswer on reload", !!revAns?.modelAnswer);

// History + stats
const history = await json("/api/sessions");
check("GET /api/sessions lists the session", history.data.sessions.length >= 1);
const stats = await json("/api/stats");
check("GET /api/stats returns aggregates", stats.data.stats.sessions >= 1);

// Validation errors
const badTrack = await json("/api/sessions", {
  method: "POST",
  body: { trackSlug: "does-not-exist" },
});
check("unknown track returns 400", badTrack.status === 400);
const badSession = await json("/api/sessions/99999");
check("unknown session returns 404", badSession.status === 404);

// Clean up the test session
const deleted = await json(`/api/sessions/${session.id}`, { method: "DELETE" });
check("DELETE /api/sessions/:id removes session", deleted.status === 204);

console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
