# The results database

Every competitive match Blackburn Rovers have played that can be found online, as plain CSV
files. The site's pages read these files when they are built (see `src/_data/results.js`).

## Files

| File | What it holds |
| --- | --- |
| `matches/league.csv` | Every Football League match, 1888–89 onwards (the Premier League included) |
| `matches/fa-cup.csv` | Every FA Cup tie, 1879–80 onwards |
| `matches/league-cup.csv` | Every League Cup tie, 1960–61 onwards |
| `matches/other-cups.csv` | Play-offs, Charity Shields, European ties, Full Members' Cup, Anglo-Scottish Cup, the 1940 War Cup final |
| `matches/lancashire-cup.csv` | Lancashire Senior Cup **finals only** (earlier rounds are not online) |
| `seasons.csv` | The club's row in the final League table each season, with the furthest round reached in each cup |
| `tables/` | Whole League tables worked out from the match data, for the anniversary pages (see below) |

## Columns of the match files

| Column | Meaning |
| --- | --- |
| `season` | `1900-01` style |
| `date` | `YYYY-MM-DD`; empty where the date is not recorded online |
| `competition` | `League`, `FA Cup`, `League Cup`, `Lancashire Senior Cup`, `UEFA Cup` … |
| `round` | For League matches the division (`First Division`); for cups the round (`Semi-final replay`) |
| `venue` | `H` home, `A` away, `N` neutral ground |
| `opponent` | The opponent's name at the time (`The Wednesday`, `Newton Heath`, `Small Heath`) |
| `opponent_now` | The club's present name, where the source gives it |
| `goals_for`, `goals_against` | The score from Rovers' side, after extra time where played |
| `extra` | Extra time, penalties, ground, or other notes |
| `attendance` | Where the source gives it |
| `source` | Where the row came from |

## Where it comes from, and what is missing

| Period or competition | Matches | Coverage | Source |
| --- | --- | --- | --- |
| Football League, 1888–89 to 2025–26 | 5,132 | **Complete**: every match, date and score, checked against each season's final table. No scorers or crowds. The source's page for 1957–58 names the wrong division; `extract_league.py` corrects it to the Second Division. | englishfootballleaguetables.co.uk |
| FA Cup, 1879–80 onwards | 427 | **Complete**. 17 ties of the 1990s and 2000s have no date in the source; 19 more carry only the date of their round. Few crowds. | Wikipedia, one article per season |
| League Cup, 1960–61 onwards | 194 | **Mostly complete**. The per-season competition articles skip the early two-legged rounds in some seasons of the 1990s and 2000s, so a few of Rovers' first- and second-round ties are missing. The four for 2000–01 have been added by hand from the club's season article, in `league-cup-early-rounds.csv`, which the extraction script does not overwrite. 23 ties have no date in the source. | Wikipedia, one article per season |
| Europe, 1994–95 to 2007–08 | 30 | **Complete**, with crowds. Most have no date. | Wikipedia: *Blackburn Rovers F.C. in European football*, with dates from the per-season articles where they give them |
| Anglo-Scottish Cup, 1975–81 | 22 | **Complete**, mostly undated | The same article |
| Play-offs, Charity Shields, Full Members' Cup, War Cup final | 27 | Complete for the seasons the club took part (the 1940 War Cup final only; the earlier wartime rounds are not included) | Wikipedia, one article per competition season |
| Lancashire Senior Cup | 43 | **Finals only**, without dates | Wikipedia's list of finals |
| Wartime, 1915–19 and 1939–46 | — | **Season totals only** (in `seasons.csv`): no individual matches | englishfootballleaguetables.co.uk |
| 1939–40 | — | The three League matches played before war stopped the season are not in the data | — |
| Before 1888 | — | FA Cup ties and Lancashire Cup finals only. Friendlies and other local cup ties survive only in newspapers of the day and printed club histories. | — |
| 2026–27 | — | The season in progress is not included | — |

Within a season, each file keeps its rows in the order the source gives them, which is round
by round, so undated cup ties still sit in their proper place among the dated ones.

Results are facts, but the collections they come from are other people's work: the site credits
its sources wherever it shows results.

## Rebuilding and checking

The scripts in `scripts/` download each source page into a cache folder (kept outside the
repository), then extract Rovers' matches into the CSV files here:

```bash
scripts/fetch_league_pages.sh CACHE/eflt 1888 2026
python3 -I scripts/extract_league.py CACHE/eflt

scripts/fetch_wikipedia_pages.sh scripts/titles/fa-cup.txt CACHE/facup
python3 -I scripts/extract_cup.py CACHE/facup "FA Cup" data/matches/fa-cup.csv

scripts/fetch_wikipedia_pages.sh scripts/titles/league-cup.txt CACHE/lcup
python3 -I scripts/extract_cup.py CACHE/lcup "League Cup" data/matches/league-cup.csv

scripts/fetch_wikipedia_pages.sh scripts/titles/other-cups.txt CACHE/other
python3 -I scripts/extract_cup.py CACHE/other auto data/matches/other-cups.csv
scripts/fetch_wikipedia_pages.sh scripts/titles/european.txt CACHE/euro
python3 -I scripts/extract_european.py CACHE/euro/Blackburn_Rovers_F.C._in_European_football.html data/matches/other-cups.csv

scripts/fetch_wikipedia_pages.sh <(echo Lancashire_Senior_Cup) CACHE/lcfinals
python3 -I scripts/extract_lancashire_cup.py CACHE/lcfinals/Lancashire_Senior_Cup.html data/matches/lancashire-cup.csv
```

Wikipedia limits how fast pages may be fetched, so the fetch script pauses between pages and
skips any page already in the cache; a full download takes about an hour.

`npm run check` (or `python3 scripts/check_data.py`) compares every season's League matches
with its final League table (games, wins, draws, defeats, goals) and the last round of each cup
run with the round the table says the club reached, and lists every disagreement.

## League tables on a given day

The anniversary editions show the League table as it stood on the anniversary, and last
season's final table. `scripts/extract_tables.py` works these out from every match in the
division (not just Rovers'), using the downloaded englishfootballleaguetables.co.uk pages:

```bash
python3 -I scripts/extract_tables.py CACHE/eflt 1925-26:1925-11-05 1924-25:final
python3 -I scripts/extract_tables.py CACHE/eflt 2000-01:2000-11-04 1999-00:final 1994-95:final
```

It writes `tables/SEASON_DATE.csv` (or `SEASON_final.csv`) with columns `position, club, played,
won, drawn, lost, goals_for, goals_against, goal_average, goal_difference, points`, ranked by the
rules of the season: two points for a win until 1980–81 and three from 1981–82; goal average
until 1975–76, then goal difference and goals scored. For a date it also writes `tables/SEASON_DATE_results.csv`: every result in the
division on the last day of matches before that date. Final tables are checked against the
club's row in `seasons.csv`.

