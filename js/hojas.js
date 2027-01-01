// ── Hojas para imprimir ────────────────────────────────────────────────────
// Una hoja por reparto, de dos tipos:
//  • 'carga'    → HOJA DE CARGA, de hoy en adelante: Código · Producto · Carga · casillero
//                 para tildar al subirlo al camión. Solo los productos que hay que cargar.
//  • 'completa' → la jornada ya cerrada, igual a la grilla de papel:
//                 Código · Producto · Salida · Recarga · Vuelta · Diferencia.
// La cantidad a cargar es lo que figura en la Salida (confirmada, o la sugerida si todavía no).

import { predecirJornada } from './predict.js';
import { sumarDias, jornadaId, esc, fmt, DIAS, deISO, capitalizar } from './util.js';
import { ordenarProductos } from './catalogo.js';
import { vueltaContada, cargado, estado } from './calc.js';
import { enPaquetes } from './bolsas.js';

// Qué planilla se puede imprimir de una jornada:
//  'completa' → está cerrada.
//  'carga'    → es de hoy en adelante y todavía no se contó la vuelta.
//  null       → ninguna (un día pasado sin cerrar, o con la vuelta contada pero sin cerrar).
export function planillaImprimible(j, fecha, hoy) {
  if (estado(j) === 'cerrada') return 'completa';
  if (fecha >= hoy && !vueltaContada(j)) return 'carga';
  return null;
}

const n0 = (v) => Number(v) || 0;

// ── Datos del reparto de cada día (como el encabezado de la grilla) ────────
export const CAMPOS_DATOS = [
  { id: 'vendedor',       nombre: 'Vendedor' },
  { id: 'acompanante',    nombre: 'Acompañante' },
  { id: 'camion',         nombre: 'Camión' },
  { id: 'libretaContado', nombre: 'Libreta contado' },
  { id: 'libretaCredito', nombre: 'Libreta crédito' },
  { id: 'recibo',         nombre: 'Recibo' }
];

// Lo que se anotó la última vez en ese reparto (menos el recibo, que cambia
// todos los días). Sirve para que no haya que escribir lo mismo cada día.
export function datosPrevios(app, fecha, repartoId) {
  const prev = app.jornadas()
    .filter((x) => x.repartoId === repartoId && x.fecha < fecha && x.datos && Object.values(x.datos).some(Boolean))
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))[0];
  if (!prev) return {};
  const datos = { ...prev.datos };
  delete datos.recibo;
  return datos;
}

export function datosDelDia(app, j, fecha, repartoId) {
  return { ...datosPrevios(app, fecha, repartoId), ...((j && j.datos) || {}) };
}

// Valores usados antes en cada campo, para sugerirlos al escribir.
export function valoresUsados(app) {
  const out = {};
  CAMPOS_DATOS.forEach((c) => { out[c.id] = new Set(); });
  app.jornadas().forEach((x) => {
    Object.entries(x.datos || {}).forEach(([k, v]) => { if (v && out[k]) out[k].add(String(v)); });
  });
  return out;
}

