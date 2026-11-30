# StudySpark

An English-learning platform with AI-generated practice, spaced-repetition flashcards,
real-time quizzes and a teacher portal. Graduation project.

| Part | Stack | Folder |
|---|---|---|
| Web app | Vue 3.5, TypeScript, Pinia, vue-i18n (en / vi / zh), Tailwind 4, Vite 7 | [quiz-app-fe](quiz-app-fe/) |
| API | NestJS 11, TypeORM 0.3, PostgreSQL, Socket.IO, Anthropic Claude | [quiz-app-be](quiz-app-be/) |
| Database | PostgreSQL 16 (Supabase in production) | schema in [quiz-app-be/src/migrations](quiz-app-be/src/migrations) |

## Features

**Students**
- Flashcard decks with SM-2 spaced repetition (due cards, "why this card" reasons). Students and teachers can create decks,
  import a CSV file (Term, Definition, Example, Image, Audio; up to 2000 cards) and export any deck as CSV. A deck is **public**
  (every student and teacher finds and studies it: "Student community" / "From teachers") or **private** (only its owner);
  the owner can switch it at any time. A deck made for a class (teacher, inside the class page) is always **private to that
  class**: only students who joined with the class code see it ("From your classes"). Teachers manage their public decks in
  the portal (Flashcards page); what a deck may contain is validated on the server.
- Quiz modes: multiple choice, true/false, speed round, matching pairs, word scramble, typing, idioms, 1-vs-1 battle.
  A word is always asked in the language being learned and answered in a different language (an English interface
  while learning English explains the words in Vietnamese).
  Multiple choice, true/false, speed round, matching, word scramble and typing prepare every round with the AI (fresh words
  each time, never the ones asked recently) and fall back to the built-in word list when the AI is not configured or slow.
- Learning history: every finished flashcard session and quiz game is saved word by word (Flashcards → History,
  Quizzes → History). Open one to see the words and how you did, study them again, or practise only the missed ones.
- AI skill practice: reading, listening (browser TTS), writing (band-score feedback), speaking (speech recognition + feedback).
- AI IELTS mock test in the IELTS Academic format, written entirely by the AI (it needs the Anthropic key): Listening
  (4 parts, 30 questions, 30 min), Reading (3 passages, 30 questions, 60 min) and Writing (Task 1 with a chart drawn
  from data, Task 2 essay, 60 min). Each skill has its own timer and cannot be re-entered once finished, as in the real
  test. Listening/Reading are graded on the server (typed answers ignore case and full stops) and converted to bands
  with the official IELTS tables; Writing is marked by the AI on the four public criteria (Task 2 counts double). The
  "Target band" card is the overall band of the latest mock test (0.0 until the first one), not a setting. The shape of
  the test lives in `quiz-app-be/src/modules/entrance-exam/ielts-format.ts` (the real test has 40 questions per skill;
  change the blueprint there and the screens follow, they read it from `GET /entrance-exam/format`).
  Claude cannot draw pictures: Task 1 visuals (bar, line, pie, table, process) are data written by the AI and drawn by
  the app as SVG; maps are not supported.
- AI monthly study planner. Every generated paper, its questions and each student's attempts are stored in PostgreSQL,
  so past results can be reviewed and papers retaken.
- XP, levels, streaks, goals, achievements, leaderboard.
- Statistics: a student's own progress only — words practised and learned, accuracy, study time and trends against the previous
  period, activity chart, accuracy per game, words still to practise, class tests and IELTS skills; all computed from what they
  really did (flashcard sessions, quiz games, tests, mock exams).
- Classes: join by code (Quizzes or My Classes page). Each class has its own page with the tests, handouts, lessons, vocabulary sets and flashcard decks its teacher shared — class flashcard decks are visible to that class only.

**Teachers** — Analytics covers only the students who have joined their classes (all classes, or one class chosen in the filter):
activity, test results, who needs attention and a progress row per student. A student who leaves a class disappears from it.
A class page per class (students with progress, tests, assignments, lessons, vocabulary sets, flashcard decks and an activity feed; content can be created from the class page and is linked to it),
AI-assisted content generation.

**Admin** — a normal account with the admin role, working in the same portal as teachers: approves or rejects teacher applications, manages users, sets the Anthropic API key and browses the activity log.

**Account** — Settings → Privacy & Data downloads everything held about the account as JSON and deletes the account
(after typing DELETE and the password); Settings → Account changes the password (other devices are signed out).

**Teacher onboarding** — teachers apply from the sign-up page with their school and a photo of an ID/certificate; the account stays *pending* (it can sign in but cannot create classes or content) until an admin approves it. Every class, test, assignment, lesson and flashcard deck belongs to exactly one teacher; students join a class with its code. Create/update/delete actions are written to the `activity_logs` table (browse the `activity_feed` and `teacher_overview` views in Supabase).

Every AI result is labelled "AI-generated" in the UI. Without an Anthropic key the AI endpoints answer `503`
and the rest of the app keeps working.

## Quick start (local)

Requirements: Node 22, pnpm 10, a PostgreSQL database (local or Supabase).

```bash
pnpm install
cp quiz-app-be/.env.example quiz-app-be/.env   # fill in DB_* and JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
cp quiz-app-fe/.env.example quiz-app-fe/.env   # VITE_API_BASE_URL (defaults to localhost:3000)
pnpm dev                                       # API on :3000, web on :5173
```

