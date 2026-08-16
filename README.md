# Sift — Smart Resume Screening & Candidate Ranking Tool

Paste a job description, drop in a batch of resumes (PDF / DOCX / TXT), and
get a ranked shortlist — each candidate scored 0–100 with matched skills,
gaps, and a short evidence-based summary, powered by the Gemini API.

## How it works

- The browser uploads the job description + resume files to `POST /api/rank`.
- The API route (Node runtime) extracts text from each resume server-side
  (`pdf-parse` for PDFs, `mammoth` for DOCX).
- It sends the job description + all resume texts to Gemini in one call,
  asking for strict structured JSON output (name, score, verdict, matched
  skills, gaps, summary) via `responseSchema`.
- The API key is only ever read from `process.env.GOOGLE_API_KEY` on the
  server — it's never sent to or exposed in the browser.

## 1. Get a Google API key

Create one at **https://aistudio.google.com/apikey**.

> ⚠️ If you've ever pasted an API key into a chat, email, doc, or public
> repo, treat it as compromised and generate a fresh one — revoke the old
> key from the same page.

## 2. Run it locally

```bash
npm install
cp .env.example .env.local
# then open .env.local and paste your key:
#   GOOGLE_API_KEY=your_real_key_here
npm run dev
```

Visit http://localhost:3000.

`.env.local` is already covered by `.gitignore` — it will never be committed.

## 3. Deploy to Vercel

**Option A — Vercel CLI (fastest)**

```bash
npm i -g vercel
vercel login
vercel            # first deploy, follow the prompts (link/create project)
vercel env add GOOGLE_API_KEY production   # paste your key when prompted
vercel env add GOOGLE_API_KEY preview      # optional, for preview deployments
vercel --prod
```

**Option B — GitHub + Vercel dashboard**

1. Push this project to a new GitHub repo:
   ```bash
   git init
   git add .
   git commit -m "Sift: resume screening tool"
   git branch -M main
   git remote add origin <your-empty-github-repo-url>
   git push -u origin main
   ```
2. Go to https://vercel.com/new, import the repo (Next.js is auto-detected,
   no build settings to change).
3. Before the first deploy, open **Project Settings → Environment
   Variables** and add:
   - `GOOGLE_API_KEY` = your Gemini API key (Production + Preview)
   - `GEMINI_MODEL` = `gemini-2.5-flash` (optional — this is the default)
4. Deploy.

Either way, **never** put the key in `next.config.ts`, in a `NEXT_PUBLIC_*`
variable, or in any file that gets committed — only in Vercel's
Environment Variables UI (or `vercel env add`) and your local `.env.local`.

## Notes / limits

- Up to 15 resumes per request, ~8,000 characters of extracted text per
  resume (plenty for a standard resume; tune `MAX_CHARS_PER_RESUME` in
  `app/api/rank/route.ts` if needed).
- The prompt explicitly instructs the model to score only on job-relevant
  evidence and ignore names/demographics — useful, but not a substitute
  for your own review before making hiring decisions.
- If `gemini-2.5-flash` is retired in the future, change `GEMINI_MODEL` in
  your environment variables — no code change needed.
