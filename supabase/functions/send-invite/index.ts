// Sends Bridgette invitation emails. Only signed-in admins can call it.
// Secrets needed: RESEND_API_KEY. Optional: INVITE_FROM, INVITE_PATIENT_URL.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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
const RESEND = Deno.env.get("RESEND_API_KEY");
const FROM = Deno.env.get("INVITE_FROM") || "Bridgette <hello@bridgette.com.ph>";
const REPLY_TO = "hello@bridgette.com.ph";
const LINKS: Record<string, string> = {
  founding_tester: "https://bridgette.com.ph/founding-testers.html",
  patient: Deno.env.get("INVITE_PATIENT_URL") || "https://bridgette.com.ph",
  provider: "https://provider.bridgette.com.ph",
};
const LOGO = "https://bridgette.com.ph/bridgette-logo-full.png";
const ADDRESS = "Bridgette Health Inc., Level 21, Unit 2116, Park Triangle Corporate Plaza, North Tower, BGC, Taguig City";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function compose(kind: string, name: string, note: string, sender: string, link: string) {
  const first = (name || "").trim().split(/\s+/)[0] || "";
  let subject = "", lines: string[] = [], cta = "";
  if (kind === "provider") {
    subject = "You are invited to Bridgette for doctors";
    lines = [
      `Hello${first ? " " + first : ""},`,
      "Bridgette is a patient-owned health wallet. When your patients choose to share their health story with you, you see their labs, logs and history in one place, next to the notes from their other doctors.",
      "Every consultation note stays yours to review before it goes anywhere. Patients decide who sees what, and you stay in the loop between visits.",
    ];
    cta = "See Bridgette for doctors";
  } else if (kind === "founding_tester") {
    subject = "Imbitado ka bilang Bridgette Founding Tester";
    lines = [
      `Hi${first ? " " + first : ""},`,
      "Gusto ka naming imbitahan na mag-apply bilang Founding Tester ng Bridgette, ang app kung saan ikaw ang may hawak ng buong health story mo: lab results, lifestyle logs, at mga notes ng mga doktor mo, lahat nasa isang lugar.",
      "Ikaw ang pipili kung sino ang makakakita ng data mo, at puwede mo itong bawiin kahit kailan.",
    ];
    cta = "Mag-apply bilang Founding Tester";
  } else {
    subject = `${first ? first + ", i" : "I"}mbitado ka sa Bridgette`;
    lines = [
      `Hi${first ? " " + first : ""},`,
      "Gusto ka naming imbitahan sa Bridgette, ang app kung saan nasa iyo ang buong health story mo: lab results, lifestyle logs, at mga notes ng mga doktor mo, lahat nasa isang lugar.",
      "Ikaw ang may hawak ng data mo, at ikaw ang pipili kung sino ang makakakita nito.",
    ];
    cta = "Sumali sa Bridgette";
  }
  const noteHtml = note ? `<p style="margin:0 0 16px;padding:12px 14px;background:#F1F4EC;border-radius:10px">${esc(note).replace(/\n/g, "<br>")}</p>` : "";
  const outro = kind === "provider"
    ? "Questions? Just reply to this email. There is no obligation to join."
    : "May tanong ka? I-reply mo lang ito. Hindi mo kailangang sumali kung ayaw mo, at walang magbabago.";
  const html = `<!doctype html><html><body style="margin:0;background:#F5F2EB;font-family:Inter,Arial,sans-serif;color:#2B3226">
<div style="max-width:560px;margin:0 auto;padding:28px 18px">
<div style="background:#fff;border-radius:16px;padding:28px">
<img src="${LOGO}" alt="Bridgette" height="30" style="display:block;margin:0 0 22px">
${lines.map((l) => `<p style="margin:0 0 14px;line-height:1.6">${esc(l)}</p>`).join("")}
${noteHtml}
<p style="margin:22px 0"><a href="${link}" style="background:#5C7340;color:#fff;text-decoration:none;font-weight:600;padding:13px 22px;border-radius:10px;display:inline-block">${esc(cta)}</a></p>
<p style="margin:0 0 14px;line-height:1.6">${esc(outro)}</p>
<p style="margin:0;line-height:1.6">${esc(sender)}<br>Bridgette</p>
</div>
<p style="font-size:12px;color:#6b6f66;line-height:1.5;margin:16px 6px 0">${esc(ADDRESS)}. You are getting this because ${esc(sender)} invited you. Reply with "stop" and we will not email you again.</p>
</div></body></html>`;
  const text = [...lines, note, `${cta}: ${link}`, outro, `${sender}, Bridgette`, "", `${ADDRESS}. Reply "stop" and we will not email you again.`].filter(Boolean).join("\n\n");
  return { subject, html, text };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const auth = req.headers.get("Authorization") || "";
    const userClient = createClient(SB_URL, ANON, { global: { headers: { Authorization: auth } } });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return json({ error: "Sign in first" }, 401);
    const db = createClient(SB_URL, SERVICE);
    const { data: adm } = await db.from("admins").select("user_id").eq("user_id", u.user.id).maybeSingle();
    if (!adm) return json({ error: "Admins only" }, 403);
    if (!RESEND) return json({ error: "Email sending is not set up: RESEND_API_KEY is missing" }, 500);

    const body = await req.json();
    const kind = String(body.kind || "");
    if (!LINKS[kind]) return json({ error: "Unknown invitation type" }, 400);
    const list = Array.isArray(body.invites) ? body.invites.slice(0, 25) : [];
    if (!list.length) return json({ error: "No recipients" }, 400);
    const note = String(body.note || "").slice(0, 600);
    const sender = String(body.sender_name || "The Bridgette team").slice(0, 60);
    const results: { email: string; ok: boolean; error?: string }[] = [];

    for (const it of list) {
      const email = String(it.email || "").trim().toLowerCase();
      const name = String(it.name || "").slice(0, 80);
      if (!EMAIL.test(email)) { results.push({ email, ok: false, error: "Not a valid email" }); continue; }
      const since = new Date(Date.now() - 7 * 86400000).toISOString();
      const { data: dup } = await db.from("crm_invites").select("id").eq("email", email).eq("kind", kind).eq("status", "sent").gte("sent_at", since).limit(1);
      if (dup && dup.length) { results.push({ email, ok: false, error: "Already invited in the last 7 days" }); continue; }
      const { data: row } = await db.from("crm_invites").insert({ email, name, kind, note: note || null, status: "sent", invited_by: u.user.email }).select("id").single();
      const link = `${LINKS[kind]}${LINKS[kind].includes("?") ? "&" : "?"}utm_source=invite&utm_medium=email&invite=${row?.id || ""}`;
      const mail = compose(kind, name, note, sender, link);
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: FROM, to: [email], reply_to: REPLY_TO, subject: mail.subject, html: mail.html, text: mail.text }),
      });
      if (!r.ok) {
        const msg = (await r.text()).slice(0, 300);
        if (row?.id) await db.from("crm_invites").update({ status: "failed", error: msg }).eq("id", row.id);
        results.push({ email, ok: false, error: "The email service refused it" });
      } else {
        results.push({ email, ok: true });
      }
    }
    return json({ results });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
