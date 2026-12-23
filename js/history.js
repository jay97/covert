const lightbox = document.getElementById('lightbox');
const image = lightbox.querySelector('img');
const caption = lightbox.querySelector('figcaption');

let photos = [];
let current = 0;

function show(index) {
  current = (index + photos.length) % photos.length;
  const link = photos[current];
  const thumbnail = link.querySelector('img');
  image.src = link.href;
  image.alt = thumbnail.alt;
  caption.textContent = link.querySelector('figcaption')?.textContent ?? thumbnail.alt;
}

document.querySelectorAll('.photo-grid').forEach(grid => {
  grid.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    photos = [...grid.querySelectorAll('a')];
    show(photos.indexOf(link));
    lightbox.showModal();
  });
});

lightbox.addEventListener('click', event => {
  const step = event.target.closest('[data-step]')?.dataset.step;
  if (step) show(current + Number(step));
  else if (event.target !== image && event.target !== caption) lightbox.close();
});

lightbox.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft') show(current - 1);
  if (event.key === 'ArrowRight') show(current + 1);
});

lightbox.addEventListener('close', () => image.removeAttribute('src'));

const compare = document.getElementById('compare');
const slider = compare.querySelector('input');

function setPosition(percent) {
  const position = Math.min(slider.max, Math.max(slider.min, percent));
  slider.value = position;
  compare.style.setProperty('--position', `${position}%`);
}

function followPointer({ clientX }) {
  const { left, width } = compare.getBoundingClientRect();
  setPosition(((clientX - left) / width) * 100);
}

compare.addEventListener('pointerdown', event => {
  compare.setPointerCapture(event.pointerId);
  followPointer(event);
});
compare.addEventListener('pointermove', event => {
  if (compare.hasPointerCapture(event.pointerId)) followPointer(event);
});
slider.addEventListener('input', () => setPosition(slider.value));
