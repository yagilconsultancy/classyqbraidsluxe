-- One active booking per date+time slot (enforced in the DB so two people
-- submitting at the same moment can't both get it).
-- If this fails with "UNIQUE constraint failed", two active bookings already
-- share a slot: cancel or move one in the admin panel, then re-run.
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_active_slot
  ON bookings(appointment_date, appointment_time)
  WHERE status IN ('pending','confirmed','in_progress');
