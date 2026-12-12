"""Check the results database for gaps and contradictions.

For every season it compares:
  * the League matches against the club's final League record (played, won, drawn, lost,
    goals) taken from the same season's table;
  * the last FA Cup and League Cup round in the match data against the round the
    season table says the club reached.

It prints every disagreement and ends with a summary. Run:  python3 scripts/check_data.py
"""
import csv
import glob
import os
import re
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORDS = {"first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "sixth": 6,
         "seventh": 7, "eighth": 8}


def load():
    matches = []
    for f in sorted(glob.glob(os.path.join(ROOT, "data", "matches", "*.csv"))):
        matches += list(csv.DictReader(open(f, encoding="utf-8")))
    seasons = {r["season"]: r for r in csv.DictReader(open(os.path.join(ROOT, "data", "seasons.csv"), encoding="utf-8"))}
    return matches, seasons


def round_rank(name):
    """How far into a competition a round is, for finding the furthest one reached."""
    r = name.lower()
    if r.startswith("final"):
        return 100
    if r.startswith("semi"):
        return 90
    if r.startswith("quarter"):
        return 80
    m = re.match(r"(\w+) round", r)
    if m and m.group(1) in WORDS:
        return WORDS[m.group(1)]
    return 0


def reached(ties):
    """The furthest round in a season's cup ties, as the season tables write it (Rd 3, QF, SF, F, W)."""
    if not ties:
        return ""
    last = max(reversed(ties), key=lambda t: round_rank(t["round"]))
    r = last["round"].lower().replace(" replay", "").replace("second replay", "").strip()
    if r.startswith("final"):
        # Won if the last match of the final (after any replays) was won.
        won = int(last["goals_for"]) > int(last["goals_against"]) or "won" in last.get("extra", "") and "penalties" in last.get("extra", "")
        return "W" if won else "F"
    if r.startswith("semi"):
        return "SF"
    if r.startswith("quarter"):
        return "QF"
    m = re.match(r"(\w+) round", r)
    if m and m.group(1) in WORDS:
        return f"Rd {WORDS[m.group(1)]}"
    if r.startswith("round "):
        return "Rd " + r.split()[1]
    return last["round"]


def same_round(a, b):
    """Rounds match if equal, or if one is "QF" and the other the numbered round that was the
    quarter-final in that era (the fourth, fifth or sixth round, depending on the season)."""
    return a == b or {a, b} & {"QF"} and ({a, b} - {"QF"}) <= {"Rd 4", "Rd 5", "Rd 6"}


def main():
    matches, seasons = load()
    by = defaultdict(lambda: defaultdict(list))
    for m in matches:
        by[m["season"]][m["competition"]].append(m)
    problems, checked = [], 0
    for season, s in sorted(seasons.items()):
        league = by[season]["League"]
        if not league:
            problems.append(f"{season}: no League matches in the data (table says {s['played']} played, {s['division']})")
        else:
            checked += 1
            gf = sum(int(m["goals_for"]) for m in league)
            ga = sum(int(m["goals_against"]) for m in league)
            w = sum(int(m["goals_for"]) > int(m["goals_against"]) for m in league)
            l = sum(int(m["goals_for"]) < int(m["goals_against"]) for m in league)
            d = len(league) - w - l
            mine = (len(league), w, d, l, gf, ga)
            table = tuple(int(s[k]) for k in ("played", "won", "drawn", "lost", "goals_for", "goals_against"))
            if mine != table:
                problems.append(f"{season}: League matches give P{mine[0]} W{mine[1]} D{mine[2]} L{mine[3]} F{mine[4]} A{mine[5]}, "
                                f"table says P{table[0]} W{table[1]} D{table[2]} L{table[3]} F{table[4]} A{table[5]}")
        for comp, col in (("FA Cup", "fa_cup_round"), ("League Cup", "league_cup_round")):
            want = {"Win": "W", "Winners": "W", "Final": "F", "Runners-up": "F"}.get(s.get(col, "").strip(), s.get(col, "").strip())
            ties = sorted(by[season][comp], key=lambda m: m["date"] or "9999")
            got = reached(ties)
            if want and not ties:
                problems.append(f"{season}: {comp}: no ties in the data, table says reached {want}")
            elif want and not same_round(got, want):
                problems.append(f"{season}: {comp}: data ends at {got} ({ties[-1]['round']}), table says {want}")
    for p in problems:
        print(p)
    print(f"\n{len(matches)} matches; League totals checked for {checked} seasons; {len(problems)} disagreements.")


if __name__ == "__main__":
    main()
