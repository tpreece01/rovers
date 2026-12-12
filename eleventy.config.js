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
