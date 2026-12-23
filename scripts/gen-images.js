// Generates icon.svg files and the PNG images (via headless Chrome).
// Usage: node scripts/gen-images.js
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Robot in side view, line art on a 100x100 grid
function robot(stroke, width = 5) {
  return `<g fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">
    <path d="M37 30 V25 Q37 17 45 17 H55 Q63 17 63 25 V30"/>
    <path d="M17 63 V51 Q17 30 40 30 H60 Q83 30 83 51 V63"/>
    <path d="M30 49 q5 -5 10 0 t10 0 t10 0 t10 0"/>
    <rect x="11" y="63" width="78" height="20" rx="10"/>
    <circle cx="21" cy="73" r="2.6"/><circle cx="79" cy="73" r="2.6"/>
    <path d="M34 73 H66"/>
  </g>`;
}
const bubbles = (fill) => `<g fill="none" stroke="${fill}" stroke-width="2.6"><circle cx="87" cy="21" r="3.6"/><circle cx="94" cy="10" r="2.2"/></g>`;

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${robot('#000')}${bubbles('#000')}</svg>\n`;

function storeSvg(w, h) {
  const s = h * 0.62 / 100; // robot scale
  const x = (w - 100 * s) / 2; const y = (h - 100 * s) / 2 - h * 0.04;
  const wave = (yy, amp, op) => {
    let d = `M0 ${yy}`; const n = 6; const step = w / n;
    for (let i = 0; i < n; i++) d += ` q${step / 4} ${-amp} ${step / 2} 0 t${step / 2} 0`;
    return `<path d="${d} V${h} H0 Z" fill="#fff" opacity="${op}"/>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0.6" y2="1">
    <stop offset="0" stop-color="#1FB5D8"/><stop offset="1" stop-color="#0A5FA8"/></linearGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>
  ${wave(h * 0.80, h * 0.035, 0.10)}${wave(h * 0.87, h * 0.03, 0.10)}
  <g transform="translate(${x} ${y}) scale(${s})">${robot('#fff', 5)}${bubbles('#fff')}</g>
</svg>`;
}

function driverSvg(w) {
  const s = w * 0.78 / 100; const o = (w - 100 * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 ${w} ${w}">
  <rect width="${w}" height="${w}" fill="#fff"/>
  <g transform="translate(${o} ${o}) scale(${s})">${robot('#0A6FB5', 5)}${bubbles('#1FB5D8')}</g></svg>`;
}

function render(svg, w, h, out) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'img-'));
  const html = path.join(tmp, 'i.html');
  fs.writeFileSync(html, `<html><body style="margin:0;overflow:hidden">${svg}</body></html>`);
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--window-size=${w},${h}`, `--screenshot=${out}`, `file://${html}`], { stdio: 'ignore' });
  fs.rmSync(tmp, { recursive: true, force: true });
}

fs.writeFileSync(path.join(root, 'assets/icon.svg'), iconSvg);
fs.writeFileSync(path.join(root, 'drivers/dolphin/assets/icon.svg'), iconSvg);
for (const [name, w, h] of [['small', 250, 175], ['large', 500, 350], ['xlarge', 1000, 700]]) {
  render(storeSvg(w, h), w, h, path.join(root, `assets/images/${name}.png`));
}
for (const [name, w] of [['small', 75], ['large', 500], ['xlarge', 1000]]) {
  render(driverSvg(w), w, w, path.join(root, `drivers/dolphin/assets/images/${name}.png`));
}
console.log('images written');
