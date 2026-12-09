// Helpers for screen-reader users, shared by /scan and /studio (docs/SCREEN_READER.md). No dependencies.

// A plain name for a colour ("dark blue", "light grey"), so a colour picker says more than "#0f2a5c" when read aloud.
// Rough on purpose: about twenty names, enough to tell a silver car from a blue one. '' for anything not #rrggbb.
export function colourName(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''));
  if (!m) return '';
  const [r, g, b] = m.slice(1).map((v) => parseInt(v, 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), chroma = max - min, light = (max + min) / 2;
  const sat = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * light - 1));
  // little or no colour: black, greys, white
  if (chroma < 0.08 || sat < 0.12) return light < 0.1 ? 'black' : light < 0.3 ? 'dark grey' : light < 0.6 ? 'grey' : light < 0.88 ? 'light grey' : 'white';
  let hue = max === r ? ((g - b) / chroma) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  hue = (hue * 60 + 360) % 360;
  const name = hue < 15 || hue >= 340 ? 'red' : hue < 42 ? 'orange' : hue < 70 ? 'yellow' : hue < 165 ? 'green' : hue < 195 ? 'turquoise' : hue < 258 ? 'blue' : hue < 290 ? 'purple' : 'pink';
  // dark orange and dark yellow are what people call brown
  if ((name === 'orange' || name === 'yellow') && light < 0.33) return light < 0.16 ? 'dark brown' : 'brown';
  return (light < 0.27 ? 'dark ' : light > 0.72 ? 'light ' : '') + name;
}

// The colour as a short phrase for a description next to a picker: "dark blue, #0f2a5c".
export const colourPhrase = (hex) => (colourName(hex) ? colourName(hex) + ', ' + String(hex).toLowerCase() : '');

// A visually hidden live region. It is in the page before anything is said, because screen readers only watch
// regions that already exist, and it is never made inert.
const HIDE = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0';
let region = null, timer = 0;
function liveRegion() {
  if (!region && typeof document !== 'undefined' && document.body) {
    region = document.createElement('div');
    region.id = 'srSay'; region.setAttribute('role', 'status'); region.setAttribute('aria-live', 'polite'); region.setAttribute('aria-atomic', 'true');
    region.style.cssText = HIDE;
    document.body.appendChild(region);
  }
  return region;
}
liveRegion();

// Say something to screen-reader users without moving focus. The last thing asked for wins.
export function announce(text) {
  const el = liveRegion(); if (!el) return;
  // emptied first and filled a moment later, so the same sentence twice in a row is read twice
  el.textContent = ''; clearTimeout(timer);
  timer = setTimeout(() => { el.textContent = String(text || ''); }, 80);
}

// Dialogs and full-screen overlays: while one is open, everything else on the page is inert, so it cannot be
// reached with Tab or read by a screen reader's browse mode. They can stack (a dialog opened from a dialog).
// Call open() after showing the element and before moving focus into it; close() before giving focus back.
export function createModals() {
  const stack = [];
  const sync = () => {
    document.querySelectorAll('[data-inert-by-modal]').forEach((el) => { el.inert = false; el.removeAttribute('data-inert-by-modal'); });
    const top = stack[stack.length - 1]; if (!top) return;
    for (let el = top; el && el !== document.body; el = el.parentElement)
      for (const other of el.parentElement.children)
        if (other !== el && other !== region && !/^(SCRIPT|STYLE)$/.test(other.tagName) && !other.inert) { other.inert = true; other.setAttribute('data-inert-by-modal', ''); }
  };
  return {
    open(el) { if (!stack.includes(el)) stack.push(el); sync(); },
    close(el) { const i = stack.indexOf(el); if (i >= 0) stack.splice(i, 1); sync(); },
  };
}