export async function datosHoja(app, fecha, repartoId, modo = 'carga') {
  const opts = app.config.prediccion;
  await app.asegurarHistorial(fecha);
  const j = app.cache.get(jornadaId(fecha, repartoId));
  const items = (j && j.items) || {};
  const confirmada = !!(j && j.pasos && j.pasos.salida);
  const completa = modo === 'completa';
  const fija = confirmada || completa; // la Salida ya no cambia

  // todos los productos de la grilla (como el papel) + los desactivados que tengan movimiento
  const productos = ordenarProductos(app.config.productos.filter((p) => p.activo !== false || cargado(items[p.id]) > 0));

  // En la planilla completa, al lado de la diferencia va entre paréntesis lo
  // anotado en Registro de Ventas (solo los productos que anotaron: sin "(0)").
  const rv = completa && app.ventasRegistradas ? await app.ventasRegistradas(fecha, repartoId) : null;
  const anotado = (rv && rv.porProducto) || {};

  // Sin salida confirmada se imprime lo que la planilla tiene en Salida en este momento
  // (lo mismo que se ve en la pantalla de Salida).
  const preds = fija ? {} : predecirJornada(app.jornadas(), productos, repartoId, fecha, opts);
  const filas = productos.map((p) => {
    const it = items[p.id] || {};
    let salida = it.salida;
    if (salida == null && !fija) salida = it.pred ?? (preds[p.id] ? preds[p.id].sugerido : null);
    if (salida == null && fija) salida = 0;
    const recarga = n0(it.recarga);
    // En la hoja de carga la vuelta y la diferencia van en blanco, para anotar a mano.
    const vuelta = completa ? n0(it.vuelta) : null;
    const diferencia = completa ? n0(salida) + recarga - vuelta : null;
    // null = sin paréntesis (no anotaron nada de ese producto)
    const registrado = anotado[p.id] > 0 ? anotado[p.id] : null;
    return { p, salida, recarga, vuelta, diferencia, registrado };
  });

  const conVentas = filas.some((f) => f.registrado != null);
  const suma = (k) => filas.reduce((a, f) => a + n0(f[k]), 0);
  const conSalida = filas.filter((f) => n0(f.salida) > 0).length;
  // Para el resumen en pantalla, con las bolsas contadas por paquete.
  const sumaPaq = (k) => filas.reduce((a, f) => a + enPaquetes(f.p.id, n0(f[k])), 0);
  const paq = { salida: sumaPaq('salida'), recarga: sumaPaq('recarga'), vuelta: sumaPaq('vuelta') };
  return {
    fecha,
    modo: completa ? 'completa' : 'carga',
    completa,
    reparto: app.reparto(repartoId),
    estado: estado(j),
    datos: datosDelDia(app, j, fecha, repartoId),
    confirmada,
    sinDatos: filas.every((f) => f.salida == null),
    conSalida,
    conVentas,
    filas,
    paq,
    tot: {
      salida: suma('salida'),
      recarga: suma('recarga'),
      vuelta: completa ? suma('vuelta') : null,
      diferencia: completa ? suma('diferencia') : null,
      registrado: conVentas ? suma('registrado') : null
    }
  };
}

// "12 (10)": la diferencia y, entre paréntesis, lo anotado en Registro de Ventas.
function conRegistrado(texto, registrado) {
  return registrado == null ? texto : texto + ' <span class="c-rv">(' + registrado + ')</span>';
}

function celda(v, mostrarCero = false) {
  if (v == null) return '';
  if (v === 0 && !mostrarCero) return '–';
  return String(v);
}

function fechaPapel(iso) {
  const [y, m, d] = iso.split('-');
  return d + '/' + m + '/' + y;
}

const LOGO = '<img src="icons/logo-donasol.jpg" alt="Doña Sol" class="hoja-logo" />';
const PIE = '<footer class="hoja-pie"><span>Cargó: ______________________</span><span>Controló: ______________________</span></footer>';

