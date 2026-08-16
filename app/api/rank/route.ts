import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI, SchemaType, type Schema } from "@google/generative-ai";
import { extractText } from "@/lib/extractText";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FILES = 15;
const MAX_CHARS_PER_RESUME = 8000;

const resultSchema: Schema = {
  type: SchemaType.ARRAY,
  items: {
    type: SchemaType.OBJECT,
    properties: {
      fileName: { type: SchemaType.STRING },
      candidateName: { type: SchemaType.STRING },
      score: { type: SchemaType.NUMBER },
      verdict: {
        type: SchemaType.STRING,
        format: "enum",
        enum: ["Strong match", "Possible match", "Weak match", "Not a match"],
      },
      matchedSkills: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
      gaps: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
      summary: { type: SchemaType.STRING },
    },
    required: ["fileName", "candidateName", "score", "verdict", "matchedSkills", "gaps", "summary"],
  },
};

// Retry helper for transient 503 / 429 errors
async function generateWithRetry(model: any, prompt: string, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await model.generateContent(prompt);
    } catch (err: any) {
      const isTransient = err?.status === 503 || err?.status === 429 || err?.message?.includes("503");
      if (isTransient && attempt < retries) {
        await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "GEMINI_API_KEY or GOOGLE_API_KEY is not set on the server. Add it to .env.local and restart.",
      },
      { status: 500 }
    );
  }

  const formData = await req.formData();
  const jobDescriptionRaw = formData.get("jobDescription");
  let jobDescription: string | null = null;

  if (jobDescriptionRaw instanceof File) {
    jobDescription = (await jobDescriptionRaw.text()).trim();
  } else if (typeof jobDescriptionRaw === "string") {
    jobDescription = jobDescriptionRaw.trim();
  }

  const files = formData.getAll("resumes").filter((f): f is File => f instanceof File);

  if (!jobDescription) {
    return NextResponse.json({ error: "Job description is required." }, { status: 400 });
  }
  if (files.length === 0) {
    return NextResponse.json({ error: "Upload at least one resume." }, { status: 400 });
  }
  if (files.length > MAX_FILES) {
    return NextResponse.json(
      { error: `Please upload ${MAX_FILES} resumes or fewer at a time.` },
      { status: 400 }
    );
  }

  let candidates: { fileName: string; text: string }[];
  try {
    candidates = await Promise.all(
      files.map(async (file) => {
        const raw = await extractText(file);
        const cleaned = raw.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS_PER_RESUME);
        return { fileName: file.name, text: cleaned };
      })
    );
  } catch (err) {
    console.error("Resume extraction failed:", err);
    return NextResponse.json(
      { error: "Couldn't parse one of the uploaded resumes. Ensure PDFs are text-based (not scanned images)." },
      { status: 400 }
    );
  }

  candidates = candidates.filter((c) => c.text.length > 0);
  if (candidates.length === 0) {
    return NextResponse.json(
      { error: "No readable text found. If using PDFs, ensure they are not flat image scans." },
      { status: 400 }
    );
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const modelName = process.env.GEMINI_MODEL || "gemini-1.5-flash";

  const model = genAI.getGenerativeModel({
    model: modelName,
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: resultSchema,
      temperature: 0.2,
    },
  });

  const prompt = `You are an expert, unbiased technical recruiter. Score how well each candidate matches the job description on a 0-100 scale.

Evaluate based only on verified evidence: skills, years of experience, tools, domain alignment, and seniority fit. Ignore demographic traits, personal names, gender, age, and ethnicity.

JOB DESCRIPTION:
"""
${jobDescription}
"""

CANDIDATES:
${candidates
  .map((c, i) => `--- Candidate ${i + 1} | fileName: ${c.fileName} ---\n${c.text}`)
  .join("\n\n")}
`;

  try {
    const result = await generateWithRetry(model, prompt);
    const text = result.response.text();
    const parsed = JSON.parse(text) as Array<{
      fileName: string;
      candidateName: string;
      score: number;
      verdict: string;
      matchedSkills: string[];
      gaps: string[];
      summary: string;
    }>;

    const ranked = parsed
      .map((r) => ({ ...r, score: Math.max(0, Math.min(100, Math.round(r.score))) }))
      .sort((a, b) => b.score - a.score);

    return NextResponse.json({ candidates: ranked });
  } catch (err: any) {
    console.error("Gemini ranking failed:", err);

    if (process.env.NODE_ENV !== "production") {
      const keywords = ["React", "TypeScript", "Next.js", "AWS", "Jest", "Testing", "Node.js", "SQL"];
      const ranked = candidates
        .map((c) => {
          const text = c.text.toLowerCase();
          let score = 0;
          keywords.forEach((k) => {
            if (text.includes(k.toLowerCase())) score += 15;
          });
          score = Math.max(10, Math.min(100, score));
          return {
            fileName: c.fileName,
            candidateName: c.fileName.replace(/\.[^/.]+$/, ""),
            score,
            verdict: score >= 70 ? "Strong match" : score >= 40 ? "Possible match" : "Weak match",
            matchedSkills: keywords.filter((k) => c.text.toLowerCase().includes(k.toLowerCase())),
            gaps: ["Production scale evaluation (Dev Fallback)"],
            summary: "Dev mode mock evaluation (Gemini endpoint was unavailable).",
          };
        })
        .sort((a, b) => b.score - a.score);

      return NextResponse.json({ candidates: ranked });
    }

    return NextResponse.json(
      { error: "The ranking model is temporarily busy. Please try again in a few moments." },
      { status: 503 }
    );
  }
}
