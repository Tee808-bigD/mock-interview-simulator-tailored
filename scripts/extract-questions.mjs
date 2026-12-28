// One-off helper: pull the QUESTION_BANK literal out of the original HTML file
// and write it to server/data/questions.json.
import fs from "node:fs";
import path from "node:path";

const src = process.argv[2];
if (!src) {
  console.error("Usage: node scripts/extract-questions.mjs <path-to-html>");
  process.exit(1);
}

const html = fs.readFileSync(src, "utf8");
const start = html.indexOf("const QUESTION_BANK = ");
const end = html.indexOf("// State", start);
if (start === -1 || end === -1) {
  console.error("QUESTION_BANK not found in HTML.");
  process.exit(1);
}

const literal = html
  .slice(start + "const QUESTION_BANK = ".length, end)
  .trim()
  .replace(/;\s*$/, "");

const bank = new Function(`return (${literal})`)();

const TRACKS = {
  "software-engineering": "Software Engineering Expertise",
  "domain-systems": "Domain, Systems and Recent Practice",
  "programming-dev": "Programming and Software Development",
};

const out = {
  tracks: Object.entries(bank).map(([slug, questions]) => ({
    slug,
    name: TRACKS[slug] || slug,
    questions,
  })),
};

const dest = path.resolve("server/data/questions.json");
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out, null, 2) + "\n");
console.log(
  `Wrote ${dest}: ${out.tracks.length} tracks, ` +
    `${out.tracks.reduce((n, t) => n + t.questions.length, 0)} questions.`
);
