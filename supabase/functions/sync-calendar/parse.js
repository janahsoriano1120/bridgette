// Turns an iCal feed into busy intervals. ICAL is passed in so this runs in Deno and in Node tests.
const PH = 8 * 3600e3;

export function parseBusy(ICAL, text, winStart, winEnd) {
  const out = [];
  const comp = new ICAL.Component(ICAL.parse(text));
  comp.getAllSubcomponents("vtimezone").forEach((tz) => {
    try { ICAL.TimezoneService.register(tz); } catch (_) { /* ignore a bad zone */ }
  });
  const evs = comp.getAllSubcomponents("vevent").map((v) => {
    try { return new ICAL.Event(v); } catch (_) { return null; }
  }).filter(Boolean);

  const mains = new Map();
  const loose = [];
  evs.forEach((e) => { if (!e.isRecurrenceException()) mains.set(e.uid, e); });
  evs.forEach((e) => {
    if (e.isRecurrenceException()) {
      const m = mains.get(e.uid);
      if (m) { try { m.relateException(e); } catch (_) { loose.push(e); } } else loose.push(e);
    }
  });

  const skip = (item) => {
    const c = item.component;
    const transp = String(c.getFirstPropertyValue("transp") || "").toUpperCase();
    const status = String(c.getFirstPropertyValue("status") || "").toUpperCase();
    const title = String(c.getFirstPropertyValue("summary") || "");
    return transp === "TRANSPARENT" || status === "CANCELLED" || /^Consultation: /.test(title);
  };
  const toRange = (sd, ed) => {
    let s, e;
    if (sd.isDate) { // all-day: whole Philippine days
      s = Date.UTC(sd.year, sd.month - 1, sd.day) - PH;
      e = ed && ed.isDate ? Date.UTC(ed.year, ed.month - 1, ed.day) - PH : s + 86400000;
    } else { s = sd.toJSDate().getTime(); e = ed ? ed.toJSDate().getTime() : s + 1800000; }
    return [s, e];
  };
  const push = (r) => { if (r[1] > winStart && r[0] < winEnd && r[1] > r[0]) out.push(r); };

  mains.forEach((ev) => {
    if (ev.isRecurring()) {
      const it = ev.iterator();
      let n = 0, next;
      while ((next = it.next()) && n++ < 4000) {
        const d = ev.getOccurrenceDetails(next);
        if (skip(d.item)) { if (d.startDate.toJSDate().getTime() > winEnd) break; continue; }
        const r = toRange(d.startDate, d.endDate);
        if (r[0] > winEnd) break;
        push(r);
      }
    } else {
      if (skip(ev)) return;
      push(toRange(ev.startDate, ev.endDate));
    }
  });
  loose.forEach((ev) => { if (!skip(ev)) push(toRange(ev.startDate, ev.endDate)); });

  // merge overlaps, cap the count
  out.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const r of out) {
    const l = merged[merged.length - 1];
    if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else merged.push([r[0], r[1]]);
  }
  return merged.slice(0, 3000);
}
