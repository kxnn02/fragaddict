import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { ImageFraming } from '@/domain/catalog';
import type { PublicShelfFragrance } from '@/domain/shelf';

export const OG_STONE_PLINTH_HEX = '#ECEAE4';

const STAGE_BG = {
  r: 236,
  g: 234,
  b: 228,
} as const;

export type OgFontSpec = {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 500 | 600 | 700;
  style: 'normal';
};

export type PreparedOgBottleAsset = {
  dataUri: string;
  width: number;
  height: number;
  framing: ImageFraming;
};

let fontsPromise: Promise<OgFontSpec[]> | null = null;
const assetCache = new Map<string, PreparedOgBottleAsset>();

function toExactArrayBuffer(buf: Buffer): ArrayBuffer {
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  return copy.buffer;
}

export function loadOgFonts(): Promise<OgFontSpec[]> {
  if (!fontsPromise) {
    const fontsDir = path.join(process.cwd(), 'src', 'assets', 'fonts');
    const pending: Promise<OgFontSpec[]> = Promise.all([
      fs.readFile(path.join(fontsDir, 'Baskervville-Regular.ttf')),
      fs.readFile(path.join(fontsDir, 'HankenGrotesk-Regular.ttf')),
      fs.readFile(path.join(fontsDir, 'HankenGrotesk-Medium.ttf')),
      fs.readFile(path.join(fontsDir, 'HankenGrotesk-SemiBold.ttf')),
      fs.readFile(path.join(fontsDir, 'HankenGrotesk-Bold.ttf')),
    ])
      .then(([baskervville, hk400, hk500, hk600, hk700]): OgFontSpec[] => [
        {
          name: 'Baskervville',
          data: toExactArrayBuffer(baskervville),
          weight: 400,
          style: 'normal',
        },
        {
          name: 'Hanken Grotesk',
          data: toExactArrayBuffer(hk400),
          weight: 400,
          style: 'normal',
        },
        {
          name: 'Hanken Grotesk',
          data: toExactArrayBuffer(hk500),
          weight: 500,
          style: 'normal',
        },
        {
          name: 'Hanken Grotesk',
          data: toExactArrayBuffer(hk600),
          weight: 600,
          style: 'normal',
        },
        {
          name: 'Hanken Grotesk',
          data: toExactArrayBuffer(hk700),
          weight: 700,
          style: 'normal',
        },
      ])
      .catch((error) => {
        fontsPromise = null;
        throw error;
      });
    fontsPromise = pending;
    return pending;
  }

  return fontsPromise;
}

