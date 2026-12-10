import sharp from 'sharp';

export class SharpTransformer {
  async transform(
    input: Uint8Array,
    settings: { width: number; height: number; format: 'webp' | 'png' | 'jpeg' },
  ) {
    if (
      !(input instanceof Uint8Array) ||
      input.byteLength < 1 ||
      input.byteLength > 20 * 1024 * 1024 ||
      ![settings.width, settings.height].every(
        (value) => Number.isSafeInteger(value) && value >= 1 && value <= 8192,
      ) ||
      !['webp', 'png', 'jpeg'].includes(settings.format)
    )
      throw Error('Invalid image transformation request');
    return sharp(input, { limitInputPixels: 20_000_000, animated: false, failOn: 'error' })
      .rotate()
      .resize(settings.width, settings.height, { fit: 'inside', withoutEnlargement: true })
      .toFormat(settings.format)
      .toBuffer();
  }
}
