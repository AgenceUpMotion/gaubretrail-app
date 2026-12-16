import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { validate } from '../../../domain.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href : 'playwright');
const output = fileURLToPath(new URL('.', import.meta.url));
const application = new URL(process.env.KELPOST_VISUAL_ORIGIN || 'http://localhost:3000');
const reference = execFileSync('tar', [
  '-xOf', 'docs/design/kelpost-reference-ui-codex.zip',
  'kelpost-reference-ui/reference/kelpost-demo-organisateur.html',
], { encoding: 'utf8' });

const fontStyles = [
  "@font-face{font-family:Inter;src:url('/fonts/inter.woff2');font-weight:100 900}",
  ...[700, 800, 900].map(weight => `@font-face{font-family:Nunito;src:url('/fonts/nunito-${weight}.woff2');font-weight:${weight}}`),
].join('\n');
const referenceHtml = reference.replace(/<link[^>]*fonts\.googleapis\.com[^>]*>/, '')
  .replace('</head>', `<style>${fontStyles}</style></head>`);

function fixture() {
  const editionId = 'winter-audit';
  const center = [0.78, 45.46];
  const edition = {
    id: editionId, season: 'winter', year: 2027, name: 'Hiver #3', date: '2027-03-06', site: 'La Rochebeaucourt',
    lng: center[0], lat: center[1], registration: 'draft',
  };
  const courses = [
    { id: 'course10', name: '10 km', distance: 10, color: '#e55b97' },
    { id: 'course20', name: '20 km', distance: 20, color: '#27886f' },
  ].map(course => ({ ...course, editionId, visible: true, source: `./data/routes/${course.distance}.geojson` }));
  const posts = [
    ['12', 'Carrefour du Bois', 2, 2, -.005, .004],
    ['18', 'La Grande Haie', 3, 2, .002, .006],
    ['23', 'Ravito des Chênes', 2, 1, .008, .003],
    ['4', 'Zone de départ', 1, 1, -.009, -.004],
    ['29', 'Sentier de la Vallée', 1, 0, .011, -.003],
    ['7', 'Parking des Tourelles', 1, 1, -.004, -.007],
    ['34', 'Arrivée', 1, 1, 0, -.007],
    ['41', 'Fermeture de parcours', 2, 2, .006, -.003],
    ['42', 'Traversée des Érables', 2, 0, .004, .001],
    ['43', 'Retour du matériel', 2, 0, .001, -.008],
  ].map(([number, name, required, count, x, y], i) => ({
    id: `post${i}`, editionId, number, name, required, count, lng: center[0] + x, lat: center[1] + y,
    courseIds: [i === 0 ? 'course10' : 'course20'], date: edition.date, start: '08:00', end: '13:00',
  }));
  const volunteers = Array.from({ length: 12 }, (_, i) => ({
    id: `v${i}`, firstName: ['Robin', 'Sacha', 'Emma'][Math.max(0, i - 9)],
    lastName: i < 9 ? `Essai ${i + 1}` : ['Garcia', 'Dubois', 'Thomas'][i - 9],
    active: true, publicVisible: false, editionIds: [editionId], applicationPending: i === 11,
    role: i === 9 ? 'Serre-file' : 'Disponible',
  }));
  let index = 0;
  const assignments = posts.flatMap(post => Array.from({ length: post.count }, () => ({
    id: `a${index}`, volunteerId: `v${index++}`, postId: post.id, editionId,
    date: post.date, start: post.start, end: post.end,
  })));
  return {
    state: {
      schemaVersion: 3, editions: [edition], courses, posts, volunteers, assignments,
      aidStations: [{ id: 'aid', editionId, name: 'Ravito des Chênes', postId: 'post2', number: '23', start: '08:45', end: '12:45' }],
      operations: { [editionId]: {
        signs: [{ id: 'panneau', name: 'Panneau bifurcation 10 / 20 km', date: '2027-03-05', lng: .78, lat: 45.46 }],
        markingSections: [{ id: 'section', name: 'Traversée de route', status: 'marked', date: '2027-03-05' }],
        brushZones: [],
      } },
      mapElements: [], owners: [], parcels: [], equipment: [], equipmentTypes: [], providerTypes: [], providers: [], messages: [],
      settings: { association: { name: 'Gaubre’Trail', contact: 'organisation@example.test' } },
    },
    trace(course) {
      const positions = course === 'course10'
        ? [[-.009, -.004], [-.008, .003], [-.005, .004], [0, .002], [0, -.007], [-.009, -.004]]
        : [[-.009, -.004], [-.006, .006], [.002, .006], [.008, .003], [.011, -.003], [.006, -.003], [0, -.007], [-.009, -.004]];
      return { type: 'FeatureCollection', features: [{
        type: 'Feature', properties: {}, geometry: {
          type: 'LineString', coordinates: positions.map(([x, y]) => [center[0] + x, center[1] + y, 100]),
        },
      }] };
    },
  };
}

