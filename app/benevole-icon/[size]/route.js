import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { createElement } from 'react';

export async function GET(request, { params }) {
  const { size } = await params;
  if (!['180', '192', '512'].includes(size)) return new Response(null, { status: 404 });

  const n = Number(size);
  const maskable = new URL(request.url).searchParams.has('maskable');
  // The pin occupies the first 100 × 119 units of the 374 × 119 Kelpost logo.
  // Show just that part of the original artwork, with room for Android's circular mask.
  const scale = n * (maskable ? 0.75 : 0.8) / 119;
  const logo = await readFile(join(process.cwd(), 'assets', 'kelpost-logo.svg'));
  const icon = createElement('div', {
    style: { display: 'flex', width: n, height: n, alignItems: 'center', justifyContent: 'center', background: '#FCFE47' },
  }, createElement('div', {
    style: { display: 'flex', overflow: 'hidden', width: 100 * scale, height: 119 * scale },
  }, createElement('img', {
    src: 'data:image/svg+xml;base64,' + logo.toString('base64'),
    width: 374 * scale, height: 119 * scale, style: { flexShrink: 0 },
  })));

  return new ImageResponse(icon, { width: n, height: n });
}