The API applies the database migrations on start-up, so an empty database is ready after the first boot
(the three roles STUDENT / TEACHER / ADMIN are seeded by the baseline migration). Create a teacher with
`pnpm --filter quiz-app-be create-teacher` or from the admin dashboard (`/admin`).

## Tests & checks

| Command | What it runs |
|---|---|
| `pnpm --filter quiz-app-be test` | API unit tests (Jest, no database) |
| `pnpm --filter quiz-app-be test:e2e` | API end-to-end tests (Supertest) against a real PostgreSQL — set `DB_*`, `DB_SSL=false` |
| `pnpm --filter quiz-app-be lint:ci` | ESLint + Prettier for the API |
| `pnpm --filter quiz-app-fe test` | Web unit/component tests (Vitest) |
| `pnpm --filter quiz-app-fe lint` / `build` | ESLint / type-check (vue-tsc) + production build |

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs all of the above on every push,
with a PostgreSQL 16 service for the e2e job.

## Deployment

Render blueprint ([render.yaml](render.yaml)): the API as a Docker web service, the web app as a static site,
Supabase as the database. Step-by-step guide: [DEPLOYMENT.md](DEPLOYMENT.md).
`docker compose up --build` runs both containers locally.

## Where the data lives (Supabase → Table Editor)

Supabase *is* a hosted PostgreSQL database: the tables below are what you see in **Table Editor** (schema
`public`). Everything is written by the API; nothing important is kept only in the browser or in memory.

| What | Table (view) |
|---|---|
| Accounts, roles, teacher applications | `users`, `roles` |
| Classes and who joined them | `classes`, `class_enrollments` |
| Tests a teacher creates (typed, AI-generated or imported from a CSV file) and student results | `tests`, `test_submissions` |
| Assignments / handouts | `assignments` |
| Lessons, vocabulary sets | `lessons`, `vocab_sets` |
| Flashcard decks (including class decks, and decks imported from a CSV file) | `flashcard_decks`, `card_reviews` |
| IELTS mock exams generated by the AI, their questions (with the rubric and accepted typed answers) and every student attempt with its overall band | `exam_papers`, `exam_questions`, `exam_attempts` |
| AI reading / listening / writing / speaking practice material | `skill_materials` |
| **Everything the AI produced or graded**, with the request behind it: lessons, vocabulary sets, tests, content scans, study schedules, writing and speaking evaluations, vocabulary, word of the day, Battle Mode questions | `ai_generations` (readable: `ai_generation_feed`) |
| **Learning history**: every finished flashcard session (own, class or vocabulary-set deck, AI practice) and quiz game, with each word, its meaning and whether the student knew it | `learning_sessions`, `learning_session_words` (readable, with the class of a class deck: `learning_history_feed`) |
| **Profile and settings**: handle, phone, title, location, bio, social links, and the study / notification / privacy settings | `user_profiles` |
| The plans made with the AI study planner | `study_plans` |
| Who created or changed what (classes, tests, decks…) | `activity_logs` (readable: `activity_feed`, `teacher_overview`) |
| **Account control**: every account with its role, status, verification, last sign-in and (for teachers) the application: organization, when they applied, which admin decided, when, and why | `user_accounts`, `teacher_applications` (the full trail of one account: `activity_feed` with `entity_type = 'user'` and `entity_id` = the account id) |

Kept in the browser on purpose (per device, not account data): the interface language, theme and text size,
the language being learned, the question direction of the quiz games, and short caches (words already shown, word of the day,
recent searches). Everything else a signed-in user creates is stored in the database.

The admin portal ("Details" on a teacher application, "Full account record" on a user) reads exactly these
views and the activity trail, so what an admin sees and what the database holds are the same.

Importing from a file: teachers can load test questions (`Question, Option A–D, Correct, Points`) on the
test builder and flashcards (`Term, Definition, Example`) in a class deck; the rows are stored when the
test / deck is saved.

## Run everything on Docker Desktop (with a local database you can browse)

`docker-compose.local.yml` starts the web app, the API, a local PostgreSQL 16 and Adminer (a web database browser):

```bash
docker compose -f docker-compose.local.yml up -d --build
```

| What | Where |
|---|---|
| Web app | http://localhost:8080 |
| API | http://localhost:3000/api/v1 |
| Data (Adminer) | http://localhost:8081 — System PostgreSQL, Server `db`, User `postgres`, Password `postgres`, Database `studyspark` |
| PostgreSQL for DBeaver / psql | `localhost:5433`, user `postgres`, password `postgres`, database `studyspark` |

The tables are created by the migrations on first start, and the administrator is `local-admin@example.com` /
`local-admin-password`. The data lives in the `studyspark-db` volume; `docker compose -f docker-compose.local.yml down -v`
deletes it. For AI features start it with `ANTHROPIC_API_KEY=sk-ant-… docker compose -f docker-compose.local.yml up -d`
(or save the key in the admin AI settings). This setup is for local use only.

## Repository layout

```
quiz-app-be/        NestJS API (modules/, core/ security + AI client + database, migrations/)
quiz-app-fe/        Vue SPA (pages/, components/, stores/, composables/, i18n/locales/)
render.yaml         Render blueprint
docker-compose.yml  Local container setup
DEPLOYMENT.md       Deployment guide
```
