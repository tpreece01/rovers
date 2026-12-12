# The results database

Every competitive match Blackburn Rovers have played that can be found online, as plain CSV
files. The site's pages read these files when they are built (see `src/_data/results.js`).

## Files

| File | What it holds |
| --- | --- |
| `matches/league.csv` | Every Football League match, 1888–89 onwards (the Premier League included) |
| `matches/fa-cup.csv` | Every FA Cup tie, 1879–80 onwards |
| `matches/league-cup.csv` | Every League Cup tie, 1960–61 onwards |
| `matches/other-cups.csv` | Play-offs, Charity Shield, European ties, Full Members' Cup, Anglo-Scottish Cup |
| `matches/lancashire-cup.csv` | Lancashire Senior Cup **finals only** (earlier rounds are not online) |
| `seasons.csv` | The club's row in the final League table each season, with the furthest round reached in each cup |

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

| Period or competition | Coverage | Source |
| --- | --- | --- |
| Football League, 1888 onwards | **Complete**: every match, date and score. No scorers or crowds. | englishfootballleaguetables.co.uk |
| FA Cup, 1879 onwards | **Complete**, with crowds for many ties | Wikipedia, one article per season |
| League Cup, 1960 onwards | **Complete** | Wikipedia, one article per season |
| Play-offs, Europe, Charity Shield, minor cups | Complete for the seasons listed in `other-cups.csv` | Wikipedia |
| Lancashire Senior Cup | Finals only, without dates | Wikipedia's list of finals |
| Wartime, 1915–19 and 1939–46 | **Season totals only** (in `seasons.csv`): no individual matches | englishfootballleaguetables.co.uk |
| 1939–40 | The three League matches played before war stopped the season are not yet in the data | — |
| Before 1888 | FA Cup and Lancashire Cup finals only. Friendlies and other local cup ties survive only in newspapers of the day and printed club histories. | — |

Results are facts, but the collections they come from are other people's work: the site credits
its sources wherever it shows results.

## Rebuilding and checking

The scripts in `scripts/` download each source page into a cache folder (kept outside the
repository), then extract Rovers' matches into the CSV files here:

```bash
scripts/fetch_league_pages.sh CACHE/eflt 1888 2026
python3 -I scripts/extract_league.py CACHE/eflt

scripts/fetch_wikipedia_pages.sh facup_titles.txt CACHE/facup
python3 -I scripts/extract_cup.py CACHE/facup "FA Cup" data/matches/fa-cup.csv
```

`npm run check` (or `python3 scripts/check_data.py`) compares every season's League matches
with its final League table (games, wins, draws, defeats, goals) and the last round of each cup
run with the round the table says the club reached, and lists every disagreement.
