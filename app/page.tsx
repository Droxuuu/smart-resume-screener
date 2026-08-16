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

const verdictTag: Record<string, { label: string; color: string }> = {
  "Strong match": { label: "MATCH", color: "text-green border-green" },
  "Possible match": { label: "MAYBE", color: "text-amber border-amber" },
  "Weak match": { label: "WEAK", color: "text-red border-red" },
  "Not a match": { label: "FAIL", color: "text-red border-red" },
};

function scoreBar(score: number, width = 20) {
  const filled = Math.round((score / 100) * width);
  return "█".repeat(filled) + "░".repeat(Math.max(0, width - filled));
}

function Dots() {
  return (
    <div className="flex gap-1.5 px-3 py-2.5 border-b border-line">
      <span className="h-2.5 w-2.5 rounded-full bg-red/70" />
      <span className="h-2.5 w-2.5 rounded-full bg-amber/70" />
      <span className="h-2.5 w-2.5 rounded-full bg-green/70" />
    </div>
  );
}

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
      setError("job_description is empty — paste the role first.");
      return;
    }
    if (files.length === 0) {
      setError("no resumes staged — add at least one file.");
      return;
    }

    const formData = new FormData();
    formData.append("jobDescription", jobDescription);
    files.forEach((f) => formData.append("resumes", f));

    setLoading(true);
    try {
      const res = await fetch("/api/rank", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "unknown error");
      setResults(data.candidates);
    } catch (err) {
      setError(err instanceof Error ? err.message : "unknown error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen px-4 py-8 md:px-10 lg:px-16">
      <header className="mb-8 flex items-baseline justify-between border-b border-line pb-4">
        <h1 className="cursor text-2xl font-bold tracking-tight text-green">
          sift<span className="text-text-dim">@</span>console
        </h1>
        <p className="hidden text-xs text-text-dim md:block">
          candidate_intake.sh — evidence-based resume ranking
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,440px)_1fr]">
        {/* Intake terminal window */}
        <div className="h-fit rounded-md border border-line bg-panel shadow-[0_0_0_1px_rgba(82,245,147,0.05)]">
          <Dots />
          <form onSubmit={handleSubmit} className="p-4">
            <label className="block text-xs text-text-dim">
              <span className="text-green">$</span> cat job_description.txt
            </label>
            <textarea
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="paste responsibilities, required skills, seniority…"
              rows={10}
              className="mt-2 w-full resize-none rounded border border-line bg-bg p-3 text-sm text-text caret-green placeholder:text-text-dim/60 focus:border-green"
            />

            <label className="mt-5 block text-xs text-text-dim">
              <span className="text-green">$</span> ls ./resumes/
            </label>
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addFiles(e.dataTransfer.files);
              }}
              onClick={() => inputRef.current?.click()}
              className="mt-2 cursor-pointer rounded border border-dashed border-line bg-bg p-4 text-center text-xs text-text-dim transition-colors hover:border-green hover:text-green"
            >
              drop PDF / DOCX / TXT here, or click to browse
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
              <ul className="mt-3 space-y-1 text-xs">
                {files.map((f) => (
                  <li
                    key={f.name + f.size}
                    className="flex items-center justify-between rounded border border-line bg-bg px-2.5 py-1.5 text-text"
                  >
                    <span className="truncate">
                      <span className="text-text-dim">-rw-r--r--</span> {f.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFile(f.name)}
                      className="ml-3 text-text-dim hover:text-red"
                      aria-label={`rm ${f.name}`}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {error && (
              <p className="mt-4 rounded border border-red bg-red-soft px-3 py-2 text-xs text-red">
                error: {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-5 w-full rounded border border-green bg-green-soft py-2.5 text-sm text-green transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {loading ? "$ ranking… please wait" : "$ ./rank_candidates.sh --run"}
            </button>
          </form>
        </div>

        {/* Output log */}
        <div className="rounded-md border border-line bg-panel">
          <Dots />
          <div className="p-4">
            <p className="mb-4 text-xs text-text-dim">
              <span className="text-green">$</span> tail -f ./output/ranked.log
            </p>

            {!results && !loading && (
              <div className="flex min-h-[240px] items-center justify-center rounded border border-dashed border-line text-xs text-text-dim">
                awaiting input — ranked candidates will stream here
              </div>
            )}

            {loading && (
              <div className="flex min-h-[240px] items-center justify-center rounded border border-line text-xs text-green">
                <span className="cursor">reading resumes, scoring against role…</span>
              </div>
            )}

            {results && (
              <ol className="space-y-3">
                {results.map((c, i) => {
                  const tag = verdictTag[c.verdict] ?? { label: c.verdict.toUpperCase(), color: "text-text-dim border-line" };
                  return (
                    <li
                      key={c.fileName + i}
                      className="fade-in rounded border border-line bg-panel-raised p-4 text-sm"
                      style={{ animationDelay: `${i * 60}ms` }}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2">
                          <span className="text-text-dim">[{String(i + 1).padStart(3, "0")}]</span>
                          <span className="font-bold text-text">{c.candidateName}</span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] tracking-wider ${tag.color}`}
                          >
                            {tag.label}
                          </span>
                        </div>
                        <span className="text-xs text-text-dim">{c.fileName}</span>
                      </div>

                      <div className="mt-2 flex items-center gap-2 text-xs">
                        <span className="text-amber">{scoreBar(c.score)}</span>
                        <span className="text-amber">{c.score}/100</span>
                      </div>

                      <p className="mt-2 text-xs text-text-dim">{c.summary}</p>

                      <div className="mt-3 space-y-1 text-xs">
                        {c.matchedSkills.length > 0 && (
                          <p>
                            <span className="text-green">+ matched</span>{" "}
                            <span className="text-text-dim">{c.matchedSkills.join(", ")}</span>
                          </p>
                        )}
                        {c.gaps.length > 0 && (
                          <p>
                            <span className="text-red">- gaps</span>{" "}
                            <span className="text-text-dim">{c.gaps.join(", ")}</span>
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
