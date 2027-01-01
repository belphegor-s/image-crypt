import { drawSample } from './sample.js';
import { calm, Stage } from './stage.js';
import { HEADER_SIZE, isLocked, lock, makePassword, unlock } from './vault.js';

const MAX_SIZE = 200 * 1024 * 1024;
const MIN_PASSWORD = 8;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EYE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/><path class="slash" d="M4 3.5 20 20.5"/></svg>';

const $ = (selector, root = document) => root.querySelector(selector);
const root = document.documentElement;
const canvas = $('#stage');
const picker = $('#file');
const problem = $('#problem');
const stage = new Stage(canvas);
const sample = drawSample();
const view = (name) => $(`[data-view="${name}"]`);
const lockInput = $('#new-password');
const unlockInput = $('#password');

let picture = null; // { name, type, bytes }, the file as chosen or unlocked
let locked = null; // the bytes of the .crypt file
let lockedName = '';
let password = '';
let current = 'start';
let busy = false;
let turn = 0; // goes up whenever a newer file or a reset replaces what is on show

// Looks

const tintPage = (color) => (color ? root.style.setProperty('--tint', color) : root.style.removeProperty('--tint'));

function animate(element, frames, options) {
  return calm.matches ? null : element.animate(frames, { easing: EASE, ...options });
}

function swapLabel(button, text) {
  const label = $('.label', button);
  if (label.textContent === text) return;
  label.textContent = text;
  animate(label, [{ opacity: 0, transform: 'translateY(0.4em)' }, {}], { duration: 350 });
}

function flash(button, text) {
  button.dataset.text ??= button.textContent;
  clearTimeout(button.timer);
  swapLabel(button, text);
  button.timer = setTimeout(() => swapLabel(button, button.dataset.text), 1800);
}

