// Loads the results database (data/matches/*.csv and data/seasons.csv) for the templates.
//
// Templates get:
//   results.matches            every match, oldest first
//   results.seasons            one entry per season, oldest first, each with its matches
//   results.bySeason["1900-01"] the same season entries, looked up by name

import fs from "node:fs";
import path from "node:path";

const DATA = path.resolve("data");

// A small CSV reader: handles quoted fields, commas and quotes inside them.
function readCsv(file) {
  const text = fs.readFileSync(file, "utf8").replace(/\r/g, "");
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.length > 1 || r[0]);
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const NUMBERS = ["goals_for", "goals_against", "played", "won", "drawn", "lost", "points"];

export default function () {
  const matchDir = path.join(DATA, "matches");
  const matches = fs.readdirSync(matchDir)
    .filter((f) => f.endsWith(".csv"))
    .flatMap((f) => readCsv(path.join(matchDir, f)));
  for (const m of matches) for (const k of NUMBERS) if (k in m && m[k] !== "") m[k] = Number(m[k]);
  // Matches without a known date (some cup finals) sort to the end of their season.
  const sortKey = (m) => m.date || `${Number(m.season.slice(0, 4)) + 1}-99`;
  matches.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));

  const summaries = Object.fromEntries(
    readCsv(path.join(DATA, "seasons.csv")).map((s) => [s.season, s]));

  const bySeason = {};
  for (const m of matches) {
    (bySeason[m.season] ??= { season: m.season, league: summaries[m.season] || null, matches: [] })
      .matches.push(m);
  }
  for (const [season, s] of Object.entries(summaries)) {
    bySeason[season] ??= { season, league: s, matches: [] };
  }
  const seasons = Object.values(bySeason).sort((a, b) => a.season.localeCompare(b.season));
  return { matches, seasons, bySeason };
}
