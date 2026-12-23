import { el, getJSON } from './dom.js';
import { parseArrivals } from './gtfs.js';

const REFRESH_MS = 45_000;
const BIKE_TIMEOUT_MS = 30_000;
const ARRIVALS_SHOWN = 3;

const SUBWAY_FEED = 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-jz';
const BUS_API = 'https://bustime.mta.info/api/siri/stop-monitoring.json';
const BUS_KEY = '53062abc-6f6a-47a7-a95a-56dfe9e1d0ab';
const BIKE_STATUS = 'https://gbfs.citibikenyc.com/gbfs/en/station_status.json';

const STATIONS = [
  { name: 'Halsey St', walk: '~4 min walk', routes: ['J'], stop: 'J29' },
  { name: 'Chauncey St', walk: '~7 min walk', routes: ['J', 'Z'], stop: 'J28' },
];

const BUSES = [
  { line: 'B20', stops: { ridgewood: '301980', 'spring creek': '302018' } },
  { line: 'Q24', stops: { 'bed-stuy': '302193', jamaica: '302064' } },
  { line: 'B60', stops: { williamsburg: '304978', canarsie: '305057' } },
];

const DOCKS = [
  { id: 'fd081854-3f37-420a-9785-ea63c09c12ad', name: 'Halsey St & Broadway' },
  { id: '7779e057-b33e-46a7-8a1e-8c28bcd9a558', name: 'Thomas S. Boyland St & Macon St' },
];

const row = (label, value) => el('li', {}, el('span', {}, label), value !== undefined && el('b', {}, String(value)));
const message = text => row(text);
const statusDot = () => el('span', { className: 'status' });
const setLive = (dot, live) => dot.classList.toggle('is-live', live);
const nowInSeconds = () => Math.floor(Date.now() / 1000);

function column(title) {
  const list = el('ul', {}, message('loading…'));
  return { list, root: el('div', {}, el('h4', {}, title), list) };
}

const columns = (...items) => el('div', { className: 'transit-columns' }, items.map(({ root }) => root));

function wait(time) {
  const seconds = time - nowInSeconds();
  if (seconds < 25) return 'now';
  if (seconds < 60) return '< 1 min';
  return `${Math.round(seconds / 60)} min`;
}

function showArrivals(list, arrivals, emptyText) {
  const rows = arrivals.slice(0, ARRIVALS_SHOWN).map(({ route, time }) => row(route, wait(time)));
  list.replaceChildren(...(rows.length ? rows : [message(emptyText)]));
}

const upcoming = arrivals => arrivals
  .filter(({ time }) => time > nowInSeconds() - 30)
  .sort((a, b) => a.time - b.time);

function subwayPanels() {
  const stations = STATIONS.map(({ name, walk, routes, stop }) => {
    const dot = statusDot();
    const manhattan = column('→ manhattan');
    const jamaica = column('→ jamaica');
    const root = el('section', { className: 'transit-panel' },
      el('h3', { className: 'transit-heading' },
        routes.map(route => el('span', { className: 'route is-subway' }, route)),
        el('span', {}, el('strong', {}, name), ` · ${walk}`),
        dot,
      ),
      columns(manhattan, jamaica),
    );
    return { root, dot, platforms: [[`${stop}S`, manhattan.list], [`${stop}N`, jamaica.list]] };
  });

  async function refresh() {
    try {
      const response = await fetch(SUBWAY_FEED, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`Subway feed responded with ${response.status}`);
      const arrivals = upcoming(parseArrivals(await response.arrayBuffer()));
      for (const { dot, platforms } of stations) {
        const counts = platforms.map(([stop, list]) => {
          const atPlatform = arrivals.filter(arrival => arrival.stop === stop);
          showArrivals(list, atPlatform, 'no trains');
          return atPlatform.length;
        });
        setLive(dot, counts.some(Boolean));
      }
    } catch (error) {
      console.warn('Subway arrivals unavailable:', error);
      for (const { dot, platforms } of stations) {
        platforms.forEach(([, list]) => list.replaceChildren(message('unavailable')));
        setLive(dot, false);
      }
    }
  }

  return { roots: stations.map(({ root }) => root), refresh };
}

async function busArrivals(line, stop) {
  const query = new URLSearchParams({
    key: BUS_KEY,
    MonitoringRef: stop,
    LineRef: `MTA NYCT_${line}`,
    MaximumStopVisits: ARRIVALS_SHOWN,
  });
  const data = await getJSON(`${BUS_API}?${query}`, { cache: 'no-store' });
  const delivery = data.Siri?.ServiceDelivery?.StopMonitoringDelivery?.[0];
  if (!delivery || delivery.ErrorCondition) throw new Error(`Bus Time error for ${line} at ${stop}`);

  return upcoming((delivery.MonitoredStopVisit ?? []).flatMap(({ MonitoredVehicleJourney: journey }) => {
    const { ExpectedArrivalTime, AimedArrivalTime } = journey.MonitoredCall ?? {};
    const arrival = ExpectedArrivalTime ?? AimedArrivalTime;
    return arrival ? { route: [journey.PublishedLineName].flat()[0], time: Date.parse(arrival) / 1000 } : [];
  }));
}

