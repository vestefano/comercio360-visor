// Light, dark or whatever the system uses. The choice is the only thing the viewer remembers.

const STORAGE_KEY = 'theme';

/** Colours of the map. streets: main, medium, minor, coast. */
export const LIGHT = {
  streets: ['#e9b872', '#d9cfae', '#d3d1c9', '#5b93b8'],
  halo: '#ffffffd9',
  streetName: '#4c4a43',
  track: '#e8710a',
  plan: '#1565c0',
  border: '#fff',
  pending: '#5b6b7c',
  pendingFill: '#ffffffcc',
  warehouse: '#1b1f1d',
};
const DARK = {
  streets: ['#8f6c35', '#6b6040', '#3d4442', '#2f5f7d'],
  halo: '#1a1e1dd9',
  streetName: '#c4c8bf',
  track: '#ff8c33',
  plan: '#6cabf5',
  border: '#101413',
  pending: '#9aa8a2',
  pendingFill: '#1a1e1dcc',
  warehouse: '#e6ebe8',
};

/** Shades of the balls: highlight, body, shadow and number. */
export const BALLS = {
  green: ['#a5e8b6', '#2f9e4c', '#135c27', '#fff'],
  yellow: ['#fff3b8', '#f0b400', '#a87400', '#2b2000'],
  red: ['#ffb9b0', '#d8352b', '#7f120c', '#fff'],
};

/** Keeps the page in the chosen theme and hands its palette to `onChange`, now and on every change. */
export function setUpTheme(select, onChange) {
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const dark = select.value === 'dark' || (select.value === 'system' && systemDark.matches);
    document.documentElement.classList.toggle('dark', dark);
    onChange(dark ? DARK : LIGHT);
  };
  select.value = readChoice() ?? 'system';
  if (!select.value) select.value = 'system';
  select.addEventListener('change', () => {
    saveChoice(select.value);
    apply();
  });
  systemDark.addEventListener('change', apply);
  apply();
}

// storage can be blocked by the browser; the viewer works the same without it
function readChoice() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveChoice(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // not remembered
  }
}
