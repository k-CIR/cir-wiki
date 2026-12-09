/* Skills page (active-projects/01_skills.md) deep-link support.
 * When arriving with a URL hash set by the Active Projects graph (e.g.
 * clicking a skill node there navigates to "01_skills/#<skill name>"), this
 * opens the matching skill-card details block and scrolls it into view.
 * Works with MkDocs Material instant navigation via document$.subscribe().
 */
(function () {
  "use strict";

  function slugify(name) {
    return String(name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
  }

  function init() {
    var cards = document.querySelectorAll("details.skill-card");
    if (!cards.length) return;

    var hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;

    var wanted;
    try {
      wanted = slugify(decodeURIComponent(hash));
    } catch (e) {
      wanted = slugify(hash);
    }
    if (!wanted) return;

    for (var i = 0; i < cards.length; i++) {
      var summary = cards[i].querySelector("summary");
      if (!summary || slugify(summary.textContent) !== wanted) continue;

      cards[i].open = true;
      cards[i].classList.add("skill-card--target");
      cards[i].scrollIntoView({ behavior: "smooth", block: "center" });
      // Brief highlight so the matched card is obvious among the rest of
      // the (collapsed) list, then fades back to the normal card style.
      setTimeout(function (el) {
        return function () { el.classList.remove("skill-card--target"); };
      }(cards[i]), 2200);
      break;
    }
  }

  if (typeof document$ !== "undefined") {
    // MkDocs Material instant navigation
    document$.subscribe(init);
  } else {
    document.addEventListener("DOMContentLoaded", init);
  }
})();
