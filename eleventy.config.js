// Eleventy configuration for "Blackburn Rovers through time".
//
// src/            page templates, one folder per era (src/1900/, later src/1925/ ...)
// src/_includes/  layouts, one per era
// src/_data/      loaders that read the results database in data/
// data/           the results database itself (CSV), and the scripts that build it live in scripts/
// _site/          the built static site (not committed)

export default function (eleventyConfig) {
  // Each era keeps its own stylesheet and images beside its pages.
  eleventyConfig.addPassthroughCopy("src/**/css/*.css");
  eleventyConfig.addPassthroughCopy("src/**/img/**/*.{svg,jpg,png,gif}");
  eleventyConfig.addPassthroughCopy("src/**/fonts/*.{woff2,txt}");
  eleventyConfig.addPassthroughCopy("src/**/js/*.js");
  // The custom domain for GitHub Pages.
  eleventyConfig.addPassthroughCopy("CNAME");

  // --- Filters for writing dates and results in period style ---

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
  const DAYS = ["Sun.", "Mon.", "Tue.", "Wed.", "Thu.", "Fri.", "Sat."];
  const toDate = (iso) => new Date(`${iso}T12:00:00Z`);

  // "Sat. 1" for a fixture list
  eleventyConfig.addFilter("shortDay", (iso) => {
    if (!iso) return "—";
    const d = toDate(iso);
    return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()}`;
  });
  // "SEPTEMBER, 1900"
  eleventyConfig.addFilter("monthHeading", (iso) => {
    const d = toDate(iso);
    return `${MONTHS[d.getUTCMonth()].toUpperCase()}, ${d.getUTCFullYear()}`;
  });
  // "February 9th, 1901"
  eleventyConfig.addFilter("longDate", (iso) => {
    if (!iso) return "";
    const d = toDate(iso), n = d.getUTCDate();
    const th = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
    return `${MONTHS[d.getUTCMonth()]} ${n}${th}, ${d.getUTCFullYear()}`;
  });
  const th = (n) => (n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th");
  const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  // "11th"
  eleventyConfig.addFilter("ordinal", (n) => `${n}${th(Number(n))}`);
  // "Saturday, 31st October"
  eleventyConfig.addFilter("dayMonth", (iso) => {
    if (!iso) return "Date not recorded";
    const d = toDate(iso), n = d.getUTCDate();
    return `${WEEKDAYS[d.getUTCDay()]}, ${n}${th(n)} ${MONTHS[d.getUTCMonth()]}`;
  });
  // "31 Oct" / "31/10/75" styles for later editions
  eleventyConfig.addFilter("shortDate", (iso) => {
    if (!iso) return "—";
    const d = toDate(iso);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`;
  });
  eleventyConfig.addFilter("year", (iso) => (iso ? iso.slice(0, 4) : ""));
  // "1924-25" -> "1924–25"
  eleventyConfig.addFilter("season", (s) => String(s).replace("-", "–"));
  // Score from Rovers' side: "3–1"
  eleventyConfig.addFilter("score", (m) => `${m.goals_for}–${m.goals_against}`);
  // 4060 -> "4,060"
  eleventyConfig.addFilter("commas", (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","));
  // Find a club's row in a table
  eleventyConfig.addFilter("rowFor", (table, club) => (table || []).find((r) => r.club === club));
  eleventyConfig.addFilter("last", (a) => (a && a.length ? a[a.length - 1] : null));
  eleventyConfig.addFilter("where", (a, key, value) => (a || []).filter((x) => x[key] === value));
  eleventyConfig.addFilter("monthKey", (iso) => (iso ? iso.slice(0, 7) : "undated"));
  // Won / Drawn / Lost, and the class used to colour it
  eleventyConfig.addFilter("outcome", (m) =>
    m.goals_for > m.goals_against ? "W" : m.goals_for < m.goals_against ? "L" : "D");

  return {
    dir: { input: "src", includes: "_includes", data: "_data", output: "_site" },
    templateFormats: ["njk", "md", "html"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
  };
}
