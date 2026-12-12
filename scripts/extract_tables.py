"""League tables of Rovers' division on given dates, worked out from every match played.

Usage: python3 -I scripts/extract_tables.py CACHE SEASON:DATE [SEASON:DATE ...]

  SEASON is 1925-26 style; DATE is YYYY-MM-DD, or "final" for the end of the season.

For each pair, reads the cached englishfootballleaguetables.co.uk page for the season (see
fetch_league_pages.sh), finds the clubs in Rovers' division, counts every match between them
played on or before the date, and writes data/tables/SEASON_DATE.csv, under the rules of the
day: two points for a win until 1980-81 and three from 1981-82; clubs level on points separated
by goal average (goals for divided by goals against) until 1975-76, and by goal difference, then
goals scored, from 1976-77. For "final" tables the script also checks Rovers' row against the
season's published table and says if they differ.
"""
import csv
import html
import json
import os
import re
import sys

CLUB = "Blackburn Rovers"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def page_for(cache, season):
    return open(os.path.join(cache, f"f{season}.html"), encoding="utf-8", errors="replace").read()


def division_clubs(page):
    """The clubs in the League table that has Rovers in it, and the table's heading."""
    for hit in re.finditer(f"<td>{CLUB}</td>", page):
        t = page.rfind("<table", 0, hit.start())
        end = page.find("</table>", hit.start())
        table = page[t:end]
        rows = re.findall(r"<tr.*?</tr>", table, re.S)
        clubs = []
        for row in rows:
            cells = [html.unescape(re.sub(r"<[^>]+>", "", c)).strip()
                     for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
            if len(cells) > 3 and cells[0].isdigit():
                clubs.append(cells[2])
        if CLUB in clubs and len(clubs) >= 10:
            header = [h.strip() for h in re.sub(r"<[^>]+>", "|", rows[0]).split("|") if h.strip()]
            return clubs, header[0] if header else ""
    raise SystemExit("no League table with Rovers in it")


def all_matches(page):
    seen, out = set(), []
    for raw in re.findall(r'\{"d":"[^{}]*?\}', page):
        try:
            m = json.loads(raw)
        except json.JSONDecodeError:
            continue
        key = (m["d"], m["h"], m["a"])
        if key not in seen:
            seen.add(key)
            out.append(m)
    return out


def table(clubs, matches, upto, season):
    first_year = int(season[:4])
    win = 3 if first_year >= 1981 else 2
    use_difference = first_year >= 1976
    rows = {c: {"club": c, "played": 0, "won": 0, "drawn": 0, "lost": 0,
                "goals_for": 0, "goals_against": 0, "points": 0} for c in clubs}
    for m in matches:
        if m["h"] not in rows or m["a"] not in rows or (upto and m["d"] > upto):
            continue
        if m["hg"] in ("", None) or m["ag"] in ("", None):
            continue
        hg, ag = int(m["hg"]), int(m["ag"])
        for club, f, a in ((m["h"], hg, ag), (m["a"], ag, hg)):
            r = rows[club]
            r["played"] += 1
            r["goals_for"] += f
            r["goals_against"] += a
            if f > a:
                r["won"] += 1
                r["points"] += win
            elif f == a:
                r["drawn"] += 1
                r["points"] += 1
            else:
                r["lost"] += 1

    def average(r):
        return r["goals_for"] / r["goals_against"] if r["goals_against"] else float("inf")

    def tiebreak(r):
        return r["goals_for"] - r["goals_against"] if use_difference else average(r)

    ordered = sorted(rows.values(), key=lambda r: (-r["points"], -tiebreak(r), -r["goals_for"], r["club"]))
    for i, r in enumerate(ordered, 1):
        r["position"] = i
        r["goal_average"] = f"{average(r):.3f}" if r["goals_against"] else ""
        r["goal_difference"] = r["goals_for"] - r["goals_against"]
    return ordered


def main(cache, specs):
    os.makedirs(os.path.join(ROOT, "data", "tables"), exist_ok=True)  # noqa: also *_results.csv
    published = {r["season"]: r for r in csv.DictReader(open(os.path.join(ROOT, "data", "seasons.csv")))}
    for spec in specs:
        season, date = spec.split(":")
        page = page_for(cache, season)
        clubs, division = division_clubs(page)
        rows = table(clubs, all_matches(page), None if date == "final" else date, season)
        path = os.path.join(ROOT, "data", "tables", f"{season}_{date}.csv")
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=["position", "club", "played", "won", "drawn", "lost",
                                              "goals_for", "goals_against", "goal_average", "goal_difference", "points"])
            w.writeheader()
            w.writerows(rows)
        if date != "final":
            # The division's results on the last day games were played up to the date: the
            # "today's results" column of a Saturday sports paper.
            played = [m for m in all_matches(page) if m["h"] in clubs and m["a"] in clubs
                      and m["d"] <= date and m["hg"] not in ("", None)]
            day = max(m["d"] for m in played)
            with open(path.replace(".csv", "_results.csv"), "w", newline="", encoding="utf-8") as f:
                w = csv.writer(f)
                w.writerow(["date", "home", "home_goals", "away", "away_goals"])
                for m in sorted((m for m in played if m["d"] == day), key=lambda m: m["h"]):
                    w.writerow([m["d"], m["h"], m["hg"], m["a"], m["ag"]])
        ours = next(r for r in rows if r["club"] == CLUB)
        note = ""
        if date == "final":
            p = published[season]
            mine = [ours[k] for k in ("position", "played", "won", "drawn", "lost", "goals_for", "goals_against", "points")]
            theirs = [int(p[k]) for k in ("position", "played", "won", "drawn", "lost", "goals_for", "goals_against", "points")]
            note = "matches the published table" if mine == theirs else f"DIFFERS: {mine} vs published {theirs}"
        print(f"{season} {date} {division}: {len(clubs)} clubs, Rovers {ours['position']}; {note}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
