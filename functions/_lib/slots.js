// Shared slot rules for booking validation (server side). Mirrors the logic in
// src/components/booking/DateTimeSelector.jsx -- keep the two in sync.
export const SLOT_TIMES = [
  "9:00 AM", "9:30 AM", "10:00 AM", "10:30 AM", "11:00 AM", "11:30 AM",
  "12:00 PM", "12:30 PM", "1:00 PM", "1:30 PM", "2:00 PM", "2:30 PM",
  "3:00 PM", "3:30 PM", "4:00 PM", "4:30 PM", "5:00 PM", "5:30 PM", "6:00 PM",
];

export const ACTIVE_STATUSES = ["pending", "confirmed", "in_progress"];

// Accepts "9:30 AM" and "09:30" / "18:00".
export function timeToMin(t) {
  const s = String(t || "").trim();
  let m = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m) {
    let h = parseInt(m[1], 10);
    const ap = m[3].toUpperCase();
    if (ap === "PM" && h !== 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    return h * 60 + parseInt(m[2], 10);
  }
  m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  return null;
}

export function torontoNow(date = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto", hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(date).map((x) => [x.type, x.value])
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: (parseInt(p.hour, 10) % 24) * 60 + parseInt(p.minute, 10) };
}

export function dayOfWeek(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// rows: all availability rows. Returns an error string, or null when the slot is open.
export function slotProblem(dateStr, time, rows, now = torontoNow()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || "") || Number.isNaN(Date.parse(dateStr))) return "Invalid date";
  if (!SLOT_TIMES.includes(time)) return "Invalid time";
  const slot = timeToMin(time);
  if (dateStr < now.date || (dateStr === now.date && slot <= now.minutes)) return "That time has already passed";

  const dow = dayOfWeek(dateStr);
  const weekly = rows.filter((r) => !r.specific_date && r.day_of_week === dow);
  if (weekly.length) {
    const open = weekly.some((r) => {
      if (!r.is_available) return false;
      const s = timeToMin(r.start_time), e = timeToMin(r.end_time);
      return s != null && e != null && slot >= s && slot < e;
    });
    if (!open) return "That time is outside opening hours";
  } else if (dow === 0) {
    return "Closed on Sundays";
  }

  for (const b of rows.filter((r) => r.is_blocked && r.specific_date === dateStr)) {
    if (!b.start_time) return "That day is unavailable";
    const s = timeToMin(b.start_time);
    if (s == null) continue;
    let e = b.end_time ? timeToMin(b.end_time) : null;
    if (e == null) { if (s === slot) return "That time is unavailable"; continue; }
    if (e <= s) e = s + 60;
    if (slot >= s && slot < e) return "That time is unavailable";
  }
  return null;
}