function describe(name) {
  const line = $('.file', view(name));
  const [label, size] = name === 'unlock' ? [lockedName, locked.length] : [picture.name, picture.bytes.length];
  line.replaceChildren(...[label, formatSize(size)].map((text) => Object.assign(document.createElement('span'), { textContent: text })));
  line.firstChild.title = label;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} bytes`;
  const inKb = bytes / 1024;
  return inKb < 1000 ? `${Math.round(inKb)} KB` : `${(inKb / 1024).toFixed(1)} MB`;
}

function go(name, { focus } = {}) {
  current = name;
  problem.textContent = '';
  for (const section of document.querySelectorAll('[data-view]')) section.hidden = section.dataset.view !== name;
  const section = view(name);
  if ($('.file', section)) describe(name);
  [...section.children].forEach((child, i) =>
    animate(child, [{ opacity: 0, transform: 'translateY(10px)' }, {}], { duration: 600, delay: i * 45, fill: 'backwards' }),
  );
  (focus ?? $('h1', section)).focus({ preventScroll: true });
}

function setInput(input, value = '', visible = false) {
  input.value = value;
  const eye = input.nextElementSibling;
  input.type = visible ? 'text' : 'password';
  eye.setAttribute('aria-pressed', visible);
  eye.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
}

function say(input, text, bad = false) {
  const hint = document.getElementById(input.getAttribute('aria-describedby'));
  hint.textContent = text;
  hint.classList.toggle('bad', bad);
  input.toggleAttribute('aria-invalid', bad);
}

const centre = (element) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
};

// Files

async function decode(bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

// An SVG without a size reports zero, so it is shown square.
const aspectOf = (image) => image && (image.naturalWidth ?? image.width) / (image.naturalHeight ?? image.height) || 1;

function hang(image, name) {
  stage.setPicture(image, image ? aspectOf(image) : undefined);
  canvas.setAttribute('aria-label', image ? name : `${name}, which your browser can’t preview`);
}

async function open(file) {
  if (!file || busy) return;
  const mine = ++turn;
  if (file.size > MAX_SIZE) return complain('That file is over 200 MB. Choose a smaller one.');
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return complain('That file couldn’t be read. Choose it again.');
  }
  if (mine !== turn) return;

  if (isLocked(bytes)) {
    picture = null;
    locked = bytes;
    lockedName = file.name;
    askToUnlock();
    return;
  }

  const image = await decode(bytes, file.type);
  if (mine !== turn) return;
  // Some browsers can't show formats such as HEIC, but any picture can be locked.
  if (!image && !file.type.startsWith('image/') && !/\.(heic|heif|avif|jxl|tiff?|dng|raw)$/i.test(file.name)) {
    return complain('That isn’t a picture or a .crypt file.');
  }
  picture = { name: file.name || 'picture', type: file.type, bytes };
  locked = null;
  askToLock(image);
}

function complain(text) {
  problem.textContent = text;
  animate(problem, [{ opacity: 0, transform: 'translateY(-4px)' }, {}], { duration: 400 });
}

function download(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// The name and type come out of the file, so they aren't trusted as they are.
const safeName = (name) => String(name).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\:*?"<>|]/g, '_').slice(-120) || 'picture';
const safeType = (type) => (/^image\/[\w.+-]+$/.test(type) ? type : 'application/octet-stream');

// Steps

function askToLock(image) {
  setInput(lockInput);
  say(lockInput, 'Use at least 8 characters. Longer is stronger.');
  hang(image, picture.name);
  stage.show(image ? 'picture' : 'bytes');
  animate(canvas, [{ opacity: 0, transform: 'scale(0.97)' }, {}], { duration: 800 });
  tintPage(stage.tint);
  go('lock', { focus: lockInput });
}

function askToUnlock() {
  setInput(unlockInput);
  say(unlockInput, '');
  stage.setPicture(null);
  stage.setBytes(locked.subarray(HEADER_SIZE));
  stage.show('bytes');
  canvas.setAttribute('aria-label', 'A locked picture, shown as grey squares');
  tintPage(null);
  go('unlock', { focus: unlockInput });
}

// Runs one slow job at a time with the button showing its progress.
async function work(button, label, job) {
  if (busy) return;
  busy = true;
  const resting = button.textContent;
  button.setAttribute('aria-disabled', 'true');
  swapLabel(button, label);
  try {
    await job();
  } finally {
    busy = false;
    button.removeAttribute('aria-disabled');
    swapLabel(button, resting);
  }
}

function submitLock(event) {
  event.preventDefault();
  const button = event.submitter ?? $('.primary', event.target);
  if (lockInput.value.length < MIN_PASSWORD) {
    say(lockInput, `Use at least ${MIN_PASSWORD} characters.`, true);
    lockInput.focus();
    return;
  }
  const from = centre(button);
  work(button, 'Locking', async () => {
    try {
      password = lockInput.value;
      locked = await lock(picture, password);
    } catch {
      return complain('This picture is too big for your browser to lock. Try a smaller one.');
    }
    lockedName = `locked-${[...locked.subarray(HEADER_SIZE, HEADER_SIZE + 3)].map((n) => n.toString(16).padStart(2, '0')).join('')}.crypt`;
    setInput(lockInput);
    stage.setBytes(locked.subarray(HEADER_SIZE));
    tintPage(null);
    const swept = stage.sweep('bytes', from);
    canvas.setAttribute('aria-label', 'Your locked picture, shown as grey squares');
    setTimeout(() => go('locked'), calm.matches ? 0 : 500);
    await swept;
  });
}

function submitUnlock(event) {
  event.preventDefault();
  const button = event.submitter ?? $('.primary', event.target);
  const from = centre(button);
  work(button, 'Unlocking', async () => {
    let opened;
    try {
      opened = await unlock(locked, unlockInput.value);
    } catch ({ code }) {
      const reasons = {
        damaged: 'This file is damaged. Try another copy of it.',
        unsupported: 'This file was made by a newer version. Reload the page and try again.',
      };
      say(unlockInput, reasons[code] ?? 'That password doesn’t open this file. Check it and try again.', true);
      animate(canvas, { transform: [0, -9, 8, -5, 3, 0].map((x) => `translateX(${x}px)`) }, { duration: 450, easing: 'ease-out' });
      unlockInput.focus();
      unlockInput.select();
      return;
    }
    picture = { name: safeName(opened.name), type: safeType(opened.type), bytes: opened.bytes };
    const image = await decode(picture.bytes, picture.type);
    setInput(unlockInput);
    hang(image, picture.name);
    tintPage(stage.tint);
    const swept = image ? stage.sweep('picture', from) : null;
    setTimeout(() => go('unlocked'), calm.matches ? 0 : 500);
    await swept;
  });
}

function reset() {
  turn++;
  picture = locked = null;
  password = '';
  setInput(lockInput);
  setInput(unlockInput);
  hang(sample, 'Dusk over hills');
  stage.show('picture');
  animate(canvas, [{ opacity: 0, transform: 'scale(0.97)' }, {}], { duration: 800 });
  tintPage(stage.tint);
  go('start');
}

const actions = {
  choose: () => picker.click(),
  sample: () => sample.toBlob((blob) => open(new File([blob], 'dusk.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.92),
  make() {
    setInput(lockInput, makePassword(), true);
    say(lockInput, 'Save this password somewhere safe before you lock.');
    lockInput.focus();
  },
  save(button) {
    if (current === 'locked') download(locked, lockedName, 'application/octet-stream');
    else download(picture.bytes, picture.name, picture.type);
    flash(button, 'Downloaded');
  },
  async copy(button) {
    try {
      await navigator.clipboard.writeText(password);
      flash(button, 'Copied');
    } catch {
      flash(button, 'Copying is blocked');
    }
  },
  reopen: askToUnlock,
  reset,
};

// Wiring

for (const button of document.querySelectorAll('.primary, .plain')) {
  const label = Object.assign(document.createElement('span'), { className: 'label', textContent: button.textContent });
  button.replaceChildren(label);
}
for (const eye of document.querySelectorAll('.eye')) {
  eye.innerHTML = EYE;
  eye.addEventListener('click', () => {
    const input = eye.previousElementSibling;
    setInput(input, input.value, input.type === 'password');
  });
}
document.addEventListener('click', ({ target }) => {
  const button = target.closest('[data-do]');
  if (button && !busy) actions[button.dataset.do](button);
});
$('form', view('lock')).noValidate = true;
$('form', view('lock')).addEventListener('submit', submitLock);
$('form', view('unlock')).addEventListener('submit', submitUnlock);
lockInput.addEventListener('input', () => {
  const { length } = lockInput.value;
  say(lockInput, length >= 14 ? 'Good length.' : 'Use at least 8 characters. Longer is stronger.');
});
unlockInput.addEventListener('input', () => say(unlockInput, ''));
picker.addEventListener('change', () => {
  open(picker.files[0]);
  picker.value = '';
});

const carriesFile = (event) => event.dataTransfer?.types.includes('Files');
addEventListener('dragover', (event) => {
  if (!carriesFile(event)) return;
  event.preventDefault();
  root.classList.add('dropping');
});
addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) root.classList.remove('dropping');
});
addEventListener('drop', (event) => {
  root.classList.remove('dropping');
  if (!carriesFile(event)) return;
  event.preventDefault();
  open(event.dataTransfer.files[0]);
});
addEventListener('paste', (event) => {
  const file = event.clipboardData?.files[0];
  if (!file) return;
  event.preventDefault();
  open(file);
});

// Theme

const darkSystem = matchMedia('(prefers-color-scheme: dark)');
const themeButton = $('#theme');
const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : darkSystem.matches);
const showTheme = () => {
  root.classList.toggle('dark', isDark());
  themeButton.setAttribute('aria-label', isDark() ? 'Switch to light theme' : 'Switch to dark theme');
};
themeButton.addEventListener('click', () => {
  root.dataset.theme = isDark() ? 'light' : 'dark';
  try {
    localStorage.setItem('theme', root.dataset.theme);
  } catch {
    // The choice lasts until the page closes.
  }
  showTheme();
});
darkSystem.addEventListener('change', showTheme);
showTheme();

// The page opens on a locked picture, then unlocks it.
hang(sample, 'Dusk over hills');
if (calm.matches) stage.show('picture');
else {
  stage.show('bytes');
  setTimeout(() => current === 'start' && !busy && stage.sweep('picture', undefined, 2000), 350);
}
setTimeout(() => current === 'start' && tintPage(stage.tint), calm.matches ? 0 : 700);
