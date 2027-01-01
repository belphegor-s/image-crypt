// Runs before the first paint so a saved theme never flashes.
try {
  const saved = localStorage.getItem('theme');
  if (saved) document.documentElement.dataset.theme = saved;
} catch {
  // Storage can be blocked. The system theme applies.
}
