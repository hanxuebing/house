import { DataTexture, EquirectangularReflectionMapping, FloatType, RGBAFormat } from 'three';

/** A soft, cold sky above a broken skyline, reflected only in the model. */
export function createCityReflections() {
  const width = 192, height = 96;
  const pixels = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const altitude = (0.5 - y / (height - 1)) * Math.PI;
    for (let x = 0; x < width; x++) {
      const azimuth = x * 2 * Math.PI / width;
      const skyline = 0.025 + 0.055 * Math.cos(azimuth * 11) ** 8 + 0.045 * Math.cos(azimuth * 17) ** 6;
      const sky = Math.max(0, Math.min(1, (altitude - skyline) * 15));
      const clouds = 0.63 + 0.19 * Math.cos(azimuth * 2 + altitude * 9) + 0.15 * Math.cos(azimuth * 5 - altitude * 12);
      const opening = Math.exp(-((Math.cos(azimuth + 0.28) - 1) ** 2 * 18 + (altitude - 0.73) ** 2 * 15));
      const warm = Math.exp(-((Math.cos(azimuth - 2.1) - 1) ** 2 * 23 + (altitude + 0.15) ** 2 * 85));
      const index = (y * width + x) * 4;
      const light = sky * (clouds * 0.42 + opening * 1.23);
      pixels[index] = 0.026 + light * 0.73 + warm * 0.13;
      pixels[index + 1] = 0.035 + light * 0.88 + warm * 0.08;
      pixels[index + 2] = 0.045 + light * 1.06 + warm * 0.042;
      pixels[index + 3] = 1;
    }
  }
  const texture = new DataTexture(pixels, width, height, RGBAFormat, FloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.flipY = true;
  texture.needsUpdate = true;
  return texture;
}
