---
title: 3T MRI Sequences
---

# 3T MRI Sequences

Build a protocol by clicking the sequences you need below. Click a category header to expand or collapse it, and click an item in "Your protocol" to see more info about it. Selected sequences and the running total scanner time are shown in the panel at the top of the page. All sequences and timings are taken from the [3T CIR Protocol](mrc-cir-protocol.md); see that page for the full scanner-level acquisition parameters.

<div class="protocol-builder-wrapper" id="protocol-builder">
  <div class="protocol-builder-toolbar">
    <div class="protocol-builder-legend">
      <span><span class="pb-legend-dot pb-legend-dot--setup"></span>Setup</span>
      <span><span class="pb-legend-dot pb-legend-dot--structural"></span>Structural</span>
      <span><span class="pb-legend-dot pb-legend-dot--functional"></span>Functional</span>
      <span><span class="pb-legend-dot pb-legend-dot--dwi"></span>Diffusion</span>
      <span><span class="pb-legend-dot pb-legend-dot--asl"></span>ASL</span>
      <span><span class="pb-legend-dot pb-legend-dot--misc"></span>Misc</span>
    </div>
  </div>
  <div class="protocol-builder-summary">
    <div class="protocol-builder-summary-header">
      <h3>Your protocol</h3>
      <button type="button" id="protocol-clear" class="protocol-builder-clear">Clear all</button>
    </div>
    <ol class="protocol-builder-list" id="protocol-list">
      <li class="protocol-builder-empty" id="protocol-empty">No sequences selected yet — click a card below to add it to your protocol.</li>
    </ol>
    <div class="protocol-builder-total">
      Total time: <strong id="protocol-total">0 min</strong>
    </div>
  </div>
</div>

<details class="sequence-category" data-category="setup">
<summary><span class="pb-legend-dot pb-legend-dot--setup"></span>Setup</summary>
<div class="sequence-category-body">
<p class="sequence-category-usecase">Positioning and session-logistics tasks that run at the start of every session, independent of which contrasts are selected.</p>
<div class="sequence-grid">
<div class="sequence-card" data-id="scout" data-category="setup" data-seconds="9" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">Scout</span>
<span class="sequence-card-time">0:09 min</span>
<p class="sequence-card-usecase">Head-position localizer run at the start of every session to plan slice positioning; the participant may slide during the session. Not used for analysis.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
</div>
<p class="sequence-category-usecase">Non-imaging tasks that take up session/room time but are not MRI sequences. Add them so the total reflects the full session length, or add your own custom item below.</p>
<div class="sequence-grid">
<div class="sequence-card" data-id="patient-info" data-category="misc" data-seconds="600" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">Patient info &amp; changing</span>
<span class="sequence-card-time">10:00 min</span>
<p class="sequence-card-usecase">Patient info and change of clothes: registration, consent/screening checks, and changing into scanner-safe clothing.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
<div class="sequence-card" data-id="cleaning" data-category="misc" data-seconds="600" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">Cleaning</span>
<span class="sequence-card-time">10:00 min</span>
<p class="sequence-card-usecase">Room and equipment cleaning between sessions.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
<div class="sequence-card sequence-card--custom" data-category="misc">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<input type="text" id="custom-sequence-name" class="sequence-card-custom-input" placeholder="Custom item name" maxlength="60">
<input type="text" id="custom-sequence-duration" class="sequence-card-custom-input" placeholder="Duration, e.g. 4:46, 4.46 or 10" maxlength="12" inputmode="numeric">
<textarea id="custom-sequence-info" class="sequence-card-custom-input sequence-card-custom-textarea" placeholder="Additional details (optional)" rows="2" maxlength="300"></textarea>
<button type="button" id="custom-sequence-add" class="sequence-card-custom-add">Add to protocol</button>
</div>
</div>
</div>
</div>
</details>

