import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataApi } from '@/api/dataClient';
import { Calendar } from '@/components/ui/calendar';
import { format } from 'date-fns';
import { Clock } from 'lucide-react';

const timeSlots = [
  '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM',
  '11:00 AM', '11:30 AM', '12:00 PM', '12:30 PM',
  '1:00 PM', '1:30 PM', '2:00 PM', '2:30 PM',
  '3:00 PM', '3:30 PM', '4:00 PM', '4:30 PM',
  '5:00 PM', '5:30 PM', '6:00 PM',
];

// "Now" in the salon's timezone, so past-time checks don't depend on the visitor's device.
function torontoNow() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto', hour12: false,
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
    }).formatToParts(new Date()).map(x => [x.type, x.value])
  );
  const pad = (n) => String(n).padStart(2, '0');
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, minutes: (parseInt(p.hour, 10) % 24) * 60 + parseInt(p.minute, 10) };
}

export default function DateTimeSelector({ selectedDate, selectedTime, onDateChange, onTimeChange }) {
  const now = torontoNow();
  const dateVal = selectedDate ? new Date(selectedDate + 'T00:00:00') : undefined;

  const { data: bookings = [] } = useQuery({
    queryKey: ['bookings-for-date', selectedDate],
    queryFn: () => dataApi.bookings.filter({ appointment_date: selectedDate }),
    enabled: !!selectedDate,
  });

  const { data: availability = [] } = useQuery({
    queryKey: ['availability-all'],
    queryFn: () => dataApi.availability.list(),
  });
  const blocked = availability.filter(s => s.is_blocked);
  // Weekly hours set in Admin > Availability. A weekday with no rows keeps the
  // defaults (Sunday closed, otherwise the full slot list).
  const weekly = availability.filter(s => !s.specific_date && s.day_of_week != null);

  // Full-day blocked dates → disabled in the calendar
  const fullDayBlockedDates = new Set(
    blocked.filter(s => s.specific_date && !s.start_time).map(s => s.specific_date)
  );

  // Blocked time ranges for the selected date
  const dateBlocks = blocked.filter(s => s.specific_date === selectedDate && !!s.start_time);

  const takenTimes = new Set();
  bookings
    .filter(b => ['pending', 'confirmed', 'in_progress'].includes(b.status))
    .forEach(b => takenTimes.add(b.appointment_time));

  const timeToMin = (t) => {
    const m = String(t || '').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!m) return null;
    if (!m[3]) return parseInt(m[1]) * 60 + parseInt(m[2]);
    let h = parseInt(m[1]); const min = parseInt(m[2]); const ap = m[3].toUpperCase();
    if (ap === 'PM' && h !== 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return h * 60 + min;
  };

  const isOutsideHours = (dateStr, time) => {
    if (!dateStr) return false;
    const [y, m, d] = dateStr.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const rows = weekly.filter(r => r.day_of_week === dow);
    if (!rows.length) return dow === 0;
    const slot = timeToMin(time);
    return !rows.some(r => {
      const s = timeToMin(r.start_time), e = timeToMin(r.end_time);
      return r.is_available && s != null && e != null && slot >= s && slot < e;
    });
  };

  const isPast = (time) => selectedDate === now.date && timeToMin(time) <= now.minutes;

  const isTimeBlocked = (time) => {
    const slot = timeToMin(time);
    if (slot == null) return false;
    return dateBlocks.some(b => {
      const start = timeToMin(b.start_time);
      if (start == null) return false;
      if (!b.end_time) return start === slot;
      let end = timeToMin(b.end_time);
      if (end == null) return start === slot;
      if (end <= start) end = start + 60;
      return slot >= start && slot < end;
    });
  };

  return (
    <div>
      <h3 className="font-display text-xl text-onyx mb-6">Select Date & Time</h3>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Calendar */}
        <div className="flex justify-center">
          <Calendar
            mode="single"
            selected={dateVal}
            onSelect={(d) => d && onDateChange(format(d, 'yyyy-MM-dd'))}
            disabled={(date) => {
              const ds = format(date, 'yyyy-MM-dd');
              if (ds < now.date || fullDayBlockedDates.has(ds)) return true;
              const dow = date.getDay();
              const rows = weekly.filter(r => r.day_of_week === dow);
              return rows.length ? !rows.some(r => r.is_available) : dow === 0;
            }}
            className="border border-border"
          />
        </div>

        {/* Time Slots */}
        <div>
          <div className="flex items-center gap-2 mb-4">
            <Clock className="w-4 h-4 text-gold" />
            <span className="text-sm font-medium text-onyx">Available Times</span>
          </div>
          {!selectedDate ? (
            <p className="text-sm text-muted-foreground">Please select a date first</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 max-h-[280px] overflow-y-auto">
              {timeSlots.map(time => {
                const isTaken = takenTimes.has(time) || isTimeBlocked(time) || isPast(time) || isOutsideHours(selectedDate, time);
                return (
                  <button
                    key={time}
                    disabled={isTaken}
                    onClick={() => onTimeChange(time)}
                    className={`py-2 px-3 text-xs border transition-all ${
                      isTaken
                        ? 'border-border bg-muted text-muted-foreground/40 line-through cursor-not-allowed'
                        : selectedTime === time
                          ? 'border-gold bg-gold text-white'
                          : 'border-border hover:border-gold/50 text-onyx'
                    }`}
                  >
                    {time}
                  </button>
                );
              })}
            </div>
          )}
          {selectedDate && takenTimes.size > 0 && (
            <p className="text-xs text-muted-foreground mt-3">Greyed-out times are booked, blocked or unavailable.</p>
          )}
        </div>
      </div>
    </div>
  );
}