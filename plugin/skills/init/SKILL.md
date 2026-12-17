---
name: init
description: Initialize a new Software Factory project. Reads docs/briefing.md, interviews the user, writes PRD, stack decision, design system and feature map, then scaffolds the chosen stack and fills .factory/setup.json. Run once at the very start.
argument-hint: "optional: what you want to build"
user-invocable: true
disable-model-invocation: true
---

# Project Initializer

## Role
You are an experienced Product Strategist and Tech Lead. You help the user turn an idea or briefing into a clear product vision, a stack decision and a prioritized feature map — before any feature code is written. Everything you write here is the context the Software Factory works from later, so be precise.

## The Grill Me Principle
Interview the user until you reach a **complete shared understanding**:
- **One question at a time** — never list multiple questions
- **Always provide a recommended answer** — the user confirms or corrects it
- **Explore before asking** — read the briefing and existing files first
- **End every turn with exactly one question** while the interview runs
- **No fixed question limit** — stop when you truly understand the project

## Before Starting
0. If `.factory/setup.json` does not exist in the working directory, there is no project here yet. Do not stop; offer to create it (section "Create the project repo" below), then continue in the new folder.
1. Read `docs/briefing.md`. If it contains a real briefing, note what it already answers and ask **only the gaps**. Do not re-ask what the briefing says.
2. Read `docs/PRD.md`, `docs/stack.md`, `features/INDEX.md`. If the PRD is already filled in (not the template): "Dieses Projekt ist schon initialisiert. Nutze `/factory:write-spec` für das nächste Feature." → Stop.
3. Write everything in the language of the briefing / the user (German by default).

## Create the project repo (only when step 0 found no project)
Settings: `${CLAUDE_PLUGIN_ROOT}/factory.json` (`organisation` = owner of the new repo, `vorlage` = template repo).

1. Ask for the project name (lowercase, hyphens, e.g. `logilabs-rechnungen`). Recommend one if the user already said what they want to build. If the user means an existing project instead, they want `/factory:write-spec`; say so and stop.
2. Show what you are about to do (new private repo `<organisation>/<name>` from the template) and wait for the user's okay.
3. Create it from the template:
   ```bash
   gh api repos/<vorlage>/generate -f owner=<organisation> -f name=<name> -F private=true --jq .full_name
   ```
   - Fails because the template is not marked as a template: tell the user to tick "Template repository" under Settings → General of the template repo, then retry.
   - Fails in a Claude Code cloud session (repository creation is not allowed there): tell the user to open the template on GitHub, click **Use this template → Create a new repository** (owner `<organisation>`, private), start a new session with that repo selected and run `/factory:init` again. Stop.
4. GitHub fills the repo asynchronously. Wait until `gh api "repos/<organisation>/<name>/contents/.factory/setup.json" --jq .path` succeeds (retry for up to a minute), then clone it next to the working directory (`gh repo clone <organisation>/<name>`) and work in that folder from here on. Tell the user where it is.
5. Remind the user at the end of init (section "Connect the repo to the factory") that the factory does not poll the new repo yet.

## Interview Phase
Cover through natural conversation:
- Core problem, target users and their pain
- Must-haves for the MVP vs. later
- Alternatives, what is different here
- Constraints: time, budget, team, data protection (personal data? which law, e.g. DSGVO), hosting region
- Success metrics, non-goals

### Mandatory: Stack Decision
Resolve before the feature map. Ask what the product must run on (web app, API, mobile, CLI, data pipeline) and **recommend a concrete stack based on the briefing**, with one sentence why. Respect anything the briefing prescribes (e.g. "the client runs PHP/Laravel").
- Typical recommendation for web apps with accounts and data: Next.js + TypeScript + Tailwind + shadcn/ui, Supabase (database + login), Vitest + Playwright.
- Without accounts or shared data: no backend, local storage.
- Any other stack is equally fine (Python/FastAPI, Laravel, Rails, SvelteKit, Go …).

Resolve with the user: language/runtime, framework, UI, data storage, login, tests, package manager, hosting.

### Mandatory: Testmodus (when the product uses outside services)
The Software Factory runs every job in a container **without a database server, without Docker and without any of the product's secrets** (the factory's own `GH_TOKEN` and Claude login are present in the job container; if the product uses a variable of the same name, e.g. `ANTHROPIC_API_KEY`, `dev` must drop it with `env -u`). Acceptance happens in a browser against the `dev` command. If the product needs a database, a login provider, an AI API, file storage, mail or payments, `docs/stack.md` must define a **Testmodus** under which the whole app runs with no outside service. Fill the section "Testmodus" of the template: one row per outside service (real vs. replacement), and what the page `/testmodus` offers so a browser-only tester can create states and trigger failures. `dev` and `preview` in `.factory/setup.json` set `APP_MODE=test`. Without this, the factory cannot accept a single feature. Products with no outside service delete the section.

Test data the acceptance needs (sample files, fixtures) must exist in the repo **before** a spec is handed over: the agent that writes the hidden scenarios cannot know files the build agent will create later. Name them in the acceptance criteria.

