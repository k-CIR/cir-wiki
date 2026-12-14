/* Researcher–Project / Researcher–Skill force-directed graph for the Active
 * Projects page. Requires D3 v7 to be loaded before this script.
 * Works with MkDocs Material instant navigation via document$.subscribe().
 *
 * The graph is built from three hand-editable files (no build step needed):
 *   - researchers.csv : name, link, skill1..skill5
 *   - projects.csv    : name, summary, status, researcher1..researcher5,
 *                        3T, 7T, MEG, EEG, PET-CT (binary flags), link
 *   - skills.json     : [{ name, description }, ...] — optional prose per
 *                        distinct skill name used in researchers.csv.
 * Projects reference researchers by name; those names are matched
 * (case-insensitively) against researchers.csv to build the graph edges.
 *
 * The graph has two mutually exclusive views, switched with the
 * Projects/Skills toggle above it:
 *   - "projects" (default): researchers + project nodes, same as before.
 *   - "skills": researchers + skill nodes (one per distinct skill name),
 *     each connected to every researcher who lists it. Project nodes are
 *     not shown at all in this view (skills *replace* projects rather than
 *     layering on top of them, which used to make the combined graph hard
 *     to read).
 * Whichever view is active, its hub type (project or skill) is generically
 * referred to below as "the hub" — most of the interaction code (search,
 * click-to-highlight, the list below the graph, the fullscreen popup) is
 * written once against that generic concept rather than duplicated per view.
 */