<details class="sequence-category" data-category="structural">
<summary><span class="pb-legend-dot pb-legend-dot--structural"></span>Structural MRI</summary>
<div class="sequence-category-body">
<p class="sequence-category-usecase">Anatomical reference contrasts used for (i) medical/radiological assessment, (ii) inter-subject and cross-modality alignment, and (iii) brain tissue segmentation and morphometry.</p>
<div class="sequence-grid">
<div class="sequence-card" data-id="t1" data-category="structural" data-seconds="286" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">T1-weighted</span>
<span class="sequence-card-time">4:46 min</span>
<p class="sequence-card-usecase">Medical assessment, inter-subject/cross-modality alignment, and brain segmentation.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
<div class="sequence-card" data-id="t2-flair" data-category="structural" data-seconds="255" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">T2 FLAIR</span>
<span class="sequence-card-time">4:15 min</span>
<p class="sequence-card-usecase">T2-weighted FLAIR: medical assessment, inter-subject/cross-modality alignment, and brain segmentation; CSF signal is nulled.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
<div class="sequence-card" data-id="t2-structural" data-category="structural" data-seconds="146" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">T2 structural</span>
<span class="sequence-card-time">2:26 min</span>
<p class="sequence-card-usecase">T2-weighted structural imaging: medical assessment and tissue segmentation; CSF is not nulled.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
<div class="sequence-card" data-id="swi" data-category="structural" data-seconds="101" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">SWI</span>
<span class="sequence-card-time">1:41 min</span>
<p class="sequence-card-usecase">Susceptibility-weighted imaging: characterization of iron, calcium, myelin and micro-bleeds; medical assessment.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
</div>
</div>
</details>

<details class="sequence-category" data-category="functional">
<summary><span class="pb-legend-dot pb-legend-dot--functional"></span>Functional MRI</summary>
<div class="sequence-category-body">
<p class="sequence-category-usecase">Time series contrasts sensitive to blood oxygenation, used for functional connectivity mapping and other derived measures of brain activity. Task-based fMRI is not yet part of the standard CIR protocol — contact CIR to discuss adding a task.</p>
<div class="sequence-grid">
<div class="sequence-card" data-id="fmri-rest" data-category="functional" data-seconds="362" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">Resting-state fMRI</span>
<span class="sequence-card-time">6:02 min</span>
<p class="sequence-card-usecase">Functional MRI (Resting-state): functional connectivity mapping and other derived measures of intrinsic brain activity, eyes open.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
<div class="sequence-card" data-id="fieldmap-fmri" data-category="functional" data-seconds="5" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">fMRI field map</span>
<span class="sequence-card-time">0:05 min</span>
<p class="sequence-card-usecase">Distortion-correction reference required alongside the resting-state fMRI sequence.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
</div>
</div>
</details>

<details class="sequence-category" data-category="dwi">
<summary><span class="pb-legend-dot pb-legend-dot--dwi"></span>Diffusion Weighted MRI (DWI)</summary>
<div class="sequence-category-body">
<p class="sequence-category-usecase">Contrast based on diffusion properties of intra- and extra-cellular water. Local diffusivity metrics are sensitive to tissue compartment integrity, and multi-directional diffusion is sensitive to structural connectivity between brain regions.</p>
<div class="sequence-grid">
<div class="sequence-card" data-id="dti" data-category="dwi" data-seconds="507" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">DTI</span>
<span class="sequence-card-time">8:27 min</span>
<p class="sequence-card-usecase">Diffusion Tensor Imaging: tissue microstructure (diffusivity) metrics and structural connectivity mapping between brain regions.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
<div class="sequence-card" data-id="fieldmap-dti" data-category="dwi" data-seconds="39" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">DWI field map</span>
<span class="sequence-card-time">0:39 min</span>
<p class="sequence-card-usecase">Distortion-correction reference required alongside the DTI sequence.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
</div>
</div>
</details>

<details class="sequence-category" data-category="asl">
<summary><span class="pb-legend-dot pb-legend-dot--asl"></span>Arterial Spin Labeling</summary>
<div class="sequence-category-body">
<p class="sequence-category-usecase">Non-contrast, quantitative imaging of cerebral blood flow/perfusion using arterial blood water as an endogenous tracer. The standard protocol uses labeling and post-labeling-delay parameters consistent with pseudo-continuous ASL (pCASL); continuous ASL (CASL) is not used at CIR.</p>
<div class="sequence-grid">
<div class="sequence-card" data-id="asl" data-category="asl" data-seconds="302" tabindex="0" role="button" aria-pressed="false">
<span class="sequence-card-accent"></span>
<div class="sequence-card-body">
<span class="sequence-card-name">ASL</span>
<span class="sequence-card-time">5:02 min</span>
<p class="sequence-card-usecase">Arterial Spin Labeling: quantitative measurement of cerebral blood flow/perfusion through brain parenchyma.</p>
</div>
<span class="sequence-card-check" aria-hidden="true">✓</span>
</div>
</div>
</div>
</details>

