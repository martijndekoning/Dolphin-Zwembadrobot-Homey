// Drawings for the store and device images, used by gen-images.js.
// Pool robot seen from the front, turned a little to the left (three-quarter view), on a 1000 x 1000 grid.
function spikes(x0, x1, yCore, up, down, id) {
  let s = '';
  for (let x = x0, i = 0; x < x1; x += 20, i++) {
    const j = (i % 3) * 6;
    s += `<path d="M${x} ${yCore} L${x + 9} ${yCore - up + j} L${x + 18} ${yCore} Z"/>`;
    s += `<path d="M${x + 4} ${yCore + 26} L${x + 13} ${yCore + 26 + down - j} L${x + 22} ${yCore + 26} Z"/>`;
  }
  return `<g fill="url(#${id}spike)" stroke="#7f8892" stroke-width="2" stroke-linejoin="round">${s}</g>`;
}
function treadEnd(x, y, w, h, id) {
  const n = 8; let r = '';
  for (let i = 0; i < n; i++) { const yy = y + 34 + i * ((h - 68) / (n - 1)); r += `<rect x="${x + 12}" y="${yy - 8}" width="${w - 24}" height="16" rx="8"/>`; }
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w / 2.3}" fill="url(#${id}tread)" stroke="#8e969f" stroke-width="3"/>
  <g fill="#6d757f">${r}</g>
  <rect x="${x + 8}" y="${y + 10}" width="10" height="${h - 20}" rx="5" fill="#ffffff" opacity="0.45"/>`;
}
function robot(id) {
  return `
  <defs>
    <linearGradient id="${id}front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c434c"/><stop offset="0.45" stop-color="#1c2026"/><stop offset="1" stop-color="#0b0d10"/></linearGradient>
    <linearGradient id="${id}top" x1="0" y1="1" x2="0.2" y2="0"><stop offset="0" stop-color="#3a414a"/><stop offset="1" stop-color="#5f6772"/></linearGradient>
    <linearGradient id="${id}side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#121519"/><stop offset="1" stop-color="#30363e"/></linearGradient>
    <linearGradient id="${id}frame" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7f8fa"/><stop offset="1" stop-color="#aeb7c1"/></linearGradient>
    <linearGradient id="${id}track" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#262b31"/><stop offset="1" stop-color="#444b54"/></linearGradient>
    <linearGradient id="${id}tread" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d8dce1"/><stop offset="1" stop-color="#959da6"/></linearGradient>
    <linearGradient id="${id}spike" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3e7eb"/><stop offset="1" stop-color="#a7afb8"/></linearGradient>
    <radialGradient id="${id}led" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#cfe9ff"/><stop offset="0.35" stop-color="#3d8bff"/><stop offset="1" stop-color="#3d8bff" stop-opacity="0"/></radialGradient>
  </defs>
  <!-- right track, running back -->
  <path d="M760 610 L880 520 Q915 500 915 545 L912 700 Q910 735 880 750 L770 838 Z" fill="url(#${id}track)"/>
  <g stroke="#5a616a" stroke-width="5">${[0, 1, 2, 3, 4, 5].map((i) => { const x = 790 + i * 20; return `<path d="M${x} ${598 - i * 15} L${x} ${816 - i * 15}"/>`; }).join('')}</g>
  <!-- body -->
  <path d="M705 372 L852 300 Q866 296 866 312 L872 548 Q872 566 858 576 L716 664 Z" fill="url(#${id}side)"/>
  <path d="M300 388 Q500 338 705 372 L852 300 Q655 262 448 290 Z" fill="url(#${id}top)"/>
  <path d="M300 388 Q500 338 705 372 L716 664 L288 672 Z" fill="url(#${id}front)"/>
  <!-- window with LEDs -->
  <path d="M338 470 Q500 440 670 460 L676 576 Q500 566 334 580 Z" fill="#07090c"/>
  <path d="M352 478 Q470 456 600 462" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="7" stroke-linecap="round"/>
  ${[468, 505, 542].map((x) => `<circle cx="${x}" cy="522" r="22" fill="url(#${id}led)"/><circle cx="${x}" cy="522" r="5" fill="#eef7ff"/>`).join('')}
  <!-- light frame around the front and the handle over the top -->
  <path d="M288 672 L300 388 Q500 338 705 372 L716 664" fill="none" stroke="url(#${id}frame)" stroke-width="30" stroke-linejoin="round"/>
  <path d="M308 378 C322 236 690 196 846 300" fill="none" stroke="#8e98a3" stroke-width="40" stroke-linecap="round"/>
  <path d="M308 378 C322 236 690 196 846 300" fill="none" stroke="url(#${id}frame)" stroke-width="32" stroke-linecap="round"/>
  <path d="M322 330 C352 262 520 232 640 238" fill="none" stroke="#ffffff" stroke-opacity="0.85" stroke-width="7" stroke-linecap="round"/>
  <!-- bumper -->
  <path d="M276 650 H728 Q744 650 744 666 V700 Q744 716 728 716 H276 Q260 716 260 700 V666 Q260 650 276 650 Z" fill="url(#${id}frame)" stroke="#9aa3ad" stroke-width="2"/>
  <g stroke="#9ea7b1" stroke-width="4" stroke-linecap="round">${[340, 400, 460, 520, 580, 640].map((x) => `<path d="M${x} 666 V700"/>`).join('')}</g>
  <!-- brushes -->
  <rect x="292" y="760" width="420" height="26" rx="13" fill="#3a4048"/>
  ${spikes(294, 700, 760, 40, 52, id)}
  <!-- front ends of the tracks -->
  ${treadEnd(168, 568, 128, 300, id)}
  ${treadEnd(708, 568, 118, 290, id)}`;
}

// Pool scene, 1000 x 700: steps on the back wall, tiled floor with caustics, the robot on the floor.
function scene(w, h) {
  const steps = [0, 1, 2, 3].map((i) => {
    const y = 120 + i * 62; const inset = 150 - i * 30;
    return `<rect x="${inset}" y="${y}" width="${1000 - inset * 2}" height="62" fill="#ffffff" opacity="${0.10 + i * 0.03}"/>
            <rect x="${inset}" y="${y}" width="${1000 - inset * 2}" height="7" fill="#ffffff" opacity="0.35"/>`;
  }).join('');
  const vLines = Array.from({ length: 21 }, (_, i) => { const x = -500 + i * 100; return `<path d="M${500 + (x - 500) * 0.5} 368 L${500 + (x - 500) * 1.9} 700"/>`; }).join('');
  const hLines = [380, 398, 422, 452, 490, 538, 598, 672].map((y) => `<path d="M0 ${y} H1000"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1000 700">
  <defs>
    <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fe0ee"/><stop offset="1" stop-color="#22b3cf"/></linearGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3cc4dc"/><stop offset="1" stop-color="#0f8db3"/></linearGradient>
    <linearGradient id="haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9fbff" stop-opacity="0.75"/><stop offset="0.35" stop-color="#e9fbff" stop-opacity="0"/></linearGradient>
    <linearGradient id="deep" x1="0" y1="0" x2="0" y2="1"><stop offset="0.6" stop-color="#05506f" stop-opacity="0"/><stop offset="1" stop-color="#05506f" stop-opacity="0.35"/></linearGradient>
    <radialGradient id="shadow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#033a52" stop-opacity="0.55"/><stop offset="1" stop-color="#033a52" stop-opacity="0"/></radialGradient>
    <filter id="caustic" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.018 0.045" numOctaves="2" seed="7" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.6 0 0 0 -0.35"/>
      <feComponentTransfer><feFuncA type="table" tableValues="0 0 0 0.85 0 0 0 0.6 0 0"/></feComponentTransfer>
    </filter>
    <clipPath id="floorClip"><path d="M0 368 H1000 V700 H0 Z"/></clipPath>
  </defs>
  <rect width="1000" height="700" fill="url(#wall)"/>
  ${steps}
  <path d="M0 368 H1000 V700 H0 Z" fill="url(#floor)"/>
  <g stroke="#ffffff" stroke-opacity="0.18" stroke-width="2" fill="none" clip-path="url(#floorClip)">${vLines}${hLines}</g>
  <rect x="0" y="368" width="1000" height="332" filter="url(#caustic)" opacity="0.4" clip-path="url(#floorClip)"/>
  <rect width="1000" height="700" fill="url(#deep)"/>
  <rect width="1000" height="700" fill="url(#haze)"/>
  <!-- cable from the handle up to the surface -->
  <path d="M562 318 C545 230 495 130 450 0" fill="none" stroke="#1e63c9" stroke-width="10" stroke-linecap="round"/>
  <path d="M558 308 C541 222 494 128 451 0" fill="none" stroke="#7fb3ff" stroke-opacity="0.6" stroke-width="3"/>
  <ellipse cx="545" cy="630" rx="230" ry="30" fill="url(#shadow)"/>
  <g transform="translate(270 200) scale(0.5)">${robot('s')}</g>
</svg>`;
}

/** The robot alone on white, for the device images (square). */
function onWhite(w) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 1000 1000">
  <defs><radialGradient id="wsh" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#1d2a38" stop-opacity="0.35"/><stop offset="1" stop-color="#1d2a38" stop-opacity="0"/></radialGradient></defs>
  <rect width="1000" height="1000" fill="#fff"/>
  <ellipse cx="500" cy="830" rx="430" ry="55" fill="url(#wsh)"/>
  <g transform="translate(-41 0)">${robot('w')}</g>
</svg>`;
}

module.exports = { robot, scene, onWhite };
