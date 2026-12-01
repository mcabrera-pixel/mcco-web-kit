// Pruebas de lib/estandar/subnav.js: cuándo la sub-navegación tiene debajo un bloque negro a todo el ancho.
// seccionBajo(y, rects) recibe la última fila de píxeles de la sub-navegación (bottom − 1) y los rectángulos de los
// bloques [data-std-oscuro]. El borde superior del bloque cuenta y el inferior no.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seccionBajo } from '../lib/estandar/subnav.js';

// Rompe si cambia el criterio del borde: la sub-navegación pasa a oscura justo cuando el bloque llega a su última
// fila y vuelve a clara apenas el bloque termina, sin un píxel de desfase en ningún sentido.
test('seccionBajo: el bloque cuenta desde su borde superior hasta antes del inferior', () => {
  assert.equal(seccionBajo(51, [{ top: 52, bottom: 900 }]), false);
  assert.equal(seccionBajo(51, [{ top: 0, bottom: 900 }]), true);
  assert.equal(seccionBajo(51, [{ top: -500, bottom: 51 }]), false);
  assert.equal(seccionBajo(51, [{ top: 51, bottom: 900 }]), true);
  assert.equal(seccionBajo(51, []), false);
});

// Rompe si solo se mira el primer bloque: después de un salto (ancla, tecla Fin) el que queda debajo puede ser
// cualquiera de la lista, y los demás pueden estar muy arriba o muy abajo.
test('seccionBajo: basta con que un bloque de la lista quede bajo la línea', () => {
  const bloques = [{ top: -4000, bottom: -3200 }, { top: -300, bottom: 400 }, { top: 2600, bottom: 3400 }];
  assert.equal(seccionBajo(51, bloques), true);
  assert.equal(seccionBajo(1200, bloques), false);
});

// Rompe si el módulo vuelve a medir al evaluarse. Astro deja el script en línea y diferido: corre al terminar el
// parseo, antes del primer cuadro, y leer ahí clientWidth o getBoundingClientRect obliga al navegador a hacer el primer
// layout completo de la página dentro del script (reflow forzado de 55 a 356 ms en as-built.cl, Lighthouse, 1-dic).
// La primera medición la hace el ResizeObserver, que el navegador avisa después del layout y antes de pintar.
test('al cargar no lee geometría: la primera medición la hace el ResizeObserver', async () => {
  let lecturas = 0;
  const caja = (r) => () => { lecturas++; return r; };
  const clases = new Set();
  const subnav = { classList: { toggle: (c, si) => (si ? clases.add(c) : clases.delete(c)) },
    getBoundingClientRect: caja({ top: 0, bottom: 52, width: 412 }) };
  const negro = { getBoundingClientRect: caja({ top: 0, bottom: 900, width: 412 }) };
  const observadores = [];
  const eventos = [];
  globalThis.document = {
    body: {},
    documentElement: { get clientWidth() { lecturas++; return 412; } },
    querySelectorAll: (sel) => (sel === '.std-subnav' ? [subnav] : sel === '[data-std-oscuro]' ? [negro] : []),
  };
  globalThis.addEventListener = (tipo) => eventos.push(tipo);
  globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; observadores.push(this); } observe(el) { this.el = el; } };
  try {
    await import('../lib/estandar/subnav.js?carga=diferida');
    assert.equal(lecturas, 0, 'evaluar el módulo no lee clientWidth ni getBoundingClientRect');
    assert.deepEqual(eventos.sort(), ['resize', 'scroll'], 'sigue midiendo en scroll y resize');
    assert.equal(observadores.length, 1);
    assert.equal(observadores[0].el, document.body, 'observa el body');
    observadores[0].cb([]);
    assert.ok(lecturas > 0, 'el aviso del ResizeObserver mide');
    assert.ok(clases.has('is-oscura'), 'con un bloque negro a todo el ancho bajo la barra, queda oscura');
  } finally {
    delete globalThis.document;
    delete globalThis.addEventListener;
    delete globalThis.ResizeObserver;
  }
});
