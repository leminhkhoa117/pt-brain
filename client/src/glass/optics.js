/**
 * Liquid Glass — phần quang học thuần.
 *
 * Không import DOM, không đọc window. Mọi hàm nhận số và trả về mảng/typed
 * array để có thể unit-test bằng Node và tái dùng ở worker nếu cần.
 *
 * Quy ước:
 * - t = 0 ở mép kính, t = 1 ở chỗ bezel gặp mặt phẳng.
 * - rim() trả inset = khoảng cách đo vào trong (âm = ngoài hình),
 *   n = pháp tuyến hướng ra ngoài.
 * - Bản đồ dịch chuyển dùng 128 là trung tính. Kênh R/G lớn hơn 128 kéo
 *   mẫu từ phía trong ra mép (feDisplacementMap lấy mẫu tại x + offset).
 */

export const LUT_SAMPLES = 128;
export const SLAB_DEPTH = 0.5;
export const DEFAULT_IOR = 1.5;

const LUT_CACHE = new Map();

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function profileHeight(profile, t) {
  const x = clamp(Number(t) || 0, 0, 1);
  if (profile === 'circle') {
    return Math.sqrt(Math.max(0, 1 - (1 - x) * (1 - x)));
  }
  // squircle
  const u = 1 - x;
  return Math.pow(Math.max(0, 1 - u * u * u * u), 0.25);
}

/**
 * Bảng tra offset khúc xạ, chuẩn hoá để offset lớn nhất = 1.
 * Chỉ phụ thuộc profile + ior nên cache vĩnh viễn theo cặp đó.
 */
export function buildRefractionLut(profile = 'squircle', ior = DEFAULT_IOR, samples = LUT_SAMPLES) {
  const safeProfile = profile === 'circle' ? 'circle' : 'squircle';
  const safeIor = Number.isFinite(ior) && ior > 1.000001 ? ior : DEFAULT_IOR;
  const safeSamples = Math.max(1, Math.round(samples));
  const cacheKey = `${safeProfile}|${safeIor}|${safeSamples}`;
  const cached = LUT_CACHE.get(cacheKey);
  if (cached) return cached;

  const lut = new Float32Array(safeSamples);
  const dt = 1e-3;
  let max = 0;

  for (let i = 0; i < safeSamples; i += 1) {
    const t = (i + 0.5) / safeSamples;
    const slope =
      (profileHeight(safeProfile, Math.min(1, t + dt)) -
        profileHeight(safeProfile, Math.max(0, t - dt))) /
      (2 * dt);
    const thetaI = Math.atan(slope);
    const sinThetaR = Math.sin(thetaI) / safeIor;
    const thetaR = Math.asin(clamp(sinThetaR, -1, 1));
    const offset = Math.max(0, Math.tan(thetaI - thetaR) * (SLAB_DEPTH + profileHeight(safeProfile, t)));
    lut[i] = offset;
    if (offset > max) max = offset;
  }

  if (max > 0) {
    for (let i = 0; i < safeSamples; i += 1) lut[i] /= max;
  }

  LUT_CACHE.set(cacheKey, lut);
  return lut;
}

/**
 * Khoảng cách tới mép của hình chữ nhật bo góc + pháp tuyến hướng ra ngoài.
 * Pixel centre được truyền vào, không phải góc pixel.
 */
export function rim(px, py, width, height, radius = 0) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const r = clamp(Number(radius) || 0, 0, Math.min(w, h) / 2);
  const halfW = w / 2;
  const halfH = h / 2;
  const cx = (Number(px) || 0) - halfW;
  const cy = (Number(py) || 0) - halfH;
  const qx = Math.abs(cx) - (halfW - r);
  const qy = Math.abs(cy) - (halfH - r);
  const sx = cx < 0 ? -1 : 1;
  const sy = cy < 0 ? -1 : 1;

  if (qx > 0 && qy > 0) {
    const len = Math.hypot(qx, qy) || 1;
    return {
      inset: r - len,
      nx: (qx / len) * sx,
      ny: (qy / len) * sy,
    };
  }
  if (qx > qy) {
    return { inset: r - qx, nx: sx, ny: 0 };
  }
  return { inset: r - qy, nx: 0, ny: sy };
}

