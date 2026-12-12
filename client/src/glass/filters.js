/**
 * Registry filter SVG dùng chung.
 *
 * Mỗi hình học (width × height × radius × bezel × profile × ior × refraction ×
 * dispersion) chỉ tạo một <filter>. Các phần tử cùng key tăng ref-count; khi
 * count về 0 thì node bị xoá khỏi DOM.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const MATRIX_R = '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0';
const MATRIX_G = '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0';
const MATRIX_B = '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0';

function setAttributes(node, attrs) {
  for (const [name, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null) node.setAttribute(name, String(value));
  }
}

function createFilterNode(doc, id, spec) {
  const filter = doc.createElementNS(SVG_NS, 'filter');
  setAttributes(filter, {
    id,
    x: 0,
    y: 0,
    width: spec.width,
    height: spec.height,
    filterUnits: 'userSpaceOnUse',
    primitiveUnits: 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB',
  });

  const image = doc.createElementNS(SVG_NS, 'feImage');
  setAttributes(image, {
    href: spec.map,
    x: 0,
    y: 0,
    width: spec.width,
    height: spec.height,
    preserveAspectRatio: 'none',
    result: 'map',
  });
  filter.appendChild(image);

  const dispersion = Math.max(0, Number(spec.dispersion) || 0);
  const baseScale = Number(spec.scale) || 0;

  if (dispersion <= 0) {
    const displacement = doc.createElementNS(SVG_NS, 'feDisplacementMap');
    setAttributes(displacement, {
      in: 'SourceGraphic',
      in2: 'map',
      scale: baseScale,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: 'out',
    });
    filter.appendChild(displacement);
    return filter;
  }

  const channels = [
    { result: 'r', scale: baseScale * (1 - dispersion), matrix: MATRIX_R },
    { result: 'g', scale: baseScale, matrix: MATRIX_G },
    { result: 'b', scale: baseScale * (1 + dispersion), matrix: MATRIX_B },
  ];

  for (const channel of channels) {
    const displacement = doc.createElementNS(SVG_NS, 'feDisplacementMap');
    setAttributes(displacement, {
      in: 'SourceGraphic',
      in2: 'map',
      scale: channel.scale,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: channel.result,
    });
    filter.appendChild(displacement);

    const colorMatrix = doc.createElementNS(SVG_NS, 'feColorMatrix');
    setAttributes(colorMatrix, {
      in: channel.result,
      type: 'matrix',
      values: channel.matrix,
      result: channel.result,
    });
    filter.appendChild(colorMatrix);
  }

  const blendRg = doc.createElementNS(SVG_NS, 'feBlend');
  setAttributes(blendRg, { in: 'r', in2: 'g', mode: 'screen', result: 'rg' });
  filter.appendChild(blendRg);

  const blendRgb = doc.createElementNS(SVG_NS, 'feBlend');
  setAttributes(blendRgb, { in: 'rg', in2: 'b', mode: 'screen', result: 'out' });
  filter.appendChild(blendRgb);

  return filter;
}

export function createFilterRegistry(doc = globalThis.document) {
  if (!doc || typeof doc.createElementNS !== 'function') {
    throw new Error('FilterRegistry cần một document có createElementNS');
  }

  let host = null;
  let defs = null;
  let sequence = 0;
  const entries = new Map();

  function ensureHost() {
    if (defs) return;
    host = doc.createElementNS(SVG_NS, 'svg');
    setAttributes(host, {
      width: 0,
      height: 0,
      'aria-hidden': 'true',
      focusable: 'false',
    });
    host.style.position = 'fixed';
    host.style.width = '0';
    host.style.height = '0';
    host.style.overflow = 'hidden';
    host.style.pointerEvents = 'none';

    defs = doc.createElementNS(SVG_NS, 'defs');
    host.appendChild(defs);
    doc.body.appendChild(host);
  }

  function acquire(key, spec) {
    const existing = entries.get(key);
    if (existing) {
      existing.count += 1;
      return existing.id;
    }

    ensureHost();
    sequence += 1;
    const id = `lg-${sequence}`;
    const node = createFilterNode(doc, id, spec);
    defs.appendChild(node);
    entries.set(key, { id, count: 1, node });
    return id;
  }

  function release(key) {
    const entry = entries.get(key);
    if (!entry) return false;
    entry.count -= 1;
    if (entry.count > 0) return false;

    entry.node.remove?.();
    if (entry.node.parentNode) {
      entry.node.parentNode.removeChild(entry.node);
    }
    entries.delete(key);
    return true;
  }

  function removeAll() {
    for (const entry of entries.values()) {
      entry.node.remove?.();
      if (entry.node.parentNode) entry.node.parentNode.removeChild(entry.node);
    }
    entries.clear();
    host?.remove?.();
    if (host?.parentNode) host.parentNode.removeChild(host);
    host = null;
    defs = null;
  }

  return {
    acquire,
    release,
    removeAll,
    get size() {
      return entries.size;
    },
    get element() {
      return host;
    },
  };
}

let sharedRegistry = null;

export function getFilterRegistry() {
  if (!sharedRegistry) sharedRegistry = createFilterRegistry();
  return sharedRegistry;
}