// Hoja de carga: para tildar cada producto a medida que se sube al camión.
function htmlCarga(h) {
  // Solo lo que hay que cargar. Sin historial (Salida en blanco) van todos, para completar a mano.
  const filas = h.sinDatos ? h.filas : h.filas.filter((f) => n0(f.salida) > 0);
  return '<section class="hoja hoja-carga">' +
    '<header class="hoja-cab">' +
      '<div class="hoja-cab-izq">' +
        '<h1 class="hoja-titulo">Carga</h1>' +
        '<table class="hoja-datos"><tbody>' +
          '<tr><th>Reparto N°</th><td><b>' + esc(h.reparto.nombre) + '</b></td>' +
            '<th>Vendedor</th><td>' + esc(h.datos.vendedor || '') + '</td></tr>' +
          '<tr><th>Fecha</th><td>' + fechaPapel(h.fecha) + ' · ' + capitalizar(DIAS[deISO(h.fecha).getDay()]) + '</td>' +
            '<th>Acompañante</th><td>' + esc(h.datos.acompanante || '') + '</td></tr>' +
          '<tr><th>Productos</th><td>' + (h.sinDatos ? '' : filas.length + ' · ' + fmt(h.tot.salida) + ' unidades') + '</td>' +
            '<th>Camión</th><td>' + esc(h.datos.camion || '') + '</td></tr>' +
        '</tbody></table>' +
      '</div>' +
      LOGO +
    '</header>' +
    '<table class="hoja-tabla">' +
      '<thead><tr><th class="c-cod">Código</th><th>Producto</th><th class="c-carga">Carga</th><th class="c-tick">Cargado</th></tr></thead>' +
      '<tbody>' +
      filas.map((f, i) =>
        '<tr' + (f.p.cat === 'papeles' && (i === 0 || filas[i - 1].p.cat !== 'papeles') ? ' class="inicio-papeles"' : '') + '>' +
        '<td class="c-cod">' + esc(f.p.codigo || '') + '</td>' +
        '<td class="c-prod">' + esc(f.p.nombre) + (f.p.medida ? ' ' + esc(f.p.medida) : '') + '</td>' +
        '<td class="c-carga">' + (f.salida == null ? '' : String(f.salida)) + '</td>' +
        '<td class="c-tick"><span class="tilde"></span></td></tr>').join('') +
      '</tbody>' +
      '<tfoot><tr><td></td><th>Total</th><td class="c-carga">' + (h.sinDatos ? '' : fmt(h.tot.salida)) + '</td><td></td></tr></tfoot>' +
    '</table>' +
    PIE +
  '</section>';
}

export function htmlHojas(hojas) {
  return hojas.map((h) => h.completa ? htmlCompleta(h) : htmlCarga(h)).join('');
}

// Planilla completa, igual a la grilla de papel.
function htmlCompleta(h) {
  return (
    '<section class="hoja">' +
      '<header class="hoja-cab">' +
        '<table class="hoja-datos"><tbody>' +
          '<tr><th>Reparto N°</th><td><b>' + esc(h.reparto.nombre) + '</b></td>' +
            '<th>Vendedor</th><td>' + esc(h.datos.vendedor || '') + '</td>' +
            '<th>Libreta contado</th><td>' + esc(h.datos.libretaContado || '') + '</td></tr>' +
          '<tr><th>Fecha</th><td>' + fechaPapel(h.fecha) + '</td>' +
            '<th>Acompañante</th><td>' + esc(h.datos.acompanante || '') + '</td>' +
            '<th>Libreta crédito</th><td>' + esc(h.datos.libretaCredito || '') + '</td></tr>' +
          '<tr><th>Día</th><td>' + capitalizar(DIAS[deISO(h.fecha).getDay()]) + '</td>' +
            '<th>Camión</th><td>' + esc(h.datos.camion || '') + '</td>' +
            '<th>Recibo</th><td>' + esc(h.datos.recibo || '') + '</td></tr>' +
        '</tbody></table>' +
        LOGO +
      '</header>' +
      '<table class="hoja-tabla">' +
        '<thead><tr><th class="c-cod">Código</th><th>Productos</th><th class="c-n">Salida</th><th class="c-n">Recarga</th><th class="c-n">Vuelta</th>' +
          '<th class="c-n">Diferencia</th></tr></thead>' +
        '<tbody>' +
        h.filas.map((f, i) =>
          '<tr' + (f.p.cat === 'papeles' && (i === 0 || h.filas[i - 1].p.cat !== 'papeles') ? ' class="inicio-papeles"' : '') + '><td class="c-cod">' + esc(f.p.codigo || '') + '</td>' +
          '<td class="c-prod">' + esc(f.p.nombre) + (f.p.medida ? ' ' + esc(f.p.medida) : '') + '</td>' +
          '<td class="c-n c-salida">' + celda(f.salida) + '</td>' +
          '<td class="c-n">' + (f.recarga ? '+' + f.recarga : '') + '</td>' +
          '<td class="c-n">' + celda(f.vuelta) + '</td>' +
          '<td class="c-n">' + conRegistrado(celda(f.diferencia), f.registrado) + '</td></tr>').join('') +
        '</tbody>' +
        '<tfoot><tr><td></td><th>Total</th>' +
          '<td class="c-n">' + fmt(h.tot.salida) + '</td>' +
          '<td class="c-n">' + (h.tot.recarga ? '+' + fmt(h.tot.recarga) : '') + '</td>' +
          '<td class="c-n">' + fmt(h.tot.vuelta) + '</td>' +
          '<td class="c-n">' + conRegistrado(fmt(h.tot.diferencia), h.tot.registrado == null ? null : fmt(h.tot.registrado)) + '</td></tr></tfoot>' +
      '</table>' +
      PIE +
    '</section>');
}

