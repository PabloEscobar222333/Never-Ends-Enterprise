// Opening hours in Ghana time (GMT, no daylight saving).
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

function ghanaNow() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Accra', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const day = get('weekday').toLowerCase().slice(0, 3);
  const minutes = Number(get('hour')) % 24 * 60 + Number(get('minute'));
  return { day, minutes };
}

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

export function to12h(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const hr = h % 12 || 12;
  return `${hr}:${String(m).padStart(2, '0')}${suffix}`;
}

/** { open: boolean, label: 'Open now · closes 6:00pm' } */
export function openStatus(hours) {
  if (!hours) return { open: false, label: 'Hours not set', today: null };
  const { day, minutes } = ghanaNow();
  const today = hours[day];
  if (today && minutes >= toMinutes(today.open) && minutes < toMinutes(today.close)) {
    return { open: true, label: `Open now · closes ${to12h(today.close)}`, today: day };
  }
  if (today && minutes < toMinutes(today.open)) return { open: false, label: `Closed · opens ${to12h(today.open)}`, today: day };
  // find the next open day
  const idx = DAYS.indexOf(day);
  for (let i = 1; i <= 7; i++) {
    const d = DAYS[(idx + i) % 7];
    if (hours[d]) return { open: false, label: `Closed · opens ${i === 1 ? 'tomorrow' : DAY_NAMES[d]} ${to12h(hours[d].open)}`, today: day };
  }
  return { open: false, label: 'Closed', today: day };
}

export const todayKey = () => ghanaNow().day;
