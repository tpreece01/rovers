"""Extract Blackburn Rovers' ties from cached Wikipedia cup-season articles.

Works on the articles saved by fetch_wikipedia_pages.sh, such as "1900–01 FA Cup" or
"1994–95 Football League Cup". Each article lists its ties under round headings, either as
table rows (home, score, away, date...) or as "football box" blocks (used for finals and many
modern ties). This script walks each article in order, remembers the round heading it is
under, and picks out every tie involving the club.

Usage:
  python3 -I scripts/extract_cup.py CACHE_DIR "FA Cup" data/matches/fa-cup.csv
  python3 -I scripts/extract_cup.py CACHE_DIR auto data/matches/other-cups.csv
(with "auto", each article's competition is worked out from its title)

The season is read from the file name (for example 1900–01_FA_Cup.html gives 1900-01).
"""
import csv
import glob
import html
import os
import re
import sys

CLUB = "Blackburn Rovers"
DASH = "[–−-]"
SCORE = re.compile(rf"^(\d+)\s*{DASH}\s*(\d+)\b(.*)$")
DATE = re.compile(r"\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b")
MONTHS = {m: i for i, m in enumerate(
    "January February March April May June July August September October November December".split(), 1)}
ATTENDANCE = re.compile(r"^\d{1,3}(?:,\d{3})+$|^\d{3,6}$")
BOX = re.compile(r'<div[^>]*class="[^"]*footballbox[^"]*"[^>]*>')
TOKEN = re.compile(
    r'<h([2-4])[^>]*>(.*?)</h\1>'                           # round headings
    r'|<div[^>]*class="[^"]*footballbox[^"]*"[^>]*>'          # football box start
    r'|<tr[^>]*>(.*?)</tr>',                                  # table rows
    re.S)


def text(fragment):
    fragment = re.sub(r"<(sup|style)[^>]*>.*?</\1>", "", fragment, flags=re.S)  # drop footnote marks
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def iso_date(s):
    m = DATE.search(s or "")
    if not m:
        return ""
    d, mon, y = m.groups()
    return f"{y}-{MONTHS[mon]:02d}-{int(d):02d}"


def season_from(path):
    """The season an article belongs to, from its title.

    "1900–01 FA Cup" gives 1900-01. Titles with a single year are events at one end of a
    season: play-offs in May belong to the season before ("1992 ... play-offs" is 1991-92);
    the Charity Shield and the Intertoto Cup, played in summer, open the season that follows.
    """
    name = os.path.basename(path)
    m = re.match(r"(\d{4})–(\d{2,4})_", name)
    if m:
        return f"{m.group(1)}-{m.group(2)[-2:]}"
    y = int(re.match(r"(\d{4})_", name).group(1))
    start = y - 1 if "play-offs" in name else y
    return f"{start}-{(start + 1) % 100:02d}"


# Competition names for the catch-all folder of other cups, from the article title.
COMPETITIONS = [
    ("War_Cup", "War Cup"), ("play-offs", "League play-offs"), ("Charity_Shield", "Charity Shield"),
    ("Champions_League", "European Cup"), ("UEFA_Cup", "UEFA Cup"),
    ("Intertoto", "Intertoto Cup"), ("Full_Members", "Full Members' Cup"),
    ("Anglo-Scottish", "Anglo-Scottish Cup"), ("League_Cup", "League Cup"), ("EFL_Cup", "League Cup"),
    ("FA_Cup", "FA Cup"),
]


def competition_from(path):
    name = os.path.basename(path)
    return next(c for key, c in COMPETITIONS if key in name)


def round_name(heading):
    """Normalise headings such as "First round proper", "Semi finals" or "Sixth Round"."""
    h = re.sub(r"\s+", " ", heading.replace("proper", "")).strip().lower()
    h = re.sub(r"^semi[- ]finals?", "semi-final", h)
    h = re.sub(r"^quarter[- ]finals?", "quarter-final", h)
    h = re.sub(r"^(\w+ round)s$", r"\1", h)
    return h[:1].upper() + h[1:]


def club_name(name):
    """Strip footnote marks, divisions in brackets and suffixes such as F.C. from a team name."""
    name = re.sub(r"\s*\(.*?\)\s*$", "", name)
    name = re.sub(r"\s+(A\.?F\.?C\.?|F\.?C\.?)$", "", name)
    return name.strip(" *†‡")


