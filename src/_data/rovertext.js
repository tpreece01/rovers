// ROVERTEXT: the 1975 Centenary edition, built as a teletext service.
//
// Every page is a 40 x 25 character screen: a header row (drawn by the layout), 22 rows of
// content, a status row and a Fastext row. A page can have several subpages, which the set
// cycles through. Pages are written here in a small markup:
//
//   {r} {g} {y} {b} {m} {c} {w} {k}   foreground colour (red, green, yellow, blue, magenta,
//                                      cyan, white, black)
//   {R} {G} {Y} {B} {M} {C} {W} {K}   background colour, to the end of the row or the next change
//   {F} {S}                            flashing / steady
//   {?} ... {/?}                       concealed until REVEAL is pressed
//   {@123} ... {/@}                    a link to page 123
//
// Markup takes no room on the screen; everything else is one character cell. A row object
// { dh: "..." } is a double-height row and uses two screen rows. Mosaic (block) graphics are
// ordinary characters here: the Unicode sextants, which the Bedstead font draws as teletext
// mosaics. A row longer than 40 cells stops the build, so the screens are always true.
//
// Templates get rovertext.pages (one entry per page file) and rovertext.numbers (every page
// number in service, for the set's remote control).

import fs from "node:fs";
import path from "node:path";
import loadResults from "./results.js";
import loadEditions from "./editions.js";

const W = 40;
const BODY_ROWS = 22; // rows 1-22; row 23 is the status row, row 24 the Fastext row

// --- Markup ------------------------------------------------------------------------------

const FG = { k: 0, r: 1, g: 2, y: 3, b: 4, m: 5, c: 6, w: 7 };
const BG = { K: 0, R: 1, G: 2, Y: 3, B: 4, M: 5, C: 6, W: 7 };

const visible = (s) => s.replace(/\{[^}]*\}/g, "");
const len = (s) => [...visible(s)].length;
const padTo = (s, n) => s + " ".repeat(Math.max(0, n - len(s)));
const right = (s, n) => " ".repeat(Math.max(0, n - len(s))) + s;
const centre = (s, n = W) => padTo(" ".repeat(Math.max(0, Math.floor((n - len(s)) / 2))) + s, n);
const cut = (s, n) => ([...s].length > n ? [...s].slice(0, n).join("") : s);

const esc = (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c);

// Turn one row of markup into HTML: runs of cells with the same attributes become spans.
function renderRow(src, where) {
  const cells = [];
  let fg = 7, bg = 0, fl = false, cc = false, link = null;
  for (const part of src.split(/(\{[^}]*\})/)) {
    const t = part.match(/^\{(.*)\}$/);
    if (t) {
      const k = t[1];
      if (k in FG) fg = FG[k];
      else if (k in BG) bg = BG[k];
      else if (k === "F") fl = true;
      else if (k === "S") fl = false;
      else if (k === "?") cc = true;
      else if (k === "/?") cc = false;
      else if (k.startsWith("@")) link = k.slice(1);
      else if (k === "/@") link = null;
      else throw new Error(`ROVERTEXT: unknown markup {${k}} on ${where}`);
      continue;
    }
    for (const ch of part) cells.push({ ch, fg, bg, fl, cc, link });
  }
  if (cells.length > W) throw new Error(`ROVERTEXT: ${cells.length} cells on ${where}: "${visible(src)}"`);
  // The background colour runs on to the end of the row, as it does on a set.
  while (cells.length < W) cells.push({ ch: " ", fg, bg, fl: false, cc: false, link: null });
  let html = "", run = null;
  const close = () => {
    if (!run) return;
    const cls = `f${run.fg} b${run.bg}${run.fl ? " fl" : ""}${run.cc ? " cc" : ""}`;
    html += run.link
      ? `<a href="${run.link}.html" data-page="${run.link}" class="${cls}">${run.text}</a>`
      : `<span class="${cls}">${run.text}</span>`;
  };
  for (const c of cells) {
    if (run && run.fg === c.fg && run.bg === c.bg && run.fl === c.fl && run.cc === c.cc && run.link === c.link) {
      run.text += esc(c.ch);
    } else {
      close();
      run = { ...c, text: esc(c.ch) };
    }
  }
  close();
  return html;
}

const rowsUsed = (rows) => rows.reduce((n, r) => n + (typeof r === "object" ? 2 : 1), 0);

function renderRows(rows, where) {
  return rows.map((r, i) => (typeof r === "object"
    ? `<div class="row dh">${renderRow(r.dh, `${where} row ${i}`)}</div>`
    : `<div class="row">${renderRow(r, `${where} row ${i}`)}</div>`)).join("\n");
}

// --- Words -------------------------------------------------------------------------------

function wrap(text, width = W - 1) {
  const out = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (!line) line = word;
    else if (len(line) + 1 + len(word) <= width) line += " " + word;
    else { out.push(line); line = word; }
  }
  if (line) out.push(line);
  return out;
}
// A paragraph in one colour, each line starting one cell in (where a set keeps its colour code).
const para = (text, colour = "w") => [...wrap(text, W - 1).map((l) => `{${colour}}${l}`), ""];

// --- Mosaics -----------------------------------------------------------------------------

// The six blocks of a teletext mosaic cell, top-left first:  1 2 / 4 8 / 16 32.
function sextant(bits) {
  if (bits === 0) return " ";
  if (bits === 63) return "█";
  if (bits === 21) return "▌";
  if (bits === 42) return "▐";
  return String.fromCodePoint(0x1fb00 + bits - 1 - (bits > 21 ? 1 : 0) - (bits > 42 ? 1 : 0));
}

// A bitmap is an array of strings: "." is dark; "#" lit in the default colour; a colour
// letter lit in that colour. Each cell takes its most common colour.
function mosaic(bitmap, colour = "w") {
  const h = Math.ceil(bitmap.length / 3) * 3;
  const w = Math.ceil(Math.max(...bitmap.map((l) => l.length)) / 2) * 2;
  const px = (x, y) => {
    const c = (bitmap[y] || "")[x] || ".";
    return c === "." || c === " " ? null : c === "#" ? colour : c;
  };
  const rows = [];
  for (let y = 0; y < h; y += 3) {
    let s = "", current = null;
    for (let x = 0; x < w; x += 2) {
      let bits = 0;
      const count = {};
      [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]].forEach(([dx, dy], i) => {
        const c = px(x + dx, y + dy);
        if (c) { bits |= 1 << i; count[c] = (count[c] || 0) + 1; }
      });
      if (bits) {
        const c = Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
        if (c !== current) { s += `{${c}}`; current = c; }
      }
      s += sextant(bits);
    }
    rows.push(s);
  }
  return rows;
}

