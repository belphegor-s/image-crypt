// Shows a picture, a locked file, or anything between the two. A locked file is
// drawn as grey squares, one per byte. Changing state sweeps out from a point:
// each square first turns into the picture's average colour there, then its byte.

const CELLS = 3400;
const SPREAD = 0.34;
const clamp = (n) => Math.min(1, Math.max(0, n));
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Stage {
  #canvas;
  #box;
  #ctx;
  #cells = document.createElement('canvas');
  #cellCtx = this.#cells.getContext('2d', { willReadFrequently: true });
  #picture = null;
  #aspect = 1.25;
  #bytes = crypto.getRandomValues(new Uint8Array(CELLS * 2));
  #average = null;
  #order = null;
  #progress = 1;
  #frame = 0;
  #settle = null;

  constructor(canvas) {
    this.#canvas = canvas;
    this.#box = canvas.parentElement;
    this.#ctx = canvas.getContext('2d');
    new ResizeObserver(() => this.#fit()).observe(this.#box);
    this.#measure();
  }

  // The source is anything drawImage takes. Null means there is no preview.
  setPicture(source, aspect = 1.25) {
    this.#picture = source;
    this.#aspect = Math.min(3, Math.max(1 / 3, aspect));
    this.#measure();
  }

  setBytes(bytes) {
    this.#bytes = bytes;
  }

  // The picture's leading colour, for tinting the page. Each square votes for its
  // hue by how vivid it is, and the winning slice of the wheel is averaged.
  get tint() {
    if (!this.#picture) return null;
    const slices = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
    for (let i = 0; i < this.#average.length; i += 4) {
      const [r, g, b, a] = this.#average.subarray(i, i + 4);
      const top = Math.max(r, g, b);
      const range = top - Math.min(r, g, b);
      if (range < 12 || a < 128) continue;
      const hue = top === r ? ((g - b) / range + 6) % 6 : top === g ? (b - r) / range + 2 : (r - g) / range + 4;
      const weight = (range / 255) ** 2;
      const slice = slices[Math.floor(hue * 2) % 12];
      [r, g, b, 1].forEach((n, c) => (slice[c] += n * weight));
    }
    const [r, g, b, total] = slices.reduce((best, slice) => (slice[3] > best[3] ? slice : best));
    return total ? `rgb(${[r, g, b].map((n) => Math.round(n / total)).join(' ')})` : null;
  }

  show(state) {
    this.#stop();
    this.#progress = state === 'bytes' ? 1 : 0;
    this.#draw();
  }

  // Resolves when the sweep ends or something else takes over.
  sweep(state, from, duration = 1500) {
    const end = state === 'bytes' ? 1 : 0;
    if (calm.matches) {
      this.show(state);
      return Promise.resolve();
    }
    this.#stop();
    this.#aim(from);
    const start = this.#progress;
    const began = performance.now();
    return new Promise((resolve) => {
      this.#settle = resolve;
      const tick = (now) => {
        const t = clamp((now - began) / duration);
        this.#progress = start + (end - start) * ease(t);
        this.#draw();
        if (t < 1) this.#frame = requestAnimationFrame(tick);
        else this.#stop();
      };
      this.#frame = requestAnimationFrame(tick);
    });
  }

  #stop() {
    cancelAnimationFrame(this.#frame);
    this.#settle?.();
    this.#settle = null;
  }

  #measure() {
    const cols = Math.round(Math.sqrt(CELLS * this.#aspect));
    const rows = Math.round(CELLS / cols);
    this.#cells.width = cols;
    this.#cells.height = rows;
    this.#cellCtx.imageSmoothingQuality = 'high';
    if (this.#picture) this.#cellCtx.drawImage(this.#picture, 0, 0, cols, rows);
    this.#average = this.#cellCtx.getImageData(0, 0, cols, rows).data;
    this.#aim();
    this.#fit();
  }

  #aim(from) {
    const { width: cols, height: rows } = this.#cells;
    const rect = this.#canvas.getBoundingClientRect();
    const x = from && rect.width ? ((from.x - rect.left) / rect.width) * cols : 0;
    const y = from && rect.height ? ((from.y - rect.top) / rect.height) * rows : rows;
    const gaps = Float32Array.from({ length: cols * rows }, (_, i) => Math.hypot((i % cols) - x, Math.floor(i / cols) - y));
    let near = Infinity;
    let far = 0;
    for (const gap of gaps) {
      near = Math.min(near, gap);
      far = Math.max(far, gap);
    }
    this.#order = gaps.map((gap) => ((gap - near) / (far - near)) * 0.8 + Math.random() * 0.2);
  }

  #fit() {
    const { clientWidth, clientHeight } = this.#box;
    if (!clientWidth) return;
    const width = Math.round(Math.min(clientWidth, clientHeight * this.#aspect));
    const height = Math.round(width / this.#aspect);
    this.#canvas.style.width = `${width}px`;
    this.#canvas.style.height = `${height}px`;
    const density = Math.min(devicePixelRatio || 1, 2);
    this.#canvas.width = width * density;
    this.#canvas.height = height * density;
    this.#draw();
  }

  #draw() {
    const ctx = this.#ctx;
    const { width, height } = this.#canvas;
    ctx.clearRect(0, 0, width, height);
    if (this.#picture && this.#progress < 1) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.#picture, 0, 0, width, height);
    }
    if (this.#progress === 0) return;

    const { width: cols, height: rows } = this.#cells;
    const image = this.#cellCtx.createImageData(cols, rows);
    const reach = this.#progress * (1 + SPREAD);
    for (let i = 0; i < cols * rows; i++) {
      const local = clamp((reach - this.#order[i]) / SPREAD);
      if (!local) continue;
      const at = i * 4;
      const turn = clamp((local - 0.35) / 0.65);
      const grey = 30 + (this.#bytes[i % this.#bytes.length] / 255) * 205;
      for (let c = 0; c < 3; c++) image.data[at + c] = this.#average[at + c] * (1 - turn) + grey * turn;
      image.data[at + 3] = 255 * Math.max(turn, clamp(local / 0.35) * (this.#average[at + 3] / 255));
    }
    this.#cellCtx.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.#cells, 0, 0, width, height);
  }
}
