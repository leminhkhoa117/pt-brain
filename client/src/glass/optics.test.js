import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDisplacementMap,
  buildRefractionLut,
  buildSpecularLayer,
  displacementScale,
  profileHeight,
  rim,
} from './optics.js';

const pixel = (map, x, y) => {
  const i = (y * map.width + x) * 4;
  return [map.data[i], map.data[i + 1], map.data[i + 2], map.data[i + 3]];
};

test('profile height chạy 0 → 1', () => {
  for (const profile of ['squircle', 'circle']) {
    assert.equal(profileHeight(profile, 0), 0);
    assert.equal(profileHeight(profile, 1), 1);
    assert.ok(profileHeight(profile, 0.5) > 0.5);
  }
  assert.ok(profileHeight('squircle', 0.1) > profileHeight('circle', 0.1));
});

test('LUT chuẩn hoá max = 1, cao ở mép và giảm về 0 ở trong', () => {
  const lut = buildRefractionLut('squircle', 1.5);
  assert.equal(lut.length, 128);
  assert.ok(Math.abs(Math.max(...lut) - 1) < 1e-6);
  assert.ok(lut[0] > 0.9);
  assert.ok(lut[127] < 0.05);
  assert.ok(lut[0] > lut[64]);
});

test('ior cao cho đường cong khác', () => {
  const glass = buildRefractionLut('squircle', 1.5);
  const water = buildRefractionLut('squircle', 1.33);
  assert.notDeepEqual(Array.from(glass), Array.from(water));
  assert.ok(glass[64] > water[64]);
});

test('rim: inset 0 trên cạnh, dương bên trong, âm bên ngoài', () => {
  const width = 100;
  const height = 60;
  const radius = 10;

  const left = rim(0, 30, width, height, radius);
  assert.ok(Math.abs(left.inset) < 1e-9);
  assert.deepEqual([left.nx, left.ny], [-1, 0]);

  const top = rim(50, 0, width, height, radius);
  assert.ok(Math.abs(top.inset) < 1e-9);
  assert.deepEqual([top.nx, top.ny], [0, -1]);

  const inside = rim(5, 30, width, height, radius);
  assert.ok(inside.inset > 4.9 && inside.inset < 5.1);

  const outside = rim(-2, 30, width, height, radius);
  assert.ok(outside.inset < 0);
  assert.deepEqual([outside.nx, outside.ny], [-1, 0]);
});

test('rim: pháp tuyến chéo đúng ở góc bo', () => {
  const corner = rim(10, 10, 100, 100, 20);
  assert.ok(corner.inset > 0);
  assert.ok(corner.nx < 0 && corner.ny < 0);
  assert.ok(Math.abs(corner.nx - corner.ny) < 1e-9);

  const outsideCorner = rim(0, 0, 100, 100, 20);
  assert.ok(outsideCorner.inset < 0);
  assert.ok(Math.abs(Math.hypot(outsideCorner.nx, outsideCorner.ny) - 1) < 1e-9);
});

test('displacement map: trung tính ngoài bezel, kéo vào trong trong bezel', () => {
  const map = buildDisplacementMap({
    width: 100,
    height: 60,
    radius: 10,
    bezel: 10,
    profile: 'squircle',
    ior: 1.5,
  });

  assert.deepEqual(pixel(map, 50, 30), [128, 128, 128, 255]);
  assert.deepEqual(pixel(map, 0, 0), [128, 128, 128, 255]);

  // feDisplacementMap lấy mẫu tại x + offset: R > 128 kéo mẫu từ bên phải
  // (phía trong) ra mép trái. G = 128 ở cạnh dọc.
  const left = pixel(map, 0, 30);
  assert.ok(left[0] > 128);
  assert.equal(left[1], 128);

  const top = pixel(map, 50, 0);
  assert.equal(top[0], 128);
  assert.ok(top[1] > 128);
});

test('scale round-trip đúng refraction px', () => {
  const refraction = 50;
  const scale = displacementScale(refraction);
  const fullChannel = (255 - 128) / 255;
  assert.ok(Math.abs(scale * fullChannel - refraction) < 1e-9);
});

test('specular sáng hơn ở phía hướng về nguồn sáng, ngoài hình = 0', () => {
  const width = 100;
  const height = 60;
  const layer = buildSpecularLayer({
    width,
    height,
    radius: 12,
    bezel: 12,
    specular: 0.8,
    lightAngle: 0,
  });

  const alphaAt = (x, y) => layer.data[(y * layer.width + x) * 4 + 3];
  let topMax = 0;
  let bottomMax = 0;
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < 6; y += 1) topMax = Math.max(topMax, alphaAt(x, y));
    for (let y = height - 6; y < height; y += 1) bottomMax = Math.max(bottomMax, alphaAt(x, y));
  }
  assert.ok(topMax > bottomMax);
  assert.equal(alphaAt(0, 0), 0);
});
