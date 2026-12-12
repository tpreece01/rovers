"""Extract Blackburn Rovers' League matches and final League record from cached season pages.

Reads the pages saved by fetch_league_pages.sh (one per season, from
englishfootballleaguetables.co.uk) and writes:

  data/matches/league.csv   every League match: date, opponent, venue, score
  data/seasons.csv          the club's final row in the League table each season

Run with:  python3 -I scripts/extract_league.py CACHE_DIR
(-I keeps Python from importing anything from the cache folder.)
"""
import csv
import glob
import html
import json
import os
import re
import sys

CLUB = "Blackburn Rovers"
SOURCE = "englishfootballleaguetables.co.uk"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def season_of(path):
    return re.search(r"f(\d{4}-\d{2})\.html$", path).group(1)


def matches_in(page):
    """Every League match involving the club, from the page's embedded fixture data."""
    seen, out = set(), []
    for raw in re.findall(r'\{"d":"[^{}]*?\}', page):
        if CLUB not in raw:
            continue
        try:
            m = json.loads(raw)
        except json.JSONDecodeError:
            continue
        key = (m["d"], m["h"], m["a"])
        if key in seen:
            continue
        seen.add(key)
        out.append(m)
    return sorted(out, key=lambda m: m["d"])


def cells(row_html):
    return [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", c))).strip()
            for c in re.findall(r"<td[^>]*>(.*?)</td>", row_html, re.S)]


def table_row(page):
    """The club's row in the final League table, and the name of the division it sits in.

    Some pages also list cup semi-finals and finals, a re-election vote, or (in wartime) more
    than one regional table, all with the club's name in a cell. The League row is the first
    one where the club's name is followed by the number of games played.
    """
    for hit in re.finditer(f"<td>{CLUB}</td>", page):
        i = hit.start()
        row = page[page.rfind("<tr", 0, i):page.find("</tr>", i)]
        c = cells(row)
        nums = c[c.index(CLUB) + 1:]
        if len(nums) < 13:
            continue
        if not nums[0]:
            return None  # a season still in progress, with no table yet
        if not all(x.isdigit() for x in nums[:11]):
            continue
        t = page.rfind("<table", 0, i)
        header = re.sub(r"<[^>]+>", "|", page[t:page.find("</tr>", t)])
        division = [h.strip() for h in header.split("|") if h.strip()]
        # P, then home W D L F A, then away W D L F A, then goal average or difference, then Pts,
        # then the furthest round reached in the FA Cup, League Cup and any other cup.
        p, hw, hd, hl, hf, ha, aw, ad, al, af, aa = (int(x) for x in nums[:11])
        return {
            "division": division[0] if division else "",
            "position": c[0],
            "played": p,
            "won": hw + aw, "drawn": hd + ad, "lost": hl + al,
            "goals_for": hf + af, "goals_against": ha + aa,
            "points": nums[12],
            "fa_cup_round": nums[13] if len(nums) > 13 else "",
            "league_cup_round": nums[14] if len(nums) > 14 else "",
            "other_cup_round": nums[15] if len(nums) > 15 else "",
        }
    return None


# The 1957-58 page's table header names the wrong division (Rovers were in the Second Division
# that season and finished runners-up). Corrections for headers like this go here.
DIVISION_FIXES = {"1957-58": "Second Division"}


def main(cache):
    matches, seasons = [], []
    for path in sorted(glob.glob(os.path.join(cache, "f*.html"))):
        season = season_of(path)
        page = open(path, encoding="utf-8", errors="replace").read()
        row = table_row(page)
        if row and season in DIVISION_FIXES:
            row["division"] = DIVISION_FIXES[season]
        division = row["division"] if row else ""
        for m in matches_in(page):
            home = m["h"] == CLUB
            matches.append({
                "season": season,
                "date": m["d"],
                "competition": "League",
                "round": division,
                "venue": "H" if home else "A",
                "opponent": m["a"] if home else m["h"],
                "opponent_now": m["ac"] if home else m["hc"],
                "goals_for": m["hg"] if home else m["ag"],
                "goals_against": m["ag"] if home else m["hg"],
                "extra": "",
                "attendance": "",
                "source": SOURCE,
            })
        if row:
            seasons.append({"season": season, **row, "source": SOURCE})

    os.makedirs(os.path.join(ROOT, "data", "matches"), exist_ok=True)
    for name, rows in (("matches/league.csv", matches), ("seasons.csv", seasons)):
        with open(os.path.join(ROOT, "data", name), "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0]))
            w.writeheader()
            w.writerows(rows)
    print(f"{len(matches)} League matches across {len(seasons)} seasons")


if __name__ == "__main__":
    main(sys.argv[1])
