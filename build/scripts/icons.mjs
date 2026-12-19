/*
 * OpenGeo — Open dynamic geometry application
 * Copyright (C) 2026 Jan Willemson
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

// Generates the desktop app icons (resources/icon.png and resources/icon.ico)
// from the UI favicon (packages/ui/public/favicon.svg). Run once after
// changing the favicon; the generated files are committed to the repository
// so packaging does not need sharp/png-to-ico at build time.
//
// Usage: npm run icons --workspace=desktop

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const here = dirname(fileURLToPath(import.meta.url));
const resourcesDir = join(here, '..', 'resources');
const faviconPath = join(here, '..', '..', 'packages', 'ui', 'public', 'favicon.svg');

const SIZE = 1024; // Master canvas size.
const BOLT_WIDTH = 704; // Logo width on the master canvas (~69%).
const BACKGROUND = '#1b1230'; // Dark violet that complements the bolt (#863bff).

// The favicon is 48 px wide; SVGs rasterise at 96 dpi by default, so boost
// the density to render the master canvas sharply.
const density = Math.ceil((96 * SIZE) / 48);

const favicon = readFileSync(faviconPath);
const bolt = await sharp(favicon, { density })
  .resize(BOLT_WIDTH) // Preserves the 48:46 aspect ratio.
  .png()
  .toBuffer();

const boltMeta = await sharp(bolt).metadata();
const left = Math.round((SIZE - boltMeta.width) / 2);
const top = Math.round((SIZE - boltMeta.height) / 2);

const master = await sharp({
  create: { width: SIZE, height: SIZE, channels: 4, background: BACKGROUND },
})
  .composite([{ input: bolt, left, top }])
  .png()
  .toBuffer();

mkdirSync(resourcesDir, { recursive: true });

// Linux: a 512×512 PNG (used by AppImage and deb).
writeFileSync(
  join(resourcesDir, 'icon.png'),
  await sharp(master).resize(512).png().toBuffer(),
);

// Windows: a multi-size ICO (16–256 px).
const icoSizes = [256, 128, 64, 48, 32, 24, 16];
const pngs = [];
for (const size of icoSizes) {
  pngs.push(await sharp(master).resize(size).png().toBuffer());
}
writeFileSync(join(resourcesDir, 'icon.ico'), await pngToIco(pngs));

console.log(
  `Wrote resources/icon.png (512×512) and resources/icon.ico (${icoSizes.join(', ')} px)`,
);