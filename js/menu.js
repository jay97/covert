import { el, getJSON } from './dom.js';

export const loadMenu = () => getJSON('/menu.json');

function menuItem({ name, price, desc }) {
  return el('li', { className: 'menu-item' },
    el('h3', {}, el('span', {}, name), el('span', { className: 'menu-price' }, price)),
    desc && el('p', {}, desc),
  );
}

function menuOptions(types = [], seasonal = []) {
  if (!types.length && !seasonal.length) return null;
  return el('ul', { className: 'chips' },
    types.map(type => el('li', { className: 'menu-option' }, type)),
    seasonal.map(type => el('li', { className: 'menu-option is-seasonal' }, `${type} · seasonal`)),
  );
}

export function renderMenu(sections) {
  return sections.map(({ category, types, seasonal, items }) =>
    el('section', { className: 'menu-section' },
      el('h2', {}, category),
      menuOptions(types, seasonal),
      el('ul', {}, items.map(menuItem)),
    ),
  );
}