/**
 * Ảnh RGBA width × height, 1 px ứng với 1 CSS px.
 * Ngoài dải bezel: (128, 128, 128, 255). Trong dải: kéo mẫu vào trong.
 */
export function buildDisplacementMap({
  width,
  height,
  radius = 0,
  bezel = 0,
  profile = 'squircle',
  ior = DEFAULT_IOR,
}) {
  const w = Math.max(0, Math.round(width));
  const h = Math.max(0, Math.round(height));
  const data = new Uint8ClampedArray(w * h * 4);
  const b = Math.max(0, Number(bezel) || 0);
  const lut = buildRefractionLut(profile, ior);
  const samples = lut.length;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      let r = 128;
      let g = 128;

      if (b > 0) {
        const s = rim(x + 0.5, y + 0.5, w, h, radius);
        if (s.inset >= 0 && s.inset < b) {
          const idx = Math.min(samples - 1, Math.floor((s.inset / b) * samples));
          const m = lut[idx];
          // Trừ pháp tuyến ngoài = kéo về phía tâm.
          r = 128 - s.nx * m * 127;
          g = 128 - s.ny * m * 127;
        }
      }

      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }

  return { width: w, height: h, data };
}

/** feDisplacementMap dùng nửa dải 127/255; scale để đạt đúng refraction px. */
export function displacementScale(refraction) {
  return (Number(refraction) || 0) * (255 / 127);
}

/**
 * Lớp specular trắng, render ở density = min(dpr, 2) (1 nếu surface lớn).
 * Trả RGBA để engine đóng gói PNG.
 */
export function buildSpecularLayer({
  width,
  height,
  radius = 0,
  bezel = 0,
  specular = 0.65,
  lightAngle = 0,
  density,
}) {
  const w = Math.max(0, Math.round(width));
  const h = Math.max(0, Math.round(height));
  const dpr = Number(density);
  const safeDensity =
    Number.isFinite(dpr) && dpr > 0 ? Math.min(dpr, 2) : w * h > 500_000 ? 1 : 1;
  const finalDensity = w * h > 500_000 ? 1 : safeDensity;
  const pw = Math.max(0, Math.round(w * finalDensity));
  const ph = Math.max(0, Math.round(h * finalDensity));
  const data = new Uint8ClampedArray(pw * ph * 4);

  const angle = ((Number(lightAngle) || 0) * Math.PI) / 180;
  const lx = Math.sin(angle);
  const ly = -Math.cos(angle);
  const glowReach = Math.max(Number(bezel) || 0, 6);
  const strength = clamp(Number(specular) || 0, 0, 1);
  const lineCenter = 0.75;
  const lineSigma = 0.7;

  for (let y = 0; y < ph; y += 1) {
    for (let x = 0; x < pw; x += 1) {
      const i = (y * pw + x) * 4;
      const s = rim(
        (x + 0.5) / finalDensity,
        (y + 0.5) / finalDensity,
        w,
        h,
        radius,
      );
      if (s.inset < 0 || s.inset > glowReach) continue;

      const facing = s.nx * lx + s.ny * ly;
      const lit = facing > 0 ? Math.pow(facing, 1.4) : 0;
      const bounce = facing < 0 ? Math.pow(-facing, 2.6) * 0.55 : 0;
      const line = Math.exp(
        -((s.inset - lineCenter) * (s.inset - lineCenter)) / (2 * lineSigma * lineSigma),
      );
      const glow = Math.pow(1 - s.inset / glowReach, 3) * 0.14;
      const aa = clamp(s.inset * finalDensity + 0.5, 0, 1);
      const alpha = clamp(((0.1 + lit + bounce) * line * 0.9 + (0.2 + lit) * glow) * strength, 0, 1) * aa;

      if (alpha > 0.004) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = alpha * 255;
      }
    }
  }

  return { width: pw, height: ph, data };
}
