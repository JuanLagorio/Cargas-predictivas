// ── Bolsas: de gramos a paquetes ───────────────────────────────────────────
// Las bolsas (138 y 183) se cobran por kilo pero se venden por paquete. Los
// casilleros no aceptan coma, así que el peso se anota en gramos (11500 = un
// paquete de 11,5 kg) o con el kilo redondeado (12). Sumado tal cual parecían
// miles de unidades: para los TOTALES cada anotación se pasa a paquetes.
//
// Lo guardado no cambia, ni los casilleros, ni la fila de cada producto, ni la carga sugerida.

// Kilos que pesa un paquete, según las ventas de diciembre de 2026
// (los grandes van de 9,7 a 12,5 kg y los chicos de 4,4 a 5).
const KILOS_POR_PAQUETE = { c138: 11.5, c183: 4.7 };
const CAMPOS = ['pred', 'salida', 'recarga', 'vuelta', 'fact'];

export function enPaquetes(productoId, n) {
  const kilosPaquete = KILOS_POR_PAQUETE[productoId];
  if (!kilosPaquete || !n) return n;
  if (n < 0) return -enPaquetes(productoId, -n); // recarga que se bajó del camión
  if (n < kilosPaquete * 0.7) return n;          // un número chico ya son paquetes: "2"
  const kilos = n >= 1000 ? n / 1000 : n;
  return Math.max(1, Math.round(kilos / kilosPaquete));
}

// La misma jornada, con las bolsas en paquetes. Devuelve una copia.
export function conPaquetes(j) {
  if (!j || !j.items) return j;
  const items = { ...j.items };
  Object.keys(KILOS_POR_PAQUETE).forEach((id) => {
    if (!items[id]) return;
    const it = { ...items[id] };
    CAMPOS.forEach((c) => { if (it[c] != null) it[c] = enPaquetes(id, Number(it[c]) || 0); });
    items[id] = it;
  });
  return { ...j, items };
}
