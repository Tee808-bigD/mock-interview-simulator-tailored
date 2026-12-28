// Creates the database file and loads the question bank if it is empty.
// Usage: npm run seed
import { openDb, listTracks } from "../server/db.js";

const db = openDb();
const tracks = listTracks(db);
console.log("Database is ready:");
for (const t of tracks) {
  console.log(`  - ${t.name} (${t.slug}): ${t.questionCount} questions`);
}
