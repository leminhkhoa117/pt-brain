import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GLASS_SETTINGS,
  GLASS_SETTINGS_KEY,
  createGlassModeController,
  normalizeGlassSettings,
  parseGlassSettings,
  resolveGlassMode,
  supportsRefraction,
} from './mode.js';

test('settings parse defensively', () => {
  assert.deepEqual(parseGlassSettings('{bad json'), DEFAULT_GLASS_SETTINGS);
  assert.deepEqual(parseGlassSettings(null), DEFAULT_GLASS_SETTINGS);
  assert.deepEqual(
    parseGlassSettings({ transparency: 'off', refraction: false, clarity: 4 }),
    { transparency: 'off', refraction: false, clarity: 1 },
  );
  assert.deepEqual(
    normalizeGlassSettings({ transparency: 'weird', refraction: 'yes', clarity: -3 }),
    { transparency: 'on', refraction: true, clarity: 0 },
  );
});

test('resolveGlassMode: solid > refract > frost', () => {
  assert.equal(resolveGlassMode({ transparency: 'off' }, { supported: true }), 'solid');
  assert.equal(
    resolveGlassMode({ transparency: 'system' }, { supported: true, reducedTransparency: true }),
    'solid',
  );
  assert.equal(resolveGlassMode({ transparency: 'on' }, { supported: true }), 'refract');
  assert.equal(resolveGlassMode({ transparency: 'on' }, { supported: false }), 'frost');
  assert.equal(
    resolveGlassMode({ transparency: 'on', refraction: false }, { supported: true }),
    'frost',
  );
});

test('supportsRefraction chỉ bật Blink không phải iOS', () => {
  assert.equal(
    supportsRefraction({
      userAgent: 'Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36',
      supportsBackdropFilter: true,
    }),
    true,
  );
  assert.equal(
    supportsRefraction({
      userAgent: 'Mozilla/5.0 Version/17.0 Safari/605.1.15',
      supportsBackdropFilter: true,
    }),
    false,
  );
  assert.equal(
    supportsRefraction({
      userAgent: 'Mozilla/5.0 Firefox/132.0',
      supportsBackdropFilter: true,
    }),
    false,
  );
  assert.equal(
    supportsRefraction({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
      maxTouchPoints: 5,
      supportsBackdropFilter: true,
    }),
    false,
  );
  assert.equal(
    supportsRefraction({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/131.0 Mobile/15E148',
      supportsBackdropFilter: true,
    }),
    false,
  );
});

function fakeWindow({ ua = 'Chrome/131.0 Safari/537.36', supports = true } = {}) {
  const store = new Map();
  const mediaListeners = new Set();
  const windowListeners = new Map();
  const styleValues = new Map();
  const media = {
    matches: false,
    addEventListener: (_type, listener) => mediaListeners.add(listener),
    removeEventListener: (_type, listener) => mediaListeners.delete(listener),
    fire() {
      for (const listener of mediaListeners) listener({ matches: media.matches });
    },
  };

  const win = {
    navigator: { userAgent: ua, maxTouchPoints: 0 },
    CSS: { supports: () => supports },
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, value),
    },
    matchMedia: () => media,
    document: {
      documentElement: {
        style: {
          setProperty: (name, value) => styleValues.set(name, value),
        },
      },
    },
    addEventListener: (type, listener) => windowListeners.set(type, listener),
    removeEventListener: (type) => windowListeners.delete(type),
    dispatchStorage(event) {
      windowListeners.get('storage')?.(event);
    },
  };

  return { win, store, media, styleValues };
}

test('controller áp clarity, đổi mode và persist settings', () => {
  const { win, store, media, styleValues } = fakeWindow();
  const controller = createGlassModeController({ win });

  assert.equal(controller.getMode(), 'refract');
  assert.equal(controller.supported, true);
  assert.equal(styleValues.get('--lg-clarity'), '0.95');

  const events = [];
  const unsubscribe = controller.subscribe((event) => events.push(event));

  controller.setSettings({ clarity: 0.5 });
  assert.equal(styleValues.get('--lg-clarity'), '0.5');
  assert.ok(store.get(GLASS_SETTINGS_KEY).includes('"clarity":0.5'));

  controller.setSettings({ transparency: 'off' });
  assert.equal(controller.getMode(), 'solid');
  assert.equal(events.at(-1).mode, 'solid');

  controller.setSettings({ transparency: 'system' });
  assert.equal(controller.getMode(), 'refract');
  media.matches = true;
  media.fire();
  assert.equal(controller.getMode(), 'solid');

  unsubscribe();
  controller.destroy();
  assert.equal(controller.getSettings().clarity, 0.5);
});

test('controller hỗ trợ Safari bằng frost', () => {
  const { win } = fakeWindow({
    ua: 'Mozilla/5.0 Version/17.0 Safari/605.1.15',
  });
  const controller = createGlassModeController({ win });
  assert.equal(controller.getMode(), 'frost');
  controller.setSettings({ transparency: 'off' });
  assert.equal(controller.getMode(), 'solid');
  controller.destroy();
});
