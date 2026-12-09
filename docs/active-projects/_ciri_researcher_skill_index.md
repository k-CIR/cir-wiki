---
title: Researcher & Skill Directory (internal, not a wiki page)
---

# Researcher and skill directory

This page is a plain-text reference for CIRI (the wiki chat assistant) only.
It is excluded from the built wiki via `exclude_docs` in `mkdocs.yml`, so it
is never rendered into a real page, never linked in navigation, and never
visible to human visitors — but CIRI's backend indexes the raw `docs/`
source directly (see `ginger_chat_backend/app/wiki_index.py`, which globs
every `*.md` file), so it still sees and can cite this content.

It restates, as plain prose, the researcher/skill/project relationships
that otherwise only exist in `researchers.csv` and `projects.csv` and are
rendered client-side by the D3 graph on the Active Projects page — data
CIRI's retriever cannot read, since it only indexes Markdown files.

**Maintenance:** update this file whenever `researchers.csv` or
`projects.csv` change. It is hand-written, not auto-generated.

## Researchers

### Niklas Edvall
Skills: BIDS, git.
Projects: CAPSI.
Profile: https://ki.se/en/people/niklas-edvall

### Johan Lundberg
Skills: PI.
Projects: CAPSI, PSIPET.
Profile: https://ki.se/en/people/johan-lundberg

### Guusje Haver
Skills: PETPrep, MNE.
Projects: CAPSI, PSIPET.
Profile: https://ki.se/en/people/guusje-haver

### Evana Lopez
Skills: RedCap, Clinical research.
Projects: CAPSI.
Profile: https://ki.se/en/people/evana-lopez

### Lucia ter Harkel
Skills: ExploreASL, FDT.
Projects: CAPSI.
Profile: https://ki.se/en/people/lucia-ter-harkel

### Hampus Yngwe
Skills: Clinical research.
Projects: PSIPET.
Profile: https://ki.se/en/people/hampus-yngwe

### Pontus Plavén Sigray
Skills: Solena.
Projects: PSIPET.
Profile: https://ki.se/en/people/pontus-plaven-sigray

### Max Andersson
Skills: Solena.
Projects: PSIPET.
Profile: https://ki.se/en/people/max-andersson

### Andreas Gerhardsson
Skills: MNE, BIDS, git.
Projects: none currently listed.
Profile: https://ki.se/personer/andreas-gerhardsson

## Skills to researchers

### BIDS
Researchers with the BIDS skill: Niklas Edvall, Andreas Gerhardsson.

### git
Researchers with the git skill: Niklas Edvall, Andreas Gerhardsson.

### PI
Researchers with the PI skill: Johan Lundberg.

### PETPrep
Researchers with the PETPrep skill: Guusje Haver.

### MNE
Researchers with the MNE skill: Guusje Haver, Andreas Gerhardsson.

### RedCap
Researchers with the RedCap skill: Evana Lopez.

### Clinical research
Researchers with the Clinical research skill: Evana Lopez, Hampus Yngwe.

### ExploreASL
Researchers with the ExploreASL skill: Lucia ter Harkel.

### FDT
Researchers with the FDT skill: Lucia ter Harkel.

### Solena
Researchers with the Solena skill: Pontus Plavén Sigray, Max Andersson.

## Projects

### CAPSI
Status: Active.
Summary: Multimodal neuroimaging pre- and post treatment including
psilocybin, for cancer-related depression. A full imaging battery of PET,
MRI and M/EEG is performed both the day after and one week following
treatment.
Researchers: Johan Lundberg, Evana Lopez, Niklas Edvall, Guusje Haver,
Lucia ter Harkel.
Facilities used: 3T, MEG, EEG, PET-CT.
Project page: https://ki.se/cns/forskning/centrum-for-psykiatriforskning/johan-lundbergs-forskargrupp/capsi

### PSIPET
Status: Completed.
Summary: PET-CT imaging in psilocybin-assisted therapy for depression. The
project was completed in 2026 but data analysis for secondary outcomes is
ongoing.
Researchers: Johan Lundberg, Hampus Yngwe, Pontus Plavén Sigray, Max
Andersson, Guusje Haver.
Facilities used: PET-CT.