(function () {
  "use strict";

  var MODALITY_COLUMNS = [
    { col: "3T", label: "3T MRI" },
    { col: "7T", label: "7T MRI" },
    { col: "MEG", label: "MEG" },
    { col: "EEG", label: "EEG" },
    { col: "PET-CT", label: "PET-CT" }
  ];

  var RESEARCHER_COLUMNS = ["researcher1", "researcher2", "researcher3", "researcher4", "researcher5"];
  var SKILL_COLUMNS = ["skill1", "skill2", "skill3", "skill4", "skill5"];

  // Watches Material's light/dark palette toggle, which flips
  // document.body's data-md-color-scheme attribute instantly without a page
  // navigation (so document$.subscribe(init) never fires for it on its
  // own). render() reads that attribute once up front and bakes the result
  // into plain SVG fill/stroke attributes for performance, so without this
  // observer, toggling the palette after the graph has already rendered
  // would leave it showing the *other* mode's (hardcoded) colours. Tracked
  // at module scope (not inside init()) and disconnected before every
  // re-attach so repeated init() calls (instant navigation, or the palette
  // change this itself reacts to) never stack duplicate observers.
  var paletteObserver = null;

  function init() {
    var svgEl = document.getElementById("researcher-graph-svg");
    if (!svgEl) return;

    // Clear previous render (triggered again on instant-navigation re-entry)
    d3.select("#researcher-graph-svg").selectAll("*").remove();

    if (paletteObserver) { paletteObserver.disconnect(); }
    paletteObserver = new MutationObserver(function () { init(); });
    paletteObserver.observe(document.body, { attributes: true, attributeFilter: ["data-md-color-scheme"] });

    var wrapper = svgEl.closest(".researcher-graph-wrapper");
    var width = (wrapper ? wrapper.clientWidth : 800) || 800;
    var height = 672; // 560 + 20%

    // Populated by render() once the graph data has loaded, so the card
    // popup (see render()) can react to fullscreen changes that happen
    // before that — this object is the only thing shared between the two,
    // since render() is a sibling function and can't close over locals
    // declared here directly.
    var fullscreenHooks = { onChange: function () {} };

    // ── Fullscreen toggle ─────────────────────────────────────────────────────
    // Just hands the existing graph stage element to the Fullscreen API and
    // lets CSS (:fullscreen rules) stretch it + the SVG to fill the screen.
    // The SVG's viewBox then scales its existing content to fit the larger
    // rendered size on its own, so none of the D3 simulation/zoom state set
    // up below needs to know fullscreen exists at all.
    (function setupFullscreenToggle() {
      var stageEl = document.getElementById("researcher-graph-stage");
      var fullscreenBtn = document.getElementById("graph-fullscreen-toggle");
      if (!stageEl || !fullscreenBtn) return;

      var requestFs = stageEl.requestFullscreen || stageEl.webkitRequestFullscreen;
      var exitFs = document.exitFullscreen || document.webkitExitFullscreen;

      function currentFullscreenElement() {
        return document.fullscreenElement || document.webkitFullscreenElement;
      }

      function updateButtonLabel() {
        var isFullscreen = currentFullscreenElement() === stageEl;
        var label = isFullscreen ? "Exit fullscreen" : "Toggle fullscreen";
        fullscreenBtn.title = label;
        fullscreenBtn.setAttribute("aria-label", label);
      }

      fullscreenBtn.onclick = function () {
        if (currentFullscreenElement() === stageEl) {
          if (exitFs) exitFs.call(document);
        } else if (requestFs) {
          requestFs.call(stageEl);
        }
      };

      // Use .onfullscreenchange (property) to avoid stacking listeners on
      // instant-navigation re-entry, same reasoning as .oninput/.onchange
      // elsewhere in this file.
      document.onfullscreenchange = function () {
        updateButtonLabel();
        fullscreenHooks.onChange();
      };
      document.onwebkitfullscreenchange = document.onfullscreenchange;
      updateButtonLabel();
    })();

    Promise.all([
      fetch("./researchers.csv").then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status + " loading researchers.csv");
        return r.text();
      }),
      fetch("./projects.csv").then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status + " loading projects.csv");
        return r.text();
      }),
      fetchSkillsJson()
    ])
      .then(function (results) {
        var researcherRows = csvToObjects(results[0]);
        var projectRows = csvToObjects(results[1]);
        var skillDescById = results[2];
        var data = buildGraphData(researcherRows, projectRows, skillDescById);
        render(data, width, height, fullscreenHooks);
      })
      .catch(function (err) {
        console.error("[researcher-graph] Failed to load researchers.csv / projects.csv:", err);
      });
  }

  // skills.json is optional extra prose per skill (see docs/active-projects
  // "Add or edit a skill description"); its absence or malformed content
  // must never block the graph itself from rendering, so failures here
  // resolve to an empty map instead of rejecting the outer Promise.all.
  function fetchSkillsJson() {
    return fetch("./skills.json")
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (rows) {
        var byKey = {};
        (Array.isArray(rows) ? rows : []).forEach(function (row) {
          if (!row || !row.name) return;
          var key = String(row.name).trim().toLowerCase();
          if (!key) return;
          byKey[key] = String(row.description || "").trim();
        });
        return byKey;
      })
      .catch(function (err) {
        console.warn("[researcher-graph] Failed to load skills.json (skill cards will show a placeholder description):", err);
        return {};
      });
  }

  // ── CSV parsing (RFC4180-ish: quoted fields, embedded commas/quotes) ───────
  function parseCSV(text) {
    text = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;

    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else { inQuotes = false; }
        } else {
          field += c;
        }
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ",") {
        row.push(field);
        field = "";
      } else if (c === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += c;
      }
    }
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }
    // Drop blank trailing/stray rows (e.g. trailing newline in the file)
    return rows.filter(function (r) { return !(r.length === 1 && r[0].trim() === ""); });
  }

  function csvToObjects(text) {
    var rows = parseCSV(text);
    if (!rows.length) return [];
    var headers = rows[0].map(function (h) { return h.trim(); });
    return rows.slice(1).map(function (r) {
      var obj = {};
      headers.forEach(function (h, idx) {
        obj[h] = (r[idx] !== undefined ? r[idx] : "").trim();
      });
      return obj;
    });
  }

  // Lenient truthy parsing so the CSV can be edited with TRUE/FALSE, x/blank,
  // yes/no, or 1/0 — whatever is most natural in a spreadsheet tool.
  function truthy(v) {
    if (!v) return false;
    var s = String(v).trim().toLowerCase();
    return s === "true" || s === "1" || s === "x" || s === "yes" || s === "y";
  }

  function slugify(name) {
    return (
      "n-" +
      String(name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")
    );
  }

  // Builds the data the renderer expects, from the parsed CSV row sets plus
  // the optional skill-description map. Researcher nodes are built once and
  // shared between both views (so a researcher visible in both keeps a
  // stable identity/position); `projectViewResearcherIds` /
  // `skillViewResearcherIds` say which of them are visible in each view.
  function buildGraphData(researcherRows, projectRows, skillDescById) {
    var researcherNodes = [];
    var researcherByName = {};
    var projectNodes = [];
    var projectLinks = [];
    var skillById = {};
    var skillLinks = [];
    var skillLinkKeys = {};
    var connectedToProjectIds = new Set();
    var connectedToSkillIds = new Set();

    researcherRows.forEach(function (r) {
      if (!r.name) return;
      var skills = SKILL_COLUMNS
        .map(function (col) { return (r[col] || "").trim(); })
        .filter(Boolean);

      var node = {
        id: "r-" + slugify(r.name),
        label: r.name,
        type: "researcher",
        link: r.link || "",
        skills: skills
      };
      researcherNodes.push(node);
      researcherByName[r.name.trim().toLowerCase()] = node;

      skills.forEach(function (skillName) {
        var skillKey = skillName.toLowerCase();
        var skillId = "sk-" + slugify(skillName);
        if (!skillById[skillKey]) {
          skillById[skillKey] = {
            id: skillId,
            label: skillName,
            type: "skill",
            description: skillDescById[skillKey] || ""
          };
        }
        var linkKey = node.id + "|" + skillId;
        if (!skillLinkKeys[linkKey]) {
          skillLinkKeys[linkKey] = true;
          skillLinks.push({ source: node.id, target: skillId, kind: "skill" });
          connectedToSkillIds.add(node.id);
        }
      });
    });

    projectRows.forEach(function (p) {
      if (!p.name) return;
      var id = "p-" + slugify(p.name);
      var modalities = MODALITY_COLUMNS
        .filter(function (m) { return truthy(p[m.col]); })
        .map(function (m) { return m.label; });

      projectNodes.push({
        id: id,
        label: p.name,
        type: "project",
        status: p.status || "Active",
        description: p.summary || "",
        modalities: modalities,
        link: p.link || ""
      });

      RESEARCHER_COLUMNS.forEach(function (col) {
        var rName = p[col];
        if (!rName) return;
        var rNode = researcherByName[rName.trim().toLowerCase()];
        if (!rNode) {
          console.warn(
            '[researcher-graph] Project "' + p.name + '" references unknown researcher "' +
              rName + '" — add a matching row to researchers.csv.'
          );
          return;
        }
        projectLinks.push({ source: rNode.id, target: id, kind: "project" });
        connectedToProjectIds.add(rNode.id);
      });
    });

    var skillNodes = Object.keys(skillById).map(function (k) { return skillById[k]; });

    return {
      researcherNodes: researcherNodes,
      projectNodes: projectNodes,
      projectLinks: projectLinks,
      skillNodes: skillNodes,
      skillLinks: skillLinks,
      projectViewResearcherIds: connectedToProjectIds,
      skillViewResearcherIds: connectedToSkillIds
    };
  }

  function render(rawData, width, height, fullscreenHooks) {
    // Editable layout tuning (node position nudges/locks, initial
    // zoom/pan) lives in docs/javascripts/researcher-graph-layout.js, a
    // separate file loaded just before this one (see mkdocs.yml's
    // extra_javascript) — see that file for what each value means and
    // AGENTS.md's "Updating the Active Projects graph" for the full
    // workflow. Falling back to empty/neutral defaults here means a
    // missing or not-yet-loaded config file degrades gracefully (plain
    // ring/spiral placement, default zoom) rather than breaking the graph.
    var LAYOUT_CONFIG = window.__RESEARCHER_GRAPH_LAYOUT__ || {};

    // Deep-copy so D3 can mutate freely across re-renders
    var researcherNodeById = {};
    rawData.researcherNodes.forEach(function (d) {
      researcherNodeById[d.id] = Object.assign({}, d);
    });
    var projectNodes = rawData.projectNodes.map(function (d) { return Object.assign({}, d); });
    var projectLinks = rawData.projectLinks.map(function (d) { return Object.assign({}, d); });
    var skillNodes = rawData.skillNodes.map(function (d) { return Object.assign({}, d); });
    var skillLinks = rawData.skillLinks.map(function (d) { return Object.assign({}, d); });
    var projectViewResearcherIds = rawData.projectViewResearcherIds;
    var skillViewResearcherIds = rawData.skillViewResearcherIds;

    // "projects" or "skills" — which hub type is currently shown. Projects
    // is always the default/landing view.
    var currentView = "projects";

    function currentHubType() { return currentView === "skills" ? "skill" : "project"; }
    function hubNodesForView(view) { return view === "skills" ? skillNodes : projectNodes; }
    function hubLinksForView(view) { return view === "skills" ? skillLinks : projectLinks; }
    function researcherIdsForView(view) { return view === "skills" ? skillViewResearcherIds : projectViewResearcherIds; }

    // The live arrays handed to the simulation/renderer; rebuilt wholesale
    // by applyView() on every switch.
    var nodes = [];
    var links = [];

    // ── Colour scheme (respects Material light / dark mode) ──────────────────
    // Light-mode link opacity is deliberately higher than the dark-mode
    // value (0.14 read as "pretty much invisible" against the light card
    // background) rather than symmetric — the two modes don't need the same
    // raw alpha to read as similarly-visible against their own background.
    var isDark = document.body.getAttribute("data-md-color-scheme") === "slate";
    var C = {
      researcher : isDark ? "#60a5fa" : "#2563eb",
      projectActive   : isDark ? "#fb923c" : "#ea580c",
      projectPlanning : isDark ? "#a78bfa" : "#7c3aed",
      projectCompleted: "#3bb367",
      skill      : isDark ? "#f472b6" : "#db2777",
      link       : isDark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.35)",
      label      : isDark ? "#d1d5db" : "#1f2937",
      // Text halo: kept light in light mode (vs. the node outline below) so
      // it still reads as a contrasting "glow" behind label text crossing
      // over busy, variously-coloured node/link backgrounds.
      labelStroke: isDark ? "#0f172a" : "#ffffff",
      // Node circle outline: a white outline in light mode nearly
      // disappears against the page's own light background. Dark mode is
      // unaffected (its dark outline already reads fine against bright
      // node fills on a dark background).
      nodeStroke : isDark ? "#0f172a" : "#1f2937",
      dim        : 0.12,
    };

    function nodeColor(d) {
      if (d.type === "researcher") return C.researcher;
      if (d.type === "skill") return C.skill;
      if (d.status === "Planning") return C.projectPlanning;
      if (d.status === "Completed") return C.projectCompleted;
      return C.projectActive;
    }

    // Project (hub) nodes are the biggest, since they summarise the most
    // information (status, modalities). Skill nodes are deliberately
    // smaller than researcher nodes (80%) — unlike projects they never
    // replace researchers as the "main" thing being looked at, they're
    // just the connecting hub for whichever view is active.
    var RESEARCHER_RADIUS = 19;
    var PROJECT_RADIUS = 26;
    var SKILL_RADIUS = RESEARCHER_RADIUS * 0.8;

    function nodeRadius(d) {
      if (d.type === "project") return PROJECT_RADIUS;
      if (d.type === "skill") return SKILL_RADIUS;
      return RESEARCHER_RADIUS;
    }

    function findNode(id) {
      return nodes.find(function (n) { return n.id === id; });
    }

    function linkKey(d) {
      var s = d.source && d.source.id !== undefined ? d.source.id : d.source;
      var t = d.target && d.target.id !== undefined ? d.target.id : d.target;
      return s + "→" + t + "|" + (d.kind || "");
    }

    // ── SVG setup ─────────────────────────────────────────────────────────────
    var svg = d3
      .select("#researcher-graph-svg")
      .attr("width", "100%")
      .attr("height", height)
      .attr("viewBox", [0, 0, width, height]);

    var g = svg.append("g").attr("class", "rg-zoom-layer");

    var zoomBehavior = d3.zoom()
      .scaleExtent([0.15, 4])
      .on("zoom", function (event) { g.attr("transform", event.transform); });

    svg.call(zoomBehavior);

    // Start zoomed out well below 1:1 so the whole graph is visible up
    // front, scaling around the same centre point the force simulation
    // centers nodes on, then an optional pixel pan on top of that. Values
    // come from researcher-graph-layout.js (zoomScale/zoomPan) — see the
    // LAYOUT_CONFIG comment near the top of this function.
    var INITIAL_ZOOM_SCALE = typeof LAYOUT_CONFIG.zoomScale === "number"
      ? LAYOUT_CONFIG.zoomScale
      : 0.5 * Math.pow(Math.pow(2, 100 * 0.002), 4);
    var INITIAL_ZOOM_PAN = LAYOUT_CONFIG.zoomPan || { dx: 0, dy: 0 };
    var initialZoom = d3.zoomIdentity
      .translate(width / 2, height / 2)
      .scale(INITIAL_ZOOM_SCALE)
      .translate(-width / 2, -height / 2)
      .translate(INITIAL_ZOOM_PAN.dx / INITIAL_ZOOM_SCALE, INITIAL_ZOOM_PAN.dy / INITIAL_ZOOM_SCALE);
    svg.call(zoomBehavior.transform, initialZoom);

    // ── Force simulation ───────────────────────────────────────────────────────
    // Weak forceX/forceY pull every node gently toward the centre in
    // addition to forceCenter (which only recentres the overall centroid),
    // so disconnected clusters drift apart less and sit closer together.
    //
    // All the magic numbers below are collected in `tuning` and exposed as
    // live sliders (see "Graph tuning controls", bindTuningControls()) so a
    // good default layout can be found by experimentation rather than
    // guesswork. Once satisfied, bake the slider values in here as the new
    // defaults and the tuning panel can stay untouched (or be removed).
    var tuning = {
      charge: -380,
      linkDistance: 100,
      collideRadius: 50,
      centerStrength: 0.05
    };

    var simulation = d3.forceSimulation()
      .force("link",    d3.forceLink().id(function (d) { return d.id; }).distance(tuning.linkDistance))
      .force("charge",  d3.forceManyBody().strength(tuning.charge))
      .force("center",  d3.forceCenter(width / 2, height / 2))
      .force("collide", d3.forceCollide(tuning.collideRadius))
      .force("x",       d3.forceX(width / 2).strength(tuning.centerStrength))
      .force("y",       d3.forceY(height / 2).strength(tuning.centerStrength));

    // Graph tuning controls (sliders for charge/link-distance/collide/etc.)
    // are temporarily disabled — the corresponding HTML panel in index.md is
    // commented out too. The `tuning` object above still holds the actual
    // force defaults, those are untouched; only the live-slider wiring below
    // is disabled. To re-enable: uncomment this block, uncomment the
    // <details class="researcher-graph-tuning"> panel in
    // docs/active-projects/index.md, and restore the call to
    // bindTuningControls() below.
    /*
    // Re-applies every tuning value to its force (some, like distance/radius
    // functions, cache per-node/per-link values and need their setter
    // re-invoked to pick up a change, not just the underlying number
    // mutated) and reheats the simulation so the new layout is visible.
    function applyTuning() {
      simulation.force("charge").strength(tuning.charge);
      simulation.force("link").distance(tuning.linkDistance);
      simulation.force("collide").radius(tuning.collideRadius);
      simulation.force("x").strength(tuning.centerStrength);
      simulation.force("y").strength(tuning.centerStrength);
      simulation.alpha(0.5).restart();
    }

    // Wires up <input type="range" id="tune-..."> + a sibling "#tune-...-val"
    // display span, if present on the page, to a `tuning` key.
    function bindTuningControls() {
      var sliders = [
        { id: "tune-charge", key: "charge" },
        { id: "tune-link-distance", key: "linkDistance" },
        { id: "tune-collide", key: "collideRadius" },
        { id: "tune-center-strength", key: "centerStrength" }
      ];

      sliders.forEach(function (slider) {
        var input = document.getElementById(slider.id);
        if (!input) return;
        var valueEl = document.getElementById(slider.id + "-val");

        input.value = tuning[slider.key];
        if (valueEl) valueEl.textContent = tuning[slider.key];

        // Use .oninput (property) to avoid stacking listeners on re-render
        input.oninput = function () {
          tuning[slider.key] = parseFloat(input.value);
          if (valueEl) valueEl.textContent = tuning[slider.key];
          applyTuning();
        };
      });

      var resetBtn = document.getElementById("tune-reset");
      if (resetBtn) {
        resetBtn.onclick = function () {
          location.reload();
        };
      }
    }

    bindTuningControls();
    */

    // ── Initial hub node positions ────────────────────────────────────────────
    // Without this, d3.forceSimulation() assigns every node without an x/y
    // a position on a tight spiral based purely on its index in the `nodes`
    // array (the "phyllotaxis" pattern d3-force uses internally) — i.e.
    // researcher/project order from the CSVs, not graph structure. That's a
    // fairly arbitrary starting scaffold for the force layout to untangle
    // from, and it's a common source of avoidable initial edge crossings.
    //
    // Hub nodes (whichever type is active) act as the graph's "hub" nodes,
    // so giving them an orderly ring to start from (instead of the spiral)
    // gives researchers a much less chaotic scaffold to settle into between
    // the hubs they connect to. Hubs are additionally ordered around the
    // ring by their connected-researcher IDs, so hubs sharing researchers
    // start out closer together, further cutting down on initial crossings.
    //
    // Only runs once per hub type (guarded by checking for an existing x on
    // every node in the set) so switching back to a view already visited
    // keeps the layout the user settled on, instead of re-shuffling it.
    // One-off manual nudges to a hub node's starting position, applied once
    // right after the ring placement below gives it one — on top of
    // wherever on the ring it would otherwise land, not a replacement for
    // it. Keyed by node label (not id) so it reads directly against
    // projects.csv/researchers.csv. Value comes from
    // researcher-graph-layout.js's `nudges` (see the LAYOUT_CONFIG comment
    // near the top of this function) — edit entries there, not here.
    var START_POSITION_NUDGES = LAYOUT_CONFIG.nudges || {};

    // Full, PERMANENTLY FIXED positions, for *any* node (researcher,
    // project, or skill) — unlike START_POSITION_NUDGES above (a small
    // touch-up on top of the automatic ring placement, hub nodes only,
    // which still fully participates in the simulation afterwards), an
    // entry here sets n.fx/n.fy (not just n.x/n.y), so d3-force treats the
    // node as fixed and never moves it via forces — it reproduces exactly
    // what dropping/pinning a node in
    // tools/active-projects-graph-layout-editor.html shows, instead of
    // merely seeding a starting point the simulation is then free to drag
    // elsewhere (that was this mechanism's original behaviour, and the
    // mismatch between "tool pins permanently" vs "page only seeds a
    // starting x/y" was the direct cause of a locked layout visually not
    // matching the tool — if a future change ever needs the softer
    // "starting point only" behaviour instead, drop the two fx/fy lines
    // below, but note the tool would then need an equivalent change to stay
    // honest about what dropping a node actually produces on the live page).
    //
    // dx/dy are offsets from the canvas centre (width/2, height/2), same
    // convention as the nudges above, so a small discrepancy between this
    // value's original canvas width and the page's actual (responsive)
    // width only shifts the node slightly rather than breaking the layout.
    // A visitor can still drag a locked node away themselves — the existing
    // drag handler below releases fx/fy on drag end for every node
    // regardless of how it got its position, locked or not.
    //
    // Value comes from researcher-graph-layout.js's `lockedPositions` —
    // edit entries there, not here. Generate them by manually arranging the
    // graph in tools/active-projects-graph-layout-editor.html (drag nodes,
    // drop to pin, then use its "Export locked positions" button) rather
    // than hand-guessing coordinates — see AGENTS.md's "Updating the Active
    // Projects graph" section for the full workflow.
    var LOCKED_START_POSITIONS = LAYOUT_CONFIG.lockedPositions || {};

    function applyLockedStartPosition(n) {
      if (typeof n.x === "number") return false;
      var locked = LOCKED_START_POSITIONS[n.label];
      if (!locked) return false;
      n.x = width / 2 + locked.dx;
      n.y = height / 2 + locked.dy;
      n.fx = n.x;
      n.fy = n.y;
      return true;
    }

    function placeHubNodesOnRing(hubNodes, hubLinks) {
      if (!hubNodes.length) return;
      hubNodes.forEach(applyLockedStartPosition);
      if (hubNodes.every(function (n) { return typeof n.x === "number"; })) return;

      function researcherSignature(hubId) {
        return hubLinks
          .filter(function (l) { return l.target === hubId; })
          .map(function (l) { return l.source; })
          .sort()
          .join(",");
      }

      var ordered = hubNodes.slice().sort(function (a, b) {
        return researcherSignature(a.id).localeCompare(researcherSignature(b.id));
      });

      var ringRadius = Math.min(width, height) * 0.25;
      ordered.forEach(function (n, i) {
        if (typeof n.x === "number") return;
        var angle = (i / ordered.length) * 2 * Math.PI;
        n.x = width / 2 + ringRadius * Math.cos(angle);
        n.y = height / 2 + ringRadius * Math.sin(angle);
        var nudge = START_POSITION_NUDGES[n.label];
        if (nudge) {
          n.x += nudge.dx;
          n.y += nudge.dy;
        }
      });
    }

    // ── Links & nodes groups ───────────────────────────────────────────────────
    var linkLayer = g.append("g").attr("class", "rg-links");
    var nodeLayer = g.append("g").attr("class", "rg-nodes");
    var linkSel = linkLayer.selectAll("line");
    var nodeSel = nodeLayer.selectAll("g");

    var drag = d3.drag()
      .on("start", function (event, d) {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x; d.fy = d.y;
      })
      .on("drag", function (event, d) {
        d.fx = event.x; d.fy = event.y;
      })
      .on("end", function (event, d) {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null; d.fy = null;
      });

    // ── Tooltip ────────────────────────────────────────────────────────────────
    var tooltip = d3.select("#researcher-graph-tooltip");

    // Rebuilds the link/node DOM selections from the current `links`/`nodes`
    // arrays via a key-based join, so switching views can swap the whole
    // node/link set without disturbing unrelated elements.
    function updateSelections() {
      linkSel = linkLayer.selectAll("line")
        .data(links, linkKey)
        .join(
          function (enter) {
            // Skill edges render identically to project edges (both are
            // just "researcher connects to the active hub type") now that
            // the two kinds are never shown at once — the old dashed/pink
            // styling was only needed to tell them apart back when skills
            // were an optional extra layer shown alongside projects.
            return enter.append("line")
              .attr("stroke", C.link)
              .attr("stroke-width", 1.8);
          },
          function (update) { return update; },
          function (exit) { return exit.remove(); }
        );

      nodeSel = nodeLayer.selectAll("g")
        .data(nodes, function (d) { return d.id; })
        .join(
          function (enter) {
            var ng = enter.append("g")
              .attr("class", function (d) { return "rg-node rg-node--" + d.type; })
              .style("cursor", "pointer")
              .call(drag);

            ng.append("circle")
              .attr("r", nodeRadius)
              .attr("fill", nodeColor)
              .attr("stroke", C.nodeStroke)
              .attr("stroke-width", 2);

            ng.append("text")
              .text(function (d) { return d.label; })
              .attr("text-anchor", "middle")
              // Scales with each node's own radius (rather than a fixed
              // hub-vs-researcher split) so the now-smaller skill nodes
              // don't leave an oversized gap between the node and its label.
              .attr("dy", function (d) { return nodeRadius(d) + 16; })
              .attr("font-size", "11px")
              .attr("font-family", "var(--md-text-font, sans-serif)")
              .attr("fill", C.label)
              .attr("paint-order", "stroke")
              .attr("stroke", C.labelStroke)
              .attr("stroke-width", 2)
              .attr("stroke-linejoin", "round")
              .call(wrapText, 90); // wrap long labels

            ng
              .on("mouseover", function (event, d) {
                var html = "<strong>" + d.label + "</strong>";
                if (d.type === "project" && Array.isArray(d.modalities) && d.modalities.length) {
                  var chips = d.modalities
                    .map(function (m) { return '<span class="project-list-item__modality">' + escapeHtml(m) + "</span>"; })
                    .join("");
                  html += '<div class="researcher-graph-tooltip__modalities">' + chips + "</div>";
                }
                tooltip.html(html).style("opacity", "1");
              })
              .on("mousemove", function (event) {
                var rect = document.getElementById("researcher-graph-svg").getBoundingClientRect();
                tooltip
                  .style("left", (event.clientX - rect.left + 14) + "px")
                  .style("top",  (event.clientY - rect.top  - 14) + "px");
              })
              .on("mouseout", function () {
                tooltip.style("opacity", "0");
              })
              .on("click", function (event, d) {
                event.stopPropagation();
                if (selectedId === d.id) { resetHighlight(); } else { highlightNode(d, { reorder: true }); }
              });

            return ng;
          },
          function (update) { return update; },
          function (exit) { return exit.remove(); }
        );
    }

    // ── Click-to-highlight ─────────────────────────────────────────────────────
    var selectedId = null;

    // Map of hub node id (project id or skill id, whichever view is active)
    // -> { item, header, body } DOM refs, populated by buildList()
    var listItemEls = {};
    // Default (alphabetical) order of hub ids, populated by buildList()
    var hubOrder = [];
    // Active modality filter chips (e.g. "EEG", "MEG", "3T MRI", "7T MRI", "PET-CT")
    // — only meaningful in the Projects view.
    var activeModalities = new Set();

    function collapseAllListItems() {
      Object.keys(listItemEls).forEach(function (id) {
        var el = listItemEls[id];
        el.item.classList.remove("is-expanded");
        el.header.setAttribute("aria-expanded", "false");
      });
    }

    function expandListItem(id) {
      var el = listItemEls[id];
      if (!el) return;
      el.item.classList.add("is-expanded");
      el.header.setAttribute("aria-expanded", "true");
    }

    function clearListDim() {
      Object.keys(listItemEls).forEach(function (id) {
        listItemEls[id].item.classList.remove("rg-dim");
      });
    }

    // Reorders the list DOM so `topId` (a hub id) is first, or restores the
    // original alphabetical order when `topId` is null. List-click driven
    // selection never calls this, so clicking inside the list never
    // shuffles entries.
    function setListOrder(topId) {
      if (!listContainer) return;
      var order = topId
        ? [topId].concat(hubOrder.filter(function (id) { return id !== topId; }))
        : hubOrder.slice();
      order.forEach(function (id) {
        var el = listItemEls[id];
        if (el) listContainer.appendChild(el.item);
      });
    }

    function resetHighlight() {
      selectedId = null;
      nodeSel.style("opacity", 1);
      linkSel.style("opacity", 1);
      collapseAllListItems();
      clearListDim();
      setListOrder(null);
      hideCardPopup();
    }

    // ── Fullscreen card popup ─────────────────────────────────────────────────
    // While fullscreen, the list below the graph is hidden (fullscreen only
    // shows the stage element and its descendants), so selecting a hub node
    // has nowhere to show its card. This renders the same kind of card
    // content directly inside the stage, pinned to the bottom-left.
    var cardPopupEl = document.getElementById("graph-card-popup");

    function hideCardPopup() {
      if (!cardPopupEl) return;
      cardPopupEl.classList.remove("is-visible");
      cardPopupEl.innerHTML = "";
    }

    // Researchers connected to a given hub node (project or skill id).
    function contributorsFor(hubId) {
      return links
        .filter(function (l) {
          var s = l.source.id !== undefined ? l.source.id : l.source;
          var t = l.target.id !== undefined ? l.target.id : l.target;
          return s === hubId || t === hubId;
        })
        .map(function (l) {
          var s = l.source.id !== undefined ? l.source.id : l.source;
          var t = l.target.id !== undefined ? l.target.id : l.target;
          var researcherId = s === hubId ? t : s;
          return nodes.find(function (n) { return n.id === researcherId; });
        })
        .filter(Boolean);
    }

    // Project contributors list includes each researcher's own skill chips
    // (clicking one jumps to the Skills view, see jumpToSkill below) — this
    // is how skills are discoverable from inside a project card.
    function projectContributorsHtml(contributors) {
      return contributors
        .map(function (r) {
          var nameHtml = r.link
            ? '<a href="' + escapeHtml(r.link) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(r.label) + "</a>"
            : escapeHtml(r.label);
          var skillChips = (Array.isArray(r.skills) ? r.skills : [])
            .map(function (s) {
              return '<a class="project-list-item__researcher-skill" href="#" data-skill="' +
                escapeHtml(s) + '">' + escapeHtml(s) + "</a>";
            })
            .join("");
          var skillsHtml = skillChips
            ? ' <span class="project-list-item__researcher-skills">' + skillChips + "</span>"
            : "";
          return "<li>" + nameHtml + skillsHtml + "</li>";
        })
        .join("");
    }

    // Skill contributors list is just names/links — every researcher shown
    // already definitionally has this skill, so repeating skill chips here
    // would be redundant.
    function skillContributorsHtml(contributors) {
      return contributors
        .map(function (r) {
          var nameHtml = r.link
            ? '<a href="' + escapeHtml(r.link) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(r.label) + "</a>"
            : escapeHtml(r.label);
          return "<li>" + nameHtml + "</li>";
        })
        .join("");
    }

    function projectCardHtml(p, contributors) {
      var statusClass = p.status === "Planning"
        ? "project-list-item__badge--planning"
        : p.status === "Completed"
        ? "project-list-item__badge--completed"
        : "project-list-item__badge--active";

      var modalitiesHtml = (Array.isArray(p.modalities) ? p.modalities : [])
        .map(function (m) { return '<span class="project-list-item__modality">' + escapeHtml(m) + "</span>"; })
        .join("");

      var linkHtml = p.link
        ? '<p class="project-list-item__contributors-label">' +
            '<a class="project-list-item__link" href="' + escapeHtml(p.link) + '" target="_blank" rel="noopener noreferrer">Link to project page</a>' +
          "</p>"
        : "";

      return {
        headerHtml:
          '<span class="project-list-item__title">' + escapeHtml(p.label) + "</span>" +
          '<span class="project-list-item__modalities">' + modalitiesHtml + "</span>" +
          '<span class="project-list-item__badge ' + statusClass + '">' + escapeHtml(p.status) + "</span>",
        bodyHtml:
          '<p class="project-list-item__description">' + linkifyText(p.description) + "</p>" +
          linkHtml +
          '<p class="project-list-item__contributors-label">Researchers:</p>' +
          '<ul class="project-list-item__contributors">' + projectContributorsHtml(contributors) + "</ul>"
      };
    }

    function skillCardHtml(s, contributors) {
      var descriptionHtml = s.description
        ? linkifyText(s.description)
        : "<em>No description yet.</em>";

      return {
        headerHtml: '<span class="project-list-item__title">' + escapeHtml(s.label) + "</span>",
        bodyHtml:
          '<p class="project-list-item__description">' + descriptionHtml + "</p>" +
          '<p class="project-list-item__contributors-label">Researchers:</p>' +
          '<ul class="project-list-item__contributors">' + skillContributorsHtml(contributors) + "</ul>"
      };
    }

    function cardHtmlFor(d) {
      var contributors = contributorsFor(d.id);
      return d.type === "skill" ? skillCardHtml(d, contributors) : projectCardHtml(d, contributors);
    }

    function showCardPopup(d) {
      if (!cardPopupEl) return;
      var card = cardHtmlFor(d);
      cardPopupEl.innerHTML =
        '<div class="graph-card-popup__header">' + card.headerHtml + "</div>" +
        card.bodyHtml;
      cardPopupEl.classList.add("is-visible");
    }

    // Called on every fullscreen change (via fullscreenHooks, wired up in
    // init() — see there for why the indirection exists) and after every
    // selection change, so entering/exiting fullscreen with a hub node
    // already selected shows/hides the popup immediately either way.
    function updateCardPopupForFullscreen() {
      var stageEl = document.getElementById("researcher-graph-stage");
      var isFullscreen = stageEl && (document.fullscreenElement || document.webkitFullscreenElement) === stageEl;
      if (!isFullscreen) { hideCardPopup(); return; }

      var selected = selectedId ? findNode(selectedId) : null;
      if (selected && selected.type === currentHubType()) {
        showCardPopup(selected);
      } else {
        hideCardPopup();
      }
    }

    if (fullscreenHooks) fullscreenHooks.onChange = updateCardPopupForFullscreen;

    // `opts.reorder`: when true (graph node clicks) and `d` is the active
    // hub type, the matching list item is moved to the top so it's visible
    // without scrolling. List-item clicks pass no `opts`, so the list order
    // never changes there.
    function highlightNode(d, opts) {
      selectedId = d.id;
      var neighbors = new Set([d.id]);
      links.forEach(function (l) {
        var s = l.source.id !== undefined ? l.source.id : l.source;
        var t = l.target.id !== undefined ? l.target.id : l.target;
        if (s === d.id) neighbors.add(t);
        if (t === d.id) neighbors.add(s);
      });
      nodeSel.style("opacity", function (n) {
        return neighbors.has(n.id) ? 1 : C.dim;
      });
      linkSel.style("opacity", function (l) {
        var s = l.source.id !== undefined ? l.source.id : l.source;
        var t = l.target.id !== undefined ? l.target.id : l.target;
        return (s === d.id || t === d.id) ? 1 : C.dim;
      });

      // Hub nodes related to the selection: the hub itself when a hub node
      // is selected, or its directly-connected hubs when a researcher node
      // is selected.
      var hubType = currentHubType();
      var relatedHubIds = new Set();
      if (d.type === hubType) {
        relatedHubIds.add(d.id);
      } else {
        neighbors.forEach(function (id) {
          if (id === d.id) return;
          var n = findNode(id);
          if (n && n.type === hubType) relatedHubIds.add(id);
        });
      }

      collapseAllListItems();
      Object.keys(listItemEls).forEach(function (id) {
        listItemEls[id].item.classList.toggle("rg-dim", !relatedHubIds.has(id));
      });

      if (d.type === hubType) {
        expandListItem(d.id);
        if (opts && opts.reorder) {
          setListOrder(d.id);
        }
      }

      updateCardPopupForFullscreen();
    }

    svg.on("click", resetHighlight);

    // ── List (below the graph) ──────────────────────────────────────────────
    var listContainer = document.getElementById("project-list");

    function buildList(container) {
      container.innerHTML = "";
      listItemEls = {};
      hubOrder = [];

      var hubType = currentHubType();
      var hubs = nodes
        .filter(function (d) { return d.type === hubType; })
        .sort(function (a, b) { return a.label.localeCompare(b.label, undefined, { sensitivity: "base" }); });

      hubs.forEach(function (d) {
        hubOrder.push(d.id);

        var item = document.createElement("div");
        item.className = "project-list-item";
        item.dataset.id = d.id;

        var header = document.createElement("button");
        header.type = "button";
        header.className = "project-list-item__header";
        header.setAttribute("aria-expanded", "false");

        var body = document.createElement("div");
        body.className = "project-list-item__body";

        var card = cardHtmlFor(d);
        header.innerHTML = card.headerHtml + '<span class="project-list-item__chevron" aria-hidden="true">\u203A</span>';
        body.innerHTML = card.bodyHtml;

        item.appendChild(header);
        item.appendChild(body);
        container.appendChild(item);

        listItemEls[d.id] = { item: item, header: header, body: body };

        header.addEventListener("click", function () {
          if (selectedId === d.id) { resetHighlight(); } else { highlightNode(d); }
        });
      });
    }

    function escapeHtml(str) {
      return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    }

    // Supports simple Markdown-style links in free-text fields (project
    // summaries, skill descriptions), so editors can write
    // "See [this link](https://example.com) for details." without needing
    // to hand-write HTML. Only http(s) URLs are linkified; any other text
    // (including unmatched brackets) is escaped as plain text.
    function linkifyText(str) {
      var text = String(str == null ? "" : str);
      var linkPattern = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
      var html = "";
      var lastIndex = 0;
      var match;
      while ((match = linkPattern.exec(text)) !== null) {
        html += escapeHtml(text.slice(lastIndex, match.index));
        html +=
          '<a href="' + escapeHtml(match[2]) + '" target="_blank" rel="noopener noreferrer">' +
          escapeHtml(match[1]) + "</a>";
        lastIndex = match.index + match[0].length;
      }
      html += escapeHtml(text.slice(lastIndex));
      return html;
    }

    // ── Skill chip clicks (inside project cards / popup) ─────────────────────
    // Project cards list each contributor's skills as clickable chips. Since
    // the Skills page no longer exists as a separate destination, clicking
    // one switches the graph itself to the Skills view and highlights that
    // skill node — event-delegated so it keeps working after list/popup
    // content is regenerated.
    function jumpToSkill(name) {
      var targetId = "sk-" + slugify(name);
      var target = skillNodes.find(function (n) { return n.id === targetId; }) ||
        skillNodes.find(function (n) { return n.label.toLowerCase() === String(name).trim().toLowerCase(); });
      if (!target) {
        console.warn('[researcher-graph] No skill node found for "' + name + '".');
        return;
      }
      switchView("skills");
      highlightNode(target, { reorder: true });
    }

    function bindSkillChipDelegation(containerEl) {
      if (!containerEl) return;
      containerEl.addEventListener("click", function (event) {
        var chip = event.target.closest(".project-list-item__researcher-skill");
        if (!chip || !containerEl.contains(chip)) return;
        event.preventDefault();
        event.stopPropagation();
        jumpToSkill(chip.dataset.skill);
      });
    }

    bindSkillChipDelegation(listContainer);
    bindSkillChipDelegation(cardPopupEl);

    // ── Text filter ────────────────────────────────────────────────────────────
    var filterInput = document.getElementById("graph-filter");

    // Re-run whenever the query changes AND whenever the underlying node set
    // changes (e.g. switching views), so a query matching a skill name
    // doesn't require retyping after switching to the Skills view.
    function applyTextFilter() {
      if (!filterInput) return false;
      var q = filterInput.value.trim().toLowerCase();
      if (!q) return false;
      var matchIds = new Set(
        nodes
          .filter(function (n) { return n.label.toLowerCase().includes(q); })
          .map(function (n) { return n.id; })
      );

      // Expand each match to its direct neighbours too, the same as
      // clicking a node would — so e.g. searching a skill also lights up
      // the researchers who have it, not just the skill bubble itself.
      var visibleIds = new Set(matchIds);
      links.forEach(function (l) {
        var s = l.source.id !== undefined ? l.source.id : l.source;
        var t = l.target.id !== undefined ? l.target.id : l.target;
        if (matchIds.has(s)) visibleIds.add(t);
        if (matchIds.has(t)) visibleIds.add(s);
      });

      nodeSel.style("opacity", function (n) { return visibleIds.has(n.id) ? 1 : C.dim; });
      linkSel.style("opacity", function (l) {
        var s = l.source.id !== undefined ? l.source.id : l.source;
        var t = l.target.id !== undefined ? l.target.id : l.target;
        return (visibleIds.has(s) && visibleIds.has(t)) ? 1 : C.dim;
      });
      Object.keys(listItemEls).forEach(function (id) {
        listItemEls[id].item.classList.toggle("rg-dim", !visibleIds.has(id));
      });
      return true;
    }

    if (filterInput) {
      filterInput.value = "";
      // Use .oninput (property) to avoid stacking listeners on re-render
      filterInput.oninput = function () {
        if (!applyTextFilter()) resetHighlight();
      };
    }

    // ── Modality filter (Projects view only) ───────────────────────────────────
    // Highlights projects (and their connected researchers) whose `modalities`
    // array contains every one of the currently active chips, both in the
    // graph and in the list below it. Matching is AND across selected chips
    // (a project must use ALL selected modalities, not just any one of them).
    function applyModalityFilter() {
      var activeModalityList = Array.from(activeModalities);
      var matchedProjectIds = new Set(
        nodes
          .filter(function (n) {
            return n.type === "project" &&
              Array.isArray(n.modalities) &&
              activeModalityList.every(function (m) { return n.modalities.includes(m); });
          })
          .map(function (n) { return n.id; })
      );

      var matchedIds = new Set(matchedProjectIds);
      links.forEach(function (l) {
        var s = l.source.id !== undefined ? l.source.id : l.source;
        var t = l.target.id !== undefined ? l.target.id : l.target;
        if (matchedProjectIds.has(s)) matchedIds.add(t);
        if (matchedProjectIds.has(t)) matchedIds.add(s);
      });

      nodeSel.style("opacity", function (n) { return matchedIds.has(n.id) ? 1 : C.dim; });
      linkSel.style("opacity", function (l) {
        var s = l.source.id !== undefined ? l.source.id : l.source;
        var t = l.target.id !== undefined ? l.target.id : l.target;
        return (matchedProjectIds.has(s) || matchedProjectIds.has(t)) ? 1 : C.dim;
      });

      Object.keys(listItemEls).forEach(function (id) {
        listItemEls[id].item.classList.toggle("rg-dim", !matchedProjectIds.has(id));
      });
    }

    var modalityFilterEl = document.getElementById("modality-filter");
    if (modalityFilterEl) {
      var modalityChips = modalityFilterEl.querySelectorAll(".rg-modality-chip");
      modalityChips.forEach(function (btn) {
        btn.setAttribute("aria-pressed", "false");
        // Use .onclick (property) to avoid stacking listeners on re-render
        btn.onclick = function () {
          var modality = btn.dataset.modality;
          if (activeModalities.has(modality)) {
            activeModalities.delete(modality);
            btn.classList.remove("is-active");
            btn.setAttribute("aria-pressed", "false");
          } else {
            activeModalities.add(modality);
            btn.classList.add("is-active");
            btn.setAttribute("aria-pressed", "true");
          }
          if (activeModalities.size === 0) {
            resetHighlight();
          } else {
            applyModalityFilter();
          }
        };
      });
    }

    function clearModalityFilter() {
      if (!activeModalities.size) return;
      activeModalities.clear();
      if (modalityFilterEl) {
        modalityFilterEl.querySelectorAll(".rg-modality-chip").forEach(function (btn) {
          btn.classList.remove("is-active");
          btn.setAttribute("aria-pressed", "false");
        });
      }
    }

    // ── Legend / modality-filter chrome per view ─────────────────────────────
    function updateViewChrome(view) {
      var legendProjectsEl = document.getElementById("legend-projects");
      var legendSkillEl = document.getElementById("legend-skill");
      if (legendProjectsEl) legendProjectsEl.style.display = view === "skills" ? "none" : "";
      if (legendSkillEl) legendSkillEl.style.display = view === "skills" ? "" : "none";
      if (modalityFilterEl) modalityFilterEl.style.display = view === "skills" ? "none" : "";
    }

    // ── Projects/Skills view toggle ───────────────────────────────────────────
    var viewToggleEl = document.getElementById("graph-view-toggle");
    var viewToggleButtons = viewToggleEl ? viewToggleEl.querySelectorAll(".rg-view-toggle-btn") : [];

    function updateToggleButtonsUI() {
      viewToggleButtons.forEach(function (btn) {
        var isActive = btn.dataset.view === currentView;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-pressed", isActive ? "true" : "false");
      });
    }

    // `alpha`: how much energy to reheat the simulation with. The very
    // first draw uses the simulation's natural starting alpha (1, the same
    // as a fresh d3.forceSimulation() would use on its own) so the initial
    // layout gets the full, unhurried settling time it needs to untangle —
    // reheating to a lower value here (as every later view switch does, to
    // avoid a jarring full re-shuffle of nodes already in a decent spot)
    // was cutting that settling time short and left the Projects view
    // visibly more tangled than before.
    function applyView(alpha) {
      var researcherIds = researcherIdsForView(currentView);
      var visibleResearchers = Object.keys(researcherNodeById)
        .map(function (id) { return researcherNodeById[id]; })
        .filter(function (r) { return researcherIds.has(r.id); });
      var hubs = hubNodesForView(currentView);

      visibleResearchers.forEach(applyLockedStartPosition);
      placeHubNodesOnRing(hubs, hubLinksForView(currentView));

      nodes = visibleResearchers.concat(hubs);
      links = hubLinksForView(currentView);

      simulation.nodes(nodes);
      simulation.force("link").links(links);
      simulation.alpha(alpha).restart();

      updateSelections();
      buildList(listContainer);
      updateViewChrome(currentView);
      resetHighlight();

      // Re-apply whichever filter is currently active against the new node
      // set (a search query takes priority over the modality chips, same as
      // when both would otherwise be driven by separate user actions).
      if (!applyTextFilter() && currentView === "projects" && activeModalities.size) {
        applyModalityFilter();
      }
    }

    function switchView(view) {
      if (view !== "projects" && view !== "skills") return;
      if (view === currentView) return;
      currentView = view;
      if (view === "projects") clearModalityFilter();
      updateToggleButtonsUI();
      applyView(0.7);
    }

    viewToggleButtons.forEach(function (btn) {
      btn.onclick = function () {
        switchView(btn.dataset.view);
      };
    });

    // Initial draw: Projects view, which is also the module-level default.
    updateToggleButtonsUI();
    applyView(1);

    // ── Deep link: ?skill=<name> ─────────────────────────────────────────────────
    // Lets other pages link straight into the graph with a given skill node
    // highlighted, switching to the Skills view first if needed.
    (function applySkillDeepLink() {
      var params = new URLSearchParams(window.location.search);
      var skillParam = params.get("skill");
      if (!skillParam) return;
      jumpToSkill(skillParam);
    })();

    // Point on the line from `from` to `to`, offset `radius` px away from
    // `from` toward `to` — i.e. where that line crosses `from`'s own node
    // circle boundary, rather than `from`'s exact centre. Used so a link
    // visually stops at each node's edge instead of running underneath it
    // to the centre: with a dimmed (semi-transparent) selected/unselected
    // node, a centre-to-centre line was visible straight through the
    // node's fill, which read as a rendering glitch.
    function pointAtNodeEdge(from, to, radius) {
      var dx = to.x - from.x;
      var dy = to.y - from.y;
      var dist = Math.sqrt(dx * dx + dy * dy) || 1; // guard divide-by-zero for coincident nodes
      var ratio = radius / dist;
      return { x: from.x + dx * ratio, y: from.y + dy * ratio };
    }

    // ── Tick ───────────────────────────────────────────────────────────────────
    simulation.on("tick", function () {
      linkSel
        .attr("x1", function (d) { return pointAtNodeEdge(d.source, d.target, nodeRadius(d.source) + 1).x; })
        .attr("y1", function (d) { return pointAtNodeEdge(d.source, d.target, nodeRadius(d.source) + 1).y; })
        .attr("x2", function (d) { return pointAtNodeEdge(d.target, d.source, nodeRadius(d.target) + 1).x; })
        .attr("y2", function (d) { return pointAtNodeEdge(d.target, d.source, nodeRadius(d.target) + 1).y; });
      nodeSel.attr("transform", function (d) {
        return "translate(" + d.x + "," + d.y + ")";
      });
    });
  }

  // ── Utility: wrap SVG text to a max pixel width ────────────────────────────
  function wrapText(textSel, maxWidth) {
    textSel.each(function () {
      var text  = d3.select(this);
      var words = text.text().split(/\s+/).reverse();
      var lineHeight = 13; // px
      var dy = parseFloat(text.attr("dy")) || 0;
      var tspan = text.text(null)
        .append("tspan")
        .attr("x", 0)
        .attr("dy", dy + "px");

      var line  = [];
      var lineNum = 0;
      var word;

      while ((word = words.pop())) {
        line.push(word);
        tspan.text(line.join(" "));
        if (tspan.node().getComputedTextLength() > maxWidth && line.length > 1) {
          line.pop();
          tspan.text(line.join(" "));
          line = [word];
          tspan = text.append("tspan")
            .attr("x", 0)
            .attr("dy", (++lineNum * lineHeight) + "px")
            .text(word);
        }
      }
    });
  }

  // ── Bootstrap ─────────────────────────────────────────────────────────────
  if (typeof document$ !== "undefined") {
    // MkDocs Material instant navigation
    document$.subscribe(init);
  } else {
    document.addEventListener("DOMContentLoaded", init);
  }
})();
