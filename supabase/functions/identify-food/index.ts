import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;
const MODEL = "claude-haiku-4-5-20251001";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PROMPT = `You look at a photo of a meal and name the food, so a person can log it. You are not judging the food.

RULES:
- Name what you can see in plain words, Filipino dish names where they fit (for example "Sinigang na baboy", "Chicken adobo with rice").
- List the main items only, separated by commas. Maximum 12 words.
- No numbers, no calories, no portion sizes, no health comments.
- If the photo does not show food, return an empty description.

Return ONLY valid JSON, no other text:
{ "description": "short food names", "isFastFood": true | false }`;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  try {
    const { image, mediaType = "image/jpeg" } = await req.json();
    if (!image || typeof image !== "string") return json({ error: "image required" }, 400);
    // ~5 MB of base64 is plenty for a compressed phone photo
    if (image.length > 7_000_000) return json({ error: "image too large" }, 413);

    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 120,
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
            { type: "text", text: PROMPT },
          ],
        }],
      }),
    });
    const data = await resp.json();
    const text = (data?.content?.[0]?.text ?? "").replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(text);
    return json({ description: String(parsed.description ?? ""), isFastFood: !!parsed.isFastFood });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