async function routeFixture(page) {
  let { state, trace } = fixture();
  validate(state);
  let revision = 1;
  await page.route('http://kelpost-reference.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: referenceHtml });
    const font = path.includes('/inter.') ? '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'
      : `@fontsource/nunito/files/nunito-latin-${path.match(/\d+/)[0]}-normal.woff2`;
    return route.fulfill({ path: `node_modules/${font}`, contentType: 'font/woff2' });
  });
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/state' && route.request().method() === 'PUT') {
      const next = route.request().postDataJSON();
      validate(next);
      state = next;
      return route.fulfill({ json: { revision: ++revision } });
    }
    const data = {
      session: { admin: true, configured: true, user: { name: 'Organisation', role: 'admin' },
        capabilities: ['applications', 'conversations', 'accounts', 'clubs', 'audit', 'backups'] },
      state: { state, revision },
      applications: { applications: [{ id: 'application', status: 'pending' }] },
      'course-trace': trace(url.searchParams.get('courseId')),
    }[url.pathname.slice(5)];
    return route.fulfill(data ? { json: data } : { status: 404, json: { error: 'Indisponible dans le jeu de test' } });
  });
  await page.route('https://tiles.openfreemap.org/styles/liberty', route => route.fulfill({
    json: { version: 8, sources: {}, layers: [{ id: 'base', type: 'background', paint: { 'background-color': '#dfe9d7' } }] },
  }));
  return () => revision;
}

async function observe(page, kind) {
  return page.evaluate(async referencePage => {
    const fonts = [['Nunito', [700, 800, 900]], [referencePage ? 'Inter' : 'Inter Variable', [400, 500, 600, 700, 800]]];
    for (const [family, weights] of fonts) for (const weight of weights) {
      const faces = await document.fonts.load(`${weight} 16px "${family}"`);
      if (!faces.length) throw Error(`Police absente : ${family} ${weight}`);
    }
    await document.fonts.ready;
    const selectors = [
      ['sidebar', '.sidebar', '.kp-desktop-side'], ['topbar', '.topbar', '.kp-topbar'],
      ['title', '.page-title', '.kp-page-title'], ['workflow', '.v4-band', '.kp-v4-band'],
      ['metrics', '.grid4', '.kp-grid4'], ['cards', '.main > .grid2', '.kp-field-grid'],
      ['map', '.mini-map', '.kp-mini-map'],
    ];
    const geometry = Object.fromEntries(selectors.map(([name, prototype, application]) => {
      const element = document.querySelector(referencePage ? prototype : application);
      const { x, y, width, height } = element.getBoundingClientRect();
      return [name, { x, y, width, height }];
    }));
    return { geometry, fonts, zoom: visualViewport.scale };
  }, kind === 'prototype');
}

async function compare(size, width, height) {
  const ref = `${output}${size}-prototype.png`;
  const app = `${output}${size}-apres.png`;
  const [a, b] = await Promise.all([ref, app].map(file => sharp(file).removeAlpha().raw().toBuffer()));
  const delta = Buffer.alloc(a.length);
  let changed = 0;
  for (let i = 0; i < a.length; i += 3) {
    const difference = Math.max(...[0, 1, 2].map(channel => Math.abs(a[i + channel] - b[i + channel])));
    changed += Number(difference > 10);
    delta[i] = Math.max(Math.round(a[i] * .18), difference);
    delta[i + 1] = Math.round(a[i + 1] * .18);
    delta[i + 2] = Math.round(a[i + 2] * .18);
  }
  await Promise.all([
    sharp({ create: { width: width * 2 + 8, height, channels: 3, background: '#686868' } })
      .composite([{ input: ref, left: 0, top: 0 }, { input: app, left: width + 8, top: 0 }])
      .png().toFile(`${output}${size}-comparatif.png`),
    sharp(delta, { raw: { width, height, channels: 3 } }).png().toFile(`${output}${size}-differences.png`),
  ]);
  return Math.round(1000 * changed / (width * height)) / 10;
}

