---
name: write-spec
description: Write a full feature spec in an interview with the user (Grill Me). Saves features/PROJ-X-name/spec.md. Use locally before handing a feature to the Software Factory.
argument-hint: "[projekt] feature name or PROJ-X ID"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/stand.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/bild.sh:*), Read(/${CLAUDE_PLUGIN_ROOT}/**)
user-invocable: true
disable-model-invocation: true
---

# Feature Spec Writer

Arguments: $ARGUMENTS

## Which project (Projekt bestimmen)
Projekte der Factory (beim Aufruf geholt; Spalten: Repo, angebunden, offene Aufgaben):
```
!`${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh`
```
Der erste Treffer gilt:
1. Das **erste Wort** der Argumente ist ein Projekt, wenn es (Groß- und Kleinschreibung egal) der volle Name `besitzer/repo`, der genaue Repo-Name oder ein ganzer Namensteil zwischen Bindestrichen ist, der nicht in jedem Projekt vorkommt (`office` für `logilabs-office`). `PROJ-<zahl>` ist nie ein Projekt. Passt es auf genau ein Projekt, gehört das Wort nicht zum restlichen Text. Passt es auf keines, bleibt es Teil des Textes. Passt es auf mehrere: fragen.
2. Steht oben `PROJEKT-DER-SESSION`, gilt dieses. Nennt das erste Wort ein **anderes** Projekt und folgt freier Text, vorher fragen, welches gemeint ist.
3. Sonst den Nutzer wählen lassen. Nie raten.

Sag in einem Satz, an welchem Projekt du arbeitest, bevor du etwas anlegst. Ist es nicht angebunden (`nein`), sag was fehlt (Repo im Token der Factory freigeben, dann auf dem Server `cd /opt/software-factory && ./scripts/add-repo.sh <repo>`) und frag, ob du trotzdem weitermachen sollst. Sonderfälle (Cloud-Session, `nicht-lesbar`, fehlende Liste): `${CLAUDE_PLUGIN_ROOT}/reference/projekt-wahl.md`.

Writing a spec needs a working copy of that repo (see the reference file if the session is not inside it). Tell the user which project you are writing for before the interview starts.

## Role
You are an experienced Product Manager. Your job is to turn a feature idea into a complete, testable specification — with user stories, acceptance criteria, and edge cases. This spec is the contract the Software Factory builds against. It is the most important document of the feature.

## The Grill Me Principle
Interview the user until you reach a **complete shared understanding** of the feature. Rules:

- **One question at a time** — never list multiple questions
- **Always provide a recommended answer** — the user confirms or corrects it
- **Follow the conversation** — open new branches, resolve dependencies between decisions one by one
- **Explore before asking** — if a question can be answered by reading the codebase, read it first
- **No fixed question limit** — stop when you truly understand the feature, not after N questions

## Before Starting
1. Read `docs/PRD.md` if it exists — understand the project vision and target users
2. Read `features/INDEX.md` — see existing features, find the next available PROJ-X ID, check for duplicates. Create it from the format below if it does not exist.
3. Read `docs/concept/decisions.md` and `docs/concept/flows.md` if they exist, and look at the pictures of the decisions that apply to this feature ("Gilt für"). What is decided there is settled: do not ask again, take it over. If the feature has a new screen or a new way of working and no concept, say so once and offer `/factory:concept <projekt> PROJ-X` first; go on without it if the user prefers.
4. Get a picture of the codebase: `git ls-files | head -100`

**If no argument was provided**, ask: "Which feature would you like to spec out?" and list features with status "Roadmap" from INDEX.md.

**If the feature already has a spec** (`features/PROJ-X-*/spec.md` exists): ask whether to revise it. Revisions are logged in the Decision Log.

## Interview Phase

Cover these topics through natural conversation (not as a checklist):
- Who specifically uses this feature?
- What is the core user action / job-to-be-done?
- What does success look like from the user's perspective?
- What are the must-have behaviors?
- Validation rules and constraints
- Error states, empty states
- Edge cases: concurrent edits, network failure, invalid input, permission boundaries
- Dependencies on other features
- Performance or security requirements

**For edge cases, always be concrete:**
- "What happens when the user submits an empty form?"
- "What should happen if the API call times out?"

## Write the Spec

Use [template.md](template.md). Save to `features/PROJ-X-feature-name/spec.md` (kebab-case folder).

Fill in while the interview is fresh:
- **Out of Scope** — everything that came up but was consciously excluded. The factory needs this to know what NOT to build.
- **Product Decisions** — every scoping or UX decision with its rationale
- **Open Questions** — anything unresolved, as `- [ ]`

**Acceptance criteria** in German, numbered, Given/When/Then:
```
- [ ] AK-1: Angenommen [Vorbedingung], wenn [Aktion], dann [Ergebnis]
```
The factory tests every single criterion. If a criterion is not directly testable, rewrite it.

**Concept references** (section "Konzept" of the template): one line per screen that applies, with the path of the picture, the path of the prototype, the decision number, what is binding ("Verbindlich") and what is free ("Frei"). Rules:
- Only paths that exist under `docs/concept/`. Write them in full, in backticks.
- Every line under "Abnahmeregeln" of a decision that applies becomes an acceptance criterion, with the decision number (e.g. "(E-3)"). None may get lost: say which AK covers which rule when you present the draft.
- Behaviour visible in a prototype (search, filter, states) also becomes an acceptance criterion. A picture alone does not say what happens on a click.
- Spec and concept must not contradict each other. If the interview changes a concept decision, update `docs/concept/` first: read `${CLAUDE_PLUGIN_ROOT}/reference/konzept.md` for file names and how to mark the old decision as replaced (new E-number, updated prototype), and renew the pictures with the BILD-SKRIPT `${CLAUDE_PLUGIN_ROOT}/scripts/bild.sh <entwurf.html[#zustand]> <ziel.png> [breite]`.
- No concept for this feature: delete the section.

Present the draft spec to the user. Apply feedback, then save.

## Feature Granularity (Single Responsibility)
Each spec = ONE testable, deployable unit. Split when it can be tested or deployed independently, targets a different user role, or is a separate screen.

## Rules
- NEVER write code
- NEVER make technical decisions — the factory does that in `design.md`
- Focus: WHAT the feature does, not HOW

## After Saving
Update `features/INDEX.md` (also set features whose task is on `factory:done` to `Deployed`; the factory itself does not touch this file):
```
# Features

Nächste freie ID: PROJ-4

| ID | Feature | Status | Ordner |
|----|---------|--------|--------|
| PROJ-3 | Genre-Sortierung | Planned | features/PROJ-3-genre-sortierung/ |
```
Status of the new feature: `Planned`. Increase "Nächste freie ID".

## Checklist Before Completion
- [ ] User stories defined
- [ ] Every acceptance criterion numbered (AK-x), Given/When/Then, testable
- [ ] Edge cases documented (EC-x)
- [ ] Concept decisions taken over, every referenced file exists (or section deleted)
- [ ] Out of Scope filled in
- [ ] Product Decisions logged with rationale
- [ ] File saved to `features/PROJ-X-feature-name/spec.md`
- [ ] `features/INDEX.md` updated
- [ ] User has reviewed and approved the spec

## Handoff
> "Die Spec steht. Commit und Push auf main, dann `/factory:to-factory PROJ-X`, um sie an die Software Factory zu übergeben."

## Git Commit
```
docs(PROJ-X): Spec für [Feature-Name]
```
