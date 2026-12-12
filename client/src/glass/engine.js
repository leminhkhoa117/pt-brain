/**
 * Engine gắn vật liệu Liquid Glass vào một DOM element.
 * Framework-agnostic: React chỉ là một wrapper mỏng ở Glass.jsx.
 */

import { DEFAULT_GLASS_OPTICS } from './config.js';
import { buildDisplacementMap, buildSpecularLayer, displacementScale } from './optics.js';
import { getFilterRegistry } from './filters.js';
import { getGlassMode } from './mode.js';
import {
  applyGlassTrial,
  glassTrialForceFrost,
  subscribeGlassTrial,
} from './trial.js';

const MAP_CACHE_LIMIT = 96;
const SPECULAR_CACHE_LIMIT = 96;

class LRUCache {
  constructor(limit) {
    this.limit = limit;
    this.items = new Map();
  }

  get(key) {
    if (!this.items.has(key)) return undefined;
    const value = this.items.get(key);
    this.items.delete(key);
    this.items.set(key, value);
    return value;
  }

  set(key, value) {
    if (this.items.has(key)) this.items.delete(key);
    this.items.set(key, value);
    while (this.items.size > this.limit) {
      const oldest = this.items.keys().next().value;
      this.items.delete(oldest);
    }
  }
}

const mapCache = new LRUCache(MAP_CACHE_LIMIT);
const specularCache = new LRUCache(SPECULAR_CACHE_LIMIT);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const roundKey = (value) => Number(Number(value).toFixed(3));

function normalizeOptics(input = {}) {
  const merged = { ...DEFAULT_GLASS_OPTICS, ...input };
  return {
    ...merged,
    bezel: Math.max(0, Number(merged.bezel) || 0),
    refraction: Math.max(0, Number(merged.refraction) || 0),
    dispersion: clamp(Number(merged.dispersion) || 0, 0, 0.9),
    ior: Number(merged.ior) > 1 ? Number(merged.ior) : DEFAULT_GLASS_OPTICS.ior,
    profile: merged.profile === 'circle' ? 'circle' : 'squircle',
    specular: clamp(Number(merged.specular) || 0, 0, 1),
    lightAngle: Number(merged.lightAngle) || 0,
  };
}

function parseRadius(raw, width, height) {
  if (!raw) return 0;
  const first = String(raw).trim().split(/\s+/)[0];
  if (first.endsWith('%')) {
    const pct = parseFloat(first);
    return Number.isFinite(pct) ? (pct / 100) * Math.min(width, height) : 0;
  }
  const px = parseFloat(first);
  return Number.isFinite(px) ? px : 0;
}

function measure(element, optics) {
  const width = Math.round(element.offsetWidth || 0);
  const height = Math.round(element.offsetHeight || 0);
  if (width < 8 || height < 8) return null;

  let radius = Number(optics.radius);
  if (!Number.isFinite(radius)) {
    let style = null;
    try {
      style = window.getComputedStyle(element);
    } catch {
      style = null;
    }
    radius = parseRadius(style?.borderTopLeftRadius, width, height);
  }

  const maxRadius = Math.min(width, height) / 2;
  radius = Math.round(clamp(radius, 0, maxRadius) * 2) / 2;
  const bezel = clamp(optics.bezel, 0, Math.min(width, height) / 2);

  return { width, height, radius, bezel };
}

function createCanvas(width, height) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function rgbaToDataUrl(width, height, data) {
  const canvas = createCanvas(width, height);
  if (!canvas) return '';
  const context = canvas.getContext('2d');
  if (!context) return '';
  const image = context.createImageData(width, height);
  image.data.set(data);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}

function mapKey(spec) {
  return `${spec.width}x${spec.height}r${roundKey(spec.radius)}b${roundKey(spec.bezel)}${
    spec.profile
  }i${roundKey(spec.ior)}p${roundKey(spec.refraction)}c${roundKey(spec.dispersion)}`;
}

function getMapUrl(key, spec) {
  const cached = mapCache.get(key);
  if (cached !== undefined) return cached;

  const { width, height, data } = buildDisplacementMap(spec);
  const url = rgbaToDataUrl(width, height, data);
  if (url) mapCache.set(key, url);
  return url;
}

function getSpecularUrl(key, spec) {
  const cached = specularCache.get(key);
  if (cached !== undefined) return cached;

  const { width, height, data } = buildSpecularLayer(spec);
  const url = rgbaToDataUrl(width, height, data);
  if (url) specularCache.set(key, url);
  return url;
}

