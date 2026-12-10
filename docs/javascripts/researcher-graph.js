/* Researcher–Project force-directed graph for the Active Projects page.
 * Requires D3 v7 to be loaded before this script.
 * Works with MkDocs Material instant navigation via document$.subscribe().
 *
 * The graph is built from two hand-editable CSV files (no build step needed):
 *   - researchers.csv : name, link, skill1..skill5
 *   - projects.csv    : name, summary, status, researcher1..researcher5,
 *                        3T, 7T, MEG, EEG, PET-CT (binary flags), link
 * Projects reference researchers by name; those names are matched
 * (case-insensitively) against researchers.csv to build the graph edges.
 * Skills are optional per-researcher tags; when the "Show skills" toggle is
 * on, each distinct skill becomes its own node connected to every researcher
 * who lists it.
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

  function init() {
    var svgEl = document.getElementById("researcher-graph-svg");
    if (!svgEl) return;

    // Clear previous render (triggered again on instant-navigation re-entry)
    d3.select("#researcher-graph-svg").selectAll("*").remove();

    var wrapper = svgEl.closest(".researcher-graph-wrapper");
    var width = (wrapper ? wrapper.clientWidth : 800) || 800;
    var height = 672; // 560 + 20%

    // Populated by render() once the graph data has loaded, so the project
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
      })
    ])
      .then(function (results) {
        var researcherRows = csvToObjects(results[0]);
        var projectRows = csvToObjects(results[1]);
        var data = buildGraphData(researcherRows, projectRows);
        render(data, width, height, fullscreenHooks);
      })
      .catch(function (err) {
        console.error("[researcher-graph] Failed to load researchers.csv / projects.csv:", err);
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

  // Builds the {nodes, links, skillNodes, skillLinks} structure the renderer
  // expects, from the two parsed CSV row sets. `nodes`/`links` cover
  // researchers and projects only (always shown); `skillNodes`/`skillLinks`
  // are the optional extra layer added when the "Show skills" toggle is on.
  function buildGraphData(researcherRows, projectRows) {
    var nodes = [];
    var links = [];
    var researcherByName = {};
    var skillById = {};
    var skillLinks = [];
    var skillLinkKeys = {};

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
      nodes.push(node);
      researcherByName[r.name.trim().toLowerCase()] = node;

      skills.forEach(function (skillName) {
        var skillKey = skillName.toLowerCase();
        var skillId = "sk-" + slugify(skillName);
        if (!skillById[skillKey]) {
          skillById[skillKey] = { id: skillId, label: skillName, type: "skill" };
        }
        var linkKey = node.id + "|" + skillId;
        if (!skillLinkKeys[linkKey]) {
          skillLinkKeys[linkKey] = true;
          skillLinks.push({ source: node.id, target: skillId, kind: "skill" });
        }
      });
    });

    projectRows.forEach(function (p) {
      if (!p.name) return;
      var id = "p-" + slugify(p.name);
      var modalities = MODALITY_COLUMNS
        .filter(function (m) { return truthy(p[m.col]); })
        .map(function (m) { return m.label; });

      nodes.push({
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
        links.push({ source: rNode.id, target: id, kind: "project" });
      });
    });

    var skillNodes = Object.keys(skillById).map(function (k) { return skillById[k]; });

    // Hide orphan researchers: anyone not connected to at least one project
    // is dropped entirely (not just dimmed), along with any of their skill
    // links/nodes that would otherwise be left dangling with no connections.
    var connectedResearcherIds = new Set(
      links.map(function (l) { return l.source; })
    );
    nodes = nodes.filter(function (n) {
      return n.type !== "researcher" || connectedResearcherIds.has(n.id);
    });
    skillLinks = skillLinks.filter(function (l) {
      return connectedResearcherIds.has(l.source);
    });
    var skillIdsStillLinked = new Set(skillLinks.map(function (l) { return l.target; }));
    skillNodes = skillNodes.filter(function (n) { return skillIdsStillLinked.has(n.id); });

    return { nodes: nodes, links: links, skillNodes: skillNodes, skillLinks: skillLinks };
  }

  function render(rawData, width, height, fullscreenHooks) {
    // Deep-copy so D3 can mutate freely across re-renders
    var nodes = rawData.nodes.map(function (d) { return Object.assign({}, d); });
    var links = rawData.links.map(function (d) { return Object.assign({}, d); });
    // Optional skill layer: kept out of `nodes`/`links` until the "Show
    // skills" toggle is switched on (see setSkillsVisible below).
    var skillNodesAll = (rawData.skillNodes || []).map(function (d) { return Object.assign({}, d); });
    var skillLinksAll = (rawData.skillLinks || []).map(function (d) { return Object.assign({}, d); });
    var skillsVisible = false;

    // ── Colour scheme (respects Material light / dark mode) ──────────────────
    var isDark = document.body.getAttribute("data-md-color-scheme") === "slate";
    var C = {
      researcher : isDark ? "#60a5fa" : "#2563eb",
      projectActive   : isDark ? "#fb923c" : "#ea580c",
      projectPlanning : isDark ? "#a78bfa" : "#7c3aed",
      projectCompleted: "#3bb367",
      skill      : isDark ? "#f472b6" : "#db2777",
      link       : isDark ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.14)",
      skillLink  : isDark ? "rgba(244,114,182,0.35)" : "rgba(219,39,119,0.3)",
      label      : isDark ? "#d1d5db" : "#1f2937",
      labelStroke: isDark ? "#0f172a" : "#ffffff",
      dim        : 0.12,
    };

    function nodeColor(d) {
      if (d.type === "researcher") return C.researcher;
      if (d.type === "skill") return C.skill;
      if (d.status === "Planning") return C.projectPlanning;
      if (d.status === "Completed") return C.projectCompleted;
      return C.projectActive;
    }

    function nodeRadius(d) {
      if (d.type === "project") return 26;
      if (d.type === "skill") return 14;
      return 19;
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
    // centers nodes on. The base scale is nudged in by 4 "steps", each
    // worth the same ~1.15x factor d3-zoom's default wheelDelta applies
    // per mouse-wheel notch (2^(100 * 0.002) for a standard 100px tick),
    // i.e. as if the user had scrolled to zoom in 4 times from 0.5.
    var baseZoomScale = 0.5;
    var wheelStepFactor = Math.pow(2, 100 * 0.002);
    var initialScale = baseZoomScale * Math.pow(wheelStepFactor, 4);
    var initialZoom = d3.zoomIdentity
      .translate(width / 2, height / 2)
      .scale(initialScale)
      .translate(-width / 2, -height / 2);
    svg.call(zoomBehavior.transform, initialZoom);

    // ── Force simulation ───────────────────────────────────────────────────────
    // Weak forceX/forceY pull every node gently toward the centre in
    // addition to forceCenter (which only recentres the overall centroid),
    // so disconnected clusters drift apart less and sit closer together.
    //
    // Skill nodes get a separate, longer link distance plus a forceRadial
    // that pulls them onto a fixed ring around the centre (strength 0 for
    // every other node, so it's a no-op until skills are shown). Without
    // this, skill nodes free-float among the researcher/project cluster and
    // their edges cross it messily; pinning them to an outer ring turns
    // that into a cleaner "halo" with far fewer crossings, since skill
    // edges then mostly radiate outward instead of cutting back inward.
    //
    // All the magic numbers below are collected in `tuning` and exposed as
    // live sliders (see "Graph tuning controls", bindTuningControls()) so a
    // good default layout can be found by experimentation rather than
    // guesswork. Once satisfied, bake the slider values in here as the new
    // defaults and the tuning panel can stay untouched (or be removed).
    var tuning = {
      charge: -380,
      linkDistance: 100,
      skillLinkDistance: 120,
      collideRadius: 50,
      centerStrength: 0.05,
      skillRingRadius: Math.max(220, Math.min(width, height) * 0.42),
      skillRingStrength: 0.5
    };

    // ── Initial node positions ───────────────────────────────────────────────
    // Without this, d3.forceSimulation() assigns every node without an x/y
    // a position on a tight spiral based purely on its index in the `nodes`
    // array (the "phyllotaxis" pattern d3-force uses internally) — i.e.
    // researcher/project order from the CSVs, not graph structure. That's a
    // fairly arbitrary starting scaffold for the force layout to untangle
    // from, and it's a common source of avoidable initial edge crossings.
    //
    // Any node here can have its starting `x`/`y` set explicitly before the
    // simulation is created (as below) — d3 only auto-places nodes that
    // don't already have one. Projects act as the graph's "hub" nodes, so
    // giving them an orderly ring to start from (instead of the spiral)
    // gives researchers a much less chaotic scaffold to settle into between
    // the projects they connect to. Projects are additionally ordered
    // around the ring by their connected-researcher IDs, so projects
    // sharing researchers start out closer together, further cutting down
    // on initial crossings.
    (function placeProjectNodesOnRing() {
      var projectNodes = nodes.filter(function (n) { return n.type === "project"; });
      if (!projectNodes.length) return;

      function researcherSignature(projectId) {
        return links
          .filter(function (l) { return l.kind === "project" && l.target === projectId; })
          .map(function (l) { return l.source; })
          .sort()
          .join(",");
      }

      projectNodes.sort(function (a, b) {
        return researcherSignature(a.id).localeCompare(researcherSignature(b.id));
      });

      var ringRadius = Math.min(width, height) * 0.25;
      projectNodes.forEach(function (n, i) {
        var angle = (i / projectNodes.length) * 2 * Math.PI;
        n.x = width / 2 + ringRadius * Math.cos(angle);
        n.y = height / 2 + ringRadius * Math.sin(angle);
      });
    })();

    var simulation = d3.forceSimulation(nodes)
      .force("link",    d3.forceLink(links).id(function (d) { return d.id; })
        .distance(function (d) { return d.kind === "skill" ? tuning.skillLinkDistance : tuning.linkDistance; }))
      .force("charge",  d3.forceManyBody().strength(tuning.charge))
      .force("center",  d3.forceCenter(width / 2, height / 2))
      .force("collide", d3.forceCollide(tuning.collideRadius))
      .force("x",       d3.forceX(width / 2).strength(tuning.centerStrength))
      .force("y",       d3.forceY(height / 2).strength(tuning.centerStrength))
      .force("skillRing", d3.forceRadial(tuning.skillRingRadius, width / 2, height / 2)
        .strength(function (d) { return d.type === "skill" ? tuning.skillRingStrength : 0; }));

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
      simulation.force("link").distance(function (d) {
        return d.kind === "skill" ? tuning.skillLinkDistance : tuning.linkDistance;
      });
      simulation.force("collide").radius(tuning.collideRadius);
      simulation.force("x").strength(tuning.centerStrength);
      simulation.force("y").strength(tuning.centerStrength);
      simulation.force("skillRing")
        .radius(tuning.skillRingRadius)
        .strength(function (d) { return d.type === "skill" ? tuning.skillRingStrength : 0; });
      simulation.alpha(0.5).restart();
    }

    // Wires up <input type="range" id="tune-..."> + a sibling "#tune-...-val"
    // display span, if present on the page, to a `tuning` key.
    function bindTuningControls() {
      var sliders = [
        { id: "tune-charge", key: "charge" },
        { id: "tune-link-distance", key: "linkDistance" },
        { id: "tune-skill-link-distance", key: "skillLinkDistance" },
        { id: "tune-collide", key: "collideRadius" },
        { id: "tune-center-strength", key: "centerStrength" },
        { id: "tune-skill-ring-radius", key: "skillRingRadius" },
        { id: "tune-skill-ring-strength", key: "skillRingStrength" }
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
    // arrays via a key-based join, so skill nodes can be added or removed
    // later (setSkillsVisible) without disturbing existing elements.
    function updateSelections() {
      linkSel = linkLayer.selectAll("line")
        .data(links, linkKey)
        .join(
          function (enter) {
            return enter.append("line")
              .attr("stroke", function (d) { return d.kind === "skill" ? C.skillLink : C.link; })
              .attr("stroke-dasharray", function (d) { return d.kind === "skill" ? "4,3" : null; })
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
              .attr("stroke", C.labelStroke)
              .attr("stroke-width", 2);

            ng.append("text")
              .text(function (d) { return d.label; })
              .attr("text-anchor", "middle")
              .attr("dy", function (d) { return d.type === "project" ? 43 : 35; })
              .attr("font-size", "11px")
              .attr("font-family", "var(--md-text-font, sans-serif)")
              .attr("fill", C.label)
              .attr("paint-order", "stroke")
              .attr("stroke", C.labelStroke)
              .attr("stroke-width", 3)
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

    // Map of project node id -> { item, header, body } DOM refs, populated by buildList()
    var listItemEls = {};
    // Default (data) order of project ids, populated by buildList()
    var projectOrder = [];
    // Active modality filter chips (e.g. "EEG", "MEG", "3T MRI", "7T MRI", "PET-CT")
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

    // Reorders the list DOM so `topId` (a project id) is first, or restores the
    // original data order when `topId` is null. List-click driven selection never
    // calls this, so clicking inside the list never shuffles entries.
    function setListOrder(topId) {
      if (!listContainer) return;
      var order = topId
        ? [topId].concat(projectOrder.filter(function (id) { return id !== topId; }))
        : projectOrder.slice();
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
      hideProjectPopup();
    }

    // ── Fullscreen project popup ─────────────────────────────────────────────
    // While fullscreen, the project list below the graph is hidden (fullscreen
    // only shows the stage element and its descendants), so selecting a
    // project has nowhere to show its card. This renders the same kind of
    // card content directly inside the stage, pinned to the bottom-left.
    var projectPopupEl = document.getElementById("graph-project-popup");

    function hideProjectPopup() {
      if (!projectPopupEl) return;
      projectPopupEl.classList.remove("is-visible");
      projectPopupEl.innerHTML = "";
    }

    function showProjectPopup(p) {
      if (!projectPopupEl) return;

      var contributors = links
        .filter(function (l) {
          var s = l.source.id !== undefined ? l.source.id : l.source;
          var t = l.target.id !== undefined ? l.target.id : l.target;
          return s === p.id || t === p.id;
        })
        .map(function (l) {
          var s = l.source.id !== undefined ? l.source.id : l.source;
          var t = l.target.id !== undefined ? l.target.id : l.target;
          var researcherId = s === p.id ? t : s;
          return nodes.find(function (n) { return n.id === researcherId; });
        })
        .filter(Boolean);

      var contributorsHtml = contributors
        .map(function (r) {
          var nameHtml = r.link
            ? '<a href="' + escapeHtml(r.link) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(r.label) + "</a>"
            : escapeHtml(r.label);
          var skillChips = (Array.isArray(r.skills) ? r.skills : [])
            .map(function (s) {
              return '<a class="project-list-item__researcher-skill" href="01_skills/#' +
                encodeURIComponent(s) + '">' + escapeHtml(s) + "</a>";
            })
            .join("");
          var skillsHtml = skillChips
            ? ' <span class="project-list-item__researcher-skills">' + skillChips + "</span>"
            : "";
          return "<li>" + nameHtml + skillsHtml + "</li>";
        })
        .join("");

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

      projectPopupEl.innerHTML =
        '<div class="graph-project-popup__header">' +
          '<span class="project-list-item__title">' + escapeHtml(p.label) + "</span>" +
          '<span class="project-list-item__modalities">' + modalitiesHtml + "</span>" +
          '<span class="project-list-item__badge ' + statusClass + '">' + escapeHtml(p.status) + "</span>" +
        "</div>" +
        '<p class="project-list-item__description">' + linkifyText(p.description) + "</p>" +
        linkHtml +
        '<p class="project-list-item__contributors-label">Researchers:</p>' +
        '<ul class="project-list-item__contributors">' + contributorsHtml + "</ul>";

      projectPopupEl.classList.add("is-visible");
    }

    // Called on every fullscreen change (via fullscreenHooks, wired up in
    // init() — see there for why the indirection exists) and after every
    // selection change, so entering/exiting fullscreen with a project
    // already selected shows/hides the popup immediately either way.
    function updateProjectPopupForFullscreen() {
      var stageEl = document.getElementById("researcher-graph-stage");
      var isFullscreen = stageEl && (document.fullscreenElement || document.webkitFullscreenElement) === stageEl;
      if (!isFullscreen) { hideProjectPopup(); return; }

      var selected = selectedId ? findNode(selectedId) : null;
      if (selected && selected.type === "project") {
        showProjectPopup(selected);
      } else {
        hideProjectPopup();
      }
    }

    if (fullscreenHooks) fullscreenHooks.onChange = updateProjectPopupForFullscreen;

    // `opts.reorder`: when true (graph node clicks) and `d` is a project, the
    // matching list item is moved to the top so it's visible without scrolling.
    // List-item clicks pass no `opts`, so the list order never changes there.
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

      // Projects related to the selection: the project itself when a project
      // node is selected, or its directly-connected projects when a
      // researcher or skill node is selected. Neighbors may also include
      // skill or researcher nodes (not just projects) once the skill layer
      // is visible, so filter explicitly by type instead of assuming.
      var relatedProjectIds = new Set();
      if (d.type === "project") {
        relatedProjectIds.add(d.id);
      } else {
        neighbors.forEach(function (id) {
          if (id === d.id) return;
          var n = findNode(id);
          if (n && n.type === "project") relatedProjectIds.add(id);
        });
      }

      collapseAllListItems();
      Object.keys(listItemEls).forEach(function (id) {
        listItemEls[id].item.classList.toggle("rg-dim", !relatedProjectIds.has(id));
      });

      if (d.type === "project") {
        expandListItem(d.id);
        if (opts && opts.reorder) {
          setListOrder(d.id);
        }
      }

      updateProjectPopupForFullscreen();
    }

    svg.on("click", resetHighlight);

    // Initial draw of links/nodes (researchers + projects only; skills are
    // added by setSkillsVisible when the toggle is switched on).
    updateSelections();

    // ── Project list (below the graph) ──────────────────────────────────────────
    var listContainer = document.getElementById("project-list");
    if (listContainer) {
      buildList(listContainer);
    }

    function buildList(container) {
      container.innerHTML = "";
      listItemEls = {};
      projectOrder = [];

      var projects = nodes
        .filter(function (d) { return d.type === "project"; })
        .sort(function (a, b) { return a.label.localeCompare(b.label, undefined, { sensitivity: "base" }); });

      projects.forEach(function (p) {
        projectOrder.push(p.id);

        var item = document.createElement("div");
        item.className = "project-list-item";
        item.dataset.id = p.id;

        var header = document.createElement("button");
        header.type = "button";
        header.className = "project-list-item__header";
        header.setAttribute("aria-expanded", "false");

        var statusClass = p.status === "Planning"
          ? "project-list-item__badge--planning"
          : p.status === "Completed"
          ? "project-list-item__badge--completed"
          : "project-list-item__badge--active";

        var modalitiesHtml = (Array.isArray(p.modalities) ? p.modalities : [])
          .map(function (m) { return '<span class="project-list-item__modality">' + escapeHtml(m) + "</span>"; })
          .join("");

        header.innerHTML =
          '<span class="project-list-item__title">' + escapeHtml(p.label) + "</span>" +
          '<span class="project-list-item__modalities">' + modalitiesHtml + "</span>" +
          '<span class="project-list-item__badge ' + statusClass + '">' + escapeHtml(p.status) + "</span>" +
          '<span class="project-list-item__chevron" aria-hidden="true">\u203A</span>';

        var body = document.createElement("div");
        body.className = "project-list-item__body";

        var contributors = links
          .filter(function (l) {
            var s = l.source.id !== undefined ? l.source.id : l.source;
            var t = l.target.id !== undefined ? l.target.id : l.target;
            return s === p.id || t === p.id;
          })
          .map(function (l) {
            var s = l.source.id !== undefined ? l.source.id : l.source;
            var t = l.target.id !== undefined ? l.target.id : l.target;
            var researcherId = s === p.id ? t : s;
            return nodes.find(function (n) { return n.id === researcherId; });
          })
          .filter(Boolean);

        var contributorsHtml = contributors
          .map(function (r) {
            var nameHtml = r.link
              ? '<a href="' + escapeHtml(r.link) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(r.label) + "</a>"
              : escapeHtml(r.label);
            var skillChips = (Array.isArray(r.skills) ? r.skills : [])
              .map(function (s) {
                return '<a class="project-list-item__researcher-skill" href="01_skills/#' +
                  encodeURIComponent(s) + '">' + escapeHtml(s) + "</a>";
              })
              .join("");
            var skillsHtml = skillChips
              ? ' <span class="project-list-item__researcher-skills">' + skillChips + "</span>"
              : "";
            return "<li>" + nameHtml + skillsHtml + "</li>";
          })
          .join("");

        var linkHtml = p.link
          ? '<p class="project-list-item__contributors-label">' +
              '<a class="project-list-item__link" href="' + escapeHtml(p.link) + '" target="_blank" rel="noopener noreferrer">Link to project page</a>' +
            "</p>"
          : "";

        body.innerHTML =
          '<p class="project-list-item__description">' + linkifyText(p.description) + "</p>" +
          linkHtml +
          '<p class="project-list-item__contributors-label">Researchers:</p>' +
          '<ul class="project-list-item__contributors">' + contributorsHtml + "</ul>";

        item.appendChild(header);
        item.appendChild(body);
        container.appendChild(item);

        listItemEls[p.id] = { item: item, header: header, body: body };

        header.addEventListener("click", function () {
          if (selectedId === p.id) { resetHighlight(); } else { highlightNode(p); }
        });
      });
    }

    function escapeHtml(str) {
      return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    }

    // Supports simple Markdown-style links in free-text CSV fields (e.g. the
    // project "summary" column), so editors can write
    // "See [this link](https://example.com) for details." without needing
    // to hand-write HTML in the CSV. Only http(s) URLs are linkified; any
    // other text (including unmatched brackets) is escaped as plain text.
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

    // ── Text filter ────────────────────────────────────────────────────────────
    var filterInput = document.getElementById("graph-filter");

    // Re-run whenever the query changes AND whenever the underlying node set
    // changes (e.g. the "Show skills" toggle), so a query matching a skill
    // name doesn't require retyping after turning skills on/off.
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

    // ── Modality filter ─────────────────────────────────────────────────────────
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
      // Extend to skill nodes attached to a matched researcher (skill links
      // only ever connect a researcher to a skill, never a project, so this
      // can't pull in unrelated projects).
      links.forEach(function (l) {
        if (l.kind !== "skill") return;
        var s = l.source.id !== undefined ? l.source.id : l.source;
        var t = l.target.id !== undefined ? l.target.id : l.target;
        if (matchedIds.has(s)) matchedIds.add(t);
        if (matchedIds.has(t)) matchedIds.add(s);
      });

      nodeSel.style("opacity", function (n) { return matchedIds.has(n.id) ? 1 : C.dim; });
      linkSel.style("opacity", function (l) {
        var s = l.source.id !== undefined ? l.source.id : l.source;
        var t = l.target.id !== undefined ? l.target.id : l.target;
        if (l.kind === "skill") {
          return (matchedIds.has(s) || matchedIds.has(t)) ? 1 : C.dim;
        }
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

    // ── Skill nodes (optional layer) ─────────────────────────────────────────────
    // Adds/removes the per-researcher skill nodes & links from the live
    // simulation. Existing researcher/project node objects (and their x/y)
    // are never touched, so toggling skills on/off doesn't reshuffle them.
    function setSkillsVisible(visible) {
      if (visible === skillsVisible) return;
      skillsVisible = visible;

      if (visible) {
        skillNodesAll.forEach(function (n) { nodes.push(n); });
        skillLinksAll.forEach(function (l) { links.push(l); });
      } else {
        var skillNodeIds = new Set(skillNodesAll.map(function (n) { return n.id; }));
        nodes = nodes.filter(function (n) { return !skillNodeIds.has(n.id); });
        links = links.filter(function (l) { return l.kind !== "skill"; });
      }

      simulation.nodes(nodes);
      simulation.force("link").links(links);
      simulation.alpha(0.6).restart();
      updateSelections();
      resetHighlight();
      // Re-apply whichever filter is currently active against the new node
      // set (a search query takes priority over the modality chips, same as
      // when both would otherwise be driven by separate user actions).
      if (!applyTextFilter() && activeModalities.size) {
        applyModalityFilter();
      }

      var legendSkillEl = document.getElementById("legend-skill");
      if (legendSkillEl) legendSkillEl.style.display = visible ? "" : "none";
    }

    var skillsToggleEl = document.getElementById("skills-toggle");
    if (skillsToggleEl) {
      skillsToggleEl.checked = false;
      // Use .onchange (property) to avoid stacking listeners on re-render
      skillsToggleEl.onchange = function () {
        setSkillsVisible(skillsToggleEl.checked);
      };
    }

    // ── Deep link: ?skill=<name> ─────────────────────────────────────────────────
    // Lets other pages (e.g. the Skills page) link straight into the graph
    // with a given skill node highlighted, turning the skill layer on first
    // if it isn't already.
    (function applySkillDeepLink() {
      var params = new URLSearchParams(window.location.search);
      var skillParam = params.get("skill");
      if (!skillParam) return;

      if (!skillsVisible) {
        setSkillsVisible(true);
        if (skillsToggleEl) skillsToggleEl.checked = true;
      }

      var targetId = "sk-" + slugify(skillParam);
      var target = findNode(targetId) || nodes.find(function (n) {
        return n.type === "skill" && n.label.toLowerCase() === skillParam.trim().toLowerCase();
      });

      if (target) {
        highlightNode(target, { reorder: true });
      } else {
        console.warn('[researcher-graph] No skill node found for "' + skillParam + '" (link from ?skill=).');
      }
    })();

    // ── Tick ───────────────────────────────────────────────────────────────────
    simulation.on("tick", function () {
      linkSel
        .attr("x1", function (d) { return d.source.x; })
        .attr("y1", function (d) { return d.source.y; })
        .attr("x2", function (d) { return d.target.x; })
        .attr("y2", function (d) { return d.target.y; });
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
