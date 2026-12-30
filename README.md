# AI Mock Interview Simulator

Fullstack mock interview simulator built from a single-page HTML prototype.

- **Frontend:** the original dark UI (voice question prompt, webcam preview, timer, rubric drawer), now split into `public/index.html`, `public/styles.css` and `public/app.js`, and connected to a REST API.
- **Backend:** Node.js + Express (`server.js`) with SQLite storage (`server/db.js`, Node's built-in `node:sqlite`).
- **Scoring:** answers are scored on the server against per-question rubric keyword groups (`server/scoring.js`). The model answer is hidden until the candidate reveals it.
- **Persistence:** tracks, questions, sessions, answers and stats are stored in `data/interview.db` (created and seeded on first start).

## Requirements

- Node.js 22.5 or newer (uses built-in `node:sqlite`).
- A Chromium-based browser (Chrome or Edge) for live speech recognition. Other browsers can use the "Simulated voice transcript" button.

## Run

```bash
npm install
npm start
```

Open http://localhost:4000. To use port 4000: `PORT=4000 npm start`, then open http://localhost:4000.

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP port |
| `DB_PATH` | `data/interview.db` | SQLite database file |

## Run with Docker

The project includes a `Dockerfile` and a `docker-compose.yml`. You need Docker Desktop or Docker Engine with Compose.

```bash
docker compose up -d --build
```

Open http://localhost:3001. The SQLite database is kept in a named volume (`interview-data`) at `/app/data/interview.db`, so your sessions survive container restarts and rebuilds. The container always listens on port 4000 internally; Compose maps host port 3001 to it by default. To use another host port, set `PORT` before starting, for example `PORT=8080 docker compose up -d`, then open http://localhost:8080.

Useful commands:

- `docker compose logs -f` — show server logs.
- `docker compose restart` — restart the app (data is kept).
- `docker compose down` — stop and remove the container (data is kept).
- `docker compose down -v` — stop and also delete the data volume.

The container runs as the non-root `node` user and has a health check on `/api/health`.

Without Compose:

```bash
docker build -t mock-interview-simulator .
docker run -d -p 3000:3000 -v interview-data:/app/data --name mock-interview-simulator mock-interview-simulator
```

Scripts:

- `npm run dev` — start with file watch.
- `npm run seed` — create the database and load the question bank.
- `npm run smoke` — run API checks against a running server (default `http://localhost:4000`, override with `BASE_URL`).

## Features

- 3 interview tracks, 18 rubric-verified questions.
- Custom topics (maximum 3): add, remove or replace topics in the pre-interview screen or in the live controls bar. Duplicates and a 4th topic are rejected.
- A "Custom Topics" track appears in the track list once at least one topic is added. The server generates 2 rubric-verified questions and model answers per topic (6 points each), covering the topic plus trade-offs, security, observability, testing, rollout, scaling and troubleshooting.
- Changing topics during a custom interview starts a new custom session with the updated set. Custom topics are saved in `localStorage` and restored on reload.
- Start / change track creates a new server-side session.
- Record Answer: speaks the transcript via Web Speech API, scores it after a pause in speech.
- Simulated voice transcript: lets the server score a sample answer (demo / no-mic fallback).
- "I Don't Know — Say Correct Answer": reveals and speaks the verified model answer and rubric checklist.
- Scores (Overall, Technical Depth, Structure), instant feedback and matched/missed rubric chips.
- Finish & View Results: per-question breakdown.
- History: past sessions with aggregate stats, session detail, delete.
- Open sessions are resumed after a page reload (stored in `localStorage`).

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| GET | `/api/tracks` | List tracks with question counts |
| GET | `/api/tracks/:slug/questions` | Questions for a track (model answers hidden) |
| GET | `/api/sessions` | List sessions, newest first |
| POST | `/api/sessions` | Create a session: `{ trackSlug }` or `{ trackSlug: "custom-topics", customTopics: ["Topic A", "Topic B"] }` (1-3 topics) |
| GET | `/api/sessions/:id` | Session detail: questions, answers, scores |
| DELETE | `/api/sessions/:id` | Delete a session |
| POST | `/api/sessions/:id/answers` | Score an answer: `{ questionId, transcript }` or `{ questionId, simulate: true }` |
| POST | `/api/sessions/:id/reveal` | Reveal the verified model answer: `{ questionId }` |
| POST | `/api/sessions/:id/finish` | Mark the session finished |
| GET | `/api/stats` | Aggregate stats (sessions, averages, best score, answers) |

## System structure

```
Browser (public/)
  index.html   page layout: interviewer panel, candidate panel, scores, controls, modals
  styles.css   dark theme
  app.js       UI logic, Web Speech API (speech synthesis + recognition), webcam preview,
               timer, API calls, localStorage session resume
  beachBackdrop.js  animated beach canvas backdrop + optional photo backdrop panel
  favicon.svg  tab icon
        |
        |  HTTP (JSON REST + static files)
        v
Express server (server.js)
  - serves public/ as static files
  - REST API under /api/*
        |
        +--> server/scoring.js     scoreAnswer(question, transcript) -> score, matched/missed rubric points
        +--> server/customTopics.js  validates up to 3 custom topics and generates their rubric Q&A
        |
        v
server/db.js  (node:sqlite, file: data/interview.db)
  tracks     interview tracks (slug, title)
  questions  question text, difficulty, rubric keyword groups, hidden model answer, sample answer
  sessions   one row per interview run (track, status, created/finished timestamps)
  answers    one row per session + question (transcript, scores, reveal flag, timestamps)
             (a custom-topics session gets a hidden 'custom-<uuid>' track row and its own
              generated questions; both are removed when the session is deleted)
        ^
        |  seeded on first start from server/data/questions.json
```

Request flow for one answer:

1. `app.js` sends the transcript to `POST /api/sessions/:id/answers`.
2. `server.js` loads the question from SQLite and calls `scoreAnswer`.
3. The score and matched/missed rubric points are saved in `answers` and returned to the browser.
4. The model answer stays in the database until `POST /api/sessions/:id/reveal` is called.
5. `GET /api/sessions` and `/api/stats` read aggregates for the History and Results views.

## Project structure

```
server.js                      Express API + static hosting
server/db.js                   SQLite schema, seeding, queries
server/scoring.js              Rubric scoring logic
server/customTopics.js         Custom topics validation + generated rubric Q&A
server/data/questions.json     Question bank (extracted from the original HTML)
public/index.html              Page layout
public/styles.css              Styles
public/app.js                  Frontend logic and API client
public/beachBackdrop.js        Beach canvas backdrop + photo backdrop panel
public/favicon.svg             Browser tab icon
scripts/extract-questions.mjs  Rebuilds questions.json from the original HTML file
scripts/seed.mjs               Create/seed the database
scripts/smoke.mjs              API smoke test
package.json                   Scripts and the single dependency (express)
Dockerfile                     Container image (node:24-alpine, non-root, health check)
docker-compose.yml             One-command run with a persistent data volume
.dockerignore                  Files left out of the build context
data/                          SQLite database (gitignored, created at runtime)
```

To re-import the question bank from the original HTML file:

```bash
node scripts/extract-questions.mjs /path/to/deepseek_html_20261228_63357e.html
```
