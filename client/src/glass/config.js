/**
 * Thông số mặc định của vật liệu Liquid Glass.
 * Chỉnh ở đây sau khi đã thử bằng /glass-lab — không hard-code trong component.
 */
export const DEFAULT_GLASS_OPTICS = Object.freeze({
  bezel: 27,
  refraction: 50,
  dispersion: 0.1,
  ior: 1.5,
  profile: 'squircle',
  specular: 0.65,
  lightAngle: 0,
});

/** Nút nhỏ, icon button, chip: viền mỏng và lực khúc xạ nhẹ hơn. */
export const SMALL_GLASS_OPTICS = Object.freeze({
  bezel: 12,
  refraction: 16,
  dispersion: 0,
  specular: 0.6,
});

/** Thanh điều hướng ngang / header dính trên cùng. */
export const BAR_GLASS_OPTICS = Object.freeze({
  bezel: 20,
  refraction: 32,
  dispersion: 0,
  specular: 0.55,
});

/** Bottom navigation trên mobile. */
export const BOTTOM_NAV_GLASS_OPTICS = Object.freeze({
  bezel: 14,
  refraction: 20,
  dispersion: 0,
  specular: 0.5,
});

export const GLASS_PROFILES = Object.freeze(['squircle', 'circle']);