// A 5 x 6 block font for headlines in mosaic letters.
const FONT = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#"], B: ["####.", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", ".####"], D: ["####.", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "####.", "#....", "#....", "#####"], F: ["#####", "#....", "####.", "#....", "#....", "#...."],
  H: ["#...#", "#...#", "#####", "#...#", "#...#", "#...#"], I: ["#####", "..#..", "..#..", "..#..", "..#..", "#####"],
  L: ["#....", "#....", "#....", "#....", "#....", "#####"], M: ["#...#", "##.##", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#"], O: [".###.", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "####.", "#....", "#....", "#...."], R: ["####.", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", ".###.", "....#", "....#", "####."], T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", ".###."], V: ["#...#", "#...#", "#...#", ".#.#.", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"], X: ["#...#", ".#.#.", "..#..", "..#..", ".#.#.", "#...#"],
  Y: ["#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  0: [".###.", "#..##", "#.#.#", "##..#", "#...#", ".###."], 1: ["..#..", ".##..", "..#..", "..#..", "..#..", ".###."],
  5: ["#####", "#....", "####.", "....#", "....#", "####."], 7: ["#####", "....#", "...#.", "..#..", ".#...", ".#..."],
  8: [".###.", "#...#", ".###.", "#...#", "#...#", ".###."], 9: [".###.", "#...#", "#...#", ".####", "....#", ".###."],
  "-": [".....", ".....", "#####", ".....", ".....", "....."], " ": ["...", "...", "...", "...", "...", "..."],
};
function bigText(text, colour = "w") {
  const lines = ["", "", "", "", "", ""];
  [...text].forEach((ch, i) => {
    const g = FONT[ch];
    if (!g) throw new Error(`ROVERTEXT: no block letter for "${ch}"`);
    for (let r = 0; r < 6; r++) lines[r] += (i ? "." : "") + g[r];
  });
  return mosaic(lines, colour);
}

// The Lancashire rose of the club badge (adopted 1974): five red petals, a yellow heart,
// green barbs between the petals.
function roseBitmap(W = 18, H = 21) {
  const out = [];
  const cx = (W - 1) / 2, cy = (H - 1) / 2, R = H / 2;
  const ring = (k, offset) => -Math.PI / 2 + offset + (k * 2 * Math.PI) / 5;
  for (let y = 0; y < H; y++) {
    let line = "";
    for (let x = 0; x < W; x++) {
      // Sextant blocks are about 1.17 times wider than tall.
      const dx = (x - cx) * 1.17, dy = y - cy, r = Math.hypot(dx, dy);
      let c = ".";
      for (let k = 0; k < 5; k++) { // green barbs between the petals
        const t = ring(k, Math.PI / 5);
        if (Math.hypot(dx - Math.cos(t) * R * 0.8, dy - Math.sin(t) * R * 0.8) < R * 0.2) c = "g";
      }
      for (let k = 0; k < 5; k++) { // five red petals
        const t = ring(k, 0);
        if (Math.hypot(dx - Math.cos(t) * R * 0.52, dy - Math.sin(t) * R * 0.52) < R * 0.44) c = "r";
      }
      for (let k = 0; k < 5; k++) { // a dark line between each pair of petals
        const t = ring(k, Math.PI / 5);
        const along = dx * Math.cos(t) + dy * Math.sin(t), across = Math.abs(-dx * Math.sin(t) + dy * Math.cos(t));
        if (c === "r" && along > R * 0.3 && across < 0.75) c = ".";
      }
      if (r < R * 0.4 && r > R * 0.29) c = ".";
      if (r <= R * 0.29) c = "y"; // the seeded heart
      line += c;
    }
    out.push(line);
  }
  return out;
}

// A shirt in blue and white halves: blue on the wearer's left (the viewer's right).
const SHIRT = [
  "......wwwwww....bbbbbb......",
  "...wwwwwwwww....bbbbbbbbb...",
  ".wwwwwwwwwwww..bbbbbbbbbbbb.",
  "wwwwwwwwwwwwwwbbbbbbbbbbbbbb",
  "wwwwwwwwwwwwwwbbbbbbbbbbbbbb",
  "wwww.wwwwwwwwwbbbbbbbbb.bbbb",
  "www..wwwwwwwwwbbbbbbbbb..bbb",
  ".....wwwwwwwwwbbbbbbbbb.....",
  ".....wwwwwwwwwbbbbbbbbb.....",
  ".....wwwwwwwwwbbbbbbbbb.....",
  ".....wwwwwwwwwbbbbbbbbb.....",
  ".....wwwwwwwwwbbbbbbbbb.....",
  ".....wwwwwwwwwbbbbbbbbb.....",
  ".....wwwwwwwwwbbbbbbbbb.....",
  ".....wwwwwwwwwbbbbbbbbb.....",
];

// Ewood Park from above, for the ground page: white lines, drawn over a green background.
const PITCH = (() => {
  const w = 36, h = 24, rows = [];
  for (let y = 0; y < h; y++) {
    let s = "";
    for (let x = 0; x < w; x++) {
      const edge = y === 0 || y === h - 1 || x === 0 || x === w - 1;
      const half = x === w / 2;
      const circle = Math.abs(Math.hypot((x - w / 2) * 0.86, y - h / 2 + 0.5) - 4) < 0.6;
      const box = (x === 6 || x === w - 7) && y >= 6 && y <= h - 7 || (y === 6 || y === h - 7) && (x <= 6 || x >= w - 7);
      s += edge || half || circle || box ? "#" : ".";
    }
    rows.push(s);
  }
  return rows;
})();

// --- Football helpers ---------------------------------------------------------------------

const SHORT = {
  "Wolverhampton Wanderers": "Wolves", "West Bromwich Albion": "West Brom", "Brighton & Hove Albion": "Brighton",
  "Queens Park Rangers": "QPR", "Sheffield Wednesday": "Sheffield Wed", "Tottenham Hotspur": "Tottenham",
  "Nottingham Forest": "Nottm Forest", "Manchester United": "Manchester Utd", "Huddersfield Town": "Huddersfield",
  "Middlesbrough Ironopolis": "M'bro Ironopolis", "Accrington Stanley": "Accrington S", "Bolton Wanderers": "Bolton",
  "Preston North End": "Preston NE", "Newcastle United": "Newcastle", "Sheffield United": "Sheffield Utd",
  "West Ham United": "West Ham", "Leicester Fosse": "Leicester Fosse", "Glasgow Rangers": "Rangers",
  "Woolwich Arsenal": "Woolwich Arsenal", "Blackburn Rovers": "BLACKBURN", "Oldham Athletic": "Oldham",
  "Charlton Athletic": "Charlton", "Wigan Athletic": "Wigan", "Peterborough United": "Peterborough",
  "Southend United": "Southend", "Hereford United": "Hereford", "Colchester United": "Colchester",
  "Plymouth Argyle": "Plymouth", "Halifax Town": "Halifax", "Tranmere Rovers": "Tranmere",
  "Chesterfield": "Chesterfield", "Crystal Palace": "Crystal Palace", "Gillingham": "Gillingham",
  "Walsall": "Walsall", "Wrexham": "Wrexham", "Port Vale": "Port Vale", "Bury": "Bury",
};
const team = (name, n) => cut(SHORT[name] || name.replace(" United", " Utd").replace(" Athletic", " Ath"), n);

const ROUND_WORDS = { First: "1", Second: "2", Third: "3", Fourth: "4", Fifth: "5", Sixth: "6" };
function roundCode(round) {
  if (!round) return "";
  let r = round;
  const replay = /replay/i.test(r);
  let code;
  const word = r.match(/^(First|Second|Third|Fourth|Fifth|Sixth)/);
  if (/qualifying/i.test(r)) code = "Q";
  else if (word) code = ROUND_WORDS[word[1]];
  else if (/quarter/i.test(r)) code = "QF";
  else if (/semi/i.test(r)) code = "SF";
  else if (/final/i.test(r)) code = "F";
  else if (/group/i.test(r)) code = "G";
  else code = "";
  if (/first leg/i.test(r)) code += "a";
  if (/second leg/i.test(r)) code += "b";
  return code + (replay ? "R" : "");
}
const COMP = {
  "League": "", "FA Cup": "FA", "League Cup": "LC", "Lancashire Senior Cup": "LAN", "Charity Shield": "CS",
  "War Cup": "WC", "Anglo-Scottish Cup": "AS", "Full Members' Cup": "FM", "UEFA Cup": "UE",
  "European Cup": "EC", "Intertoto Cup": "IT", "League play-offs": "PO",
};
const compCode = (m) => (m.competition === "League" ? "" : cut((COMP[m.competition] ?? "CUP") + roundCode(m.round), 4));
const outcome = (m) => (m.goals_for > m.goals_against ? "W" : m.goals_for < m.goals_against ? "L" : "D");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dd = (iso) => (iso ? `${iso.slice(8, 10)} ${MON[Number(iso.slice(5, 7)) - 1]}` : "  --  ");
const dayName = (iso) => DAY[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const th = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
const seasonLabel = (s) => s; // "1911-12": teletext had no en dashes
const seasonPage = (s) => 300 + Number(s.slice(0, 4)) - 1875;
const seasonOf = (n) => `${1875 + n - 300}-${String((1876 + n - 300) % 100).padStart(2, "0")}`;

const RESULTS_HEAD = `{c}${padTo("DATE   V OPPONENTS", 27)}CUP  RESULT`;

// One line per match:  "16 Aug H Orient            LC1  D 1-1"
function resultLine(m, played = true) {
  const date = dd(m.date);
  const v = m.venue === "H" ? "H" : m.venue === "A" ? "A" : "N";
  const comp = compCode(m);
  const opp = team(m.opponent, 18);
  const cupColour = m.competition === "League" ? "w" : "c";
  let res;
  if (!played) res = "{w}  -  ";
  else {
    const o = outcome(m);
    const score = `${m.goals_for}-${m.goals_against}`;
    res = `{${o === "W" ? "g" : o === "L" ? "r" : "y"}}${o}${right(score, 5)}`;
  }
  return `{c}${date}{w} ${v} {${cupColour}}${padTo(opp, 18)}{c}${padTo(comp, 4)} ${res}`;
}

function tableRows(rows, highlight = "Blackburn Rovers") {
  const out = [`{c}    ${padTo("", 14)}  P  W  D  L   F  A Pt`];
  for (const r of rows) {
    const ours = r.club === highlight;
    const line = `${right(String(r.position), 3)} ${padTo(team(r.club, 14), 14)}${right(String(r.played), 3)}${right(String(r.won), 3)}${right(String(r.drawn), 3)}${right(String(r.lost), 3)}${right(String(r.goals_for), 4)}${right(String(r.goals_against), 3)}${right(String(r.points), 3)}`;
    out.push(ours ? `{Y}{b}${line}` : `{w}${line}`);
  }
  return out;
}

// --- Page assembly ------------------------------------------------------------------------

const SECTION_BG = { news: "R", sport: "B", history: "M", data: "B", shop: "G", help: "C" };

function titleBar(text, kind = "sport") {
  const bg = SECTION_BG[kind];
  const fgLogo = bg === "Y" || bg === "C" || bg === "G" ? "k" : "y";
  return [{ dh: `{${bg}}{${fgLogo}} ROVERTEXT {w}${padTo(text.toUpperCase(), 28)}` }, rule(kind === "news" ? "r" : "c")];
}
function rule(colour = "c") {
  return `{${colour}}` + sextant(3 + 12 * 0).repeat(W);
}

function paginate(body, room) {
  const subs = [];
  let cur = [];
  for (const r of body) {
    if (r === "\f") { if (cur.length) subs.push(cur); cur = []; continue; }
    if (rowsUsed([...cur, r]) > room) {
      // Do not start a subpage with a blank line.
      subs.push(cur);
      cur = r === "" ? [] : [r];
    } else cur.push(r);
  }
  while (cur.length && cur[cur.length - 1] === "") cur.pop();
  if (cur.length || !subs.length) subs.push(cur);
  return subs.map((s) => { while (s.length && s[s.length - 1] === "") s.pop(); return s; });
}

const pages = [];
function page({ num, title, desc, head, body, subs, fast, status }) {
  const room = BODY_ROWS - rowsUsed(head);
  const chunks = subs || paginate(body, room);
  const n = chunks.length;
  const rendered = chunks.map((chunk, i) => {
    if (rowsUsed(chunk) > room) throw new Error(`ROVERTEXT: page ${num} subpage ${i + 1} is too long`);
    const rows = [...head, ...chunk];
    while (rowsUsed(rows) < BODY_ROWS) rows.push("");
    rows.push(n > 1
      ? `{c}${padTo(status || "", 33)}{w}${right(`${i + 1}/${n}`, 7)}`
      : `{c}${padTo(status || "", 40)}`);
    return renderRows(rows, `page ${num}.${i + 1}`);
  });
  const f = fast || [["Index", 100], ["Seasons", 200], ["Today", 102], ["News", 101]];
  const colours = ["r", "g", "y", "c"];
  const fastRow = f.map(([label, to], i) => `{@${to}}{${colours[i]}}${padTo(cut(label, 9), 10)}{/@}`).join("");
  pages.push({
    num,
    file: `${num}.html`,
    title,
    desc,
    subs: rendered,
    fastext: renderRow(fastRow, `page ${num} fastext`),
    fastKeys: f.map(([, to]) => to),
  });
}

// --- The service -------------------------------------------------------------------------

export default function () {
  pages.length = 0;
  const { matches, seasons, bySeason } = loadResults();
  const e = loadEditions()["1975"];
  const ours = e.table.find((r) => r.club === "Blackburn Rovers");
  const lastGame = e.current.played[e.current.played.length - 1];
  const nextGame = e.current.toCome[0];
  const lastSeason = e.previousTable;
  const champs = lastSeason.find((r) => r.club === "Blackburn Rovers");
  const pos = (club) => e.table.find((r) => r.club === club)?.position;
  const status100 = "THE CENTENARY SERVICE 1875-1975";

  // ---- P100 Index
  {
    const logo = bigText("ROVERTEXT", "y").map((r) => `{B} ${r}`);
    const rose = mosaic(roseBitmap());
    const menu = [
      ["Centenary news", 101], ["Rovers 1 Hull City 0", 102], ["Fixtures and results", 103],
      ["Second Division table", 104], ["Champions 1974-75", 110], ["100 years of the Rovers", 120],
      ["Honours", 130], ["The squad", 140], ["Bryan Douglas", 141], ["Rovers greats", 142],
      ["Managers", 150], ["Ewood Park", 160], ["Colours and badge", 170], ["Records", 180],
      ["Centenary quiz", 190], ["Club shop", 195], ["Every season, 1875-1975", 200],
      ["How to use ROVERTEXT", 199],
    ];
    const body = [
      ...logo,
      `{y}${centre("BLACKBURN ROVERS FOOTBALL CLUB", 40)}`,
      `{F}{w}${centre("* 100 YEARS: 5 NOVEMBER 1875-1975 *", 40)}`,
    ];
    menu.forEach(([label, n], i) => {
      const dots = ".".repeat(Math.max(1, 27 - label.length - 4));
      const item = `{@${n}}{w}${label}{b}${dots}{y}${n}{/@}`;
      const art = rose[i - 1] ?? "";
      body.push(`${padTo(" " + item, 29)}${art ? " " + art : ""}`);
    });
    page({
      num: 100, title: "Index", desc: "ROVERTEXT, the Blackburn Rovers centenary teletext service, 5 November 1975: index.",
      head: [], body, status: status100,
      fast: [["News", 101], ["Results", 103], ["History", 120], ["Seasons", 200]],
    });
  }

  // ---- P101 Centenary news
  {
    const head = titleBar("Centenary News", "news");
    const subs = [
      [
        { dh: `{y}ROVERS ARE 100 TODAY` },
        ...para("Blackburn Rovers Football Club is one hundred years old today."),
        ...para("The club was formed on 5 November 1875 at a meeting at the St Leger Hotel, called by two young men of the town, John Lewis and Arthur Constantine."),
        ...para("In its first century the club has won the FA Cup six times, the League Championship twice and the Third Division title last season, and was one of the twelve founders of the Football League in 1888.", "c"),
        `{y}History: {@120}{w}page 120{/@}  {y}Honours: {@130}{w}page 130{/@}`,
      ],
      [
        { dh: `{y}HAPPY BIRTHDAY, FAZ` },
        ...para("The club is not the only one with a birthday today. Defender Derek Fazackerley is 24."),
        ...para("Fazackerley was born on 5 November 1951, the club's 76th birthday. He came through the Rovers' youth teams and has been a first-team player since 1969.", "c"),
        `{y}The squad: {@140}{w}page 140{/@}`,
      ],
      [
        { dh: `{y}THE NEW MAN AT EWOOD` },
        ...para("Jim Smith, 35, is in his first season as manager. He came from Colchester United in June, after Gordon Lee left for Newcastle United."),
        ...para(`Lee had been at Ewood since January 1974 and took the Rovers to the Third Division title in his only full season. Smith's side are ${th(ours.position)} in the Second Division after ${ours.played} games.`, "c"),
        `{y}Managers since 1884: {@150}{w}page 150{/@}`,
      ],
    ];
    page({ num: 101, title: "Centenary news", desc: "ROVERTEXT page 101: centenary news, 5 November 1975.", head, subs, status: "CENTENARY NEWS" });
  }

  // ---- P102 Last night's result and the next game
  {
    const head = titleBar("Last Night", "sport");
    const others = e.dayResults.filter((r) => r.home !== "Blackburn Rovers" && r.away !== "Blackburn Rovers");
    const body = [
      `{w}${dayName(lastGame.date)} ${dd(lastGame.date)}, Ewood Park`,
      { dh: `{y}ROVERS ${lastGame.goals_for}  ${team(lastGame.opponent, 20).toUpperCase()} ${lastGame.goals_against}` },
      ...para(`The Rovers celebrated the eve of their centenary with a home win over ${lastGame.opponent}, only their ${th(e.current.played.filter((m) => m.competition === "League" && outcome(m) === "W").length)} League win of the season. They are now ${th(ours.position)} in the Second Division with ${ours.points} points from ${ours.played} games.`),
      `{c}OTHER DIVISION TWO RESULTS`,
      ...others.map((r) => `{w}${padTo(team(r.home, 15), 15)} ${r.home_goals}  ${padTo(team(r.away, 15), 15)} ${r.away_goals}`),
      "",
      `{y}NEXT: {w}${dayName(nextGame.date)} ${dd(nextGame.date)}, ${nextGame.venue === "H" ? "home" : "away"}`,
      `{w}v ${nextGame.opponent}, ${th(pos(nextGame.opponent))} in the table.`,
    ];
    page({ num: 102, title: "Last night: Rovers 1 Hull City 0", desc: "ROVERTEXT page 102: Blackburn Rovers 1, Hull City 0, Tuesday 4 November 1975.", head, body, status: "TABLE 104   FIXTURES 103",
      fast: [["Fixtures", 103], ["Table", 104], ["News", 101], ["Index", 100]] });
  }

  // ---- P103 Fixtures and results 1975-76
  {
    const head = [...titleBar("Fixtures 1975-76", "sport"), RESULTS_HEAD];
    const body = [
      ...e.current.played.map((m) => resultLine(m, true)),
      `{Y}{b}${padTo(" FIXTURES TO COME", 39)}`,
      ...e.current.toCome.map((m) => resultLine(m, false)),
    ];
    page({ num: 103, title: "Fixtures and results 1975-76", desc: "ROVERTEXT page 103: Blackburn Rovers fixtures and results, 1975-76, to 5 November 1975.", head, body,
      status: "AS=ANGLO-SCOT LC=LGE CUP",
      fast: [["Table", 104], ["Last nite", 102], ["Seasons", 200], ["Index", 100]] });
  }

  // ---- P104 Second Division table
  {
    const head = titleBar("Division Two", "sport");
    const rows = tableRows(e.table);
    const half = Math.ceil(e.table.length / 2);
    const subs = [
      [`{w}After Tuesday 4 November 1975`, ...rows.slice(0, half + 1)],
      [`{w}After Tuesday 4 November 1975`, rows[0], ...rows.slice(half + 1)],
    ];
    page({ num: 104, title: "Second Division table", desc: "ROVERTEXT page 104: the Second Division table on 5 November 1975.", head, subs, status: "2 PTS FOR A WIN",
      fast: [["Fixtures", 103], ["Last nite", 102], ["1974-75", 110], ["Index", 100]] });
  }

  // ---- P110 Champions 1974-75
  {
    const head = titleBar("Champions 1974-75", "sport");
    const rows = tableRows(lastSeason);
    const s = bySeason["1974-75"];
    const story = [
      { dh: `{y}THIRD DIVISION CHAMPIONS` },
      ...para(`Gordon Lee's Rovers won the Third Division last season, two divisions below where they began the decade. They played ${champs.played}, won ${champs.won}, drew ${champs.drawn} and lost only ${champs.lost}, scoring ${champs.goals_for} goals and finishing with ${champs.points} points.`),
      ...para("The midfield partnership of Stuart Metcalfe and Tony Parkes was the heart of the side, with Ken Beamish and Don Martin among the goals.", "c"),
      `{y}All the results: {@${seasonPage("1974-75")}}{w}page ${seasonPage("1974-75")}{/@}`,
    ];
    const subs = [story, [`{w}Final table, Division Three`, ...rows.slice(0, 13)], [`{w}Final table, Division Three`, rows[0], ...rows.slice(13)]];
    page({ num: 110, title: "Champions 1974-75", desc: "ROVERTEXT page 110: Blackburn Rovers, Third Division champions 1974-75.", head, subs, status: "CHAMPIONS 1974-75",
      fast: [["Results", seasonPage("1974-75")], ["Honours", 130], ["This year", 104], ["Index", 100]] });
  }

  // ---- P120 A hundred years
  {
    const head = titleBar("100 Years", "history");
    const final1928 = matches.find((m) => m.competition === "FA Cup" && m.season === "1927-28" && m.round === "Final");
    const final1960 = matches.find((m) => m.competition === "FA Cup" && m.season === "1959-60" && m.round === "Final");
    const body = [
      `{y}1875-1884  BEGINNINGS`,
      ...para("Founded at the St Leger Hotel by John Lewis and Arthur Constantine. The Rovers played at Oozehead, Pleasington and Alexandra Meadows before settling at Leamington Road. In 1882 they became the first northern club to reach the FA Cup final, losing 1-0 to Old Etonians."),
      "\f",
      `{y}1884-1891  THE CUP FIGHTERS`,
      ...para("The FA Cup was won three years running, 1884-1886, and twice more in 1890 and 1891. William Townley scored the first hat-trick in a Cup final in 1890. The club was a founder of the Football League in 1888 and moved to Ewood Park in 1890."),
      "\f",
      `{y}1891-1915  CHAMPIONS`,
      ...para("After lean years, the club was rebuilt around Bob Crompton, a Blackburn-born full-back who won 41 England caps. With Jock Simpson, Danny Shea and Eddie Latheron, the Rovers were League champions in 1911-12 and 1913-14."),
      "\f",
      `{y}1915-1939  WEMBLEY AND AFTER`,
      ...para(`Ted Harper scored 43 League goals in 1925-26. In 1928 the Rovers beat ${final1928.opponent} ${final1928.goals_for}-${final1928.goals_against} at Wembley for their sixth FA Cup. In 1936 they were relegated for the first time, and in 1939 they won the Second Division under Crompton.`),
      "\f",
      `{y}1939-1958  WAR AND THE SECOND DIVISION`,
      ...para("The Rovers lost the 1940 War Cup final to West Ham at Wembley. Relegated again in 1948, they spent ten seasons in the Second Division. Tommy Briggs scored seven against Bristol Rovers in 1955, and Johnny Carey's side won promotion in 1958."),
      "\f",
      `{y}1958-1975  DOUGLAS, CLAYTON AND BACK`,
      ...para(`Bryan Douglas and Ronnie Clayton both played for England. The Rovers reached the 1960 FA Cup final but lost ${final1960.goals_for}-${final1960.goals_against} to ${final1960.opponent}, after Dave Whelan broke his leg. Relegation followed in 1966 and 1971, before last season's Third Division title.`),
    ];
    page({ num: 120, title: "100 years of the Rovers", desc: "ROVERTEXT page 120: a hundred years of Blackburn Rovers, 1875-1975.", head, body, status: "SEASONS 200   HONOURS 130",
      fast: [["Honours", 130], ["Seasons", 200], ["Greats", 142], ["Index", 100]] });
  }

  // ---- P130 Honours
  {
    const head = titleBar("Honours", "history");
    const cupWins = matches.filter((m) => m.sortKey < e.date && m.competition === "FA Cup" && /^Final/.test(m.round) && outcome(m) === "W").map((m) => m.date.slice(0, 4));
    const champSeasons = seasons.filter((s) => s.league?.position === "1" && s.season < "1975-76");
    const lanc = [...new Set(matches.filter((m) => m.competition === "Lancashire Senior Cup" && m.sortKey < e.date && outcome(m) === "W").map((m) => m.season))];
    const body = [
      `{y}FA CUP WINNERS`, `{w} ${cupWins.join("  ")}`, "",
      `{y}LEAGUE CHAMPIONS`,
      ...champSeasons.filter((s) => /First|Football League/.test(s.league.division)).map((s) => `{w} ${s.season}  First Division`),
      `{y}DIVISION TWO CHAMPIONS`,
      ...champSeasons.filter((s) => /Second/.test(s.league.division)).map((s) => `{w} ${s.season}`),
      `{y}DIVISION THREE CHAMPIONS`,
      ...champSeasons.filter((s) => /Third/.test(s.league.division)).map((s) => `{w} ${s.season}`),
      `{y}CHARITY SHIELD {w}1912`,
      `{y}FA CUP RUNNERS-UP {w}1882  1960`,
      "\f",
      `{y}LANCASHIRE CUP WINNERS`,
      ...wrap(lanc.join("  "), 39).map((l) => `{w}${l}`),
      "",
      `{c}Lancashire Cup finals as far as our`,
      `{c}records go.`,
    ];
    page({ num: 130, title: "Honours", desc: "ROVERTEXT page 130: Blackburn Rovers honours, 1875-1975.", head, body, status: "HISTORY 120",
      fast: [["History", 120], ["Records", 180], ["Seasons", 200], ["Index", 100]] });
  }

  // ---- P140 The squad
  {
    const head = titleBar("The Squad", "sport");
    const players = [
      ["Roger Jones", "Goalkeeper"], ["Kevin Hird", "Defender"], ["Mick Heaton", "Defender"],
      ["Derek Fazackerley", "Defender"], ["Graham Hawkins", "Defender"], ["John Waddington", ""],
      ["John Bailey", "Defender"], ["Stuart Metcalfe", "Midfield"], ["Tony Parkes", "Midfield"],
      ["Ken Beamish", "Forward"], ["Don Martin", "Forward"],
    ];
    const body = [
      `{w}Some of Jim Smith's players this season:`,
      "",
      ...players.map(([n, p]) => `{y}${padTo(n, 20)}{c}${p}`),
      "",
      ...para("Ken Beamish joined from Brighton for 25,000 pounds in May 1974. Don Martin cost 36,000 pounds from Northampton. Metcalfe and Fazackerley came up through the club.", "w"),
    ];
    page({ num: 140, title: "The squad", desc: "ROVERTEXT page 140: Blackburn Rovers players, 1975-76.", head, body, status: "MANAGER JIM SMITH",
      fast: [["Douglas", 141], ["Greats", 142], ["Fixtures", 103], ["Index", 100]] });
  }

  // ---- P141 Bryan Douglas, with a mosaic picture
  {
    const bitmap = fs.readFileSync(path.resolve("src/1975/mosaics/douglas.txt"), "utf8").trim().split("\n");
    const pic = mosaic(bitmap, "w");
    const head = titleBar("Rovers Greats", "history");
    const picture = pic.map((r, i) => {
      const caption = [
        "{y}BRYAN", "{y}DOUGLAS", "", "{w}Outside", "{w}right", "", "{c}1954-1969", "", "{w}438 League", "{w}games,", "{w}100 goals", "", "{w}36 England", "{w}caps",
      ][i] || "";
      return `{B}${r}{K} ${caption}`;
    });
    const subs = [
      picture,
      [
        { dh: `{y}BRYAN DOUGLAS` },
        ...para("A Blackburn lad, born a few hundred yards from the Darwen End, Douglas spent his whole career at Ewood. He played 438 League games for the Rovers from 1954 to 1969 and scored 100 goals."),
        ...para("A clever, dribbling winger, he won 36 England caps and played in every England match at the World Cups of 1958 and 1962.", "c"),
        `{w}Picture: England team photo, 1959.`,
      ],
    ];
    page({ num: 141, title: "Bryan Douglas", desc: "ROVERTEXT page 141: Bryan Douglas, with a teletext mosaic picture.", head, subs, status: "ROVERS GREATS",
      fast: [["Greats", 142], ["Squad", 140], ["Records", 180], ["Index", 100]] });
  }

  // ---- P142 Rovers greats
  {
    const head = titleBar("Rovers Greats", "history");
    const greats = [
      ["BOB CROMPTON", "1896-1920", "Blackburn-born right-back, captain of the champions of 1912 and 1914, 41 England caps. He managed the club to the FA Cup in 1928 and the Second Division title in 1939, and died in 1941 while still in charge."],
      ["JIMMY FORREST", "1883-1895", "A Blackburn half-back who won the FA Cup five times with the Rovers."],
      ["TED HARPER", "1923-1927", "Centre-forward. His 43 League goals in 1925-26 are still the club record."],
      ["BILL ECKERSLEY", "1947-1961", "Left-back. Won his first England cap at the 1950 World Cup while a Second Division player."],
      ["TOMMY BRIGGS", "1952-1957", "Centre-forward. Scored 140 goals in 194 games, seven of them against Bristol Rovers in one match in 1955."],
      ["RONNIE CLAYTON", "1950-1969", "Wing-half, born in Preston. Spent his whole League career at Ewood and won 35 England caps, five as captain."],
    ];
    const body = [];
    greats.forEach(([name, years, text]) => {
      body.push(`{y}${padTo(name, 26)}{c}${right(years, 13)}`, ...para(text, "w"));
    });
    page({ num: 142, title: "Rovers greats", desc: "ROVERTEXT page 142: the greatest Blackburn Rovers players of the first hundred years.", head, body, status: "BRYAN DOUGLAS 141",
      fast: [["Douglas", 141], ["Squad", 140], ["History", 120], ["Index", 100]] });
  }

  // ---- P150 Managers
  {
    const head = titleBar("Managers", "history");
    const managers = [
      ["James Fielding", "1884-1887", "FA Cup x3"], ["Thomas Mitchell", "1887-1896", "FA Cup x2"],
      ["Joseph Walmsley", "1896-1903", ""], ["Robert Middleton", "1903-1922", "Champions x2"],
      ["Jack Carr", "1922-1926", ""], ["Bob Crompton", "1926-1931", "FA Cup 1928"],
      ["Arthur Barritt", "1931-1936", ""], ["Reg Taylor", "1936-1938", ""],
      ["Bob Crompton", "1938-1941", "Div 2 1939"], ["Eddie Hapgood", "1944-1947", ""],
      ["Will Scott", "1947", ""], ["Jack Bruton", "1947-1949", ""],
      ["Jackie Bestall", "1949-1953", ""], ["Johnny Carey", "1953-1958", "Promoted 1958"],
      ["Dally Duncan", "1958-1960", ""], ["Jack Marshall", "1960-1967", ""],
      ["Eddie Quigley", "1967-1970", ""], ["Johnny Carey", "1970-1971", ""],
      ["Ken Furphy", "1971-1973", ""], ["Gordon Lee", "1974-1975", "Div 3 1975"],
      ["Jim Smith", "1975-", ""],
    ];
    const body = managers.map(([n, y, h]) => `{w}${padTo(n, 17)}{c}${padTo(y, 10)}{y}${h}`);
    body.splice(11, 0, "\f");
    page({ num: 150, title: "Managers", desc: "ROVERTEXT page 150: Blackburn Rovers managers, 1884-1975.", head,
      body: [`{w}Secretaries and managers since 1884:`, "", ...body], status: "THE NEW MAN: 101",
      fast: [["News", 101], ["History", 120], ["Honours", 130], ["Index", 100]] });
  }

  // ---- P160 Ewood Park
  {
    const head = titleBar("Ewood Park", "sport");
    const plan = mosaic(PITCH, "w");
    const picture = [
      `{c}${centre("RIVERSIDE STAND", 40)}`,
      ...plan.map((r, i) => {
        const left = i === 2 ? "{c}DAR" : i === 3 ? "{c}WEN" : i === 4 ? "{c}END" : "   ";
        const rightLabel = i === 2 ? "{c}BLACK" : i === 3 ? "{c}BURN" : i === 4 ? "{c}END" : "";
        return ` ${left}{G}${r}{K}${rightLabel}`;
      }),
      `{c}${centre("NUTTALL STREET STAND", 40)}`,
    ];
    const facts = [
      ...para("Home of the Rovers since 1890. The club bought the freehold in 1893."),
      `{y}1903 {w}Darwen End roofed`,
      `{y}1907 {w}Nuttall Street Stand opened`,
      `{y}1913 {w}Riverside Stand built`,
      `{y}1928 {w}Blackburn End terraced`,
      `{y}1958 {w}Floodlights: first used for a`,
      `{w}     friendly against Werder Bremen`,
      `{y}1960 {w}Blackburn End roofed after the`,
      `{w}     run to the FA Cup final`,
      "",
      `{c}RECORD CROWD`,
      `{w}61,783 v Bolton Wanderers, FA Cup`,
      `{w}sixth round, 2 March 1929`,
    ];
    page({ num: 160, title: "Ewood Park", desc: "ROVERTEXT page 160: Ewood Park, home of Blackburn Rovers since 1890.", head, subs: [picture, facts], status: "EWOOD PARK, BLACKBURN",
      fast: [["Colours", 170], ["Records", 180], ["History", 120], ["Index", 100]] });
  }

  // ---- P170 Colours and badge
  {
    const head = titleBar("Colours & Badge", "sport");
    const shirt = mosaic(SHIRT);
    const rose = mosaic(roseBitmap());
    const art = [];
    for (let i = 0; i < Math.max(shirt.length, rose.length); i++) art.push(`  ${padTo(shirt[i] || "", 16)}      ${rose[i] || ""}`);
    const subs = [
      [
        ...art,
        `{w}  HALVES SINCE 1875     THE ROSE, 1974`,
        "",
        ...para("The Rovers have played in blue and white halves since the club began. Since 1946 the blue half has been on the wearer's left."),
        ...para("Last season the club adopted a new badge: the red rose of Lancashire, with the letters B.R.F.C.", "c"),
      ],
    ];
    page({ num: 170, title: "Colours and badge", desc: "ROVERTEXT page 170: Blackburn Rovers' blue and white halves and the Lancashire rose badge.", head, subs, status: "BLUE AND WHITE",
      fast: [["Shop", 195], ["Ewood", 160], ["History", 120], ["Index", 100]] });
  }

  // ---- P180 Records
  {
    const head = titleBar("Records", "data");
    const line = (m) => `{w}${padTo(team(m.opponent, 18), 18)}{c}${m.venue === "H" ? "home" : "away"} ${m.date.slice(0, 4)} {y}${right(`${m.goals_for}-${m.goals_against}`, 5)}`;
    const body = [
      `{y}BIGGEST LEAGUE WINS`, ...e.bigWins.map(line), "",
      `{y}HEAVIEST LEAGUE DEFEATS`, ...e.bigDefeats.map(line), "",
      `{y}MOST LEAGUE GOALS IN A SEASON`,
      `{w}Ted Harper, 43, 1925-26`,
      `{y}MOST GOALS IN A MATCH`,
      `{w}Tommy Briggs, 7 v Bristol Rovers, 1955`,
      "\f",
      `{y}LEAGUE RECORD, 1888 TO TODAY`,
      `{w}Played ${e.league.played}  Won ${e.league.won}  Drawn ${e.league.drawn}`,
      `{w}Lost ${e.league.lost}  Goals ${e.league.goals_for}-${e.league.goals_against}`,
      `{w}Seasons: Div 1 ${e.divisions["First Division"]}, Div 2 ${e.divisions["Second Division"]}, Div 3 ${e.divisions["Third Division"]}`,
      "",
      `{y}FA CUP {w}Played ${e.faCup.played}  Won ${e.faCup.won}`,
      "",
      `{y}RIVALS: BURNLEY, ALL MATCHES`,
      `{w}Played ${e.burnley.played}  Won ${e.burnley.won}  Drawn ${e.burnley.drawn}  Lost ${e.burnley.lost}`,
      "",
      `{y}MOST PLAYED OPPONENTS`,
      ...e.opponents.map(([o, n]) => `{w}${padTo(team(o, 20), 20)}{c}${n} games`),
    ];
    page({ num: 180, title: "Records", desc: "ROVERTEXT page 180: Blackburn Rovers records to 5 November 1975.", head, body, status: "FIGURES TO 5 NOV 1975",
      fast: [["Honours", 130], ["Seasons", 200], ["Quiz", 190], ["Index", 100]] });
  }

  // ---- P190 Centenary quiz
  {
    const head = titleBar("Centenary Quiz", "help");
    const qa = [
      ["Where was the club founded in 1875?", "The St Leger Hotel"],
      ["Who did Rovers beat in the 1928 FA Cup final?", "Huddersfield Town, 3-1"],
      ["How many England caps did Bob Crompton win?", "41"],
      ["Who scored 43 League goals in 1925-26?", "Ted Harper"],
      ["When did Rovers move to Ewood Park?", "1890"],
      ["Who scored seven against Bristol Rovers?", "Tommy Briggs"],
      ["Who is 24 today?", "Derek Fazackerley"],
      ["What is the club's biggest League win?", "9-0 v Middlesbrough, 1954"],
    ];
    const body = [`{w}Press {y}REVEAL{w} to see the answers.`, ""];
    qa.forEach(([q, a], i) => {
      body.push(...wrap(`${i + 1}. ${q}`, 39).map((l) => `{c}${l}`), `{?}{y}   ${a}{/?}`);
      if (i === 3) body.push("\f", `{w}Press {y}REVEAL{w} to see the answers.`, "");
      else body.push("");
    });
    page({ num: 190, title: "Centenary quiz", desc: "ROVERTEXT page 190: the centenary quiz. Press REVEAL for the answers.", head, body, status: "PRESS REVEAL",
      fast: [["Records", 180], ["History", 120], ["Honours", 130], ["Index", 100]] });
  }

  // ---- P195 Club shop
  {
    const head = titleBar("Club Shop", "shop");
    const wares = [
      ["Centenary scarf", "1.50"], ["Bobble hat", "1.10"], ["Rosette", "0.30"], ["Rose enamel badge", "0.45"],
      ["Centenary brochure", "0.50"], ["Pennant", "0.60"], ["Car sticker", "0.15"], ["Centenary mug", "1.20"],
      ["Team photograph", "0.40"], ["Programme", "0.10"],
    ];
    const body = [
      `{w}Centenary souvenirs, at the club shop`,
      `{w}at Ewood Park:`,
      "",
      ...wares.map(([n, p]) => `{y}${padTo(n, 30)}{w}${right("£" + p, 8)}`),
      "",
      ...para("By post: add 20p for postage and send a cheque or postal order to the Commercial Office, Ewood Park, Blackburn.", "c"),
    ];
    page({ num: 195, title: "Club shop", desc: "ROVERTEXT page 195: Blackburn Rovers centenary souvenirs, with prices.", head, body, status: "PRICES INCLUDE VAT",
      fast: [["Colours", 170], ["Quiz", 190], ["News", 101], ["Index", 100]] });
  }

  // ---- P199 How to use ROVERTEXT
  {
    const head = titleBar("How To Use", "help");
    const body = [
      ...para("Key a three-figure page number on the remote control. The set searches for the page and shows it when it comes round."),
      ...para("The coloured keys take you to the pages shown in the same colours at the foot of the screen.", "c"),
      ...para("Some pages have several parts, which change every few seconds. Press HOLD to keep one on the screen."),
      ...para("Press REVEAL to show hidden answers.", "c"),
      `{y}On a keyboard: {w}0-9, R G Y C for the`,
      `{w}coloured keys, H hold, ? reveal,`,
      `{w}I index, arrows for next and previous.`,
    ];
    page({ num: 199, title: "How to use ROVERTEXT", desc: "ROVERTEXT page 199: how to use the service.", head, body, status: "ROVERTEXT",
      fast: [["Index", 100], ["Seasons", 200], ["Quiz", 190], ["News", 101]] });
  }

  // ---- P200 Every season, and the decade pages P201-P211
  {
    const head = titleBar("Every Season", "data");
    const decades = [];
    for (let d = 1870; d <= 1970; d += 10) decades.push(d);
    const body = [
      ...para("A page for every season since the club began, from 1875-76 on page 300 to this season on page 400."),
      ...decades.map((d, i) => `{@${201 + i}}{y}${d}s{w}${".".repeat(26)}{c}page ${201 + i}{/@}`),
    ];
    page({ num: 200, title: "Every season", desc: "ROVERTEXT page 200: every Blackburn Rovers season, 1875-1975.", head, body, status: "SEASONS 300-400",
      fast: [["1875-76", 300], ["1974-75", 399], ["1975-76", 400], ["Index", 100]] });

    decades.forEach((d, i) => {
      const num = 201 + i;
      const rows = [];
      for (let y = Math.max(d, 1875); y < d + 10 && y <= 1975; y++) {
        const s = `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
        const info = bySeason[s]?.league;
        let note;
        if (s === "1975-76") note = `{F}{y}NOW ${th(ours.position)} DIV 2{S}`;
        else if (!info && (y >= 1915 && y <= 1918 || y >= 1939 && y <= 1945)) note = "{m}Wartime";
        else if (!info) note = bySeason[s]?.matches?.length ? "{c}Cup matches only" : "{c}No competitions";
        else if (!/Football League|First|Second|Third/.test(info.division) || s === "1939-40") note = "{m}Wartime";
        else {
          const div = /Second/.test(info.division) ? "Div 2" : /Third/.test(info.division) ? "Div 3" : "Div 1";
          note = `{w}${div} ${padTo(th(Number(info.position)), 4)}${info.position === "1" ? " {y}CHAMPIONS" : ""}`;
        }
        rows.push(`{@${seasonPage(s)}}{y}${s} {c}${seasonPage(s)}{/@} ${note}`);
      }
      page({ num, title: `The ${d}s`, desc: `ROVERTEXT page ${num}: Blackburn Rovers seasons of the ${d}s.`,
        head: titleBar(`The ${d}s`, "data"), body: rows, status: "PICK A SEASON",
        fast: [[i ? `${d - 10}s` : "Seasons", i ? num - 1 : 200], [i < 10 ? `${d + 10}s` : "Seasons", i < 10 ? num + 1 : 200], ["Seasons", 200], ["Index", 100]] });
    });
  }

  // ---- P300-P400 One page per season
  for (let n = 300; n <= 400; n++) {
    const s = seasonOf(n);
    const entry = bySeason[s];
    const info = entry?.league;
    const games = (entry?.matches || []).filter((m) => (s === "1975-76" ? m.sortKey < e.date : true));
    const toCome = s === "1975-76" ? e.current.toCome : [];
    const decadePage = 201 + Math.floor((Number(s.slice(0, 4)) - 1870) / 10);
    const head = [{ dh: `{B}{y} ROVERTEXT {w}SEASON ${s}${" ".repeat(13)}` }, rule("c")];
    const summary = [];
    if (!info && !games.length) {
      summary.push(...para(Number(s.slice(0, 4)) < 1879
        ? "The Rovers played friendly matches only. They entered the FA Cup and the Lancashire Cup for the first time in 1879-80."
        : /^19(1[5-8]|39|4[0-5])/.test(s) ? "Wartime football. This season is not in our records." : "No competitive matches."));
    } else {
      if (info) {
        const wartime = !/Football League|First|Second|Third/.test(info.division) || s === "1939-40";
        const div = info.division === "Football League" ? "The Football League" : info.division;
        summary.push(`{c}${div.toUpperCase()}`);
        if (s === "1939-40") summary.push(...para("Abandoned after three games when war broke out. The results were expunged.", "m"));
        else if (wartime) summary.push(...para("Wartime football: regional league, not part of the League record.", "m"));
        if (s === "1975-76") {
          summary.push({ dh: `{y}${th(ours.position).toUpperCase()} AFTER ${ours.played} GAMES` });
          summary.push(`{w}P${ours.played} W${ours.won} D${ours.drawn} L${ours.lost} F${ours.goals_for} A${ours.goals_against} Pts ${ours.points}`);
        } else {
          summary.push({ dh: `${info.position === "1" ? "{F}" : ""}{y}${th(Number(info.position)).toUpperCase()}${info.position === "1" ? " - CHAMPIONS" : ""}` });
          summary.push(`{w}P${info.played} W${info.won} D${info.drawn} L${info.lost} F${info.goals_for} A${info.goals_against} Pts ${info.points}`);
        }
        summary.push("");
        const cup = { W: "WINNERS", Win: "WINNERS", F: "Final", Final: "Final", SF: "Semi-final", QF: "Quarter-final" };
        // The FA Cup third round of 1975-76 was still two months away on 5 November 1975.
        if (info.fa_cup_round && s !== "1975-76") summary.push(`{y}FA Cup:     {w}${cup[info.fa_cup_round] || info.fa_cup_round.replace("Rd ", "Round ")}`);
        if (info.league_cup_round) summary.push(`{y}League Cup: {w}${cup[info.league_cup_round] || info.league_cup_round.replace("Rd ", "Round ")}`);
      }
      if (!info) {
        // Before the League: the season was the Cup.
        const fa = games.filter((m) => m.competition === "FA Cup");
        const last = fa[fa.length - 1];
        if (last) {
          const won = /^Final/.test(last.round) && outcome(last) === "W";
          summary.push({ dh: won ? `{F}{y}FA CUP WINNERS` : `{y}FA CUP: ${last.round.replace(/ replay$/, "").toUpperCase()}` });
          if (!won) summary.push(`{w}Out to ${team(last.opponent, 18)}, ${last.goals_for}-${last.goals_against}${/replay/.test(last.round) ? " (replay)" : ""}`);
          else summary.push(`{w}Final: beat ${team(last.opponent, 18)} ${last.goals_for}-${last.goals_against}`);
          summary.push("");
        }
      }
      const lan = games.filter((m) => m.competition === "Lancashire Senior Cup");
      if (lan.length) summary.push(`{y}Lancashire Cup: {w}${lan.some((m) => outcome(m) === "W") ? "winners" : "finalists"}`);
      for (const c of ["Charity Shield", "War Cup", "Anglo-Scottish Cup"]) {
        if (games.some((m) => m.competition === c)) summary.push(`{y}${c}: {w}see results`);
      }
      summary.push("", `{c}${games.length} matches in our records.`);
      if (s === "1975-76") summary.push(`{c}Full table: {@104}{w}page 104{/@}`);
    }
    const resultRows = games.length || toCome.length ? [
      RESULTS_HEAD,
      ...games.map((m) => resultLine(m, true)),
      ...(toCome.length ? [`{Y}{b}${padTo(" FIXTURES TO COME", 39)}`, ...toCome.map((m) => resultLine(m, false))] : []),
    ] : [];
    const room = BODY_ROWS - rowsUsed(head);
    let subs = [summary];
    if (resultRows.length && rowsUsed(summary) + 1 + resultRows.length <= room) {
      subs = [[...summary, "", ...resultRows]];
    } else if (resultRows.length) {
      // Results run on in chunks, each under its own column heading.
      const per = room - 1;
      const lines = resultRows.slice(1);
      for (let i = 0; i < lines.length; i += per) subs.push([resultRows[0], ...lines.slice(i, i + per)]);
    }
    page({
      num: n, title: `Season ${s}`, desc: `ROVERTEXT page ${n}: Blackburn Rovers in ${s}.`, head, subs,
      status: s === "1975-76" ? "TO 5 NOVEMBER 1975" : `SEASON ${s}`,
      fast: [[n > 300 ? seasonOf(n - 1) : "Seasons", n > 300 ? n - 1 : 200], [n < 400 ? seasonOf(n + 1) : "Seasons", n < 400 ? n + 1 : 200], [`${s.slice(0, 3)}0s`, decadePage], ["Index", 100]],
    });
  }

  pages.sort((a, b) => a.num - b.num);
  // The front door of the edition is page 100.
  const index = { ...pages.find((p) => p.num === 100), file: "index.html" };
  return { pages: [index, ...pages], numbers: pages.map((p) => p.num) };
}
