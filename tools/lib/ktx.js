import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';

const imageDecoder = async (buffer) => {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};

// kind: color (sRGB), data (roughness and similar) or normal
export async function toKTX2(png, kind, { quality = 160, sharpNormal = false } = {}) {
  const isUASTC = kind === 'normal' && sharpNormal;
  return encodeToKTX2(new Uint8Array(png), {
    imageDecoder,
    isUASTC,
    generateMipmap: true,
    isPerceptual: kind === 'color',
    isSetKTX2SRGBTransferFunc: kind === 'color',
    isNormalMap: kind === 'normal',
    qualityLevel: quality,
    compressionLevel: 2,
    needSupercompression: isUASTC,
    enableRDO: isUASTC,
    rdoQualityLevel: 1.5,
  });
}
