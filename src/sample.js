// The picture on the page before you pick one: dusk over hills, drawn in code.

const SKY = [
  [0, '#27365f'],
  [0.3, '#6f5f93'],
  [0.5, '#c98299'],
  [0.64, '#f3aa86'],
  [0.76, '#ffd7a1'],
];
const RIDGES = [
  { y: 0.66, height: 0.05, waves: 2.1, color: '#c58a94' },
  { y: 0.71, height: 0.06, waves: 2.9, color: '#96708d' },
  { y: 0.78, height: 0.055, waves: 2.3, color: '#67557d' },
  { y: 0.85, height: 0.06, waves: 3.4, color: '#413d66' },
  { y: 0.93, height: 0.05, waves: 2.6, color: '#232747' },
];

export function drawSample(width = 1500, height = 1200) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const sky = ctx.createLinearGradient(0, 0, 0, height);
  for (const [stop, color] of SKY) sky.addColorStop(stop, color);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const sun = { x: width * 0.64, y: height * 0.55, r: height * 0.075 };
  const glow = ctx.createRadialGradient(sun.x, sun.y, sun.r * 0.8, sun.x, sun.y, sun.r * 7);
  glow.addColorStop(0, 'rgb(255 236 196 / 0.75)');
  glow.addColorStop(0.3, 'rgb(255 205 160 / 0.28)');
  glow.addColorStop(1, 'rgb(255 190 150 / 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.arc(sun.x, sun.y, sun.r, 0, Math.PI * 2);
  ctx.fill();

  RIDGES.forEach(({ y, height: rise, waves, color }, i) => {
    const edge = (x) => {
      const t = (x / width) * Math.PI * waves + i * 1.9;
      const shape = Math.sin(t) * 0.6 + Math.sin(t * 2.3 + i) * 0.28 + Math.sin(t * 5.9 + i * 3) * 0.07;
      return height * (y - rise * shape);
    };
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 3) ctx.lineTo(x, edge(x));
    ctx.lineTo(width, height);
    ctx.closePath();
    // Mist gathers at the foot of each ridge.
    const fill = ctx.createLinearGradient(0, height * (y - rise), 0, height * (y + 0.16));
    fill.addColorStop(0, color);
    fill.addColorStop(1, `color-mix(in oklab, ${color}, #f0b7a0 ${24 - i * 5}%)`);
    ctx.fillStyle = fill;
    ctx.fill();
  });
  return canvas;
}