function devicePixelRatio() {
  const value = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * @param {HTMLElement} element
 * @param {object} initialOptics
 * @returns {{update:(partial?:object)=>void, destroy:()=>void}}
 */
export function attachGlass(element, initialOptics = {}) {
  if (!element || typeof element.style === 'undefined') {
    throw new Error('attachGlass cần một HTMLElement');
  }

  let optics = normalizeOptics(initialOptics);
  let currentFilterKey = null;
  let currentFilterId = null;
  let timer = 0;
  let destroyed = false;
  let resizeObserver = null;

  const controller = getGlassMode();
  const unsubscribeMode = controller?.subscribe?.(() => schedule()) ?? (() => {});
  const unsubscribeTrial = subscribeGlassTrial(() => schedule());

  function releaseCurrentFilter() {
    if (!currentFilterKey) return;
    try {
      getFilterRegistry().release(currentFilterKey);
    } catch {
      // Registry đã bị dọn (hot reload) — bỏ qua.
    }
    currentFilterKey = null;
    currentFilterId = null;
  }

  function clearRenderedState() {
    releaseCurrentFilter();
    element.style.removeProperty('--lg-filter');
    element.style.removeProperty('--lg-specular');
    delete element.dataset.lgMode;
  }

  function render() {
    if (destroyed || !element.isConnected) return;

    const measured = measure(element, optics);
    if (!measured) {
      clearRenderedState();
      return;
    }

    const effective = normalizeOptics(applyGlassTrial(optics));
    const baseMode = controller?.getMode?.() || 'frost';
    let mode = glassTrialForceFrost() ? 'frost' : baseMode;

    // Specular rim: render cả frost/solid để vẫn có viền sáng.
    if (effective.specular > 0) {
      const dpr = devicePixelRatio();
      const specKey = `${measured.width}x${measured.height}r${roundKey(
        measured.radius,
      )}b${roundKey(measured.bezel)}s${roundKey(effective.specular)}l${roundKey(
        effective.lightAngle,
      )}d${roundKey(dpr)}`;
      const specUrl = getSpecularUrl(specKey, {
        ...measured,
        specular: effective.specular,
        lightAngle: effective.lightAngle,
        density: dpr,
      });
      if (specUrl) {
        element.style.setProperty('--lg-specular', `url("${specUrl}")`);
      } else {
        element.style.removeProperty('--lg-specular');
      }
    } else {
      element.style.removeProperty('--lg-specular');
    }

    let nextFilterKey = null;
    if (mode === 'refract' && effective.refraction > 0 && measured.bezel > 0) {
      const mapSpec = {
        ...measured,
        profile: effective.profile,
        ior: effective.ior,
        refraction: effective.refraction,
        dispersion: effective.dispersion,
      };
      const nextMapKey = mapKey(mapSpec);
      const mapUrl = getMapUrl(nextMapKey, mapSpec);

      if (mapUrl) {
        nextFilterKey = nextMapKey;
        if (nextFilterKey !== currentFilterKey) {
          let nextId = null;
          try {
            nextId = getFilterRegistry().acquire(nextFilterKey, {
              width: measured.width,
              height: measured.height,
              map: mapUrl,
              scale: displacementScale(effective.refraction),
              dispersion: effective.dispersion,
            });
          } catch {
            nextId = null;
          }

          if (nextId) {
            releaseCurrentFilter();
            currentFilterKey = nextFilterKey;
            currentFilterId = nextId;
          } else {
            nextFilterKey = null;
            mode = 'frost';
          }
        }
      } else {
        mode = 'frost';
      }
    }

    if (mode !== 'refract' || !currentFilterId) {
      if (mode === 'refract') mode = 'frost';
      releaseCurrentFilter();
      element.style.removeProperty('--lg-filter');
    } else {
      element.style.setProperty('--lg-filter', `url(#${currentFilterId})`);
    }

    element.dataset.lgMode = mode;
  }

  function schedule() {
    if (destroyed || timer) return;
    timer = setTimeout(() => {
      timer = 0;
      render();
    }, 90);
  }

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(schedule);
    resizeObserver.observe(element);
  } else if (typeof window !== 'undefined') {
    window.addEventListener('resize', schedule);
  }

  // Đảm bảo element đã có class material trước khi map được set.
  element.classList.add('lg');
  render();

  const api = {
    update(partial = {}) {
      if (destroyed) return;
      optics = normalizeOptics({ ...optics, ...partial });
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (timer) clearTimeout(timer);
      timer = 0;
      resizeObserver?.disconnect();
      if (typeof window !== 'undefined') window.removeEventListener('resize', schedule);
      unsubscribeMode();
      unsubscribeTrial();
      clearRenderedState();
      element.classList.remove('lg');
      if (element.__lgHandle === api) element.__lgHandle = null;
    },
  };

  // Runtime Liquid mode dùng handle này để update optics theo từng component.
  element.__lgHandle = api;
  return api;
}
