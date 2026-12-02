import sharp from 'sharp';

export class SharpTransformer {
  async transform(
    input: Uint8Array,
    settings: { width: number; height: number; format: 'webp' | 'png' | 'jpeg' },
  ) {
    return sharp(input, { limitInputPixels: 20_000_000, animated: false, failOn: 'error' })
      .rotate()
      .resize(settings.width, settings.height, { fit: 'inside', withoutEnlargement: true })
      .toFormat(settings.format)
      .toBuffer();
  }
}
