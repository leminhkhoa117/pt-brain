import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseTone,
  colorLightness,
  createLightnessRegistry,
  mixThroughTint,
  parseCssColor,
  rgbToOklabLightness,
  srgbToLinear,
} from './contrast.js';

test('sRGB → linear → OKLab L đúng các mốc', () => {
  assert.equal(srgbToLinear(0), 0);
  assert.equal(srgbToLinear(1), 1);
  assert.ok(Math.abs(rgbToOklabLightness({ r: 0, g: 0, b: 0 })) < 1e-9);
  assert.ok(Math.abs(rgbToOklabLightness({ r: 1, g: 1, b: 1 }) - 1) < 1e-6);
  const red = rgbToOklabLightness({ r: 1, g: 0, b: 0 });
  assert.ok(red > 0.62 && red < 0.64);
});

test('parse rgb / color(srgb) / oklch / hex', () => {
  const rgb = parseCssColor('rgb(255 0 0 / 50%)');
  assert.ok(Math.abs(rgb.r - 1) < 1e-9);
  assert.equal(rgb.g, 0);
  assert.equal(rgb.a, 0.5);

  const legacy = parseCssColor('rgba(10, 20, 30, 0.4)');
  assert.equal(legacy.r, 10 / 255);
  assert.ok(Math.abs(legacy.a - 0.4) < 1e-9);

  const srgb = parseCssColor('color(srgb 0 0.5 1 / 0.25)');
  assert.equal(srgb.g, 0.5);
  assert.equal(srgb.a, 0.25);

  const oklch = parseCssColor('oklch(0.7 0.1 120 / 40%)');
  assert.equal(oklch.l, 0.7);
  assert.equal(oklch.a, 0.4);
  assert.ok(oklch.r >= 0 && oklch.r <= 1);

  assert.ok(Math.abs(colorLightness(parseCssColor('#fff')) - 1) < 1e-6);
  const eight = parseCssColor('#00000080');
  assert.ok(Math.abs(eight.a - 128 / 255) < 1e-9);

  assert.equal(parseCssColor('color(display-p3 1 0 0)'), null);
});

test('mix tint và hysteresis', () => {
  const mixed = mixThroughTint(0.8, { l: 0.3, a: 1 }, 0.5);
  assert.ok(Math.abs(mixed - 0.55) < 1e-9);

  assert.equal(chooseTone(0.7, null), 'light');
  assert.equal(chooseTone(0.5, null), 'dark');
  assert.equal(chooseTone(0.6, 'light'), 'light');
  assert.equal(chooseTone(0.6, 'dark'), 'dark');
});

test('lightness registry lấy source trên cùng có dữ liệu, bỏ source không giao', () => {
  const registry = createLightnessRegistry({
    viewport: () => ({ width: 1000, height: 800 }),
  });
  const bounds = { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 };

  registry.registerLightnessSource({ z: 1, bounds: () => bounds, sample: () => 0.2 });
  registry.registerLightnessSource({ z: 2, bounds: () => bounds, sample: () => 0.6 });

  const value = registry.sample({
    left: 10,
    top: 10,
    right: 60,
    bottom: 60,
    width: 50,
    height: 50,
  });
  assert.ok(Math.abs(value - 0.6) < 1e-9);

  registry.registerLightnessSource({
    z: 3,
    bounds: () => ({ left: 500, top: 500, right: 600, bottom: 600, width: 100, height: 100 }),
    sample: () => 1,
  });
  const still = registry.sample({
    left: 10,
    top: 10,
    right: 60,
    bottom: 60,
    width: 50,
    height: 50,
  });
  assert.ok(Math.abs(still - 0.6) < 1e-9);
});