function busPanels() {
  let hasChosen = false;

  const buses = BUSES.map(({ line, stops }) => {
    const id = `bus-${line.toLowerCase()}`;
    const dot = statusDot();
    const directions = Object.entries(stops).map(([destination, stop]) => ({ stop, ...column(`→ ${destination}`) }));
    const panel = el('section', { className: 'transit-panel', id, hidden: true }, columns(...directions));
    const button = el('button', { type: 'button' }, el('span', { className: 'route' }, line), dot);
    button.setAttribute('aria-controls', id);
    button.setAttribute('aria-expanded', 'false');
    return { line, dot, directions, panel, button };
  });

  const expand = selected => buses.forEach(({ button, panel }) => {
    const open = panel === selected;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  });

  buses.forEach(({ button, panel }) => button.addEventListener('click', () => {
    hasChosen = true;
    expand(panel.hidden ? panel : null);
  }));

  async function refreshBus({ line, dot, directions, panel }) {
    const times = await Promise.all(directions.map(async ({ stop, list }) => {
      try {
        const arrivals = await busArrivals(line, stop);
        showArrivals(list, arrivals, 'no buses');
        return arrivals[0]?.time ?? Infinity;
      } catch (error) {
        console.warn('Bus arrivals unavailable:', error);
        list.replaceChildren(message('unavailable'));
        return Infinity;
      }
    }));
    const soonest = Math.min(...times);
    setLive(dot, soonest < Infinity);
    return { panel, soonest };
  }

  async function refresh() {
    const results = await Promise.all(buses.map(refreshBus));
    if (hasChosen) return;
    const next = results.reduce((best, result) => (result.soonest < best.soonest ? result : best));
    if (next.soonest === Infinity) return;
    hasChosen = true;
    expand(next.panel);
  }

  const tabs = el('div', { className: 'bus-tabs' }, buses.map(({ button }) => button));
  return { roots: [tabs, ...buses.map(({ panel }) => panel)], refresh };
}

function bikePanel() {
  const dot = statusDot();
  const docks = DOCKS.map(({ id, name }) => ({ id, ...column(name) }));

  function dockRows(status) {
    if (!status) return [message('unavailable')];
    if (!status.is_renting) return [message('station closed')];
    const { num_bikes_available: total = 0, num_ebikes_available: electric = 0, num_docks_available: free = 0 } = status;
    const electricRow = row('e-bikes', electric);
    electricRow.firstChild.prepend(el('span', { className: 'ebike', ariaHidden: 'true' }, '⚡'));
    return [electricRow, row('classic', Math.max(0, total - electric)), row('docks free', free)];
  }

  async function refresh() {
    try {
      const { data } = await getJSON(BIKE_STATUS, { cache: 'no-store', signal: AbortSignal.timeout(BIKE_TIMEOUT_MS) });
      const statuses = docks.map(({ id, list }) => {
        const status = data.stations.find(({ station_id: stationId }) => stationId === id);
        list.replaceChildren(...dockRows(status));
        return status;
      });
      setLive(dot, statuses.some(status => status?.is_renting));
    } catch (error) {
      console.warn('Citi Bike unavailable:', error);
      docks.forEach(({ list }) => list.replaceChildren(message('unavailable')));
      setLive(dot, false);
    }
  }

  const root = el('section', { className: 'transit-panel' },
    el('h3', { className: 'transit-heading' }, el('span', { className: 'route is-bike' }, 'Citi Bike'), '2 nearby docks', dot),
    columns(...docks),
  );
  return { roots: [root], refresh };
}

export function createTransitBoard(container) {
  const panels = [subwayPanels(), busPanels(), bikePanel()];
  const updated = el('span', { role: 'status' });
  const refreshButton = el('button', { type: 'button', className: 'text-link' }, '↺ refresh');
  let timer;
  let active = false;
  let refreshing = false;

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    clearTimeout(timer);
    updated.textContent = 'updating…';
    await Promise.all(panels.map(panel => panel.refresh()));
    updated.textContent = `updated ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`;
    refreshing = false;
    schedule();
  }

  function schedule() {
    clearTimeout(timer);
    if (active) timer = setTimeout(() => (document.hidden ? schedule() : refresh()), REFRESH_MS);
  }

  refreshButton.addEventListener('click', refresh);
  document.addEventListener('visibilitychange', () => {
    if (active && !document.hidden) refresh();
  });
  container.replaceChildren(
    ...panels.flatMap(({ roots }) => roots),
    el('div', { className: 'transit-bar' }, updated, refreshButton),
  );

  return {
    start() {
      active = true;
      refresh();
    },
    stop() {
      active = false;
      clearTimeout(timer);
    },
  };
}
