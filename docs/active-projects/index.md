# Active Projects
This page is under construction.

It is being constructed to provide an overview of ongoing projects at CIR and the researchers involved. It is intended to be a resource for finding colleagues with similar research interests to facilitate collaboration, data sharing, and support in applying analysis methods.

The graph is interactive together with the list of projects below - you can filter by imaging modality or search for a specific researcher or project. You can also click on a node to highlight it and its connections.

??? note "Add or edit a project"
    If you are familiar with github, you can suggest edits to this page by creating a pull request. The graph is constructed from two csv files in the `docs/active-projects` folder: `projects.csv` and `researchers.csv`. You can edit these files directly to add or update projects and researchers.
    
    If not, contact: **niklas.edvall@ki.se** to suggest edits or additions to this page.

    Adding a project require:

    - Project name
    - Project status, either:
        - Active (data collection ongoing)
        - Planning (data collection will start soon)
        - Completed
    - PI name and link to profile page
    - Imaging modalities used (3T MRI, 7T MRI, MEG, EEG, PET-CT)
    - Names of other researchers involved (max 5 inkl. PI)
    - **Specific** skills of researchers involved, e.g. SPM, SciKit-learn, ExploreASL. Not "MRI" or "Python".
    - Project summary (1-5 sentences)
    - Link to project page (if available).

<div class="researcher-graph-wrapper">
  <div class="researcher-graph-controls">
    <input type="text" id="graph-filter" class="researcher-graph-filter" placeholder="Search/filter">
    <div class="researcher-graph-legend">
      <span><span class="rg-legend-dot rg-legend-dot--researcher"></span>Researcher</span>
      <span><span class="rg-legend-dot rg-legend-dot--active"></span>Active project</span>
      <span><span class="rg-legend-dot rg-legend-dot--planning"></span>Planning</span>
      <span><span class="rg-legend-dot rg-legend-dot--completed"></span>Completed</span>
      <span id="legend-skill" style="display:none"><span class="rg-legend-dot rg-legend-dot--skill"></span>Skill</span>
    </div>
    <label class="researcher-graph-skills-toggle">
      <input type="checkbox" id="skills-toggle">
      Show skills
    </label>
  </div>
  <div class="researcher-graph-stage" id="researcher-graph-stage">
    <div id="modality-filter" class="researcher-graph-modalities">
      <span class="researcher-graph-modalities__label">Modality:</span>
      <button type="button" class="rg-modality-chip" data-modality="EEG">EEG</button>
      <button type="button" class="rg-modality-chip" data-modality="MEG">MEG</button>
      <button type="button" class="rg-modality-chip" data-modality="3T MRI">3T MRI</button>
      <button type="button" class="rg-modality-chip" data-modality="7T MRI">7T MRI</button>
      <button type="button" class="rg-modality-chip" data-modality="PET-CT">PET-CT</button>
    </div>
    <div id="researcher-graph-tooltip" class="researcher-graph-tooltip"></div>
    <svg id="researcher-graph-svg" height="672"></svg>
    <div class="researcher-graph-hint"><strong>Drag</strong> to navigate, <strong>Scroll</strong> to zoom, <strong>Click</strong> to highlight</div>
    <button type="button" id="graph-fullscreen-toggle" class="researcher-graph-fullscreen-btn" title="Toggle fullscreen" aria-label="Toggle fullscreen">
      <span class="researcher-graph-fullscreen-btn__icon" aria-hidden="true">⛶</span>
    </button>
    <div id="graph-project-popup" class="graph-project-popup"></div>
  </div>
</div>

<!--
Graph tuning controls, temporarily disabled (the matching JS wiring in
researcher-graph.js is also commented out). To re-enable: uncomment this
block and the applyTuning()/bindTuningControls() block in that file.

<details class="researcher-graph-tuning">
  <summary>Graph tuning controls (for finding good default layout values)</summary>
  <div class="researcher-graph-tuning__grid">
    <label>Repel force (charge)
      <input type="range" id="tune-charge" min="-700" max="-50" step="10" value="-380">
      <span id="tune-charge-val" class="researcher-graph-tuning__val"></span>
    </label>
    <label>Edge length (researcher–project)
      <input type="range" id="tune-link-distance" min="40" max="250" step="5" value="100">
      <span id="tune-link-distance-val" class="researcher-graph-tuning__val"></span>
    </label>
    <label>Edge length (skill links)
      <input type="range" id="tune-skill-link-distance" min="60" max="350" step="5" value="120">
      <span id="tune-skill-link-distance-val" class="researcher-graph-tuning__val"></span>
    </label>
    <label>Node spacing (collision radius)
      <input type="range" id="tune-collide" min="15" max="80" step="1" value="50">
      <span id="tune-collide-val" class="researcher-graph-tuning__val"></span>
    </label>
    <label>Center tension
      <input type="range" id="tune-center-strength" min="0" max="0.3" step="0.01" value="0.05">
      <span id="tune-center-strength-val" class="researcher-graph-tuning__val"></span>
    </label>
    <label>Skill ring radius
      <input type="range" id="tune-skill-ring-radius" min="120" max="500" step="10" value="300">
      <span id="tune-skill-ring-radius-val" class="researcher-graph-tuning__val"></span>
    </label>
    <label>Skill ring strength
      <input type="range" id="tune-skill-ring-strength" min="0" max="1" step="0.05" value="0.5">
      <span id="tune-skill-ring-strength-val" class="researcher-graph-tuning__val"></span>
    </label>
  </div>
  <button type="button" id="tune-reset" class="researcher-graph-tuning__reset">Reset (reload page)</button>
  <p class="researcher-graph-tuning__hint">Dragging a slider live-updates the graph layout (nothing is saved). Once you find values you like, note them down — they can be baked in as the new defaults in <code>researcher-graph.js</code>.</p>
</details>
-->

<div class="project-list-section">
  <div id="project-list" class="project-list"></div>
</div>

