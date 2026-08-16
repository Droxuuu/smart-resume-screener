"use client";

import { useRef, useState } from "react";

type Candidate = {
  fileName: string;
  candidateName: string;
  score: number;
  verdict: string;
  matchedSkills: string[];
  gaps: string[];
  summary: string;
};

const verdictColor: Record<string, string> = {
  "Strong match": "text-teal border-teal bg-teal-soft",
  "Possible match": "text-amber border-amber bg-amber-soft",
  "Weak match": "text-rust border-rust bg-rust-soft",
  "Not a match": "text-rust border-rust bg-rust-soft",
};

export default function Home() {
  const [jobDescription, setJobDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Candidate[] | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function addFiles(list: FileList | null) {
    if (!list) return;
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.name + f.size));
      const additions = Array.from(list).filter((f) => !existing.has(f.name + f.size));
      return [...prev, ...additions];
    });
  }

  function removeFile(name: string) {
    setFiles((prev) => prev.filter((f) => f.name !== name));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResults(null);

    if (!jobDescription.trim()) {
      setError("Paste a job description first.");
      return;
    }
    if (files.length === 0) {
      setError("Add at least one resume.");
      return;
    }

    const formData = new FormData();
    formData.append("jobDescription", jobDescription);
    files.forEach((f) => formData.append("resumes", f));

    setLoading(true);
    try {
      const res = await fetch("/api/rank", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong.");
      setResults(data.candidates);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen px-6 py-10 md:px-12 lg:px-20">
      <header className="mb-10 flex items-end justify-between border-b border-line pb-6">
        <div>
          <p className="font-mono text-xs tracking-[0.2em] text-ink-soft uppercase">
            Candidate Intake &amp; Ranking
          </p>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink md:text-5xl">
            Sift
          </h1>
        </div>
        <p className="hidden max-w-xs text-right text-sm text-ink-soft md:block">
          Paste the role, drop in resumes, get a ranked shortlist with the evidence for every score.
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,420px)_1fr]">
        {/* Intake panel */}
        <form
          onSubmit={handleSubmit}
          className="h-fit rounded-sm border border-line bg-panel p-6 shadow-[4px_4px_0_0_var(--line)]"
        >
          <label className="font-mono text-xs uppercase tracking-widest text-ink-soft">
            01 — Job description
          </label>
          <textarea
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Paste the role's responsibilities, required skills, and seniority level…"
            rows={10}
            className="mt-2 w-full resize-none rounded-sm border border-line bg-mist/40 p-3 text-sm text-ink placeholder:text-ink-soft/60 focus:border-ink"
          />

          <label className="mt-6 block font-mono text-xs uppercase tracking-widest text-ink-soft">
            02 — Resumes
          </label>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            className="mt-2 cursor-pointer rounded-sm border border-dashed border-line bg-mist/40 p-5 text-center text-sm text-ink-soft transition-colors hover:border-ink hover:text-ink"
          >
            Drop PDF / DOCX / TXT files here, or click to browse
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md"
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>

          {files.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {files.map((f) => (
                <li
                  key={f.name + f.size}
                  className="flex items-center justify-between rounded-sm border border-line bg-mist/60 px-3 py-1.5 text-xs text-ink"
                >
                  <span className="truncate font-mono">{f.name}</span>
                  <button
                    type="button"
                    onClick={() => removeFile(f.name)}
                    className="ml-3 text-ink-soft hover:text-rust"
                    aria-label={`Remove ${f.name}`}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}

          {error && (
            <p className="mt-4 rounded-sm border border-rust bg-rust-soft px-3 py-2 text-sm text-rust">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-6 w-full rounded-sm bg-ink py-3 font-mono text-sm uppercase tracking-widest text-mist transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Ranking candidates…" : "Rank candidates"}
          </button>
        </form>

        {/* Results ledger */}
        <div>
          {!results && !loading && (
            <div className="flex h-full min-h-[300px] items-center justify-center rounded-sm border border-dashed border-line text-sm text-ink-soft">
              Ranked candidates will appear here as a ledger, best match first.
            </div>
          )}

          {loading && (
            <div className="flex h-full min-h-[300px] items-center justify-center rounded-sm border border-line bg-panel font-mono text-sm text-ink-soft">
              Reading resumes and scoring against the role…
            </div>
          )}

          {results && (
            <ol className="space-y-4">
              {results.map((c, i) => (
                <li
                  key={c.fileName + i}
                  className="grid grid-cols-[auto_1fr_auto] items-start gap-4 rounded-sm border border-line bg-panel p-5 shadow-[4px_4px_0_0_var(--line)]"
                >
                  <span className="font-mono text-lg text-ink-soft">
                    {String(i + 1).padStart(2, "0")}
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-semibold text-ink">
                        {c.candidateName}
                      </h3>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
                          verdictColor[c.verdict] ?? "text-ink-soft border-line bg-mist"
                        }`}
                      >
                        {c.verdict}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-xs text-ink-soft">{c.fileName}</p>
                    <p className="mt-2 text-sm text-ink-soft">{c.summary}</p>

                    <div className="mt-3 flex flex-wrap gap-4 text-xs">
                      {c.matchedSkills.length > 0 && (
                        <div>
                          <p className="font-mono uppercase tracking-wider text-teal">Matched</p>
                          <p className="mt-1 max-w-md text-ink-soft">{c.matchedSkills.join(", ")}</p>
                        </div>
                      )}
                      {c.gaps.length > 0 && (
                        <div>
                          <p className="font-mono uppercase tracking-wider text-rust">Gaps</p>
                          <p className="mt-1 max-w-md text-ink-soft">{c.gaps.join(", ")}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-center justify-self-end">
                    <div className="flex h-16 w-16 -rotate-3 items-center justify-center rounded-full border-2 border-amber bg-amber-soft">
                      <span className="font-mono text-xl font-semibold text-ink">{c.score}</span>
                    </div>
                    <span className="mt-1 font-mono text-[10px] uppercase tracking-wider text-ink-soft">
                      / 100
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
