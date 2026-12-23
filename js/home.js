import { el, getJSON } from './dom.js';
import { loadMenu, renderMenu } from './menu.js';

const byId = id => document.getElementById(id);

const {
  openingHoursSpecification: weeklyHours,
  specialOpeningHoursSpecification: specialHours = [],
} = JSON.parse(byId('business').textContent);
const newYorkTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function isOpen(date) {
  const parts = newYorkTime.formatToParts(date).map(({ type, value }) => [type, value]);
  const { year, month, day, weekday, hour, minute } = Object.fromEntries(parts);
  const today = `${year}-${month}-${day}`;
  const time = `${hour}:${minute}`;
  const specialToday = specialHours.filter(({ validFrom, validThrough }) => today >= validFrom && today <= validThrough);
  const weeklyToday = weeklyHours.filter(({ dayOfWeek }) => [dayOfWeek].flat().includes(weekday));
  const hoursToday = specialToday.length ? specialToday : weeklyToday;
  return hoursToday.some(({ opens, closes }) => time >= opens && time < closes);
}

function updateOpenSign() {
  const open = isOpen(new Date());
  const sign = byId('open-sign');
  sign.textContent = open ? 'open' : 'closed';
  sign.className = `open-sign ${open ? 'is-open' : 'is-closed'}`;
}

const WEATHER_API = 'https://api.open-meteo.com/v1/forecast?latitude=40.685&longitude=-73.9138&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FNew_York';
const WIND_ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const CONDITIONS = [
  { upTo: 0, icon: '◌', label: 'clear' },
  { upTo: 1, icon: '◑', label: 'mainly clear' },
  { upTo: 2, icon: '◑', label: 'partly cloudy' },
  { upTo: 3, icon: '●', label: 'overcast' },
  { upTo: 48, icon: '≋', label: 'fog' },
  { upTo: 55, icon: '·', label: 'drizzle' },
  { upTo: 57, icon: '·', label: 'freezing drizzle' },
  { upTo: 65, icon: '░', label: 'rain' },
  { upTo: 67, icon: '░', label: 'freezing rain' },
  { upTo: 77, icon: '*', label: 'snow' },
  { upTo: 82, icon: '░', label: 'showers' },
  { upTo: 86, icon: '*', label: 'snow showers' },
  { upTo: 99, icon: '↯', label: 'thunderstorm' },
];

const WEATHER_REFRESH_MS = 600_000;
let weatherCheckedAt = 0;

async function updateWeather() {
  const bar = byId('weather');
  weatherCheckedAt = Date.now();
  try {
    const { current } = await getJSON(WEATHER_API, { cache: 'no-store' });
    const { icon, label } = CONDITIONS.find(({ upTo }) => current.weather_code <= upTo);
    const arrow = WIND_ARROWS[Math.round(current.wind_direction_10m / 45) % 8];
    bar.replaceChildren(
      el('span', {}, `${Math.round(current.temperature_2m)}°f`),
      el('span', {}, `${icon} ${label}`),
      el('span', {}, `${arrow} ${Math.round(current.wind_speed_10m)} mph`),
    );
    bar.hidden = false;
  } catch (error) {
    console.warn('Weather unavailable:', error);
    bar.hidden = true;
  }
}

const SHOT_FIELDS = [
  ['dose', '⊙', 'Dose'],
  ['yield', '⊕', 'Yield'],
  ['time', '◷', 'Time'],
  ['grind', '⌀', 'Grind'],
  ['temp', '△', 'Brew temp'],
  ['pressure', '⬡', 'Pressure'],
  ['preinfusion', '≈', 'Pre-infusion'],
  ['ratio', '÷', 'Ratio'],
];

async function showBar() {
  const { bean, roaster, roast, notes, shot = {} } = await getJSON('/bar-today.json', { cache: 'no-store' });
  byId('bar-bean').textContent = bean;
  byId('bar-roaster').textContent = roaster ? `roasted by ${roaster}` : '';
  byId('bar-roast').textContent = roast ? `${roast} roast` : '';
  byId('bar-notes').textContent = notes ?? '';
  byId('bar-shot').replaceChildren(...SHOT_FIELDS.filter(([key]) => shot[key]).map(([key, glyph, label]) =>
    el('div', {},
      el('dt', {}, el('span', { ariaHidden: 'true' }, glyph), label),
      el('dd', {}, shot[key]),
    ),
  ));
}

const transitDialog = byId('transit-dialog');
let transitBoard;

async function openTransit() {
  transitDialog.showModal();
  try {
    if (!transitBoard) {
      const { createTransitBoard } = await import('./transit.js');
      transitBoard ??= createTransitBoard(byId('transit-board'));
    }
    if (transitDialog.open) transitBoard.start();
  } catch (error) {
    console.warn('Transit board unavailable:', error);
    byId('transit-board').textContent = 'unavailable';
  }
}

byId('transit-toggle').addEventListener('dblclick', openTransit);
byId('transit-toggle').addEventListener('click', event => {
  const fromKeyboard = event.detail === 0;
  if (fromKeyboard) openTransit();
});
transitDialog.addEventListener('close', () => transitBoard?.stop());

updateOpenSign();
updateWeather();
setInterval(updateOpenSign, 30_000);
setInterval(() => document.hidden || updateWeather(), WEATHER_REFRESH_MS);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  updateOpenSign();
  if (Date.now() - weatherCheckedAt >= WEATHER_REFRESH_MS) updateWeather();
});

loadMenu()
  .then(sections => byId('menu').replaceChildren(...renderMenu(sections)))
  .catch(error => console.warn('Menu unavailable:', error));
showBar().catch(error => console.warn('Bar details unavailable:', error));

const SCROLL_SETTLED_MS = 150;
const gallery = document.querySelector('.gallery-scroll');
let currentPhoto = 0;
let settleTimer;

gallery.addEventListener('scroll', () => {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    currentPhoto = Math.round(gallery.scrollLeft / gallery.clientWidth);
  }, SCROLL_SETTLED_MS);
}, { passive: true });

gallery.addEventListener('click', () => {
  currentPhoto = (currentPhoto + 1) % gallery.children.length;
  gallery.scrollTo({ left: currentPhoto * gallery.clientWidth });
});
