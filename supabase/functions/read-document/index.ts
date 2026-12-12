// supabase/functions/read-document/index.ts
// Reads photos and PDFs of lab results, prescriptions and other medical documents with Claude.
// The Anthropic key lives in Supabase secrets (ANTHROPIC_API_KEY), never in the app.
// Only signed-in Bridgette users can call this, and only for the document types below.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const MODEL = "claude-sonnet-5-5";

const MAX_IMAGES = 6;
const MAX_PDFS = 2;
const MAX_IMAGE_BASE64_LENGTH = 7_000_000; // about 5 MB per image
const MAX_PDF_BASE64_LENGTH = 14_000_000; // about 10 MB per PDF
const ALLOWED_MEDIA = ["image/jpeg", "image/png", "image/webp"];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const LAB_PROMPT = `You are reading a laboratory result document. The pages (photos or PDF) belong to the SAME lab result, in order.

Extract every lab test value across ALL pages and return ONLY a JSON object, no other text, no markdown fences, in exactly this shape:

{
  "lab_facility": "name of the lab or hospital as printed on the document",
  "record_date": "YYYY-MM-DD (the specimen or report date printed on the document)",
  "ids": {
    "patient_id": "the patient ID or PID printed on the report, or null",
    "accession_no": "the accession, sample, specimen or lab number, or null",
    "report_no": "the report or order number, or null",
    "collected_at": "date and time the sample was collected, exactly as printed, or null",
    "received_at": "date and time the sample was received by the lab, exactly as printed, or null",
    "released_at": "date and time the result was released or reported, exactly as printed, or null"
  },
  "search_text": "plain text of what the report says, for searching: lab and doctor names, specimen type, test section headings, test names, remarks, comments and interpretation notes. Under 1200 words. No patient name, birthday, address or ID numbers.",
  "values": [
    {
      "test_name": "string",
      "value": number,
      "unit": "string",
      "reference_low": number or null,
      "reference_high": number or null,
      "is_flagged": true if the value is outside its reference range, else false,
      "date": "YYYY-MM-DD only if this value belongs to a different date than record_date, else null"
    }
  ]
}

Rules:
- Use these exact test names when the document contains them, even if the document spells them differently: RBC Count, Hemoglobin, HCT, MCV, MCH, MCHC, RDW-CV, WBC Count, Neutrophils, Lymphocytes, Monocytes, Eosinophils, Basophils, Platelet Count, Total Cholesterol, HDL Cholesterol, LDL Cholesterol, Non-HDL Cholesterol, VLDL Cholesterol, Triglycerides, Total Cholesterol/HDL, Glucose (Fasting), Creatinine, eGFR, ALT (SGPT), AST (SGOT), Testosterone (Total), DHEA-Sulfate.
- For any other test on the document, include it with its printed name.
- Each distinct test appears once per date. If the same test appears on multiple pages for the same date, keep the one with the clearest reading.
- Some documents show previous results in extra columns (for example a "previous" or "history" column with its own date). Include those earlier values too, one entry per test per date, and set "date" on each earlier entry. The most recent date is record_date.
- value must be a number only. If a result is text like "Negative", skip it.
- If the reference range is one-sided (like "<200"), set the missing side to null.
- Do not include the patient's name, birthday or address anywhere in your answer. The patient ID, accession and report numbers go ONLY in the ids object (they are scrambled by the server and never stored as written). Use null for anything not printed.
- If the document is not a lab result, return {"lab_facility":"Unknown","record_date":"","ids":{},"search_text":"","values":[]}.`;

const CONSULTATION_PROMPT = `This is a photo of a medical document (discharge paper, consultation summary, or similar). Extract the following as JSON only, no markdown, no explanation. Use null for anything not clearly stated, never guess. Do not include the patient's name, birthday, address, or ID numbers anywhere in your answer:

{
  "diagnosis": string or null,
  "visit_date": string in YYYY-MM-DD format or null,
  "doctor_name": string or null,
  "doctor_specialty": string or null,
  "facility_name": string or null,
  "visit_type": one of "Clinic", "Hospital", "Teleconsult", or null,
  "medications_prescribed": string or null (comma-separated if multiple),
  "referred_to": string or null (only if the document explicitly mentions a referral),
  "is_emergency": boolean (true only if the document explicitly indicates an ER or emergency visit)
}`;

