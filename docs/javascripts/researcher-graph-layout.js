// Editable layout config for the Active Projects researcher graph
// (docs/javascripts/researcher-graph.js, rendered on
// docs/active-projects/index.md). Loaded BEFORE that script in
// mkdocs.yml's extra_javascript — same "config file loads first, sets a
// window global, main script reads it" pattern as
// javascripts/ginger-config.js -> javascripts/ginger-chat.js.
//
// THIS is the file to edit/paste into after a layout pass — nothing in
// researcher-graph.js itself needs to change. Regenerate the
// `lockedPositions` / `zoomScale` / `zoomPan` values below with
// tools/active-projects-graph-layout-editor.html (drag nodes to arrange
// them — researchers included, not just projects/skills — zoom/pan to the
// view you want, then click "Export locked positions") rather than
// hand-guessing them. See "Updating the Active Projects graph" in
// AGENTS.md for the full workflow.
window.__RESEARCHER_GRAPH_LAYOUT__ = {
  // Small { dx, dy } touch-up (pixels) on top of the automatic ring
  // placement, hub nodes (projects/skills) only. Keyed by node label
  // (matching researchers.csv/projects.csv, not the internal node id). Use
  // this for a minor adjustment to an already-reasonable ring position.
  nudges: {
    "CAPSI": { dx: -20, dy: 0 }
  },

  // Full { dx, dy } position (pixels, offset from canvas centre) for *any*
  // node — researcher, project, or skill — that PERMANENTLY FIXES it there
  // (sets n.fx/n.fy, not just n.x/n.y, so d3-force never moves it via
  // simulated forces), reproducing exactly what dropping/pinning a node in
  // the layout-editor tool shows. Keyed by node label. A site visitor can
  // still drag a locked node away in their own view; it resets to this
  // position on their next page load.
  lockedPositions: {
    "Johan Lundberg": { dx: -35, dy: 90 },  // researcher
    "Daniel Lundqvist": { dx: 182, dy: 79 },  // researcher
    "Jörgen Rosén": { dx: 32, dy: 189 },  // researcher
    "Binocular Emotions": { dx: 253, dy: 28 },  // project
    "KIMAGINE": { dx: 145, dy: 171 },  // project
    "DENSE": { dx: 93, dy: -174 },  // project
    "SA-MOVE": { dx: 335, dy: -133 },  // project
  },

  zoomScale: 0.871,
  zoomPan: { dx: 0, dy: 0 }
};

