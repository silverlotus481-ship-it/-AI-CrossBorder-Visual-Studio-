import path from 'node:path';
import sharp from 'sharp';
import type { ImageInputFile } from './chatgpt2api.js';

function isPngMagic(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  );
}

function isJpegMagic(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function replaceExt(filename: string, newExt: string): string {
  const parsed = path.parse(filename || 'image.png');
  return `${parsed.name || 'image'}${newExt}`;
}

/**
 * Ensures any uploaded/reference image (AVIF, WebP, HEIC, GIF, TIFF, etc.)
 * is converted into standard PNG or JPEG that Go's standard image.Decode in chatgpt2api supports.
 */
export async function ensureCompatibleImage(
  buffer: Buffer,
  filename: string,
  _mimeType?: string
): Promise<ImageInputFile> {
  if (isPngMagic(buffer)) {
    return {
      buffer,
      filename: replaceExt(filename, '.png'),
      mimeType: 'image/png',
    };
  }
  if (isJpegMagic(buffer)) {
    return {
      buffer,
      filename: replaceExt(filename, '.jpg'),
      mimeType: 'image/jpeg',
    };
  }

  const converted = await sharp(buffer).rotate().png().toBuffer();
  return {
    buffer: converted,
    filename: replaceExt(filename, '.png'),
    mimeType: 'image/png',
  };
}
