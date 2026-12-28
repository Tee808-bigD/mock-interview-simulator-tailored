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

// Custom topics (max 3)
const custom = await json("/api/sessions", {
  method: "POST",
  body: { trackSlug: "custom-topics", customTopics: ["Kubernetes", "GraphQL"] },
});
check("custom session creates 2 questions per topic", custom.status === 201 && custom.data.session.questions.length === 4);
const cs = custom.data.session;
check(
  "custom questions mention the topics",
  cs.questions[0].question.includes("Kubernetes") && cs.questions[2].question.includes("GraphQL")
);
check("custom model answer stays hidden", !("modelAnswer" in cs.questions[0]));
check("custom track name lists topics", cs.trackName === "Custom Topics: Kubernetes, GraphQL");

const customScored = await json(`/api/sessions/${cs.id}/answers`, {
  method: "POST",
  body: { questionId: cs.questions[0].id, simulate: true },
});
check(
  "custom simulated answer is scored",
  customScored.status === 201 && customScored.data.answer.overall > 70
);
const customRevealed = await json(`/api/sessions/${cs.id}/reveal`, {
  method: "POST",
  body: { questionId: cs.questions[1].id },
});
check(
  "custom reveal returns model answer + rubric",
  customRevealed.status === 200 &&
    customRevealed.data.revealed.modelAnswer.includes("Kubernetes") &&
    customRevealed.data.revealed.verifiedPoints.length === 6
);

const customHistory = await json("/api/sessions");
check(
  "history shows the custom session",
  customHistory.data.sessions.some((s) => s.id === cs.id && s.trackName.startsWith("Custom Topics:"))
);
const tracksAfter = await json("/api/tracks");
check("custom sessions do not leak into /api/tracks", tracksAfter.data.tracks.length === 3);

const tooMany = await json("/api/sessions", {
  method: "POST",
  body: { trackSlug: "custom-topics", customTopics: ["A", "B", "C", "D"] },
});
check("more than 3 custom topics returns 400", tooMany.status === 400);
const noTopics = await json("/api/sessions", {
  method: "POST",
  body: { trackSlug: "custom-topics", customTopics: [] },
});
check("no custom topics returns 400", noTopics.status === 400);
const dupTopics = await json("/api/sessions", {
  method: "POST",
  body: { trackSlug: "custom-topics", customTopics: ["React", " react "] },
});
check(
  "duplicate custom topics are merged",
  dupTopics.status === 201 && dupTopics.data.session.questions.length === 2
);

// Delete custom sessions + check hidden track cleanup
await json(`/api/sessions/${cs.id}`, { method: "DELETE" });
await json(`/api/sessions/${dupTopics.data.session.id}`, { method: "DELETE" });
const customGone = await json(`/api/sessions/${cs.id}`);
check("DELETE removes the custom session", customGone.status === 404);

console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
