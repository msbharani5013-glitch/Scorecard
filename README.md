# Scorecard — deploy guide (100% free, email only, no card)

Two free services, both need only an email:
- **Neon** — free Postgres database (this is your "real DB")
- **Render** — free web hosting for the app

All files sit flat in one folder now — no subfolders to worry about, so however
GitHub's uploader arranges things, it will work.

## 1. Create the database (Neon)
1. Go to neon.tech → sign up (email or GitHub).
2. Create a project (any name, e.g. `scorecard`).
3. On the project dashboard, open **Connection Details** and copy the string starting with `postgresql://...`. Keep it handy.

## 2. Put the code on GitHub
1. Go to github.com → sign up (email only).
2. Click **+** → New repository → name it `scorecard` → Public → Create.
3. Click "uploading an existing file" and drag in every file from this project:
   `server.js`, `package.json`, `package-lock.json`, `schema.sql`, `index.html`, `.gitignore`, `.env.example`.
   They all go straight into the repo root — no folders needed.
4. Commit.

## 3. Deploy on Render
1. Go to render.com → sign up (email only, no card for free tier).
2. Dashboard → **New +** → **Web Service**.
3. Connect GitHub, pick the `scorecard` repo.
4. Fill in:
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
   - **Instance Type**: Free
5. Environment tab → Add variable:
   - **Name**: `DATABASE_URL`
   - **Value**: your Neon connection string
6. Create Web Service.

Wait for the log to say "Live" and "Scorecard server listening on port...". Open the URL Render gives you.

## Troubleshooting "Cannot GET /"
1. **Check Render's Logs tab.** If you see `index.html not found next to server.js`, then `index.html` didn't make it into the repo, or the Build/Start commands are wrong. Confirm `index.html` is visible in the GitHub repo's file list, at the same level as `server.js` (not inside any folder).
2. **Manual redeploy**: Render dashboard → Manual Deploy → Deploy latest commit, in case an old build is cached.
3. Visit `/health` on your app URL (e.g. `https://your-app.onrender.com/health`) — if that shows `ok`, the server itself is running fine and it's specifically `index.html` that's missing or misplaced.

## Notes
- **Free tier sleep**: Render's free web services spin down after ~15 minutes idle; the next visit takes ~30–60 seconds to wake up. Your data is unaffected.
- **Data is real and persistent**: stored in Neon Postgres, not the browser — works across devices, survives restarts/redeploys.
- **Updating later**: edit files in GitHub (or push commits) — Render redeploys automatically.
- **Local testing** (optional, needs Node.js): copy `.env.example` to `.env`, add your Neon `DATABASE_URL`, then `npm install` and `npm start`, open `http://localhost:3000`.
