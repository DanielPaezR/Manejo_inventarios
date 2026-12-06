// Venta al por mayor: precios, mínimos y configuración del menú mayorista.
//
// Cada producto dice dónde se vende (productos.canal):
//   'detal'  → solo en el menú normal (como siempre)
//   'mayor'  → solo en el menú al por mayor
//   'ambos'  → en los dos, con su precio de cada uno
// Al por mayor se cobra precio_mayor por unidad y se pide al menos
// minimo_mayor unidades. El módulo activa el menú mayorista y puede exigir
// un pedido mínimo en pesos (modulos.mayorista).

const CANALES = ['detal', 'mayor', 'ambos'];

function leerConfig(valor) {
  const c = valor || {};
  const minimo = Number(c.pedido_minimo);
  return {
    activo: c.activo === true,
    pedido_minimo: Number.isFinite(minimo) && minimo > 0 ? Math.round(minimo) : 0,
    mensaje: String(c.mensaje || '').trim().slice(0, 200)
  };
}

async function configDe(db, moduloId) {
  try {
    const { rows: [m] } = await db.query('SELECT mayorista FROM modulos WHERE id = $1', [moduloId]);
    return leerConfig(m?.mayorista);
  } catch {
    return leerConfig(null); // migración aún no aplicada
  }
}

const seVendeEn = (producto, canal) => {
  const c = producto.canal || 'detal';
  return c === 'ambos' || c === canal;
};

// Datos de un producto que vienen del formulario. Devuelve { error } o los
// valores listos para guardar. Si se vende solo al por mayor y no trae precio
// al detal, se usa el de por mayor (el punto de venta siempre necesita uno).
function validarProducto(body) {
  const canal = CANALES.includes(body.canal) ? body.canal : 'detal';
  const precioMayor = body.precio_mayor === '' || body.precio_mayor === null || body.precio_mayor === undefined
    ? null : Number(body.precio_mayor);
  const minimo = Math.round(Number(body.minimo_mayor) || 1);
  const presentacion = String(body.presentacion_mayor || '').trim().slice(0, 60) || null;
  if (canal !== 'detal') {
    if (!Number.isFinite(precioMayor) || precioMayor <= 0) return { error: 'Escribe el precio al por mayor' };
    if (minimo < 1 || minimo > 100000) return { error: 'La cantidad mínima al por mayor no es válida' };
  }
  let precioVenta = Number(body.precio_venta);
  if (canal === 'mayor' && (!Number.isFinite(precioVenta) || precioVenta <= 0)) precioVenta = precioMayor;
  return {
    canal,
    precio_venta: precioVenta,
    precio_mayor: canal === 'detal' ? (Number.isFinite(precioMayor) && precioMayor > 0 ? precioMayor : null) : precioMayor,
    minimo_mayor: canal === 'detal' ? Math.max(1, minimo) : minimo,
    presentacion_mayor: presentacion
  };
}

// Precio de una línea de pedido según el menú por el que llegó.
// Devuelve { precio } o { error } (mensaje para el cliente).
function precioLinea(producto, canal, cantidad) {
  if (canal === 'mayor') {
    if (!seVendeEn(producto, 'mayor') || !(Number(producto.precio_mayor) > 0)) {
      return { error: `"${producto.nombre}" no se vende al por mayor` };
    }
    const minimo = Number(producto.minimo_mayor) || 1;
    if (cantidad < minimo) return { error: `"${producto.nombre}" se vende al por mayor desde ${minimo} unidades` };
    return { precio: Number(producto.precio_mayor) };
  }
  if (!seVendeEn(producto, 'detal')) return { error: `"${producto.nombre}" solo se vende al por mayor` };
  return { precio: Number(producto.precio_venta) };
}

const normalizarCanal = (c) => (c === 'mayor' ? 'mayor' : 'detal');

module.exports = { CANALES, leerConfig, configDe, seVendeEn, validarProducto, precioLinea, normalizarCanal };
