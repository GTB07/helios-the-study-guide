# HELIOS, the study guide

**StudySprint — Smart Study Planner**  
**Heuristic Engine for Learning, Insights & Organized Study**

> **Project links**
>
> - **Source repository:** [GTB07/helios-the-study-guide](https://github.com/GTB07/helios-the-study-guide)
> - **Live app:** [Open HELIOS, the study guide](https://gtb07.github.io/helios-the-study-guide/)
>
> The live site is hosted as static files on GitHub Pages. On the laptop running the optional local backend (`http://127.0.0.1:8787`), the same page can connect to it for the AI coach and textbook library; everywhere else it falls back to the built-in local coach.

HELIOS, the study guide, is a friendly, local-first study planner. It turns a week of study sessions into a winding study trail, a diagram of your revision landscape, goal progress, revision signals and a searchable study log. There is no account; by default everything lives in the browser. An optional local backend adds an AI coach and a textbook library on your own machine.

The app was previously known as StudySprint. The full rebrand keeps the same local-first study data and adds a HELIOS identity, a new sun-and-trail mark, and a user-selectable light or dark appearance.

![HELIOS light overview](docs/screenshots/overview-desktop.jpg)

![HELIOS dark overview](docs/screenshots/overview-dark.jpg)

The visual direction is a solar almanac: a warm paper field, deep night-blue instrument plates, cobalt actions, sun-yellow signals and editorial typography. The dashboard reads like an observatory report — a radial goal dial, a numbered study trail, a subject distribution strip and an indexed session ledger — while the coach becomes a dark local console with a revision landscape. The direction takes inspiration from the [Brilliant Equations & Curves course page](https://brilliant.org/courses/equations-and-curves/?from_llp=advanced-algebra): bold editorial type, rounded containers, bright subject colours and playful, diagram-like data. Light mode keeps the paper-and-ink workspace; dark mode turns it into a midnight observatory without losing the subject-colour system. The implementation, layout, illustrations and copy are original; no Brilliant code, assets or fonts were copied.

## What it does

- **Log sessions** with date, subject, minutes, an optional topic and a 1–5 confidence rating.
- **Keep your history** across refreshes and browser restarts with validated `localStorage` persistence.
- **Edit or delete** any record, with a confirmation step and an undo action after deletion.
- **Search and filter** the full record history by subject, keyword and date range.
- **Track the week** against a configurable goal, with a study trail, subject breakdown and exam countdown.
- **Get smart alerts** generated from the current data, including date-based inactivity, goal shortfall and low-confidence signals.
- **Ask the local coach** with a suggested prompt or by typing a question. By default the coach routes typed questions about subjects, goals, confidence, avoidance and streaks through transparent local rules — no remote AI.
- **Opt in to an AI coach and textbook RAG** by running the optional local Node + SQLite backend described below. Upload `.pdf`, `.txt` or `.md` textbooks; the coach searches them for relevant passages and cites them in its answers. Without the backend, the app stays local and the textbook panel is not shown.
- **Read the revision landscape** on the coach screen: each subject is a bubble sized by time and ringed with a suggested revision order. Pick a stop to see confidence, recency and a coach note, then log a session for that subject in one click.
- **Choose light or dark appearance** from the header, footer or settings dialog. The choice is saved locally and applied before React loads, so there is no flash of the wrong theme.
- **Open with a solar week** — a short HELIOS orrery animation plays once per browser session. Click, tap or press any key to skip it; reduced-motion users never see it.
- **Download a JSON backup** of your settings, session history and appearance choice from the footer or the settings dialog.

The first visit opens a fictional seven-day sample week so every feature can be explored immediately. Use **Start fresh** to clear it or **Load sample week** to restore the scripted scenario.

## The required features

| Requirement | Where it lives | What it does |
| --- | --- | --- |
| **F1 — Add with validation** | Log session dialog | Validates date, subject, minutes and confidence. Rejects empty, out-of-range, impossible and future dates. |
| **F2 — Persistent history** | Study log | Stores sessions under `helios:state:v1` and validates the saved shape on load. Survives refresh and browser restart. Existing `studysprint:state:v1` data is migrated automatically. |
| **F3 — Edit and delete** | Study log row actions | Prefills an edit dialog; deletion asks for confirmation, shows a toast, and supports undo. |
| **F4 — Search and filter** | Study log toolbar | Free-text search, subject filter, date range presets and custom start/end dates, with reset. |
| **F5 — Goal dashboard** | This week | Weekly target, progress bar, remaining time, active streak, subject breakdown, daily trail and weakest-subject focus. |
| **F6 — Dynamic smart alerts** | Smart alerts panel | Alerts are recalculated from live data whenever a session, goal or setting changes. |

### The two required example alerts

The seeded sample week produces both required strings from its dates and goal:

```text
You haven't studied Science for 3 days. Time to revise it!
You're 7 hours short of this week's target.
```

They are generated by `src/lib/metrics.ts`, not hard-coded as dashboard copy. Editing or adding a session updates the alerts immediately.

## Light and dark mode

- The **header moon/sun button**, the **footer appearance link** and the **Settings → Appearance** control all switch themes instantly.
- The choice is stored under `helios:theme`. On a first visit, HELIOS follows `prefers-color-scheme` and stores that starting choice; after that, the stored choice wins.
- A small inline boot script in `index.html` applies the stored theme before the React bundle mounts. This avoids a first-paint flash and updates the browser `theme-color` metadata.
- Both palettes share the same design tokens. The goal dial, study trail, coach console and revision map are night-blue instrument plates in both themes; the surrounding workspace changes from warm paper to midnight ink.
- The brand mark keeps its sun-yellow rays and green trail dot in both modes, set against a deeper cobalt surface at night.

![HELIOS light revision landscape](docs/screenshots/learning-map-desktop.jpg)

![HELIOS dark revision landscape](docs/screenshots/learning-map-dark.jpg)

## Entrance animation

Opening HELIOS in a new browser session plays a short, theme-aware solar-week sequence. A small sun blooms into an orrery; seven day stops pop onto a dashed weekly arch while a gold tracer runs the route; tiny session sparks settle into the rings; and the `helios.` wordmark lands letter by letter, its period becoming a lit sun. The scene drifts gently with the pointer, then a solar flare and a lift of the curtain reveal the planner. It runs for just over three seconds.

![HELIOS entrance animation](docs/screenshots/intro-desktop.jpg)

- It is scoped with `sessionStorage` under `helios:intro:v1`. Refreshing or navigating inside the app does not replay it; closing the tab and starting a new browser session does.
- Any click, tap or keypress skips it immediately. A new tab counts as a new session.
- `prefers-reduced-motion: reduce` disables the entrance entirely, so the planner opens straight away.
- The animation uses the same paper, cobalt, sun and ink tokens as the light and dark themes. It adds no dependency and makes no network request.

## Sample scenario

The sample data is generated relative to the day it is opened, so the inactivity signal and seven-day view stay reproducible:

| Day | Subject | Minutes | Confidence |
| --- | --- | --- | --- |
| Yesterday | Mathematics | 45 | 3 |
| 2 days ago | English | 35 | 4 |
| 3 days ago | Science | 30 | 2 |
| 4 days ago | History | 25 | 1 |
| 5 days ago | Mathematics | 25 | 4 |
| 6 days ago | Science | 20 | 5 |
| 14 days ago | Computer Science | 50 | 4 |

The default goal is **10 hours**, giving **3h logged / 30% / 7h remaining** in the rolling seven-day window. History has the lowest confidence and becomes the revision target. The fictional exam countdown is set 18 days ahead.

All names, topics and records are fictional sample data. No personal student data is included.

## The revision landscape

The coach screen includes a diagram that turns the saved log into a small learning map. It is built from the same data as the rest of the app, not a separate content library:

- **Bubble size** is the total time logged for that subject.
- **Bubble colour and icon** identify the subject.
- **Five dots** show the average confidence rating across its sessions.
- **Dotted route** orders the subjects by revision priority: lowest confidence first, then the one that has been idle longest.
- **Start here** marks the first stop in that route.
- Selecting a bubble updates the adjacent card with all-time time, this-week time, recency, share of the log and a rule-based coach note. The **Log** button opens the session form with that subject already filled in.

The map shows up to eight subjects, chosen by time logged. The legend repeats the encoding so the diagram is readable without previous knowledge of it.

## Name and identity

**HELIOS** stands for **Heuristic Engine for Learning, Insights & Organized Study**. The acronym describes what the app already does: it turns a simple study log into transparent rules, study signals and an organised plan for the next session.

The mark is a small sun rising over a dashed learning trail: a yellow sun for the weekly target, a white path for the seven-day trail, and a green dot for the next useful stop. The favicon, header wordmark and settings footer use the same mark.

## Run locally

Requires **Node.js 22.13+** (the backend uses the built-in `node:sqlite` module) and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`. This is the default static, browser-only app: no server, database, environment variables or API keys are needed.

```bash
npm run build        # Type-check and create a production build in dist/
npm run preview      # Serve the production build locally
npm test             # Run the unit and backend test suites
npm run test:server  # Run only the backend API and RAG tests
npm run lint         # Run Oxlint
npm run server       # Start the optional local backend (see below)
```

## Optional local AI backend (Node + SQLite)

GitHub Pages can only host static files. The public site is built with `VITE_API_URL=http://127.0.0.1:8787`, so when it is opened in a browser on the same laptop that is running the backend below, it connects to that local API. No backend, database or API key runs on GitHub. On any other device — or when the backend is stopped — `127.0.0.1:8787` is unreachable and the page falls back to the built-in local coach.

The backend in `server/` provides:

- **AI coach** — `POST /api/coach` sends your question, recent chat and a short summary of your week to any OpenAI-compatible `/chat/completions` provider (OpenAI, OpenRouter, Groq, a local Ollama server and so on) and returns the reply with citations.
- **Textbook RAG** — upload `.pdf`, `.txt`, `.md` or `.markdown` files up to 10 MB. The server extracts text (page by page for PDFs), splits it into overlapping chunks of about 1,000 characters, stores them in SQLite with an FTS5 full-text index, and retrieves the five best-matching chunks for each question. PDF extraction is text-based, so scanned image-only PDFs are rejected with a clear message.
- **Local library** — documents, chunks and the index live in `server/data/helios.sqlite`, which is gitignored. Uploads never go to the browser's `localStorage` and are never committed.

### 1. Start the backend

```bash
cp .env.example .env     # then edit .env with your provider details
npm run server
```

The API listens on `http://127.0.0.1:8787` by default. Environment variables are read from `.env` (if present) or from the shell:

| Variable | Default | Purpose |
| --- | --- | --- |
| `LLM_BASE_URL` | `https://api.openai.com/v1` | Base URL of an OpenAI-compatible API |
| `LLM_MODEL` | — | Model name, e.g. `gpt-4o-mini` or `llama3.2` |
| `LLM_API_KEY` | — | API key. Not required for a local endpoint such as Ollama |
| `LLM_TIMEOUT_MS` | `120000` local, `45000` remote | Timeout for one AI request, in milliseconds |
| `HOST` / `PORT` | `127.0.0.1` / `8787` | Where the API listens |
| `DB_PATH` | `server/data/helios.sqlite` | SQLite database file (`:memory:` also works) |
| `CORS_ORIGINS` | Local Vite/preview origins and `https://gtb07.github.io` | Comma-separated browser origins allowed to call the API |
| `VITE_API_URL` | unset | Frontend setting read by Vite; set it to the API URL to switch the UI to AI mode |

Example for a local Ollama model (no API key needed). Use an exact model tag from `ollama list`; an unknown tag makes Ollama return a `404`:

```bash
LLM_BASE_URL=http://127.0.0.1:11434/v1
LLM_MODEL=llama3.2:3b
```

`http://127.0.0.1:11434/v1` is **Ollama's** OpenAI-compatible base URL, not the HELIOS backend: opening it in a browser shows `404 page not found`, which is expected. The frontend talks to the HELIOS backend (`http://127.0.0.1:8787`), and the backend talks to Ollama.

If `LLM_MODEL` is missing, or a remote `LLM_BASE_URL` has no `LLM_API_KEY`, the backend still runs and stores textbooks, but `/api/coach` returns `503 llm_not_configured`. The UI stays on the built-in local coach.

### 2. Connect the frontend

In a second terminal, add the API URL to `.env` and start Vite:

```bash
# add this line to .env
VITE_API_URL=http://127.0.0.1:8787

npm run dev
```

The Coach screen adapts to what is available:

| State | Pill | Behaviour |
| --- | --- | --- |
| Static build, no `VITE_API_URL` | `Ready` | Unchanged local rule-based coach; no backend requests and no textbook panel |
| Public page, loopback permission not granted yet | `Connect AI` | Shows a Connect AI button; no backend request is made until it is clicked |
| Loopback permission denied | `Local fallback` | Explains how to re-allow local network access in site settings; the local coach still works |
| Configured, backend unreachable | `Local fallback` | Explains the backend is offline and answers locally |
| Backend online, no LLM configured | `Local` | Textbook library works; answers use the local coach |
| Backend online, LLM configured | `AI ready` | Typed questions and suggested prompts call `/api/coach`, answers cite textbook sources, and the textbook library appears in the sidebar. If a request fails, a notice explains why and the coach falls back to a local answer |

Only the question, up to six recent chat messages and a short summary of your week are sent to the AI provider. Study sessions themselves stay in your browser. The textbook library and deletion actions are only rendered when the backend is reachable. Leave `VITE_API_URL` unset for a purely static build with no backend code path; the GitHub Pages workflow sets it to `http://127.0.0.1:8787` so the live site can reach the backend on the demo laptop.

### Connect the live GitHub Pages site (same laptop only)

The Pages workflow builds the public bundle with `VITE_API_URL=http://127.0.0.1:8787`, so the live link can use the local backend without hosting anything publicly:

1. Start the backend on the laptop (`npm run server`) with `CORS_ORIGINS` containing `https://gtb07.github.io` (it is in the default list and `.env.example`). The live site and the local dev site share `server/data/helios.sqlite` on this laptop.
2. Open **https://gtb07.github.io/helios-the-study-guide/** in Chrome or Edge on the **same laptop** and go to **Coach**.
3. Chrome's **Local Network Access** protection applies when a public HTTPS page calls `http://127.0.0.1`. The first time, the Coach shows **Connect AI**; click it and choose **Allow** when Chrome asks to let the site access devices on your local network / loopback. Chrome remembers the choice per site. You can change it later in the site controls next to the address bar under **Loopback network**.
4. The pill changes to **AI ready** and the textbook library appears. If the backend is not running, the pill shows **Local fallback** and the built-in local coach answers instead. If the permission is denied, the Coach explains how to re-enable it and keeps using the local coach.

Local dev (`http://localhost:5173` → `http://127.0.0.1:8787`) is loopback-to-loopback, so it does not need the Local Network Access prompt. Firefox and Safari do not expose the same permission; the **Connect AI** button still works where the browser allows the request.

### API reference

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service status, whether the LLM is configured and library counts |
| `GET` | `/api/documents` | List uploaded textbooks |
| `POST` | `/api/documents` | Upload one textbook in a multipart `file` field (`.pdf`, `.txt`, `.md`, `.markdown`; max 10 MB) |
| `DELETE` | `/api/documents/:id` | Remove a textbook and its indexed chunks |
| `POST` | `/api/coach` | Ask the coach with `{ "message": "...", "context": "...", "history": [{ "role": "user" or "assistant", "text": "..." }] }` |

Errors use the shape `{ "error": { "code": "...", "message": "..." } }`. Requests from browser origins not listed in `CORS_ORIGINS` are rejected with `403`; non-browser clients without an `Origin` header (curl, tests) are allowed. `https://gtb07.github.io` is allowed by default so the live site can call the backend on the same laptop.

The backend tests run against an in-memory SQLite database and a mock OpenAI-compatible server, so they need no API key or network access.

> **Local use only.** The API has no accounts or authentication. It binds to `127.0.0.1` by default and keeps textbook data on your machine. Do not expose it to the public internet as-is.

## QA scripts

The Playwright scripts expect the preview server at `http://127.0.0.1:4173`; set `QA_BASE` to point them at a different URL. `qa-flows.mjs` asserts the static mode (`Ready` pill and no textbook panel), so run it against a build made without `VITE_API_URL`:

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 4173

node scripts/qa-flows.mjs       # entrance, feature flow, theme, storage migration, export
node scripts/qa-responsive.mjs  # six widths plus a dark-theme pass and reduced motion
node scripts/qa-home.mjs        # desktop and mobile screenshot captures
node scripts/qa-docs.mjs        # regenerate the README screenshots, including the entrance
```

## How the numbers work

- **“This week” / last 7 days** = today plus the previous six local calendar days, inclusive. A session six days ago is included; one seven days ago is not. Date math uses local calendar dates rather than UTC timestamps.
- **Weekly goal** is stored in hours and converted to minutes for comparisons. Remaining time is capped at zero once the goal is reached.
- **Weakest subject** uses the lowest confidence score recorded across all saved sessions. Ties are broken by less total time, then by the more recent signal.
- **Inactivity alerts** compare the last studied date for each known subject with today. Only the two longest gaps are surfaced, so Science appears exactly as required in the sample week.
- **Goal alerts** appear whenever total minutes in the current seven-day window are below the target.
- **Streak** counts consecutive calendar days with a recorded session, ending today (or yesterday if today has not been logged yet).
- **Best day** is the highest-minute day inside the current seven-day window.
- **Download** creates `helios-YYYY-MM-DD.json` containing the app name, version, export time, theme, settings and session records.

## Data, privacy and reset

- No login, analytics or cookies. The default static build has no backend and makes no external request for study data.
- The GitHub Pages build has `http://127.0.0.1:8787` baked in, which points to each visitor's own computer, never to a server run by this project. The browser only connects there after its Local Network Access permission is granted, and nothing is sent to GitHub or the project author.
- The optional local backend only receives data when you run it. When AI mode is on, your question, recent chat and a short week summary are sent from your local backend to the configured LLM provider, including any matching textbook excerpts. Uploaded textbooks are stored locally in `server/data/helios.sqlite`.
- Sessions persist in the browser using `localStorage` key `helios:state:v1`; switching to the backend does not move them.
- Existing data in the pre-rebrand `studysprint:state:v1` key is read once on load, then written to the new HELIOS key; the legacy key is removed after the next successful save.
- Saved data is shape-checked and sanitized on load; invalid data is ignored and regenerated.
- **Settings → Start fresh** clears the session data while keeping your current goal. **Load sample week** restores the fictional scenario at any time.
- Because storage is browser-local, data does not sync between devices. Clearing site data will erase it.
- The **Download data** action is a plain JSON backup. Nothing is uploaded; the file is created in the browser.

## Design and accessibility

The interface uses a solar-almanac system rather than a generic card grid:

- **Light:** warm paper canvas, cream surfaces, ink text, cobalt actions, sun-yellow emphasis and deep night-blue instrument plates.
- **Dark:** midnight ink canvas, layered navy and charcoal surfaces, brighter cobalt links, sun-yellow signal cards and a quieter amber demo banner.
- **Bricolage Grotesque** for large editorial headings and **DM Sans** for body text and controls.
- A dashboard hero pairs the oversized week statement with a radial **goal dial**, live facts and a subject-distribution stack.
- A signature **study trail** sits on a dark graph-paper instrument plate: seven day-stops joined by a dotted path, sized by minutes and coloured by the day's main subject, with layered terrain shapes and a best-day marker.
- A **revision landscape** on the coach screen: a two-row diagram of subject bubbles connected by a dashed route, with a detail card that explains the signal behind the selected stop. On phones the map becomes a swipeable instrument strip with a visible scroll hint, so the labels stay legible.
- Subject colours, icons and initials carry through the chart, history and revision cards so the week reads at a glance.
- Numbered desktop navigation with an active sun underline, and a four-item floating bottom navigation on phones, with a persistent “Log session” action in the header.
- Layouts checked at `320`, `360`, `390`, `768`, `1024` and `1440` px in light mode, with a dark-mode overflow pass, and no horizontal overflow.
- Keyboard focus states, focus trapping and Escape-to-close in dialogs; skip link to the main content.
- The theme switch is a labelled button with an `aria-pressed` group in Settings, and the header/footer controls use descriptive labels.
- Form errors are associated with fields and announced as alerts.
- `prefers-reduced-motion` reduces transitions and stops the status pulse.
- The trail graphic is decorative and hidden from assistive technology; the same daily values are rendered as accessible text labels aligned under each stop.
- The revision landscape is keyboard-operable: each bubble is a button with an `aria-label` and pressed state, and the detail card is announced as a polite live region. The legend repeats the visual encoding in text.
- Fonts fall back to local sans-serif families if Google Fonts is unavailable.

## Tools and software used

### AI and assistance

- **OpenCode** — AI coding agent used to plan, implement, test and document the project.
- **DeepSeek V4.1 Flash Free** — model powering this OpenCode session.
- The default app uses no runtime AI, LLM or API: the coach is a deterministic local rule engine in `src/lib/coach.ts`. The optional local backend can call an OpenAI-compatible LLM when you configure one; no keys, accounts or provider access are included.

### Runtime libraries and assets

- **React 19** and **React DOM**
- **lucide-react** icons
- **Bricolage Grotesque** and **DM Sans** fonts, served through Google Fonts under the SIL Open Font License
- Original CSS, SVG favicon, HELIOS sun-and-trail mark, and the StudyTrail and LearningMap SVG/CSS illustrations
- Optional local backend: **Express 5**, **Multer** and **unpdf**, with SQLite FTS5 through Node's built-in `node:sqlite` module

### Build, development and QA

- **Vite 8** and the Vite React template
- **TypeScript 7** with strict checking
- **npm** and **Node.js**
- **Vitest** for unit tests
- **Oxlint** for static analysis
- **Playwright** driving local Google Chrome for end-to-end, theme, responsive and screenshot QA
- **Git** and **GitHub** for source control
- **GitHub Actions** and **GitHub Pages** for continuous verification and public deployment
- **Vercel** configuration included as an alternative static host
- **Google Chrome** for browser testing

### Visual reference

- [Brilliant — Equations & Curves](https://brilliant.org/courses/equations-and-curves/?from_llp=advanced-algebra) — visual inspiration for the bright paper palette, editorial type scale, rounded card layout and playful subject-colour coding. Used as a design reference only; no source code, assets, fonts or styles were copied, and no Brilliant content is bundled.

No API keys, credentials or secrets are included in this repository.

## Project structure

```text
helios-the-study-guide/
├── .github/
│   └── workflows/
│       ├── ci.yml                  Unit/API tests, lint and production build
│       └── pages.yml               GitHub Pages build (local API URL) and deployment
├── docs/
│   └── screenshots/                Light, dark, mobile and entrance captures
├── public/
│   └── favicon.svg                 Sun-and-trail favicon
├── scripts/
│   ├── qa-docs.mjs                 README screenshot generation
│   ├── qa-flows.mjs                End-to-end feature and storage QA
│   ├── qa-home.mjs                 Desktop and mobile smoke screenshots
│   └── qa-responsive.mjs           Width, theme and reduced-motion QA
├── server/
│   ├── app.mjs                     Express API routes, CORS and error handling
│   ├── config.mjs                  Environment defaults and .env loading
│   ├── db.mjs                      SQLite schema and FTS5 index
│   ├── index.mjs                   Local API server entry point
│   ├── llm.mjs                     OpenAI-compatible chat completion client
│   └── rag.mjs                     PDF/text extraction, chunking, indexing and search
├── src/
│   ├── components/
│   │   ├── Coach.tsx               Coach chat, AI mode and revision landscape
│   │   ├── Confidence.tsx          Confidence selector
│   │   ├── Dashboard.tsx           Weekly goal, trail, alerts and recent log
│   │   ├── EntranceIntro.tsx       Once-per-session solar entrance
│   │   ├── LearningMap.tsx         Interactive subject landscape
│   │   ├── Modal.tsx               Accessible dialog shell
│   │   ├── Records.tsx             Search, filters, edit and delete history
│   │   ├── SessionForm.tsx         Shared add/edit form and validation
│   │   ├── SettingsModal.tsx       Goal, exam, theme, export and reset tools
│   │   ├── StudyTrail.tsx          Seven-day study trail visualisation
│   │   ├── TextbookLibrary.tsx     Textbook upload, list and delete panel
│   │   └── Toast.tsx               Lightweight feedback messages
│   ├── lib/
│   │   ├── api.ts                  Typed client for the optional local backend
│   │   ├── coach.ts                Deterministic coach response engine
│   │   ├── date.ts                 Local calendar maths and rolling windows
│   │   ├── demo.ts                 Relative-date fictional sample state
│   │   ├── export.ts               JSON backup download
│   │   ├── intro.ts                Entrance session guard
│   │   ├── metrics.ts              Goals, subjects, streaks and alerts
│   │   ├── storage.ts              Storage validation and legacy migration
│   │   ├── subjects.ts             Subject names, normalising and colours
│   │   ├── theme.ts                Theme preference and bootstrapping
│   │   └── types.ts                Shared application types
│   ├── App.tsx                     State, handlers and page composition
│   ├── main.tsx                    React entry point and stylesheet imports
│   ├── index.css                   Tokens, themes and base layout
│   └── ui.css                      Solar-almanac interface layer
├── tests/
│   ├── api.test.ts                 Vitest coverage for loopback and permission helpers
│   ├── metrics.test.ts             Vitest coverage for dates, goals and alerts
│   └── server.test.mjs             Vitest coverage for the API, RAG and LLM proxy
├── .env.example                    Backend and Vite configuration template
├── .gitignore
├── .nvmrc
├── .oxlintrc.json
├── index.html
├── LICENSE
├── package-lock.json
├── package.json
├── README.md
├── tsconfig.app.json
├── tsconfig.json
├── tsconfig.node.json
├── vercel.json
└── vite.config.ts
```

The CSS is intentionally split into a token/base layer and an interface layer rather than one oversized file. Components and modules are grouped by responsibility; no empty placeholder modules are included.

## Testing coverage

The unit suite covers the rolling seven-day boundary, real and impossible date validation, goal shortfall and percentage, excluded older sessions, subject ordering, weakest-subject selection, required alert copy, alert removal after adding a session, streak behaviour, empty state and exam countdown. It also covers loopback host detection and when the browser's Local Network Access permission is required.

The backend suite covers environment parsing (including key-less local LLM endpoints), text normalisation, chunk sizing and overlap, search-term extraction, CORS allow/deny behaviour, `.txt` and real PDF uploads, FTS5 retrieval with page numbers, upload validation, textbook deletion and index cleanup, `/api/coach` validation and `503` when no LLM is configured, and the full LLM proxy flow against a mock OpenAI-compatible server (system prompt contents, retrieved excerpts, student context, history, citations, `502` on provider errors and malformed requests).

Local end-to-end QA exercises the once-per-session entrance and its skip path, add, validation, refresh persistence, edit, delete/undo, search, subject filters, date filters, goal changes, required alerts, revision-map selection and subject prefill, JSON backup download, start fresh, load sample week, future-date validation and mobile navigation with no browser-console errors. It also checks theme switching and persistence, typed coach questions, the active `helios:state:v1` key, and migration from the legacy StudySprint key. Responsive QA checks every main view, the session and settings dialogs at six widths, runs a dark-theme overflow pass, and includes a reduced-motion pass that confirms the entrance is skipped. A separate full-stack browser pass against the local backend and a mock LLM checks AI answers with textbook citations, textbook upload and deletion through the UI, provider-failure fallback, the backend-offline fallback and the backend-without-LLM state. A simulated public-origin pass checks the Local Network Access flow: no backend request before clicking **Connect AI**, the permission request, and **AI ready** once permission is granted. The latest local run passed all 34 Vitest tests (17 frontend, 17 backend), the full Playwright feature flow, every responsive viewport from 320px to 1440px in both themes, and the full-stack backend flow (mock LLM, a real local Ollama model and the simulated public-origin permission flow), with no unexpected console errors or horizontal overflow.

## Deployment

The source repository is **[github.com/GTB07/helios-the-study-guide](https://github.com/GTB07/helios-the-study-guide)** and the app is published at **[https://gtb07.github.io/helios-the-study-guide/](https://gtb07.github.io/helios-the-study-guide/)**.

Deployment is handled by **GitHub Pages** using `.github/workflows/pages.yml`; the workflow installs dependencies, runs the unit tests, lints, builds, and deploys `dist/` on every push to `main`. The Pages source is **GitHub Actions**, so there is no committed build output or manual deployment step.

The production build uses a relative asset base, so it works at the project URL without hard-coded root paths. The favicon is relative for the same reason.

The deployed site is still static files with no server, database, API keys or secrets on GitHub, and the public link stays live independently of any laptop. The Pages workflow sets `VITE_API_URL=http://127.0.0.1:8787` at build time, so the deployed bundle tries the optional backend only on the machine where a visitor has started it; `127.0.0.1` is always the visitor's own computer. On other devices the backend is unreachable and the UI stays on the built-in local coach. The **CI** workflow builds without `VITE_API_URL` to keep verifying the fully static mode.

## Known limits

- The app is intentionally single-device and browser-local; it has no account system or sync.
- The theme preference is stored per browser, like the study data.
- The default coach is a transparent rule engine with typed keyword routing, not a conversational external AI. It will say when it cannot map a question instead of inventing an answer.
- AI mode is optional and depends on the provider you configure. Answers can be wrong even when textbook excerpts are cited, so check important facts; retrieval is keyword-based FTS5, not semantic embeddings, and scanned image-only PDFs are not OCR'd.
- The optional backend has no accounts or authentication and is intended for local use only.
- Sample data is fictional and should not be used as real academic evidence.
- The JSON download is a backup only; there is no import flow.
- The study trail is decorative; the accessible daily values are rendered as normal text.
- The revision landscape shows the eight most-studied subjects so the diagram stays legible; the full history remains available in the study log.

## License

MIT

---

Sample data only · no passwords, API keys or secrets in this repository.