function resolveSafeBottlePath(imageUrl: string): string | null {
  if (!imageUrl.startsWith('/bottles/')) {
    return null;
  }

  const relativeName = imageUrl.slice('/bottles/'.length);
  if (!relativeName || relativeName.includes('..') || relativeName.includes('\0')) {
    return null;
  }

  const bottlesDir = path.resolve(process.cwd(), 'public', 'bottles');
  const resolvedPath = path.resolve(bottlesDir, relativeName);
  if (!resolvedPath.startsWith(`${bottlesDir}${path.sep}`)) {
    return null;
  }

  return resolvedPath;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function applyGainAndContrast(value: number, gain: number, contrast: number): number {
  return clampByte((value * gain - 128) * contrast + 128);
}

function cropRgbaBuffer(
  data: Buffer,
  srcWidth: number,
  minX: number,
  minY: number,
  cropWidth: number,
  cropHeight: number,
): Buffer {
  const out = Buffer.allocUnsafe(cropWidth * cropHeight * 4);
  const srcStride = srcWidth * 4;
  const dstStride = cropWidth * 4;

  for (let row = 0; row < cropHeight; row += 1) {
    const srcOffset = (minY + row) * srcStride + minX * 4;
    const dstOffset = row * dstStride;
    data.copy(out, dstOffset, srcOffset, srcOffset + dstStride);
  }

  return out;
}

/**
 * Prepares local bottle photography for Satori (`next/og`), which does not
 * implement CSS `mix-blend-mode: multiply`. White/near-white studio JPEGs are
 * white-point normalized, multiplied onto Stone Plinth (`#ECEAE4`), and tightly
 * trimmed so every bottle base stands flush on the limestone ledge.
 */
export async function prepareOgBottleAsset(
  fragrance: Pick<
    PublicShelfFragrance,
    'imageUrl' | 'imageFraming' | 'imageSoftBg' | 'imageWidePad'
  >,
): Promise<PreparedOgBottleAsset | null> {
  if (!fragrance.imageUrl || fragrance.imageFraming === 'typographic') {
    return null;
  }

  const resolvedPath = resolveSafeBottlePath(fragrance.imageUrl);
  if (!resolvedPath) {
    return null;
  }

  const cacheKey = `${resolvedPath}|${fragrance.imageFraming}|${fragrance.imageSoftBg}`;
  const cached = assetCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  let fileBuf: Buffer;
  try {
    fileBuf = await fs.readFile(resolvedPath);
  } catch {
    return null;
  }

  let prepared: PreparedOgBottleAsset;

  if (fragrance.imageFraming === 'cover') {
    const coverBuf = await sharp(fileBuf)
      .resize(292, 424, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 88 })
      .toBuffer();

    prepared = {
      dataUri: `data:image/jpeg;base64,${coverBuf.toString('base64')}`,
      width: 146,
      height: 212,
      framing: 'cover',
    };
  } else if (fragrance.imageFraming === 'png') {
    const { data, info } = await sharp(fileBuf)
      .trim()
      .resize({ width: 360, height: 470, fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 8 })
      .toBuffer({ resolveWithObject: true });

    prepared = {
      dataUri: `data:image/png;base64,${data.toString('base64')}`,
      width: info.width,
      height: info.height,
      framing: 'png',
    };
  } else {
    const { data, info } = await sharp(fileBuf)
      .resize({ width: 380, height: 480, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width, height } = info;
    const cornerOffsets = [
      0,
      (width - 1) * 4,
      (height - 1) * width * 4,
      ((height - 1) * width + (width - 1)) * 4,
    ];

    let bgR = 255;
    let bgG = 255;
    let bgB = 255;
    for (const offset of cornerOffsets) {
      bgR = Math.min(bgR, data[offset]);
      bgG = Math.min(bgG, data[offset + 1]);
      bgB = Math.min(bgB, data[offset + 2]);
    }

    const minCorner = Math.min(bgR, bgG, bgB);
    const maxCorner = Math.max(bgR, bgG, bgB);
    const isNeutralStudioPaper = minCorner >= 220 && maxCorner - minCorner <= 20;

    const baseBrightness = fragrance.imageSoftBg ? 1.1 : 1.05;
    const contrast = fragrance.imageSoftBg ? 1.1 : 1.06;

    const gainR = isNeutralStudioPaper
      ? Math.min(1.18, Math.max(baseBrightness, 255 / Math.max(bgR - 4, 200)))
      : baseBrightness;
    const gainG = isNeutralStudioPaper
      ? Math.min(1.18, Math.max(baseBrightness, 255 / Math.max(bgG - 4, 200)))
      : baseBrightness;
    const gainB = isNeutralStudioPaper
      ? Math.min(1.18, Math.max(baseBrightness, 255 / Math.max(bgB - 4, 200)))
      : baseBrightness;

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        const r = applyGainAndContrast(data[idx], gainR, contrast);
        const g = applyGainAndContrast(data[idx + 1], gainG, contrast);
        const b = applyGainAndContrast(data[idx + 2], gainB, contrast);

        const outR = Math.round((r * STAGE_BG.r) / 255);
        const outG = Math.round((g * STAGE_BG.g) / 255);
        const outB = Math.round((b * STAGE_BG.b) / 255);

        data[idx] = outR;
        data[idx + 1] = outG;
        data[idx + 2] = outB;
        data[idx + 3] = 255;

        if (
          Math.abs(outR - STAGE_BG.r) > 4 ||
          Math.abs(outG - STAGE_BG.g) > 4 ||
          Math.abs(outB - STAGE_BG.b) > 4
        ) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    const hasBounds = maxX >= minX && maxY >= minY;
    const cropMinX = hasBounds ? minX : 0;
    const cropMinY = hasBounds ? minY : 0;
    const cropWidth = hasBounds ? maxX - minX + 1 : width;
    const cropHeight = hasBounds ? maxY - minY + 1 : height;

    const croppedBuf = hasBounds
      ? cropRgbaBuffer(data, width, cropMinX, cropMinY, cropWidth, cropHeight)
      : data;

    const pngBuf = await sharp(croppedBuf, {
      raw: { width: cropWidth, height: cropHeight, channels: 4 },
    })
      .png({ compressionLevel: 8 })
      .toBuffer();

    prepared = {
      dataUri: `data:image/png;base64,${pngBuf.toString('base64')}`,
      width: cropWidth,
      height: cropHeight,
      framing: 'cutout',
    };
  }

  assetCache.set(cacheKey, prepared);
  return prepared;
}
