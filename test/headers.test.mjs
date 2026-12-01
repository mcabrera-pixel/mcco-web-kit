// Pruebas de mcco-headers: el Cache-Control que recibe cada tipo de archivo cuando Cloudflare Pages aplica el _headers
// generado. Pages aplica en orden todas las reglas cuya ruta calza; si una regla posterior vuelve a fijar un encabezado
// ya fijado, junta los valores con coma, y «! Nombre» suelta el que fijó una regla anterior
// (developers.cloudflare.com/pages/configuration/headers). El 1-dic, /_astro/*.css y .js de as-built.cl salían con
// «public, max-age=31536000, immutable, public, max-age=3600, must-revalidate»: calzaban /_astro/* y /*.css o /*.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HEADERS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'headers.mjs');

function generar() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcco-headers-'));
  try {
    fs.writeFileSync(path.join(dir, 'site.yaml'),
      'key: prueba\nname: Prueba\ndomain: https://prueba.example\ndescription: Sitio de prueba de mcco-headers.\nrole: corporativa\ncloudflare:\n  project: prueba\n');
    execFileSync(process.execPath, [HEADERS], { cwd: dir, encoding: 'utf8' });
    return fs.readFileSync(path.join(dir, 'public', '_headers'), 'utf8');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Reglas del _headers en orden: { ruta, fijar: [[nombre, valor]], soltar: [nombre] }. */
function reglas(texto) {
  const lista = [];
  for (const linea of texto.split('\n')) {
    if (!linea.trim() || linea.trim().startsWith('#')) continue;
    if (!/^\s/.test(linea)) { lista.push({ ruta: linea.trim(), fijar: [], soltar: [] }); continue; }
    const l = linea.trim();
    if (l.startsWith('!')) lista.at(-1).soltar.push(l.slice(1).trim().toLowerCase());
    else { const i = l.indexOf(':'); lista.at(-1).fijar.push([l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim()]); }
  }
  return lista;
}

/** Encabezados que Pages entrega para una ruta: reglas que calzan, en orden; «*» calza cualquier tramo. */
function aplicar(lista, ruta) {
  const out = new Map();
  const fijados = new Set();
  for (const r of lista) {
    const re = new RegExp('^' + r.ruta.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
    if (!re.test(ruta)) continue;
    for (const n of r.soltar) out.delete(n);
    for (const [n, v] of r.fijar) {
      out.set(n, fijados.has(n) && out.has(n) ? `${out.get(n)}, ${v}` : v);
      fijados.add(n);
    }
  }
  return out;
}

const lista = reglas(generar());
const cache = (ruta) => aplicar(lista, ruta).get('cache-control');

test('/_astro/ con hash: un solo Cache-Control inmutable, también en .css y .js', () => {
  for (const ruta of ['/_astro/Sitio.CJeqwI6q.css', '/_astro/Cotizador.D5DOcKQq.js', '/_astro/inter-latin-wght-normal.Dx4kXJAl.woff2']) {
    assert.equal(cache(ruta), 'public, max-age=31536000, immutable', ruta);
  }
});

test('CSS y JS sin hash fuera de /_astro/: 1 hora, como antes', () => {
  assert.equal(cache('/js/medicion.js'), 'public, max-age=3600, must-revalidate');
  assert.equal(cache('/estandar/styles/estandar.css'), 'public, max-age=3600, must-revalidate');
});

test('HTML, /assets/ y archivos SEO conservan su Cache-Control', () => {
  assert.equal(cache('/blog/articulo.html'), 'no-cache, must-revalidate');
  assert.equal(cache('/assets/images/foto.webp'), 'public, max-age=86400, must-revalidate');
  assert.equal(cache('/robots.txt'), 'public, max-age=86400');
});
