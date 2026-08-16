import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI, SchemaType, type Schema } from "@google/generative-ai";
import { extractText } from "@/lib/extractText";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FILES = 15;
const MAX_CHARS_PER_RESUME = 8000;

const resultSchema = {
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
} as unknown as Schema;

export async function POST(req: NextRequest) {
  const apiKey = process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "GOOGLE_API_KEY is not set on the server. Add it as an environment variable (locally in .env.local, or in your Vercel project settings) and redeploy.",
      },
      { status: 500 }
    );
  }

  const formData = await req.formData();
  let jobDescriptionRaw = formData.get("jobDescription");
  let jobDescription: string | null = null;
  if (jobDescriptionRaw instanceof File) {
    jobDescription = (await (jobDescriptionRaw as File).text()).trim();
  } else if (typeof jobDescriptionRaw === "string") {
    jobDescription = (jobDescriptionRaw as string).trim();
  } else {
    jobDescription = null;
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
      { error: "Couldn't read one of the uploaded files. Use PDF, DOCX, or TXT resumes." },
      { status: 400 }
    );
  }

  candidates = candidates.filter((c) => c.text.length > 0);
  if (candidates.length === 0) {
    return NextResponse.json(
      { error: "No readable text was found in the uploaded resumes." },
      { status: 400 }
    );
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: resultSchema,
      temperature: 0.2,
    },
  });

  const prompt = `You are a meticulous, unbiased technical recruiter. Score how well each candidate resume matches the job description below, on a 0-100 scale.

Judge only what's evidenced in the resume text: skills, years of relevant experience, tools, domain match, and seniority fit against the job description. Do not infer or reward demographic traits, names, gender, age, ethnicity, or any characteristic unrelated to job qualifications — ignore them entirely. If a resume is thin on evidence, score it low rather than guessing generously.

For each candidate, return: fileName (exactly as given), candidateName (best guess from the resume, or the fileName if unclear), score, verdict, matchedSkills (concrete skills/requirements the resume evidences), gaps (concrete requirements the resume does NOT evidence), and a two-sentence summary explaining the score.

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
    const result = await model.generateContent(prompt);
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
  } catch (err) {
    console.error("Gemini ranking failed:", err);
    if (process.env.NODE_ENV !== "production") {
      // Fallback simple ranking for local development when Gemini fails.
      const keywords = ["React", "TypeScript", "Next.js", "AWS", "Jest", "Testing"];
      const ranked = candidates
        .map((c) => {
          const text = c.text.toLowerCase();
          let score = 0;
          keywords.forEach((k) => {
            if (text.includes(k.toLowerCase())) score += 20;
          });
          score = Math.max(0, Math.min(100, score));
          return {
            fileName: c.fileName,
            candidateName: c.fileName,
            score,
            verdict: score >= 70 ? "Strong match" : score >= 40 ? "Possible match" : score >= 20 ? "Weak match" : "Not a match",
            matchedSkills: keywords.filter((k) => c.text.toLowerCase().includes(k.toLowerCase())),
            gaps: [],
            summary: "Local fallback ranking used in dev mode.",
          };
        })
        .sort((a, b) => b.score - a.score);
      return NextResponse.json({ candidates: ranked });
    }
    return NextResponse.json(
      { error: "The ranking model failed to respond. Check your GOOGLE_API_KEY and try again." },
      { status: 502 }
    );
  }
}

