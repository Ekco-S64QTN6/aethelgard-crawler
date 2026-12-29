// Tiny DOM helper: h('div', { class: 'x', onclick }, child, 'text', ...)
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}

export const $ = (s, root = document) => root.querySelector(s);

// Keep the existing portrait identifiers in saves. The two portrait atlases
// use the same four slots per race, while imported portraits remain individual.
export function setPortrait(img, src) {
  const match = /^generated\/portraits\/(\w+)_([0-3])\.png$/.exec(src);
  const row = match ? ['dwarf', 'human', 'silvani', 'veiled', 'elf', 'glimmerkin'].indexOf(match[1]) : -1;
  const kin = row >= 4;
  img.style.backgroundImage = row < 0 ? 'url("assets/' + encodeURI(src) + '")'
    : kin ? 'url("assets/art/kin.webp")' : 'url("assets/art/heroes.webp")';
  img.style.backgroundSize = row < 0 ? 'cover' : kin ? '400% 200%' : '400% 400%';
  img.style.backgroundPosition = row < 0 ? 'center'
    : (Number(match[2]) * 100 / 3) + '% ' + (kin ? (row - 4) * 100 : row * 100 / 3) + '%';
}

export function portrait(src) {
  const el = h('span', { class: 'portrait' });
  if (src) setPortrait(el, src);
  return el;
}
