// supabase/functions/label-reader/index.ts
// Reads three photos of a packaged food (front, nutrition facts, ingredients) and returns
// the printed label as data. It does not rate or judge the food. The app does the math.
// The Anthropic key lives in Supabase secrets (ANTHROPIC_API_KEY), never in the app.
// Photos are not stored. Only the product name is saved, for the monthly scan count.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const MODEL = "claude-haiku-4-5-20251001";

// Limits. Change these two numbers to change the plans.
const PREMIUM_MONTHLY = 15; // beta: Premium, Couple and Family, per account, per month
const TRIAL_TOTAL = 3; // Free and Basic, in total
const PREMIUM_TIERS = ["premium", "couple", "family"];

const ROLES = ["front", "nutrition", "ingredients"];
const ALLOWED_MEDIA = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_BASE64_LENGTH = 4_000_000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const PROMPT = `You are reading the printed label of a packaged food. You get three photos in this order: (1) the FRONT of the package, (2) the NUTRITION FACTS panel, (3) the INGREDIENTS list.

Copy what is printed. Do not judge the food. Do not estimate, calculate or guess. If a value is not clearly readable, use null.

Return ONLY a JSON object, no other text, no markdown fences:

{
  "product_name": "name and brand from the front photo, or null",
  "same_product": true if all three photos clearly show the same product, false if they look like different products,
  "nutrition_readable": true if the main nutrition values could be read, else false,
  "ingredients_readable": true if the ingredients list could be read, else false,
  "typical_use": "spread_over_time" if this kind of product is used a little at a time over many days (spreads, sauces, condiments, cooking oil, seasoning, jam, peanut butter), or "single_sitting" if it is usually finished in one go (a pack of chips, cookies, a can of tuna, instant noodles, a drink),
  "serving_size_text": "exactly as printed, for example 3 cookies (34g), or null",
  "serving_pieces": number of pieces in one serving if the serving is counted in pieces (for example 3 for "3 cookies"), else null,
  "serving_piece_word": "cookies" or similar word for one piece, else null,
  "servings_per_container": number or null,
  "servings_is_approximate": true if the label says "about" or similar,
  "reference_basis": "%DV" or "%RENI" or other text printed for the percent column, or null,
  "per_serving": {
    "calories": number or null,
    "total_fat_g": number or null,
    "saturated_fat_g": number or null,
    "trans_fat_g": number or null,
    "cholesterol_mg": number or null,
    "sodium_mg": number or null,
    "total_carbohydrate_g": number or null,
    "dietary_fiber_g": number or null,
    "total_sugars_g": number or null,
    "added_sugars_g": number or null,
    "protein_g": number or null
  },
  "ingredients": ["each ingredient as printed, in order, in English, with sub-ingredients kept inside the same item"],
  "contains_statement": ["allergens listed after Contains or Allergen Information, or empty list"]
}

Rules:
- Numbers only, no units, in the units named in the keys. Values like "less than 1g" or "<1g" count as null.
- If the label prints the ingredients in two languages, return only the English one.
- Do not copy any personal information.`;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  try {
    // 1. Only signed-in users
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabase = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, { global: { headers: { Authorization: authHeader } } });
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData?.user) return json({ error: "Not signed in", code: "auth" }, 401);
    const userId = userData.user.id;

    // 2. Plan and scan count (the server decides, never the app)
    const { data: profile } = await supabase.from("profiles").select("subscription_tier").eq("id", userId).maybeSingle();
    const tier = String((profile as any)?.subscription_tier ?? "free").toLowerCase();
    const isPremium = PREMIUM_TIERS.includes(tier);

    let used = 0;
    let limit = isPremium ? PREMIUM_MONTHLY : TRIAL_TOTAL;
    if (isPremium) {
      // Month starts at midnight on the 1st, Philippine time (UTC+8)
      const now = new Date(Date.now() + 8 * 3600_000);
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 8 * 3600_000).toISOString();
      const { count } = await supabase.from("label_scans").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", start);
      used = count ?? 0;
    } else {
      const { count } = await supabase.from("label_scans").select("id", { count: "exact", head: true }).eq("user_id", userId);
      used = count ?? 0;
    }
    if (used >= limit) {
      return json({ error: isPremium ? "You have used all your scans for this month." : "You have used your free trial scans.", code: isPremium ? "monthly_limit" : "trial_over", used, limit, premium: isPremium }, 429);
    }

    // 3. Check the photos: all three are required
    const body = await req.json();
    const images = Array.isArray(body.images) ? body.images : [];
    if (images.length !== 3 || !ROLES.every((r, i) => images[i]?.role === r)) {
      return json({ error: "Send the front, nutrition facts and ingredients photos.", code: "need_three" }, 400);
    }
    for (const img of images) {
      if (typeof img.data !== "string" || !ALLOWED_MEDIA.includes(img.media_type) || img.data.length > MAX_IMAGE_BASE64_LENGTH) {
        return json({ error: "Each photo must be a JPEG, PNG or WEBP under 3 MB.", code: "bad_image" }, 400);
      }
    }

    // 4. Ask Claude to read the label
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1500,
        messages: [{
          role: "user",
          content: [
            ...images.map((img: { media_type: string; data: string }) => ({ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } })),
            { type: "text", text: PROMPT },
          ],
        }],
      }),
    });
    const data = await resp.json();
    if (data?.type === "error") { console.error("anthropic error", JSON.stringify(data)); return json({ error: "Label reading failed. Please try again.", code: "model", detail: String(data?.error?.message ?? data?.error?.type ?? "unknown") }, 502); }
    const text = (data?.content?.find((b: any) => b.type === "text")?.text ?? "").replace(/```json|```/g, "").trim();
    let label: any;
    try { label = JSON.parse(text); } catch { console.error("bad json", text.slice(0, 300)); return json({ error: "Could not read the label. Please retake the photos.", code: "unreadable", detail: text.slice(0, 120) }, 502); }

    // 5. Only count scans that returned a usable label
    const usable = label?.same_product !== false && label?.nutrition_readable && label?.ingredients_readable;
    if (usable) {
      await supabase.from("label_scans").insert({ user_id: userId, product_name: label?.product_name ?? null });
      used += 1;
    }
    return json({ label, used, limit, remaining: Math.max(0, limit - used), premium: isPremium, counted: !!usable });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
