import test from 'node:test';
import assert from 'node:assert/strict';
import { enPaquetes, conPaquetes } from '../js/bolsas.js';
import { totales } from '../js/calc.js';
import { datosHoja, resumenHoja, htmlHojas } from '../js/hojas.js';

test('los gramos de las bolsas pasan a paquetes', () => {
  assert.equal(enPaquetes('c138', 11500), 1);
  assert.equal(enPaquetes('c138', 9700), 1);
  assert.equal(enPaquetes('c138', 12500), 1);
  assert.equal(enPaquetes('c138', 23000), 2);
  assert.equal(enPaquetes('c138', 91700), 8);
  assert.equal(enPaquetes('c183', 4700), 1);
  assert.equal(enPaquetes('c183', 14305), 3);
});

test('el kilo redondeado también es un paquete, y un número chico ya son paquetes', () => {
  assert.equal(enPaquetes('c138', 12), 1);
  assert.equal(enPaquetes('c183', 5), 1);
  assert.equal(enPaquetes('c138', 2), 2);
  assert.equal(enPaquetes('c183', 3), 3);
  assert.equal(enPaquetes('c138', 0), 0);
  assert.equal(enPaquetes('c138', null), null);
});

test('los demás productos no se tocan', () => {
  assert.equal(enPaquetes('c46', 11500), 11500);
  assert.equal(enPaquetes('c46', 12), 12);
});

const jornada = () => ({
  fecha: '2026-12-28', repartoId: 'r3', pasos: { salida: 1, vuelta: 2, cierre: 3 },
  items: {
    c46: { pred: 20, salida: 20, recarga: 2, vuelta: 5 },
    c138: { pred: 11500, salida: 23000, recarga: null, vuelta: 11500 },
    c183: { salida: 4700 }
  }
});

test('totales de una jornada con bolsas: sin miles, y sin cambiar lo guardado', () => {
  const j = jornada();
  assert.equal(totales(j).salida, 27720); // como estaba: 11.500 "unidades" por paquete
  const t = totales(conPaquetes(j));
  assert.deepEqual([t.salida, t.recarga, t.vuelta, t.vendido, t.productos], [23, 2, 6, 19, 3]);
  assert.deepEqual(j, jornada());
});

test('sin bolsas da los mismos totales; sin planilla no rompe', () => {
  const j = jornada(); delete j.items.c138; delete j.items.c183;
  assert.deepEqual(totales(conPaquetes(j)), totales(j));
  assert.equal(conPaquetes(null), null);
  assert.deepEqual(conPaquetes({ id: 'x' }), { id: 'x' });
});

test('resumen del panel y hoja impresa: la fila con el peso anotado y el total en paquetes', async () => {
  const j = jornada();
  const app = {
    cache: new Map([['2026-12-28_r3', j]]),
    config: { prediccion: {}, repartos: [], productos: [
      { id: 'c46', codigo: '46', nombre: 'Multiuso', medida: '5 L', orden: 1 },
      { id: 'c138', codigo: '138', nombre: 'Bolsas 1 × 1,20', medida: '', orden: 2 },
      { id: 'c183', codigo: '183', nombre: 'Bolsas 55 × 60', medida: '', orden: 3 }] },
    asegurarHistorial: async () => {}, jornadas: () => [], reparto: () => ({ id: 'r3', nombre: 'Este' })
  };
  const carga = await datosHoja(app, '2026-12-28', 'r3');
  assert.match(resumenHoja(carga), /^23 unidades · 3 productos/);
  const papel = htmlHojas([carga]);
  assert.match(papel, /3 · 23 unidades/);
  assert.match(papel, /<td class="c-carga">23000<\/td>/);
  assert.match(papel, /Total<\/th><td class="c-carga">23<\/td>/);
  const final = await datosHoja(app, '2026-12-28', 'r3', 'completa');
  assert.equal(resumenHoja(final), 'Salió 23 · recarga +2 · volvió 6 · diferencia 19');
  assert.match(htmlHojas([final]), /Total<\/th><td class="c-n">23<\/td><td class="c-n">\+2<\/td><td class="c-n">6<\/td><td class="c-n">19<\/td>/);
  assert.match(htmlHojas([final]), /11500/);
});
