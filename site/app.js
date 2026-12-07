const screens = [...document.querySelectorAll('.screen')];
const navItems = [...document.querySelectorAll('.nav-item')];
const root = document.documentElement;
const themeButton = document.querySelector('#theme-toggle');

function showScreen(id) {
  screens.forEach((screen) => {
    const active = screen.id === id;
    screen.hidden = !active;
    screen.classList.toggle('active', active);
  });
  navItems.forEach((item) => {
    const active = item.dataset.screen === id;
    item.classList.toggle('selected', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

navItems.forEach((item) => item.addEventListener('click', () => showScreen(item.dataset.screen)));
document.querySelector('.brand').addEventListener('click', (event) => {
  event.preventDefault();
  showScreen('home-screen');
});

themeButton.addEventListener('click', () => {
  root.classList.toggle('dark');
  const dark = root.classList.contains('dark');
  themeButton.setAttribute('aria-label', dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro');
  try { localStorage.setItem('nutra-theme', dark ? 'dark' : 'light'); } catch {}
});

try {
  if (localStorage.getItem('nutra-theme') === 'dark') root.classList.add('dark');
} catch {}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}