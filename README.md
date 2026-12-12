# Blackburn Rovers Through Time

Imagined "official websites" of Blackburn Rovers, one for each anniversary of the club
(founded 5 November 1875). Each one is styled as the internet might have looked in its year.
They are built from one shared database of the club's results.

There are five editions so far, each dated on the club's birthday, 5 November:

| Edition | Styled as | Pages |
| --- | --- | --- |
| [1900](src/1900/), the Silver Jubilee | A Victorian broadsheet and advertising bill | 7 |
| [1925](src/1925/), the Golden Jubilee | An Art Deco wireless weekly, *The Rovers Wireless Pictorial* | 7 |
| [1950](src/1950/), the Diamond Jubilee | A Saturday-night football special, the *Rovers Sports Pink* | 7 |
| [1975](src/1975/), the Centenary | **ROVERTEXT**, a teletext service on a 1970s colour set | 131 |
| [2000](src/2000/), the 125th anniversary | **Rovers Online**, a dot-com portal with a skip-intro splash, news ticker and Megastore | 9 |

Each edition knows only what had happened by its own date: its results, League tables and
records are worked out from the database as they stood that day. An edition for 2025, and pages
for milestone seasons, are planned.

## Building

The site is built with [Eleventy](https://www.11ty.dev/) into `_site/`.

```bash
npm install
```

```bash
npm run build
```

```bash
npm start
```

`npm start` serves the site locally with live reload. `npm run check` checks the results
database against the season-by-season League tables (see `data/README.md`).

### Deployment

`.github/workflows/static.yml` builds the site with Eleventy and publishes `_site/` to GitHub
Pages on every push to `main`, at the custom domain in `CNAME`. The 1900 pages used to sit at
the root of the site; their old addresses (`players.html` and so on) now forward to `/1900/`.

## Layout

| Path | Contents |
| --- | --- |
| `data/` | The results database: one CSV per competition, plus season summaries. See `data/README.md` |
| `scripts/` | Download and extraction scripts that rebuild the database, and the checker |
| `src/_data/results.js` | Loads the CSVs for templates as `results.matches`, `results.seasons` and `results.bySeason` |
| `src/_data/editions.js` | Each anniversary edition's figures as they stood on its date: the season so far, tables, records |
| `src/_data/rovertext.js` | Builds every ROVERTEXT page of the 1975 edition from the database |
| `src/_data/details2000.json` | Scorers and crowds for the 2000 edition's games, which the database does not hold |
| `src/_includes/` | One layout per edition (`1900.njk` … `2000.njk`) |
| `src/index.njk` | The present-day landing page |
| `src/1900/` … `src/2000/` | Each edition's pages, CSS, and illustrations or photographs |

### The 1900 edition

| Page | Contents |
| --- | --- |
| `index` | Front page: the anniversary leader, roll of honour, latest result, notices, adverts |
| `annals` | Club history; the FA Cup finals and the Lancashire Senior Cup finals, from the database |
| `players` | Famous Rovers: period photographs, with silhouettes for Brown and Lofthouse, of whom no free photograph was found |
| `grounds` | Oozehead, Pleasington, Alexandra Meadows, Leamington Road and Ewood Park |
| `colours` | The blue and white halves, the Maltese cross and the motto |
| `fixtures` | Season 1900–01 fixtures and results, rendered from the database |
| `emporium` | Mufflers, rosettes, rattles and other wares with prices, sold at the Club Offices |

The illustrations are hand-drawn SVG engravings. The player portraits and the 1884 team
photograph are public-domain photographs from Wikimedia Commons, cropped and toned sepia;
each is credited at the foot of the Famous Players page. The period typefaces load from Google Fonts.

The history follows the club's record, and the results come from the database. The anniversary
dinner, the visitors' book, the adverts and the Emporium's prices are invented for the occasion,
as the site's footer says.

Rovers won the Lancashire Senior Cup in 1882, 1883, 1884, 1885, 1896 and again in 1901. They did
not win it every year from 1882 to 1896, as is sometimes claimed; the pages follow the list of finals.

### The 1925, 1950 and 1975 editions

The 1925 *Wireless Pictorial* (navy, gold and cream, with a tuning-dial menu) and the 1950
*Sports Pink* (pink newsprint, condensed headlines and a Stop Press) each have a front page with
the latest result and the League table, a history, famous players, the season's fixtures and
results, the record book, the ground and a souvenir shop priced in shillings and pence.

The 1975 Centenary is a working teletext service. Every page is a 40 by 25 character screen in
the public-domain [Bedstead](https://bjh21.me.uk/bedstead/) font, with real mosaic graphics,
double-height headlines, flashing and concealed text, and subpages that turn every few seconds.
A remote control beside the set takes three-figure page numbers (the header counter rolls while
the set "searches"), the four Fastext colours, HOLD and REVEAL; keyboard keys work too, and the
pages still link to one another without JavaScript. Pages 100 to 199 cover the club in 1975;
page 200 indexes the seasons, and pages 300 to 400 give every season from 1875–76 to 1975–76.

`src/_data/rovertext.js` writes each page in a small markup (colour codes, links, concealed
text) and refuses to build a row wider than 40 characters. Mosaic pictures are drawn from
bitmaps: the rose badge, shirt and pitch are drawn in code, and the Bryan Douglas portrait was
made from a public-domain photograph with `scripts/mosaic.py`.

