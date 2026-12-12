"""Extract Blackburn Rovers' Lancashire Senior Cup finals from Wikipedia's list of finals.

Only the finals are listed online, without exact dates; earlier rounds are not, so each row
here carries the season but an empty date.

Usage:
  python3 -I scripts/extract_lancashire_cup.py PATH_TO_SAVED_ARTICLE data/matches/lancashire-cup.csv
(the article is https://en.wikipedia.org/wiki/Lancashire_Senior_Cup)
"""
import csv
import html
import re
import sys

CLUB = "Blackburn Rovers"
SCORE = re.compile(r"(\d+)\s*[–-]\s*(\d+)")


def text(fragment):
    fragment = re.sub(r"<sup[^>]*>.*?</sup>", "", fragment, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<br[^>]*>", " | ", re.sub(r"<(?!br)[^>]+>", "", fragment)))).strip()


def main(article, out_path):
    page = open(article, encoding="utf-8", errors="replace").read()
    start = page.find('id="List_of_finals"')
    table = page[start:page.find("</table>", start)]
    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", table, re.S):
        c = [text(x) for x in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S)]
        if len(c) < 4 or not re.match(r"\d{4}", c[0]):
            continue
        season_cell, winners, score, runners = c[0], c[1], c[2], c[3]
        venue = c[4] if len(c) > 4 else ""
        crowd = c[5] if len(c) > 5 else ""
        if CLUB not in (winners, runners):
            continue
        y = int(season_cell[:4])
        season = f"{y}-{(y + 1) % 100:02d}"
        # A final can run to several matches: "1–1 | 2–2 aet (replay) | 2–1 (replay)",
        # two legs: "2–0 (1st leg) | 4–3 (2nd leg)", or a shoot-out: "0–0 | (3–1 pen.)".
        # Venues and crowds are listed in the same order, one per match where known.
        parts = [p.strip() for p in score.split("|")]
        venues = [v.strip() for v in venue.split("|")] if venue else [""]
        crowds = [a.strip() for a in crowd.split("|")] if crowd else [""]
        won = winners == CLUB
        n = 0
        for part in parts:
            m = SCORE.search(part)
            if not m:
                continue
            w, l = int(m.group(1)), int(m.group(2))
            if "pen" in part and rows and rows[-1]["season"] == season:
                rows[-1]["extra"] = ("; " if rows[-1]["extra"] else "") .join(
                    filter(None, [rows[-1]["extra"], f"{'won' if won else 'lost'} {w}–{l} on penalties"]))
                continue
            label = "Final"
            if "1st leg" in part:
                label = "Final, first leg"
            elif "2nd leg" in part:
                label = "Final, second leg"
            elif "replay" in part:
                label = "Final replay"
            notes = []
            if "aet" in part or "a.e.t" in part:
                notes.append("after extra time")
            ground = venues[min(n, len(venues) - 1)]
            if ground:
                notes.append("at " + ground)
            rows.append({
                "season": season,
                "date": "",
                "competition": "Lancashire Senior Cup",
                "round": label,
                # Finals were usually on neutral grounds, but some were at Ewood Park, and
                # two-legged finals had a home and an away leg.
                "venue": "H" if "Ewood" in ground else ("A" if "leg" in label else "N"),
                "opponent": runners if won else winners,
                "opponent_now": "",
                "goals_for": w if won else l,
                "goals_against": l if won else w,
                "extra": "; ".join(notes),
                "attendance": crowds[min(n, len(crowds) - 1)] if len(crowds) > n or len(crowds) == 1 else "",
                "source": "Wikipedia: Lancashire Senior Cup (list of finals)",
            })
            n += 1
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} Lancashire Senior Cup final matches written to {out_path}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
