import { el } from './dom.js';
import { loadMenu, renderMenu } from './menu.js';

const container = document.getElementById('menu');

function menuSchema(sections) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Menu',
    name: 'Covert Coffee Menu',
    url: 'https://www.covert.nyc/menu.html',
    hasMenuSection: sections.map(({ category, items }) => ({
      '@type': 'MenuSection',
      name: category,
      hasMenuItem: items.map(({ name, price, desc }) => ({
        '@type': 'MenuItem',
        name,
        description: desc,
        offers: { '@type': 'Offer', price, priceCurrency: 'USD' },
      })),
    })),
  };
}

try {
  const sections = await loadMenu();
  container.replaceChildren(...renderMenu(sections));
  document.head.append(el('script', { type: 'application/ld+json', textContent: JSON.stringify(menuSchema(sections)) }));
} catch (error) {
  console.warn('Menu unavailable:', error);
  container.replaceChildren(el('p', { className: 'lede' }, 'The menu could not be loaded. Call us at (718) 484-1555.'));
}
