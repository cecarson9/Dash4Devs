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

`MONGODB_URI` is the Atlas connection string. In Atlas Network Access, allow `0.0.0.0/0` so Vercel Functions can connect. Leave Deployment Protection on **All Deployments** with **Vercel Authentication**. Application sign-in does not replace that project setting, and this change does not turn it off. Preview URLs stay behind Vercel Authentication until that setting is changed in the Vercel project.

To load example tasks into a preview database:

```bash
MONGODB_DB=dash4devs_preview npm run seed:preview -w server
```

The command inserts eight tasks with mixed priorities, some already completed. Those rows have no owner. Signed-in task lists only show tasks owned by the current user, so seeded tasks stay in the database and do not appear in the UI. The command exits without connecting unless `MONGODB_DB` ends with `_preview` or `MONGODB_URI` points at `localhost` or `127.0.0.1`.

`npm run dev` is unchanged: the API listens on port 5050 and the Vite dev server proxies `/api`.

```bash
npm run dev -w server
curl -sS http://localhost:5050/api/tasks
```

That curl hits the long-running server. `/api/tasks` requires a signed-in session, so the response is `401` until a session cookie is sent. `npm test` loads the Vercel entry `api/index.ts` against an in-memory MongoDB. The test signs in, then requests `GET /api/tasks`, a rewritten `/api/index?path=tasks` URL, and checks that an unknown error is JSON with status 500. The same entry runs under Node with `node --import tsx`. `vercel dev` is optional.

## Authentication

Sign in with GitHub or Google. The server keeps one user document that can hold both identities, stores provider tokens encrypted in MongoDB, and scopes `/api/tasks` to the signed-in user. Sessions live in the `sessions` collection of the same database as the rest of the app (`dash4devs` in production, `dash4devs_preview` on Preview).

Copy `server/.env.example` to `server/.env`. These variables are new:

| Variable | Role |
| --- | --- |
| `APP_BASE_URL` | Public origin of this deployment, with no path and no trailing slash. OAuth callback URLs are `APP_BASE_URL + /api/auth/<provider>/callback`. Defaults to `http://localhost:5173`. |
| `SESSION_SECRET` | Signs the `d4d.sid` session cookie. Required, at least 32 characters. |
| `TOKEN_ENCRYPTION_KEY` | Encrypts provider access and refresh tokens (AES-256-GCM). Required. Base64 that decodes to exactly 32 bytes. |
| `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` | Optional pair. Set both to enable GitHub, or omit both. One without the other is a startup error. |
| `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` | Optional pair, same rule as GitHub. |

Generate a token key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Generate a session secret (48 bytes, hex or base64):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Callback URLs to register on the OAuth apps:

| Environment | Callback |
| --- | --- |
| Production | `https://dash4devs.vercel.app/api/auth/<provider>/callback` |
| Local | `http://localhost:5173/api/auth/<provider>/callback` |
| Preview | `https://<preview alias>/api/auth/<provider>/callback` |

`<provider>` is `github` or `google`. Local callbacks go through the Vite proxy, so the session cookie is set for `localhost:5173` (the page) rather than port 5050. `<preview alias>` is a placeholder for the fixed preview hostname Chris will fill in.

### GitHub

GitHub's current docs say an OAuth app can register up to 10 callback URLs, so one app can list production and the preview alias. Use a separate OAuth app for localhost so dev secrets stay off the deployed app. See [Creating an OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app).

1. On GitHub: Settings → Developer settings → OAuth Apps → New OAuth App.
2. Set the homepage URL and the callback URLs above.
3. Register the app, then generate a client secret.
4. Put the client id and secret in `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

The GitHub sign-in flow requests `read:user` and `user:email`, sends a `state` value, and uses PKCE (`S256`), which GitHub's OAuth web flow accepts.

GitHub has said that OAuth apps registered on or after January 5, 2027 only support expiring user access tokens (about eight hours) plus a refresh token. This app stores the access token, and the refresh token and expiry when the provider returns them, so that later widget calls can use them. Nothing in the API returns those tokens to the browser.

### Google

One OAuth client of type **Web application** can list several authorized redirect URIs. Use a separate client for localhost. See [Using OAuth 2.0 for Web Server Applications](https://developers.google.com/identity/protocols/oauth2/web-server).

The OAuth consent screen has to be configured. While the app is in testing mode, add the Google accounts that will sign in as test users. The sign-in flow requests `openid`, `email`, and `profile`, with `state` and PKCE.

### Vercel

Set `APP_BASE_URL`, `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, and the provider pairs that should be enabled for **Production** and **Preview**. Mark `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, and the client secrets as Sensitive. Redeploy after saving them so the function picks them up. Do not commit the values. This repo does not change the Vercel project, its env vars, or Deployment Protection.

### Existing tasks

Tasks created before sign-in have no `ownerId`. They stay in the database, are not deleted, and are not claimed by the first user who signs in. The task API only returns tasks whose `ownerId` is the signed-in user, so those older rows (including anything inserted by `seed:preview`) are hidden.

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