const browser = await chromium.launch({ args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = {};
try {
  for (const [size, width, height, dark] of [['desktop', 1440, 1000, false], ['mobile', 390, 844, false], ['sombre', 1440, 1000, true]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: 'light' });
    const page = await context.newPage();
    const revision = await routeFixture(page);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const result = {};
    for (const [kind, url, title, themeSelector] of [
      ['prototype', 'http://kelpost-reference.test/#dashboard', '.page-title h1', '.topbar [data-action="theme"]'],
      ['apres', new URL('/?admin=1', application).href, '.kp-page-title h1', '.kp-topbar [data-theme-toggle]'],
    ]) {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.locator(title).waitFor();
      if (dark) await page.locator(themeSelector).click();
      await page.addStyleTag({ content: 'nextjs-portal {display:none !important}' });
      if (kind === 'apres') {
        await page.locator('.kp-map-host .maplibregl-canvas').waitFor();
        await page.locator('.kp-map-legend').getByText('20 km').waitFor();
        assert.equal(await page.locator('.kp-map-post').count(), 10);
      }
      result[kind] = await observe(page, kind);
      assert.equal(result[kind].zoom, 1);
      await page.screenshot({ path: `${output}${size}-${kind}.png`, animations: 'disabled' });
    }
    const areas = ['topbar', 'title', 'workflow', 'metrics', 'cards', 'map'];
    if (width === 1440) areas.unshift('sidebar');
    for (const area of areas) {
      assert.deepEqual(result.apres.geometry[area], result.prototype.geometry[area], `${size} · ${area}`);
    }
    if (size === 'mobile') {
      const menu = page.getByRole('dialog', { name: 'Menu organisateur' });
      await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
      await menu.getByRole('button', { name: 'Vue d’ensemble', exact: true }).waitFor();
      await page.screenshot({ path: `${output}mobile-menu.png` });
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
      await page.locator('.kp-mobile-menu[aria-expanded="false"]').waitFor();
      await page.locator('.kp-terrain').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${output}mobile-terrain.png` });
      await page.getByRole('button', { name: 'Ouvrir la carte terrain' }).click();
      await page.locator('#map .maplibregl-canvas').waitFor();
      await page.locator('#mapLoadNotice').waitFor({ state: 'hidden' });
    }
    if (size === 'desktop') {
      await page.getByRole('button', { name: 'Ajouter un bénévole' }).click();
      const form = page.getByRole('dialog', { name: 'Ajouter un bénévole' });
      assert.equal(await form.locator('.modal-header').evaluate(header => getComputedStyle(header).paddingTop), '23px');
      await form.getByLabel('Prénom *').fill('Camille');
      await form.getByLabel('Nom *', { exact: true }).fill('Essai');
      await page.screenshot({ path: `${output}desktop-formulaire.png` });
      await form.getByRole('button', { name: 'Enregistrer' }).click();
      await form.waitFor({ state: 'hidden' });
      assert.equal(revision(), 2);
      await page.getByText('Camille Essai').waitFor();
      await page.getByRole('button', { name: 'Gérer le poste La Grande Haie' }).click();
      await page.locator('#orgDialog[open]').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('#orgDialog').waitFor({ state: 'hidden' });
      await page.locator('.kp-v4-step').filter({ hasText: 'Parcours' }).click();
      await page.locator('#organization:not(.overview-open) #orgContent').getByRole('button', { name: 'Importer une trace' }).first().waitFor();
    }
    assert.deepEqual(errors, []);
    report[size] = { ...result, pixelsDifferentPercent: await compare(size, width, height) };
    await context.close();
  }
} finally {
  await browser.close();
}
writeFileSync(`${output}mesures.json`, JSON.stringify(report, null, 2) + '\n');
for (const size of Object.keys(report)) {
  const previous = `${output}${size}-avant.png`;
  try { readFileSync(previous); }
  catch { continue; }
  console.log(`${size} · captures avant, référence et application disponibles · ${report[size].pixelsDifferentPercent}% de pixels différents`);
}