def football_box(page, start):
    """Read one football box beginning at offset start. Returns (tie, end offset)."""
    # The box ends where the next box or the next heading begins, whichever comes first.
    nxt_box = BOX.search(page, start + 10)
    nxt_heading = re.compile(r"<h[2-4]").search(page, start)
    end = min(nxt_box.start() if nxt_box else len(page), nxt_heading.start() if nxt_heading else len(page))
    block = page[start:end]

    def cls(name):
        m = re.search(rf'class="[^"]*\b{name}\b[^"]*"[^>]*>(.*?)</t[hd]>', block, re.S)
        return text(m.group(1)) if m else ""

    right = re.search(r'class="[^"]*\bfright\b[^"]*"[^>]*>(.*?)</div>', block, re.S)
    right = text(right.group(1)) if right else ""
    att = re.search(r"Attendance:?\s*([\d,]+)", right)
    left = re.search(r'class="[^"]*\bfleft\b[^"]*"[^>]*>(.*?)</div>', block, re.S)
    return {
        "home": cls("fhome"), "score": cls("fscore"), "away": cls("faway"),
        "date": iso_date(text(left.group(1)) if left else block[:600]),
        "attendance": att.group(1) if att else "",
        "ground": right.split("Attendance")[0].strip(" ,"),
    }, end


def table_tie(cells):
    """Pick home, score and away out of a table row's cells, wherever they sit."""
    for i, c in enumerate(cells):
        if SCORE.match(c) and 0 < i < len(cells) - 1:
            tie = {"home": cells[i - 1], "score": c, "away": cells[i + 1],
                   "date": "", "attendance": "", "ground": ""}
            for other in cells[i + 2:]:
                if not tie["date"] and iso_date(other):
                    tie["date"] = iso_date(other)
                elif not tie["attendance"] and ATTENDANCE.match(other.replace(" ", "")):
                    tie["attendance"] = other
            return tie
    return None


def two_leg_ties(cells):
    """A two-legged tie on one row: team, first leg, second leg, aggregate, team, dates.

    Both legs' scores are given from the first team's side; the first team was at home in the
    first leg."""
    for i in range(1, len(cells) - 3):
        if all(SCORE.match(c) for c in cells[i:i + 3]):
            one, two = cells[i - 1], cells[i + 3]
            dates = [iso_date(c) for c in cells[i + 4:] if iso_date(c)] + ["", ""]
            back = SCORE.match(cells[i + 1])
            return [
                {"home": one, "score": cells[i], "away": two, "date": dates[0], "attendance": "", "ground": ""},
                {"home": two, "score": f"{back.group(2)}–{back.group(1)} {back.group(3)}".strip(),
                 "away": one, "date": dates[1], "attendance": "", "ground": ""},
            ]
    return []


def is_club(name):
    return name.startswith(CLUB) or name == "Blackburn"


