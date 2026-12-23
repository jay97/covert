import { el, getJSON } from './dom.js';

const hasCommands = 'commandForElement' in HTMLButtonElement.prototype;
const hasLightDismiss = 'closedBy' in HTMLDialogElement.prototype;

function runCommand(button) {
  const dialog = document.getElementById(button.getAttribute('commandfor'));
  if (button.getAttribute('command') === 'close') dialog.close();
  else dialog.showModal();
}

function isOutside(dialog, { clientX, clientY }) {
  const { left, right, top, bottom } = dialog.getBoundingClientRect();
  return clientX < left || clientX > right || clientY < top || clientY > bottom;
}

document.addEventListener('click', event => {
  const { target } = event;
  const button = target.closest('button[commandfor]');
  if (button && !hasCommands) runCommand(button);
  if (!hasLightDismiss && target.matches('dialog[closedby="any"]') && isOutside(target, event)) target.close();
});

const holidayBanner = document.getElementById('holiday-banner');

function updateHolidayBanner() {
  holidayBanner.hidden = Date.now() >= Date.parse(holidayBanner.dataset.ends);
}

if (holidayBanner) {
  updateHolidayBanner();
  setInterval(updateHolidayBanner, 30_000);
  document.addEventListener('visibilitychange', updateHolidayBanner);
}

function pageName(url) {
  const { origin, pathname } = new URL(url, location.href);
  return origin + pathname.replace(/(index)?(\.html)?$/, '');
}

function navItem({ label, href, note, phone }) {
  if (note) {
    return el('li', {},
      el('details', {},
        el('summary', {}, label),
        el('p', {}, el('em', {}, note)),
        phone && el('p', {}, el('a', { className: 'text-link', href: `tel:+1${phone.replace(/\D/g, '')}` }, phone)),
      ),
    );
  }

  const link = el('a', { href }, label);
  if (pageName(href) === pageName(location.href)) {
    link.setAttribute('aria-current', 'page');
    link.addEventListener('click', event => {
      event.preventDefault();
      document.getElementById('nav-drawer').close();
    });
  }
  return el('li', {}, link);
}

getJSON('/nav.json')
  .then(items => document.getElementById('nav-links').replaceChildren(...items.map(navItem)))
  .catch(error => console.warn('Navigation unavailable:', error));
