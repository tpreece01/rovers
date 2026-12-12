# Blackburn Rovers Through Time

Imagined "official websites" of Blackburn Rovers, one for each anniversary of the club
(founded 5 November 1875). Each one is styled as the internet might have looked in its year.
They are built from one shared database of the club's results.

So far there is one edition: the **Anniversary Number, 1900**, the Silver Jubilee, styled after
the broadsheet newspapers and advertising bills of the day. Pages for 1925, 1950, 1975, 2000
and 2025, and for milestone seasons, are planned.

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

## Layout

| Path | Contents |
| --- | --- |
| `data/` | The results database: one CSV per competition, plus season summaries. See `data/README.md` |
| `scripts/` | Download and extraction scripts that rebuild the database, and the checker |
| `src/_data/results.js` | Loads the CSVs for templates as `results.matches`, `results.seasons` and `results.bySeason` |
| `src/_includes/` | One layout per edition (`1900.njk`) |
| `src/index.njk` | The present-day landing page |
| `src/1900/` | The 1900 edition: pages, its CSS, and its illustrations and photographs |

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
