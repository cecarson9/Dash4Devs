# Dash4Devs

Dash4Devs is an idea that came about while job hunting. The last two years of my career I've been working on a legacy application doing mostly OracleDB PL/SQL work, and I've realized that I do not have the experience in modern technologies that employers are looking, and I would need to create some projects on my own while also improving my critical thinking and problem solving skills as a developer.

That's where Dash4Devs comes in. Dash4Devs is meant to be an all-in-one dashboard focused on continuous learning and bettering yourself as a software developer. This a project that I plan to continously improve over time even after initial deployment.

Dash4Devs is made using the MERN stack with React + Vite and TailwindCSS v4.

## Setup

Use Node.js 22 or newer. `.nvmrc` pins the current Node.js LTS.

```bash
npm install
cp server/.env.example server/.env
```

Edit `server/.env` and set `MONGODB_URI`. An Atlas free-tier cluster is enough. The app reads the database name from `MONGODB_URI`, or from `MONGODB_DB` when that is set, and otherwise uses `dash4devs`.

```bash
npm run dev
```

The client runs at <http://localhost:5173> and the server at <http://localhost:5050>. The Vite dev server proxies `/api` to the server.

### Migrating existing tasks

Earlier versions stored tasks in the `tasks` database and marked them with a `checked` field. This version stores tasks in `dash4devs` and uses `completed` instead. Old data still lives in the `tasks` database.

To rename `checked` to `completed` on the documents in the database you point at:

```bash
npm run migrate:checked -w server
```

Set `MONGODB_DB=tasks` (or use a `MONGODB_URI` whose path is `tasks`) when you want that command to update the old database. The running app keeps using `dash4devs` unless you point it at a different database.

## Deploying to Vercel

The repo is one Vercel project. The client build (`client/dist`) is the static site, and `api/index.ts` is a single Node.js function for the API. `vercel.json` installs from the repo root, builds the client, and rewrites `/api/:path*` to that function. Other paths that are not files fall back to `index.html`, so `/create` and `/edit/:id` load the Vite app. Node.js is pinned to `26.x` in the root `package.json` `engines` field (Vercel also supports `24.x` and `22.x`). That field is what selects the function runtime; `vercel.json` has no Node version key.

Set these environment variables on the project. Do not commit them.

| Target     | `MONGODB_DB`        |
| ---------- | ------------------- |
| Production | `dash4devs`         |
| Preview    | `dash4devs_preview` |

`MONGODB_URI` is the Atlas connection string. In Atlas Network Access, allow `0.0.0.0/0` so Vercel Functions can connect. Until the auth work in PR 2 lands, set Deployment Protection to **All Deployments** with **Vercel Authentication** so preview URLs are not public.

To load example tasks into a preview database:

```bash
MONGODB_DB=dash4devs_preview npm run seed:preview -w server
```

The command inserts eight tasks with mixed priorities, some already completed. It exits without connecting unless `MONGODB_DB` ends with `_preview` or `MONGODB_URI` points at `localhost` or `127.0.0.1`.

`npm run dev` is unchanged: the API listens on port 5050 and the Vite dev server proxies `/api`.

```bash
npm run dev -w server
curl -sS http://localhost:5050/api/tasks
```

That curl hits the long-running server. `npm test` loads the Vercel entry `api/index.ts` against an in-memory MongoDB. The test requests `GET /api/tasks`, a rewritten `/api/index?path=tasks` URL, and checks that an unknown error is JSON with status 500. The same entry runs under Node with `node --import tsx`. `vercel dev` is optional.

## Planned Features

### To-Do List

- Create tasks by name, priority, and description and link to projects (see below) and check them off
- Prioritize by three levels (High, Medium, or Low)
- Have the ability to edit and delete tasks

### Projects Tab

- Create projects, categorize them by adding tags
- Add description, draft up notes and ideas
- View tasks specifically for each project

### Tech News

- Take a look at the latest news in the tech industry
- Be able to filter by keyword, technology, most recent, etc.

### GitHub Integration

- Link your profile and view your stats and recent contributions
- Link projects to repositories and view activity and recent commits
- Made using GitHub REST API

### LeetCode Integration

- Link your profile and be able to view your stats and recent submissions
- Take a look at the daily challenge, search for problems, or get a random problem
- Made using Leetcode API Gateway by Yang-Ying Liao

The design for Dash4Devs is an ongoing process and more features will be listed as I work on it. I'm still learning these technologies and their capabilities and wiil improve existing features and add more as the ideas come to me.
