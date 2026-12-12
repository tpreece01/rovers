// Figures for each anniversary edition, worked out from the results database as they stood on
// the anniversary day (5 November). A page for 1925 must not know what happened in 1926, so
// every figure here counts only games played before the edition's date.
//
// Templates get editions["1925"] (and "1950", "1975"), each with:
//   date, season, previousSeason        "1925-11-05", "1925-26", "1924-25"
//   current.played / current.toCome     this season's games so far, and those still to come
//   table, previousTable                the League table on the day, and last season's final one
//   league, faCup, all                  P W D L F A totals to date
//   bigWins, bigDefeats                 the five biggest League wins and defeats to date
//   seasons                             every completed League season, with its final record
//   divisions                           seasons spent in each tier (top flight = "First Division")
//   finalTables                         other final tables an edition asks for (its "extra" seasons)
//   burnley                             the record against Burnley in all competitions
//   opponents                           the five clubs played most often

import fs from "node:fs";
import path from "node:path";
import loadResults from "./results.js";

const EDITIONS = {
  "1925": { date: "1925-11-05", season: "1925-26", previousSeason: "1924-25" },
  "1950": { date: "1950-11-05", season: "1950-51", previousSeason: "1949-50" },
  "1975": { date: "1975-11-05", season: "1975-76", previousSeason: "1974-75" },
  // 5 November 2000 was a Sunday: the table is the one after Saturday's games.
  "2000": { date: "2000-11-05", tableDate: "2000-11-04", season: "2000-01", previousSeason: "1999-00", extra: ["1994-95"] },
};

function readTable(name) {
  const file = path.resolve("data", "tables", `${name}.csv`);
  if (!fs.existsSync(file)) return null;
  const [head, ...rows] = fs.readFileSync(file, "utf8").replace(/\r/g, "").trim().split("\n").map((l) => l.split(","));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, /^\d+$/.test(r[i]) ? Number(r[i]) : r[i]])));
}

function totals(games) {
  const t = { played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0 };
  for (const m of games) {
    t.played++;
    t.goals_for += m.goals_for;
    t.goals_against += m.goals_against;
    if (m.goals_for > m.goals_against) t.won++;
    else if (m.goals_for < m.goals_against) t.lost++;
    else t.drawn++;
  }
  return t;
}

export default function () {
  const { matches, seasons } = loadResults();
  const out = {};
  for (const [year, e] of Object.entries(EDITIONS)) {
    const before = matches.filter((m) => m.sortKey < e.date);
    const league = before.filter((m) => m.competition === "League");
    const margin = (m) => m.goals_for - m.goals_against;
    const byMargin = (sign) => [...league]
      .filter((m) => sign * margin(m) > 0)
      .sort((a, b) => sign * (margin(b) - margin(a)) || (b.goals_for + b.goals_against) - (a.goals_for + a.goals_against) || a.sortKey.localeCompare(b.sortKey))
      .slice(0, 5);
    const done = seasons.filter((s) => s.league && s.season < e.season && Number(s.league.played) > 0);
    const divisions = {};
    // Peacetime seasons only: the wartime regional leagues are not counted as divisions.
    // From 1992 the top division is the Premier League, and the old Second Division became the
    // First Division: count seasons by tier, not by name.
    const PEACETIME = ["Football League", "First Division", "Second Division", "Third Division", "Premier League"];
    for (const s of done) {
      // 1939-40 was abandoned after three games when war broke out; it is not counted as a season.
      if (s.season === "1939-40") continue;
      const tier = s.league.division === "Football League" || s.league.division === "Premier League" ? 1
        : s.league.division === "First Division" ? (s.season >= "1992-93" ? 2 : 1)
        : s.league.division === "Second Division" ? (s.season >= "1992-93" ? 3 : 2) : 3;
      const d = ["", "First Division", "Second Division", "Third Division"][tier];
      if (PEACETIME.includes(s.league.division)) divisions[d] = (divisions[d] || 0) + 1;
    }
    const counts = {};
    for (const m of before) counts[m.opponent] = (counts[m.opponent] || 0) + 1;
    const thisSeason = matches.filter((m) => m.season === e.season);
    out[year] = {
      ...e,
      current: {
        played: thisSeason.filter((m) => m.sortKey < e.date),
        // Only League fixtures are known in advance; later cup ties had not yet been drawn.
        toCome: thisSeason.filter((m) => m.sortKey >= e.date && m.competition === "League"),
      },
      table: readTable(`${e.season}_${e.tableDate || e.date}`),
      dayResults: readTable(`${e.season}_${e.tableDate || e.date}_results`),
      finalTables: Object.fromEntries((e.extra || []).map((s) => [s, readTable(`${s}_final`)])),
      previousTable: readTable(`${e.previousSeason}_final`),
      league: totals(league),
      faCup: totals(before.filter((m) => m.competition === "FA Cup")),
      all: totals(before),
      bigWins: byMargin(1),
      bigDefeats: byMargin(-1),
      seasons: done.map((s) => ({ season: s.season, ...s.league })),
      divisions,
      burnley: totals(before.filter((m) => m.opponent === "Burnley")),
      opponents: Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5),
    };
  }
  return out;
}
