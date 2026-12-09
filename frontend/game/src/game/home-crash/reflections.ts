import { DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, RGBAFormat } from 'three';

/** Linear HDR radiance for the PBR reflections only; never replace the home illustration. */
export function createCityReflections() {
  const width = 512, height = width / 2;
  const pixels = new Uint16Array(width * height * 4);
  const half = DataUtils.toHalfFloat;
  for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width, azimuth = u * 2 * Math.PI;
    // Broken roof line against an overcast sky. Coarse masses survive roughness
    // filtering on paint; small lit windows remain mainly in the cockpit glass.
    const block = Math.floor(u * 36);
    const roof = 0.025 + 0.19 * Math.cos(block * 2.41) ** 6 + 0.055 * Math.sin(azimuth * 3);
    const gap = (u * 36) % 1 < 0.08;
    const facing = 0.5 + 0.5 * Math.cos(azimuth + 0.4);
    for (let y = 0; y < height; y++) {
      const altitude = ((y + 0.5) / height - 0.5) * Math.PI;
      const sky = Math.max(0, Math.min(1, (altitude - (gap ? 0 : roof)) * 55));
      const clouds = 0.58 + 0.16 * Math.cos(azimuth * 2 + altitude * 9) + 0.12 * Math.cos(azimuth * 5 - altitude * 12);
      const opening = Math.exp(-((1 - facing) * 12 + (altitude - 0.52) ** 2 * 20));
      const daylight = sky * (clouds + 3.9 * opening);
      const window = !gap && altitude > -0.14 && altitude < roof - 0.018 && (u * 216) % 1 < 0.40
        && Math.cos(altitude * 170) > 0.35 && Math.sin(block * 7 + Math.floor(altitude * 27)) > 0.1;
      const warm = window ? 0.82 : 0.11 * Math.exp(-((altitude + 0.12) ** 2 * 48)) * (1 - facing);
      const i = (y * width + x) * 4;
      pixels[i] = half(0.029 + daylight * 0.76 + warm);
      pixels[i + 1] = half(0.038 + daylight * 0.89 + warm * 0.58);
      pixels[i + 2] = half(0.049 + daylight + warm * 0.30);
      pixels[i + 3] = 0x3c00; // 1 in binary16
    }
  }
  const texture = new DataTexture(pixels, width, height, RGBAFormat, HalfFloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  return texture;
}
