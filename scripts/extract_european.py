"""Rovers' European and Anglo-Scottish Cup matches, from Wikipedia's club article.

Usage: python3 -I scripts/extract_european.py ARTICLE.html data/matches/other-cups.csv

The per-season competition articles are patchy for Rovers' games (group stages are often not
listed match by match), but "Blackburn Rovers F.C. in European football" gives every tie, with
home and away scores and crowds, though not dates. This script reads its season tables and
replaces the European and Anglo-Scottish rows in the given CSV with them, keeping the date of
any row from the per-season articles that is the same match (same season, venue and score).
"""
import csv
import html
import re
import sys

COMPETITIONS = {"UEFA Cup": "UEFA Cup", "UEFA Champions League": "European Cup",
                "UEFA Intertoto Cup": "Intertoto Cup"}
REPLACED = {"UEFA Cup", "European Cup", "Intertoto Cup", "Anglo-Scottish Cup"}
SCORE = re.compile(r"^(\d+)\s*[–-]\s*(\d+)")
SOURCE = "Wikipedia: Blackburn Rovers F.C. in European football"


def text(fragment):
    fragment = re.sub(r"<style.*?</style>", "", fragment, flags=re.S)
    fragment = re.sub(r"<sup.*?</sup>", "", fragment, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def grid(table):
    """The table's rows as lists of cell texts, with rowspans and colspans filled in."""
    rows, pending = [], {}
    for tr in re.findall(r"<tr.*?</tr>", table, re.S):
        row, col = [], 0
        cells = re.findall(r"<t([dh])([^>]*)>(.*?)</t[dh]>", tr, re.S)
        cells = iter(cells)
        while True:
            if col in pending:
                value, left = pending[col]
                row.append(value)
                if left > 1:
                    pending[col] = (value, left - 1)
                else:
                    del pending[col]
                col += 1
                continue
            cell = next(cells, None)
            if cell is None:
                break
            _, attrs, body = cell
            value = text(body)
            span = re.search(r'colspan="(\d+)"', attrs)
            down = re.search(r'rowspan="(\d+)"', attrs)
            for _ in range(int(span.group(1)) if span else 1):
                if down and int(down.group(1)) > 1:
                    pending[col] = (value, int(down.group(1)) - 1)
                row.append(value)
                col += 1
        rows.append(row)
    return rows


def season_name(s, competition):
    s = s.replace("–", "-")
    if re.fullmatch(r"\d{4}", s):  # the Intertoto Cup, played in summer, opens a season
        return f"{s}-{(int(s) + 1) % 100:02d}"
    return s


def matches(article):
    page = open(article, encoding="utf-8", errors="replace").read()
    out, heading = [], ""
    for m in re.finditer(r"<h([234])[^>]*>(.*?)</h\1>|<table.*?</table>", page, re.S):
        if m.group(1):
            heading = text(m.group(2))
            continue
        rows = grid(m.group(0))
        if not rows:
            continue
        head = rows[0]
        if "Opposition" not in head or "Home" not in head:
            continue
        # Per-season tables only: those with crowds (UEFA) or under an Anglo-Scottish heading.
        anglo = "Anglo-Scottish" in heading
        if not anglo and "Attendance" not in head:
            continue
        idx = {name: head.index(name) for name in ("Season", "Round", "Opposition", "Home", "Away")}
        crowds = [i for i, h in enumerate(head) if h == "Attendance"]
        for row in rows[1:]:
            if len(row) < len(head):
                continue
            if anglo:
                competition = "Anglo-Scottish Cup"
            else:
                competition = COMPETITIONS.get(row[head.index("Competition")], row[head.index("Competition")])
            season = season_name(row[idx["Season"]], competition)
            for venue, col, crowd in (("H", idx["Home"], crowds[0] if crowds else None),
                                      ("A", idx["Away"], crowds[1] if len(crowds) > 1 else None)):
                sm = SCORE.match(row[col])
                if not sm:
                    continue
                out.append({
                    "season": season, "date": "", "competition": competition,
                    "round": row[idx["Round"]], "venue": venue,
                    "opponent": row[idx["Opposition"]], "opponent_now": "",
                    "goals_for": int(sm.group(1)), "goals_against": int(sm.group(2)),
                    "extra": "", "attendance": row[crowd] if crowd is not None else "",
                    "source": SOURCE,
                })
    return out


def key(r):
    return (r["season"], r["venue"], int(r["goals_for"]), int(r["goals_against"]))


def main(article, csv_path):
    with open(csv_path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        fields, rows = reader.fieldnames, list(reader)
    kept = [r for r in rows if r["competition"] not in REPLACED]
    old = [r for r in rows if r["competition"] in REPLACED]
    new = matches(article)
    dated = 0
    for r in new:
        same = [o for o in old if o["date"] and key(o) == key(r)
                and o["opponent"][:3].lower() == r["opponent"][:3].lower()]
        if len(same) == 1:
            r["date"] = same[0]["date"]
            r["extra"] = same[0]["extra"]
            dated += 1
    # The article lists the home leg first. Where both legs of a tie are dated, put them in
    # date order; otherwise keep the article's order.
    for i in range(len(new) - 1):
        a, b = new[i], new[i + 1]
        if (a["season"], a["round"], a["opponent"]) == (b["season"], b["round"], b["opponent"]) \
                and a["date"] and b["date"] and b["date"] < a["date"]:
            new[i], new[i + 1] = b, a
    rows = kept + new
    rows.sort(key=lambda r: r["season"])
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
    print(f"{len(new)} European and Anglo-Scottish matches ({dated} dated) written to {csv_path}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
