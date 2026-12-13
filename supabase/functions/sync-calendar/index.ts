// Reads a doctor's connected calendar (secret iCal link) and saves only the busy start and end times.
// Actions:
//   connect     (signed-in doctor)  { url, label }   adds a calendar and syncs it
//   sync        (signed-in doctor)                   syncs all of that doctor's calendars
//   disconnect  (signed-in doctor)  { id }           removes a calendar and its busy times
//   refresh     (public booking page) { code }       re-syncs if the last sync is older than 4 minutes
// Deploy with: supabase functions deploy sync-calendar --no-verify-jwt
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import ICAL from "https://esm.sh/ical.js@1.5.0";
import { parseBusy } from "./parse.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });

const ALLOWED = [/^calendar\.google\.com$/i, /^outlook\.office365\.com$/i, /^outlook\.live\.com$/i, /(^|\.)icloud\.com$/i];
const MAX_FEEDS = 5;
const MAX_BYTES = 6 * 1024 * 1024;

function cleanUrl(raw: string): string {
  const u = new URL(String(raw || "").trim().replace(/^webcal:/i, "https:"));
  if (u.protocol !== "https:") throw new Error("Use the https link.");
  if (!ALLOWED.some((r) => r.test(u.hostname))) throw new Error("That link is not from Google, Outlook or iCloud Calendar.");
  return u.toString();
}

async function fetchIcs(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: "follow" });
  if (!ALLOWED.some((r) => r.test(new URL(res.url).hostname))) throw new Error("Unexpected redirect.");
  if (!res.ok) throw new Error("Could not read the calendar (" + res.status + "). Check that you copied the secret address in iCal format.");
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error("That calendar is too large.");
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error("That link is not a calendar feed.");
  return text;
}

async function syncFeed(feed: { id: string; provider_id: string; ical_url: string }) {
  const now = Date.now();
  const ws = now - 86400000, we = now + 95 * 86400000;
  try {
    const text = await fetchIcs(feed.ical_url);
    const ranges: number[][] = parseBusy(ICAL, text, ws, we);
    await admin.from("provider_busy").delete().eq("feed_id", feed.id);
    for (let i = 0; i < ranges.length; i += 500) {
      const rows = ranges.slice(i, i + 500).map((r) => ({
        provider_id: feed.provider_id, feed_id: feed.id,
        start_at: new Date(r[0]).toISOString(), end_at: new Date(r[1]).toISOString(),
      }));
      const { error } = await admin.from("provider_busy").insert(rows);
      if (error) throw new Error(error.message);
    }
    await admin.from("provider_calendar_feeds").update({ last_synced_at: new Date().toISOString(), last_error: null }).eq("id", feed.id);
    return { ok: true, count: ranges.length };
  } catch (e) {
    const msg = String((e as Error).message || e).slice(0, 300);
    await admin.from("provider_calendar_feeds").update({ last_error: msg }).eq("id", feed.id);
    return { ok: false, error: msg };
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");

    // Public: the booking page asks for a fresh sync so busy times are current.
    if (action === "refresh") {
      const code = String(body.code || "").trim().toUpperCase().slice(0, 20);
      if (!code) return json({ ok: true });
      const { data: p } = await admin.from("profiles").select("id").eq("user_code", code).eq("role", "provider").maybeSingle();
      if (!p) return json({ ok: true });
      const cutoff = new Date(Date.now() - 4 * 60000).toISOString();
      const { data: feeds } = await admin.from("provider_calendar_feeds").select("id,provider_id,ical_url,last_synced_at")
        .eq("provider_id", p.id).or(`last_synced_at.is.null,last_synced_at.lt.${cutoff}`);
      for (const f of feeds || []) await syncFeed(f);
      return json({ ok: true });
    }

    // Everything else needs a signed-in doctor.
    const authH = req.headers.get("Authorization") || "";
    const who = await createClient(SB_URL, ANON, { global: { headers: { Authorization: authH } }, auth: { persistSession: false } }).auth.getUser();
    const uid = who.data?.user?.id;
    if (!uid) return json({ error: "Please log in again." }, 401);
    const { data: prof } = await admin.from("profiles").select("role").eq("id", uid).maybeSingle();
    if (!prof || prof.role !== "provider") return json({ error: "Providers only." }, 403);

    if (action === "connect") {
      const url = cleanUrl(body.url);
      const { count } = await admin.from("provider_calendar_feeds").select("id", { count: "exact", head: true }).eq("provider_id", uid);
      if ((count || 0) >= MAX_FEEDS) return json({ error: "You can connect up to " + MAX_FEEDS + " calendars." }, 400);
      const { data: row, error } = await admin.from("provider_calendar_feeds")
        .insert({ provider_id: uid, ical_url: url, label: String(body.label || "Google Calendar").slice(0, 60) })
        .select("id,provider_id,ical_url").single();
      if (error) return json({ error: error.message }, 400);
      const r = await syncFeed(row);
      if (!r.ok) { await admin.from("provider_calendar_feeds").delete().eq("id", row.id); return json({ error: r.error }, 400); }
      return json({ ok: true, count: r.count });
    }
    if (action === "sync") {
      const { data: feeds } = await admin.from("provider_calendar_feeds").select("id,provider_id,ical_url").eq("provider_id", uid);
      let n = 0, err = "";
      for (const f of feeds || []) { const r = await syncFeed(f); if (r.ok) n += r.count || 0; else err = r.error || err; }
      return json({ ok: !err, count: n, error: err || undefined });
    }
    if (action === "disconnect") {
      await admin.from("provider_calendar_feeds").delete().eq("id", String(body.id || "")).eq("provider_id", uid);
      return json({ ok: true });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 400);
  }
});
