import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

/**
 * Gera os ícones PNG do PWA a partir da identidade vetorial do FlowBoard.
 *
 * Os PNGs são artefatos reproduzíveis e ficam fora do Git: o repositório
 * guarda apenas este script em texto. A geração usa somente APIs nativas
 * do Node.js (fs, path, url e zlib), sem dependências adicionais.
 */

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = path.join(projectRoot, 'public', 'icons');
const supersample = 4;

const colors = {
  background: [0x6d, 0x28, 0xd9],
  firstColumn: [0xff, 0xff, 0xff],
  secondColumn: [0xc4, 0xb5, 0xfd],
  thirdColumn: [0x5e, 0xea, 0xd4],
};

// Mesma composição de public/favicon.svg, em coordenadas de um viewBox 64x64.
const columns = [
  { x: 12, y: 14, width: 10, height: 36, radius: 3, color: colors.firstColumn },
  { x: 27, y: 14, width: 10, height: 24, radius: 3, color: colors.secondColumn },
  { x: 42, y: 14, width: 10, height: 30, radius: 3, color: colors.thirdColumn },
];

const icons = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-192.png', size: 192, maskable: true },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: false },
];

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  typeBuffer.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 8 + data.length);
  return chunk;
}

function isInsideRoundedRect(x, y, rect) {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  if (x < rect.x || x > right || y < rect.y || y > bottom) return false;

  const nearestX = Math.max(rect.x + rect.radius, Math.min(x, right - rect.radius));
  const nearestY = Math.max(rect.y + rect.radius, Math.min(y, bottom - rect.radius));
  const dx = x - nearestX;
  const dy = y - nearestY;
  return dx * dx + dy * dy <= rect.radius * rect.radius;
}

function colorAt(designX, designY) {
  for (const column of columns) {
    if (isInsideRoundedRect(designX, designY, column)) return column.color;
  }
  return colors.background;
}

function renderRgb(size, maskable) {
  const raw = Buffer.alloc(size * (1 + size * 3));
  // Ícones maskable mantêm a arte dentro da zona segura central de 80%.
  const contentScale = maskable ? 0.8 : 1;
  const contentOffset = (64 - 64 * contentScale) / 2;
  const samplesPerPixel = supersample * supersample;

  for (let pixelY = 0; pixelY < size; pixelY += 1) {
    const rowOffset = pixelY * (1 + size * 3);
    raw[rowOffset] = 0; // PNG filter: None, para saída estável e simples.

    for (let pixelX = 0; pixelX < size; pixelX += 1) {
      let red = 0;
      let green = 0;
      let blue = 0;

      for (let sampleY = 0; sampleY < supersample; sampleY += 1) {
        const normalizedY = (pixelY + (sampleY + 0.5) / supersample) / size;
        const designY = (normalizedY * 64 - contentOffset) / contentScale;

        for (let sampleX = 0; sampleX < supersample; sampleX += 1) {
          const normalizedX = (pixelX + (sampleX + 0.5) / supersample) / size;
          const designX = (normalizedX * 64 - contentOffset) / contentScale;
          const [sampleRed, sampleGreen, sampleBlue] = colorAt(designX, designY);
          red += sampleRed;
          green += sampleGreen;
          blue += sampleBlue;
        }
      }

      const offset = rowOffset + 1 + pixelX * 3;
      raw[offset] = Math.round(red / samplesPerPixel);
      raw[offset + 1] = Math.round(green / samplesPerPixel);
      raw[offset + 2] = Math.round(blue / samplesPerPixel);
    }
  }

  return raw;
}

function encodePng(size, maskable) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // Bits por canal.
  header[9] = 2; // RGB.
  header[10] = 0; // Compressão deflate.
  header[11] = 0; // Filtros padrão.
  header[12] = 0; // Sem entrelaçamento.

  const compressed = deflateSync(renderRgb(size, maskable), { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', header),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

await mkdir(outputDir, { recursive: true });

for (const icon of icons) {
  const destination = path.join(outputDir, icon.file);
  const temporary = `${destination}.tmp`;
  await writeFile(temporary, encodePng(icon.size, icon.maskable));
  await rename(temporary, destination);
}

console.log(`Ícones PWA gerados em ${path.relative(projectRoot, outputDir)} (${icons.length} arquivos).`);
