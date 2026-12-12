-- Starter email templates. Run AFTER admin_templates.sql. Safe to run twice (skips names that already exist).
insert into public.email_templates (name, kind, subject, body, button_text, created_by)
select v.name, v.kind, v.subject, v.body, v.button_text, 'starter'
from (values
  ($q$Founding tester invite$q$, $q$founding_tester$q$, $q$Be one of Bridgette's first 50 founding testers$q$, $q$Hi {first_name},

I'm Janah, the founder of Bridgette. I'm building a health wallet that lets you keep all of your health records in one place and share them with your doctors when you choose to.

Right now I'm opening 50 founding tester spots for patients. Founding testers get:

- 3 months of Premium, free
- 33% off any plan for life
- A direct line to me, so your feedback shapes what we build

Spots are limited, and it takes about five minutes to apply.

Just reply to this email if you have any questions. I read every reply.

Janah$q$, $q$Apply as a Founding Tester$q$),
  ($q$Patient invite$q$, $q$patient$q$, $q$Your health story, in one place$q$, $q$Hi {first_name},

Many of us have lab results in one app, prescriptions in another, and notes from different doctors that never meet.

Bridgette is a health wallet that brings them together. You own your records, and you choose which doctor or family member can see them.

I'd love for you to try it and tell me what you think. It's free to start.

Reply to this email anytime, I'm happy to help you get set up.

Janah$q$, $q$Join Bridgette$q$),
  ($q$Doctor invite$q$, $q$provider$q$, $q$A simpler way to follow your patients between visits$q$, $q$Hello {first_name},

I'm Janah, founder of Bridgette. You already do the hard part. Bridgette helps with what happens between visits: your patients' labs, medications and lifestyle logs in one place, shared with you only when they say so.

I'm opening 20 founding provider spots. The first 10 doctors get 3 months free and a locked-in rate for life.

If you're open to a short call, just reply and I'll send a time. I'd value your honest feedback either way.

Thank you for the work you do.

Janah$q$, $q$See Bridgette for doctors$q$),
  ($q$Welcome after patient sign up$q$, $q$patient$q$, $q$Welcome to Bridgette, {first_name}$q$, $q$Hi {first_name},

Welcome, and thank you for joining Bridgette. Your account is ready.

A good first step is to upload one recent lab result or log today's meals. It takes a few minutes, and it gives you the start of your own health story.

You choose who sees your records. Nothing is shared with anyone unless you say so.

If anything is confusing, reply to this email and I'll help you personally.

Janah$q$, $q$Open Bridgette$q$),
  ($q$Founding tester approved$q$, $q$patient$q$, $q$You're in: welcome, Bridgette Founding Tester$q$, $q$Hi {first_name},

Good news: your Founding Tester application is approved.

Your perks are active once you create your account with this email address: 3 months of Premium, free, and 33% off any plan for life.

I'd love your honest feedback in your first two weeks. Tell me what's confusing, what's missing and what you like. Just reply to this email.

Thank you for being one of the first.

Janah$q$, $q$Create my account$q$),
  ($q$Your invite joined$q$, $q$patient$q$, $q$Someone you invited just joined Bridgette$q$, $q$Hi {first_name},

Quick update: a person you invited has joined Bridgette. Thank you for helping us grow.

If you'd like, you can now share your own records with each other, only when each of you chooses to.

Thank you again for spreading the word.

Janah$q$, $q$Open Bridgette$q$),
  ($q$Doctor: patient is on Bridgette (needs patient consent)$q$, $q$provider$q$, $q$Your patient is now on Bridgette$q$, $q$Hello {first_name},

One of your patients has started using Bridgette and has asked to connect with you.

When they approve it, you will see the records they choose to share, such as labs and lifestyle logs, in one place before their next visit. You only see what they share, and they can stop sharing at any time.

If you'd like to try it, you can start from the link below. I'm happy to walk you through it on a short call.

Thank you for the care you give your patients.

Janah$q$, $q$See Bridgette for doctors$q$),
  ($q$Welcome after doctor sign up$q$, $q$provider$q$, $q$Welcome to Bridgette, Doctor$q$, $q$Hello {first_name},

Welcome, and thank you for joining Bridgette. Your account is ready.

When a patient connects with you, you'll see the records they choose to share, so you don't have to start from scratch at every visit. Patients decide what you see.

I'd value your honest feedback in your first weeks. Reply to this email anytime, or tell me a good time for a short call.

Thank you for the work you do.

Janah$q$, $q$Open Bridgette$q$)
) as v(name, kind, subject, body, button_text)
where not exists (select 1 from public.email_templates t where t.name = v.name);