const RECORD_PROMPT = `You are reading a medical document that belongs to a patient. It could be a lab result, a prescription, an imaging report (X-ray, ultrasound, CT, MRI), a discharge summary, a consultation note, a vaccination record, a medical certificate, or something else. The pages (photos or PDF) belong to the SAME document, in order.

Return ONLY a JSON object, no other text, no markdown fences, in exactly this shape:

{
  "record_type": "lab" or "prescription" or "imaging" or "discharge" or "consultation" or "vaccination" or "other",
  "title": "short plain title, for example Lipid panel, Prescription from Dr. Santos, Chest X-ray report",
  "facility": "clinic, hospital or lab name as printed, or null",
  "provider_name": "doctor or signing provider as printed, or null",
  "record_date": "YYYY-MM-DD (the date printed on the document), or an empty string if none",
  "summary": "one or two plain sentences saying what the document is and what it lists",
  "medications": [
    { "name": "string", "dosage": "string or null", "instructions": "string or null" }
  ],
  "values": [
    {
      "test_name": "string",
      "value": number,
      "unit": "string",
      "reference_low": number or null,
      "reference_high": number or null,
      "is_flagged": true if the value is outside its reference range, else false,
      "date": "YYYY-MM-DD only if this value belongs to a different date than record_date, else null"
    }
  ]
}

Rules:
- "summary" only restates what is printed on the document. Do not interpret results, diagnose, or give advice.
- "medications" is only for medicines listed on the document (prescriptions, discharge medicines). Use an empty array otherwise.
- "values" is only for numeric laboratory results. Use an empty array otherwise.
- For lab values, use these exact test names when the document contains them, even if spelled differently: RBC Count, Hemoglobin, HCT, MCV, MCH, MCHC, RDW-CV, WBC Count, Neutrophils, Lymphocytes, Monocytes, Eosinophils, Basophils, Platelet Count, Total Cholesterol, HDL Cholesterol, LDL Cholesterol, Non-HDL Cholesterol, VLDL Cholesterol, Triglycerides, Total Cholesterol/HDL, Glucose (Fasting), Creatinine, eGFR, ALT (SGPT), AST (SGOT), Testosterone (Total), DHEA-Sulfate. Other tests keep their printed name.
- Each distinct test appears once per date. If a lab document shows previous results in extra columns with their own dates, include those earlier values too and set "date" on each. The most recent date is record_date.
- value must be a number only. If a result is text like "Negative", skip it.
- If a reference range is one-sided (like "<200"), set the missing side to null.
- Use null for anything not clearly stated. Never guess.
- Do not include the patient's name, birthday, address, or ID numbers anywhere in your answer.
- If this is not a medical document, return record_type "other" with title "Unreadable document" and empty arrays.`;

const PROMPTS: Record<string, { prompt: string; maxTokens: number }> = {
  lab: { prompt: LAB_PROMPT, maxTokens: 12000 },
  consultation: { prompt: CONSULTATION_PROMPT, maxTokens: 800 },
  record: { prompt: RECORD_PROMPT, maxTokens: 8192 },
};

// One-way scramble so the real patient ID, accession and report numbers are never kept.
// The same number always gives the same code, so exact duplicates can still be matched.
async function scramble(v: unknown): Promise<string | null> {
  if (typeof v !== "string") return null;
  const clean = v.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (!clean) return null;
  const bytes = new TextEncoder().encode(clean);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

const stamp = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, 40) : null;

// A code for the exact file. The same file always gives the same code.
async function fileHash(documents: { data: string }[], images: { data: string }[]): Promise<string> {
  const joined = [...documents, ...images].map((f) => f.data).join("|");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(joined));
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

async function safeIds(raw: any) {
  const ids = raw && typeof raw === "object" ? raw : {};
  return {
    pid_hash: await scramble(ids.patient_id),
    accession_hash: await scramble(ids.accession_no),
    report_hash: await scramble(ids.report_no),
    collected_at: stamp(ids.collected_at),
    received_at: stamp(ids.received_at),
    released_at: stamp(ids.released_at),
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  try {
    // 1. Only signed-in users
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData?.user) return json({ error: "Not signed in" }, 401);

    // 2. Check the request
    const body = await req.json();
    const { kind } = body;
    const images = Array.isArray(body.images) ? body.images : [];
    const documents = Array.isArray(body.documents) ? body.documents : [];
    const config = PROMPTS[kind];
    if (!config) return json({ error: "Unknown document type" }, 400);
    if (images.length > MAX_IMAGES || documents.length > MAX_PDFS || images.length + documents.length === 0) {
      return json({ error: `Send up to ${MAX_IMAGES} photos or ${MAX_PDFS} PDFs` }, 400);
    }
    for (const doc of documents) {
      if (
        !doc ||
        typeof doc.data !== "string" ||
        doc.media_type !== "application/pdf" ||
        doc.data.length > MAX_PDF_BASE64_LENGTH
      ) {
        return json({ error: "Each PDF must be under 10 MB" }, 400);
      }
    }
    for (const img of images) {
      if (
        !img ||
        typeof img.data !== "string" ||
        !ALLOWED_MEDIA.includes(img.media_type) ||
        img.data.length > MAX_IMAGE_BASE64_LENGTH
      ) {
        return json({ error: "Each image must be a JPEG, PNG, or WEBP under 5 MB" }, 400);
      }
    }

    // 3. Ask Claude
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: config.maxTokens,
        messages: [
          {
            role: "user",
            content: [
              ...documents.map((doc: { media_type: string; data: string }) => ({
                type: "document",
                source: { type: "base64", media_type: doc.media_type, data: doc.data },
              })),
              ...images.map((img: { media_type: string; data: string }) => ({
                type: "image",
                source: { type: "base64", media_type: img.media_type, data: img.data },
              })),
              { type: "text", text: config.prompt },
            ],
          },
        ],
      }),
    });

    const data = await resp.json();
    if (data?.type === "error") {
      return json({ error: data.error?.message ?? "Document reading failed" }, 502);
    }

    const text = (data?.content?.find((b: any) => b.type === "text")?.text ?? "")
      .replace(/```json|```/g, "")
      .trim();

    try {
      const parsed = JSON.parse(text);
      if (kind === "lab") {
        parsed.ids = await safeIds(parsed.ids);
        parsed.file_hash = await fileHash(documents, images);
        if (typeof parsed.search_text !== "string") parsed.search_text = "";
        parsed.search_text = parsed.search_text.slice(0, 12000);
      }
      return json(parsed);
    } catch {
      return json({ error: "Could not read the document" }, 502);
    }
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
