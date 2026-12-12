/**
 * Session-only "trial" do trang /glass-lab điều khiển.
 *
 * Mọi surface đang gắn attachGlass đều theo giá trị trial ngay lập tức. Các
 * surface tự khai báo bezel/refraction nhỏ hơn được scale theo tỉ lệ với
 * default, nên nút nhỏ vẫn giữ tỉ lệ đúng khi kéo slider.
 */

import { DEFAULT_GLASS_OPTICS } from './config.js';
import { DEFAULT_GLASS_SETTINGS, getGlassMode } from './mode.js';

const DEFAULT_TRIAL = Object.freeze({
  ...DEFAULT_GLASS_OPTICS,
  clarity: DEFAULT_GLASS_SETTINGS.clarity,
  forceFrost: false,
});

let trial = {
  ...DEFAULT_TRIAL,
  active: false,
};

const listeners = new Set();

function applyTrialClarity() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (trial.active) {
    root.style.setProperty('--lg-clarity', String(trial.clarity));
    return;
  }
  const settings = getGlassMode()?.getSettings?.();
  if (settings) root.style.setProperty('--lg-clarity', String(settings.clarity));
}

function notify() {
  for (const listener of listeners) {
    try {
      listener(getGlassTrial());
    } catch {
      // Một listener lỗi không được chặn phần còn lại.
    }
  }
}

export function getGlassTrial() {
  return { ...trial };
}

export function setGlassTrial(partial) {
  trial = { ...trial, ...partial, active: true };
  applyTrialClarity();
  notify();
  return getGlassTrial();
}

export function clearGlassTrial() {
  trial = { ...trial, active: false };
  applyTrialClarity();
  notify();
}

export function resetGlassTrial() {
  trial = { ...DEFAULT_TRIAL, active: true };
  applyTrialClarity();
  notify();
  return getGlassTrial();
}

export function subscribeGlassTrial(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function glassTrialForceFrost() {
  return trial.active && trial.forceFrost;
}

/** Áp trial lên optics cục bộ, giữ radius của từng surface. */
export function applyGlassTrial(optics) {
  if (!trial.active) return optics;
  const bezelScale =
    DEFAULT_GLASS_OPTICS.bezel > 0 ? trial.bezel / DEFAULT_GLASS_OPTICS.bezel : 1;
  const refractionScale =
    DEFAULT_GLASS_OPTICS.refraction > 0
      ? trial.refraction / DEFAULT_GLASS_OPTICS.refraction
      : 1;

  return {
    ...optics,
    bezel: optics.bezel * bezelScale,
    refraction: optics.refraction * refractionScale,
    dispersion: trial.dispersion,
    ior: trial.ior,
    profile: trial.profile,
    specular: trial.specular,
    lightAngle: trial.lightAngle,
  };
}