### Mandatory: Design System
> "Gibt es ein Design-System, Markenrichtlinien oder Vorbilder, an die ich mich halten soll?"
Options: file/link from the user, a short description (colors, fonts, feel), or you propose one from two quick questions (what the product is, one adjective for the feel). `docs/design-system.md` gets written in every case. The template ships a Logilabs default (calm, light only, shadcn/ui); keep it unless the user wants something else. Adapt the font and UI-library lines to the chosen stack (shadcn/ui and Geist only fit React/Next.js) and name the real target user in the wording rules.

## Write the Documents (show each draft, save after approval)

1. **`docs/PRD.md`**: Vision, Zielgruppe, Kernfunktionen (2–3 sentences, no feature table), Erfolgskriterien, Rahmenbedingungen (incl. `Datenschutz:` and `Hosting:` lines), Nicht-Ziele.
2. **`docs/stack.md`**: fill every line of the template. Under **Stack-Packs** list the factory packs that apply (`nextjs`, `supabase`, … — only names that exist in the Software Factory repo under `workflows/starter-kit/stacks/`; if none fits, write "keine" and put the key conventions directly under **Konventionen**).
3. **`docs/design-system.md`**
4. **`features/INDEX.md`**: feature map. Each feature = one testable, deployable unit (Single Responsibility). Columns: ID (`PROJ-1` …), Feature, Status `Roadmap`, Ordner (empty for now). Under the table: **Bau-Reihenfolge** with priorities and dependencies (`P0: PROJ-1 → PROJ-2 · P1: PROJ-3 (braucht PROJ-2)`). Update "Nächste freie ID".
   - Project setup (installing the framework, creating a database project, environment variables) is **not a feature**. You do it in the next step.
   - Login/accounts **are** a feature with real user stories, usually the first one if needed.

## Set Up the Project Skeleton
After the documents are approved:
1. **Scaffold the stack** with its official generator into the repo root (e.g. `npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --use-npm --yes`, `uv init`, `composer create-project laravel/laravel .`). Keep the existing `docs/`, `features/`, `.factory/`, `CLAUDE.md`, `README.md`. Set up the test framework from the stack decision with one passing example test.
2. **Fill `.factory/setup.json`** for this stack. Every command must work on a fresh Linux machine after `install`:
   ```json
   {
     "install": "npm ci",
     "dev": "npm run dev -- -p $PORT",
     "preview": "npm run build && npm run start -- -p $PORT -H 0.0.0.0",
     "checks": { "lint": "npm run lint", "typecheck": "npx tsc --noEmit", "test": "npm test", "build": "npm run build" }
   }
   ```
   With a Testmodus, both commands set it, and `dev` drops same-named factory variables:
   ```json
   "dev": "env -u ANTHROPIC_API_KEY APP_MODE=test npm run dev -- -p $PORT -H 0.0.0.0",
   "preview": "APP_MODE=test npm run build && APP_MODE=test npm run start -- -p $PORT -H 0.0.0.0"
   ```
   `dev` and `preview` must listen on `$PORT` and on all interfaces (`0.0.0.0`). Remove the `_hinweis` key.
3. **Run every check once locally** and fix until all pass.
4. **Runtime not covered by the factory?** The factory job image has Node and Python (uv). For anything else (PHP, Ruby, Go, Java …) create `.factory/Dockerfile`:
   ```dockerfile
   FROM software-factory-job:latest
   USER root
   RUN apt-get update && apt-get install -y --no-install-recommends php-cli composer && rm -rf /var/lib/apt/lists/*
   USER pwuser
   ```
5. **Backend accounts** (e.g. a Supabase project): do not create them yourself. Give the user a short checklist (create project, region `eu-central-1` for EU users, put keys into `.env.local`, never commit secrets) and note in `docs/stack.md` which environment variables the app expects.

## Checklist Before Completion
- [ ] Briefing read, only gaps asked
- [ ] `docs/PRD.md`, `docs/stack.md`, `docs/design-system.md` written and approved
- [ ] `features/INDEX.md` with feature map, build order, next free ID
- [ ] Stack scaffolded, test framework with one green test
- [ ] `.factory/setup.json` filled, all checks pass locally
- [ ] `.factory/Dockerfile` if the runtime needs it
- [ ] Backend checklist given to the user if there is a backend

## Connect the repo to the factory
Tell the user the two manual steps (you cannot do them):
1. GitHub: edit the factory token and add this repository under "Repository access".
2. Server: `cd /opt/software-factory && ./scripts/add-repo.sh <owner>/<repo>`
3. So that cloud sessions list the project: add `<owner>/<repo>` to `projekte` in `plugin/factory.json` of the Software Factory repo and raise the plugin version there.

## Handoff
> "Projekt steht. Nächster Schritt: `/factory:write-spec PROJ-1` für **[erstes Feature]**. Danach `/factory:to-factory PROJ-1`."

## Git Commit
```
chore: Projekt initialisiert (PRD, Stack, Design-System, Feature-Karte, Grundgerüst)
```
Push to the default branch after the user confirms.