// Nombre sugerido del PDF: "Hoja de carga Reparto 1 2026-11-13" o "Planilla Reparto 1 2026-11-12".
export function nombrePdf(hojas) {
  const h = hojas[0];
  return (h.completa ? 'Planilla ' : 'Hoja de carga ') + (hojas.length === 1 ? h.reparto.nombre + ' ' : '') + h.fecha;
}

// Cada planilla tiene que entrar en UNA hoja A4. Si con todos sus
// productos es más larga, se achica entera lo justo (zoom) para que entre.
const MM = 96 / 25.4;                 // píxeles por milímetro
const ALTO_UTIL = (297 - 2 * 9) * MM; // @page de app.css: A4, 297 mm de alto, márgenes de 9 mm
const MARGEN = 0.97;                  // un poco de aire: la impresora no mide igual que la pantalla

// Cuánto hay que achicar una hoja que mide `alto` píxeles (1 = nada).
export function escalaParaUnaHoja(alto, altoUtil = ALTO_UTIL) {
  if (!(alto > altoUtil * MARGEN)) return 1;
  return Math.floor((altoUtil * MARGEN / alto) * 100) / 100;
}

function ajustarAUnaHoja(contenedor) {
  contenedor.classList.add('midiendo'); // armada fuera de la pantalla, con el ancho de la hoja
  contenedor.querySelectorAll('.hoja').forEach((hoja) => {
    hoja.style.zoom = '';
    const k = escalaParaUnaHoja(hoja.getBoundingClientRect().height);
    if (k < 1) hoja.style.zoom = String(k);
  });
  contenedor.classList.remove('midiendo');
}

// Imprime (o guarda como PDF desde la ventana de impresión).
export function imprimirHojas(contenedor, hojas) {
  contenedor.innerHTML = htmlHojas(hojas);
  const titulo = document.title;
  document.title = nombrePdf(hojas);
  const volver = () => { document.title = titulo; window.removeEventListener('afterprint', volver); };
  window.addEventListener('afterprint', volver);
  // espera el logo (para que no salga la hoja sin él) y las letras (para medir bien)
  const img = contenedor.querySelector('img');
  const logo = img && !img.complete
    ? new Promise((ok) => { img.addEventListener('load', ok, { once: true }); img.addEventListener('error', ok, { once: true }); })
    : null;
  const letras = document.fonts ? document.fonts.ready : null;
  Promise.all([logo, letras]).then(() => {
    ajustarAUnaHoja(contenedor);
    window.print();
  });
}

export function resumenHoja(h) {
  if (h.completa) {
    return 'Salió ' + fmt(h.paq.salida) + (h.paq.recarga ? ' · recarga +' + fmt(h.paq.recarga) : '') +
      ' · volvió ' + fmt(h.paq.vuelta) + ' · diferencia ' + fmt(h.paq.salida + h.paq.recarga - h.paq.vuelta);
  }
  if (h.sinDatos) return 'sin historial: Salida en blanco';
  const est = h.estado === 'cerrada' ? 'jornada ya cerrada'
    : h.confirmada ? 'salida confirmada' : 'salida sugerida, todavía sin confirmar';
  return fmt(h.paq.salida) + ' unidades · ' + h.conSalida + ' productos · ' + est;
}