def extract(path, competition):
    if competition == "auto":
        competition = competition_from(path)
    page = open(path, encoding="utf-8", errors="replace").read()
    page = page[page.find('id="mw-content-text"'):] if 'id="mw-content-text"' in page else page
    season = season_from(path)
    rnd, sub, last_date, out = "", "", "", []
    # Many articles open with a "Calendar" or "Schedule" table giving each round's date, and
    # then list the ties without dates. Those dates are kept here, by round, for such ties.
    calendar, in_calendar = {}, False
    prev_ours = False
    skip_until = 0
    for m in TOKEN.finditer(page):
        if m.start() < skip_until:
            continue
        if m.group(1):
            # Round headings are usually level 2 ("First round proper"), but some articles put
            # them at level 3 under a general heading such as "Results". A heading naming a
            # round or final sets the round; any other level-2 heading ends the previous round.
            level, h = int(m.group(1)), text(m.group(2))
            hl = h.lower()
            in_calendar = hl.startswith(("calendar", "schedule", "dates"))
            last_date = ""
            if in_calendar:
                rnd, sub = "", ""
            elif hl.startswith(("references", "notes", "see also", "external links", "bracket", "qualifying")):
                rnd, sub = "", ""
            elif re.search(r"round|final", hl):
                rnd = round_name(re.sub(r"\s*replays?$", "", h, flags=re.I))
                sub = "replay" if "replay" in hl else ""
            elif level == 2:
                rnd, sub = "", ""
            else:
                sub = h
            continue
        if "footballbox" in m.group(0) and m.group(0).startswith("<div"):
            tie, skip_until = football_box(page, m.start())
            ties = [tie] if tie else []
        else:
            cells = [text(c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", m.group(3) or "", re.S)]
            row_date = next((iso_date(c) for c in cells if iso_date(c)), "")
            if in_calendar:
                if cells and row_date and re.search(r"round|final", cells[0], re.I):
                    calendar.setdefault(round_name(cells[0]), row_date)
                continue
            if row_date:
                last_date = row_date
            ties = two_leg_ties(cells)
            if not ties:
                tie = table_tie(cells)
                ties = [tie] if tie else []
                if tie and not tie["date"]:
                    tie["date"] = row_date or last_date
                    if not tie["date"] and calendar.get(rnd):
                        tie["date"], tie["note"] = calendar[rnd], "date of the round; exact date not in source"
                if tie and any("replay" in c.lower() for c in cells[:2]):
                    tie["replay"] = True
        if not ties and prev_ours and m.group(3):
            # A shoot-out is often given on its own row under the tie it settled.
            pens = re.search(r"([A-Z][\w .&'-]+?) won (\d+)\s*[–-]\s*(\d+) on penalties", " ".join(cells))
            if pens:
                won = "won" if is_club(pens.group(1)) else "lost"
                last = out[-1]
                hi, lo = sorted((int(pens.group(2)), int(pens.group(3))), reverse=True)
                score = f"{hi}–{lo}" if won == "won" else f"{lo}–{hi}"
                last["extra"] = "; ".join(x for x in (last["extra"], f"{won} {score} on penalties") if x)
            prev_ours = False
            continue
        if competition == "Charity Shield" and not rnd:
            rnd = "Match"  # a single match, with no round headings in its article
        if not rnd and os.path.basename(path).endswith("_final.html"):
            rnd = "Final"  # an article about one final
        if not ties or not rnd:
            continue
        for tie in ties:
            home, away = tie["home"], tie["away"]
            prev_ours = is_club(home) or is_club(away)
            if not (is_club(home) or is_club(away)):
                continue
            sm = SCORE.match(tie["score"])
            if not sm:
                continue
            hg, ag, rest = int(sm.group(1)), int(sm.group(2)), sm.group(3).strip(" ()")
            at_home = is_club(home)
            stage = rnd
            if "replay" in sub.lower() or tie.get("replay"):
                stage += " replay"
            neutral = (re.search(r"semi|final", rnd, re.I) and not re.search(r"quarter", rnd, re.I)
                       or competition in ("Charity Shield", "War Cup"))
            out.append({
                "season": season,
                "date": tie["date"],
                "competition": competition,
                "round": stage,
                "venue": "N" if neutral else ("H" if at_home else "A"),
                "opponent": club_name(away if at_home else home),
                "opponent_now": "",
                "goals_for": hg if at_home else ag,
                "goals_against": ag if at_home else hg,
                "extra": "; ".join(x for x in (rest, tie.get("note", "")) if x),
                "attendance": tie["attendance"],
                "source": "Wikipedia: " + os.path.basename(path)[:-5].replace("_", " "),
                "_home": at_home,
            })
    # The same tie can appear twice (in a bracket and in the round list): keep the first.
    seen, unique = set(), []
    for r in out:
        k = (r["date"], r["opponent"], r["goals_for"], r["goals_against"])
        if k not in seen:
            seen.add(k)
            unique.append(r)
    # A drawn FA Cup tie followed by another game with the same club in the same round was
    # replayed, even where the article does not say so.
    if competition == "FA Cup":
        for a, b in zip(unique, unique[1:]):
            if (a["season"], a["round"], a["opponent"]) == (b["season"], b["round"], b["opponent"]) \
                    and a["goals_for"] == a["goals_against"] and "replay" not in b["round"]:
                b["round"] += " replay"
    # Semi-finals and finals are neutral in the FA Cup, but in other competitions they were
    # often played over two legs: two games with the same opponent in one round, with home and
    # away swapped, are legs and get their real venues.
    if competition != "FA Cup":
        for r in unique:
            base = r["round"].replace(" replay", "")
            legs = [x for x in unique if x["round"].replace(" replay", "") == base
                    and x["opponent"] == r["opponent"] and x["season"] == r["season"]]
            if r["venue"] == "N" and len({x["_home"] for x in legs}) == 2:
                r["venue"] = "H" if r["_home"] else "A"
    for r in unique:
        del r["_home"]
        # A one-off match belongs to the season its date falls in: the 1912 Charity Shield was
        # played in May, at the end of 1911-12, not in the summer before the next season.
        if (competition == "Charity Shield" or path.endswith("_final.html")) and r["date"]:
            y, mth = int(r["date"][:4]), int(r["date"][5:7])
            start = y if mth >= 7 else y - 1
            r["season"] = f"{start}-{(start + 1) % 100:02d}"
    return unique


def main(cache, competition, out_path):
    rows = []
    for path in sorted(glob.glob(os.path.join(cache, "*.html"))):
        rows.extend(extract(path, competition))
    # By season only: within a season, rows stay in the order of their article, which runs
    # round by round, so undated ties keep their place.
    rows.sort(key=lambda r: r["season"])
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} {competition} ties written to {out_path}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
