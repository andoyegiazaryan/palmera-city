// Start screen background and home screen icons, made from the asphalt photo.
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const asphalt = '.cache/polyhaven/asphalt_02/color.jpg';
await mkdir('assets/ui', { recursive: true });
await mkdir('assets/icons', { recursive: true });

await sharp(asphalt).resize(1400, 1400).modulate({ brightness: 1.25, saturation: 0.5 })
  .webp({ quality: 62 }).toFile('assets/ui/asphalt-1.webp');

const play = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect y="404" width="512" height="17" fill="#f0b323"/><rect y="438" width="512" height="17" fill="#f0b323"/>
  <circle cx="256" cy="212" r="150" fill="#ffc52e"/>
  <path d="M210 141c0-12 13-19 23-13l118 71c10 6 10 20 0 26l-118 71c-10 6-23-1-23-13z" fill="#2b2622"/></svg>`);
const base = await sharp(asphalt).extract({ left: 300, top: 300, width: 900, height: 900 })
  .resize(512, 512).modulate({ brightness: 1.3, saturation: 0.5 })
  .composite([{ input: await sharp(play).resize(512, 512).png().toBuffer() }]).png().toBuffer();
for (const size of [180, 192, 512]) {
  await sharp(base).resize(size, size).png({ palette: true, quality: 85 }).toFile(`assets/icons/icon-${size}.png`);
}

// Worn road paint: the dark cracks of the same photo become holes in the paint.
const size = 900;
const grey = await sharp(asphalt).resize(size, size).greyscale().normalise().raw().toBuffer();
const rgba = Buffer.alloc(size * size * 4, 255);
for (let i = 0; i < size * size; i++) {
  rgba[i * 4 + 3] = Math.max(40, Math.min(255, (grey[i] - 28) * 7));
}
await sharp(rgba, { raw: { width: size, height: size, channels: 4 } })
  .webp({ quality: 50, alphaQuality: 60 }).toFile('assets/ui/worn-paint-1.webp');
