const PDFDocument = require('pdfkit');

// Reporte de entrega de administración: la foto del negocio al momento de
// entregárselo a otra persona (viaje, cambio de turno largo, etc.). Cuánto
// hay en mercancía, en plata, por cobrar (fiados) y por pagar, qué pedidos
// quedan abiertos, y la lista de productos con una columna para que quien
// recibe haga el conteo físico y firme.

const pesos = (v) => `$${Math.round(Number(v) || 0).toLocaleString('es-CO')}`;
const num = (v) => Number(v) || 0;
const ZONA = 'America/Bogota';
const fechaHora = (d) => new Date(d).toLocaleString('es-CO', { timeZone: ZONA, dateStyle: 'medium', timeStyle: 'short' });
const fechaCorta = (d) => new Date(d).toLocaleDateString('es-CO', { timeZone: ZONA, day: 'numeric', month: 'short' });
const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: ZONA }); // YYYY-MM-DD

const NOMBRE_BOLSILLO = { caja: 'Caja (efectivo)', cartera: 'Cartera', nequi: 'Nequi / transferencias', otros_modulos: 'Por cobrar a otras sedes', sin_asignar: 'Sin bolsillo asignado' };

async function datosEntrega(pool, moduloId, usuarioId) {
  const q = (sql, params) => pool.query(sql, params).then(r => r.rows);
  const hoy = hoyBogota();
  const [
    [modulo], [usuario], productos, saldos, fiados, pedidosClientes, pedidosProveedor, pagosFijos, [ventasMes], [ventas30]
  ] = await Promise.all([
    q(`SELECT m.nombre, m.nombre_publico, n.nombre AS negocio, n.direccion, n.telefono
       FROM modulos m JOIN negocios n ON n.id = m.negocio_id WHERE m.id = $1`, [moduloId]),
    q('SELECT nombre FROM usuarios WHERE id = $1', [usuarioId]),
    q(`SELECT p.nombre, p.stock_actual, p.stock_minimo, p.precio_compra, p.precio_venta, p.ignora_stock, c.nombre AS categoria
       FROM productos p LEFT JOIN categorias c ON c.id = p.categoria_id
       WHERE p.modulo_id = $1 AND p.activo = true
       ORDER BY c.nombre NULLS LAST, p.nombre`, [moduloId]),
    q(`SELECT b AS bolsillo, SUM(m) AS saldo FROM (
         SELECT bolsillo AS b, CASE WHEN tipo = 'egreso' THEN -monto ELSE monto END AS m FROM movimientos_caja WHERE modulo_id = $1
         UNION ALL SELECT destino, monto FROM traslados_bolsillo WHERE modulo_id = $1
         UNION ALL SELECT origen, -monto FROM traslados_bolsillo WHERE modulo_id = $1
       ) x GROUP BY b`, [moduloId]),
    q(`SELECT * FROM (
         SELECT c.nombre, c.telefono,
                (SELECT COALESCE(SUM(v.total), 0) FROM ventas v WHERE v.modulo_id = c.modulo_id AND v.cliente_id = c.id AND v.metodo_pago = 'credito')
              - (SELECT COALESCE(SUM(mc.monto), 0) FROM movimientos_caja mc WHERE mc.cliente_id = c.id AND mc.origen = 'manual' AND mc.categoria = 'abono_credito') AS deuda,
                (SELECT MAX(v.fecha_venta) FROM ventas v WHERE v.cliente_id = c.id AND v.metodo_pago = 'credito') AS ultimo_fiado
         FROM clientes c WHERE c.modulo_id = $1 AND c.activo = true
       ) t WHERE deuda > 0.5 ORDER BY deuda DESC`, [moduloId]),
    q(`SELECT mesa_nombre, total, pagado, es_domicilio, estado, etapa, fecha_creacion
       FROM pedidos_cliente WHERE modulo_id = $1 AND estado IN ('pendiente', 'confirmado')
       ORDER BY fecha_creacion`, [moduloId]),
    q(`SELECT pr.nombre AS proveedor, pp.total, pp.estado, pp.fecha_pedido
       FROM pedidos_proveedor pp LEFT JOIN proveedores pr ON pr.id = pp.proveedor_id
       WHERE pp.modulo_id = $1 AND pp.estado IN ('pendiente', 'enviado')
       ORDER BY pp.fecha_pedido`, [moduloId]).catch(() => []),
    q(`SELECT pf.nombre, pf.monto, pf.dia_mes
       FROM pagos_fijos pf
       WHERE pf.modulo_id = $1 AND pf.activo = true
         AND NOT EXISTS (SELECT 1 FROM movimientos_caja mc WHERE mc.pago_fijo_id = pf.id
           AND (mc.fecha AT TIME ZONE 'UTC' AT TIME ZONE '${ZONA}')::date >= date_trunc('month', $2::date)::date)
       ORDER BY pf.dia_mes`, [moduloId, hoy]).catch(() => []),
    q(`SELECT COUNT(*)::int AS cantidad, COALESCE(SUM(total), 0) AS total FROM ventas
       WHERE modulo_id = $1 AND COALESCE(es_ajuste_manual, false) = false
         AND (fecha_venta AT TIME ZONE 'UTC' AT TIME ZONE '${ZONA}')::date >= date_trunc('month', $2::date)::date`, [moduloId, hoy]),
    q(`SELECT COUNT(*)::int AS cantidad, COALESCE(SUM(total), 0) AS total FROM ventas
       WHERE modulo_id = $1 AND COALESCE(es_ajuste_manual, false) = false AND fecha_venta >= NOW() - INTERVAL '30 days'`, [moduloId])
  ]);

  const conStock = productos.filter(p => !p.ignora_stock);
  const inventario = {
    referencias: conStock.filter(p => num(p.stock_actual) > 0).length,
    unidades: conStock.reduce((s, p) => s + Math.max(0, num(p.stock_actual)), 0),
    costo: conStock.reduce((s, p) => s + Math.max(0, num(p.stock_actual)) * num(p.precio_compra), 0),
    venta: conStock.reduce((s, p) => s + Math.max(0, num(p.stock_actual)) * num(p.precio_venta), 0),
    sinCosto: conStock.filter(p => num(p.stock_actual) > 0 && !num(p.precio_compra)),
    bajos: conStock.filter(p => num(p.stock_actual) <= num(p.stock_minimo))
  };
  const bolsillos = saldos.map(s => ({ nombre: NOMBRE_BOLSILLO[s.bolsillo ?? 'sin_asignar'] || s.bolsillo, saldo: num(s.saldo) }))
    .filter(b => Math.abs(b.saldo) >= 1);

  return {
    modulo, usuario: usuario?.nombre, productos, conStock, inventario, bolsillos,
    totalPlata: bolsillos.reduce((s, b) => s + b.saldo, 0),
    fiados, totalFiados: fiados.reduce((s, f) => s + num(f.deuda), 0),
    pedidosClientes, pedidosProveedor, pagosFijos,
    totalPagos: pagosFijos.reduce((s, p) => s + num(p.monto), 0),
    ventasMes, ventas30
  };
}

module.exports = async function generarReporteEntrega(pool, moduloId, usuarioId) {
  const d = await datosEntrega(pool, moduloId, usuarioId);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 40 });
    const buffers = [];
    doc.on('data', b => buffers.push(b));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    const ANCHO = doc.page.width - 80;
    const IZQ = 40;
    const espacio = (alto = 60) => { if (doc.y > doc.page.height - 40 - alto) doc.addPage(); };
    const titulo = (t) => {
      espacio(80);
      doc.moveDown(0.6).font('Helvetica-Bold').fontSize(13).fillColor('#111').text(t, IZQ, doc.y, { width: ANCHO });
      doc.moveTo(IZQ, doc.y + 2).lineTo(IZQ + ANCHO, doc.y + 2).strokeColor('#bbb').lineWidth(0.7).stroke();
      doc.moveDown(0.5).font('Helvetica').fontSize(10).fillColor('#222');
    };
    const fila = (pares) => { // [[etiqueta, valor], ...] en dos columnas
      espacio(20);
      const y = doc.y;
      doc.font('Helvetica').text(pares[0], IZQ, y, { width: ANCHO * 0.62 });
      const fin = doc.y; // la etiqueta puede ocupar varias líneas
      doc.font('Helvetica-Bold').text(pares[1], IZQ + ANCHO * 0.62, y, { width: ANCHO * 0.38, align: 'right' });
      doc.y = Math.max(fin, doc.y);
      doc.font('Helvetica').moveDown(0.25);
    };
    // Tabla simple: columnas [{ titulo, ancho (fracción), alinear }]
    const tabla = (columnas, filas) => {
      const xs = [];
      let x = IZQ;
      for (const c of columnas) { xs.push(x); x += c.ancho * ANCHO; }
      const cabecera = () => {
        espacio(30);
        const y = doc.y;
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#555');
        columnas.forEach((c, i) => doc.text(c.titulo, xs[i], y, { width: c.ancho * ANCHO - 4, align: c.alinear || 'left' }));
        doc.moveDown(0.3).font('Helvetica').fontSize(9).fillColor('#222');
      };
      cabecera();
      for (const f of filas) {
        if (doc.y > doc.page.height - 60) { doc.addPage(); cabecera(); }
        const y = doc.y;
        let alto = 0;
        columnas.forEach((c, i) => {
          doc.text(String(f[i] ?? ''), xs[i], y, { width: c.ancho * ANCHO - 4, align: c.alinear || 'left' });
          alto = Math.max(alto, doc.y - y);
          doc.y = y;
        });
        doc.y = y + alto + 3;
      }
      doc.fontSize(10);
    };

    // ---------- Encabezado ----------
    const nombre = d.modulo?.nombre_publico || d.modulo?.negocio || 'Negocio';
    doc.font('Helvetica-Bold').fontSize(18).fillColor('#111').text('ENTREGA DE ADMINISTRACIÓN', { align: 'center' });
    doc.font('Helvetica').fontSize(11).fillColor('#333')
      .text(`${nombre}${d.modulo?.nombre && d.modulo.nombre !== nombre ? ` · ${d.modulo.nombre}` : ''}`, { align: 'center' })
      .text(`Corte: ${fechaHora(new Date())}${d.usuario ? ` · Generado por ${d.usuario}` : ''}`, { align: 'center' });
    if (d.modulo?.direccion) doc.text(d.modulo.direccion, { align: 'center' });

    // ---------- Resumen ----------
    titulo('Resumen');
    fila(['Mercancía en inventario (a precio de compra)', pesos(d.inventario.costo)]);
    fila(['Mercancía a precio de venta', pesos(d.inventario.venta)]);
    fila(['Plata en bolsillos (caja, cartera, Nequi)', pesos(d.totalPlata)]);
    fila(['Fiados por cobrar', pesos(d.totalFiados)]);
    fila(['Pagos fijos pendientes este mes', `- ${pesos(d.totalPagos)}`]);
    espacio(30);
    doc.moveDown(0.2);
    fila(['TOTAL DEL NEGOCIO (mercancía a costo + plata + fiados - pagos pendientes)',
      pesos(d.inventario.costo + d.totalPlata + d.totalFiados - d.totalPagos)]);
    doc.moveDown(0.3).fontSize(9).fillColor('#666')
      .text(`Ventas de este mes: ${pesos(d.ventasMes?.total)} en ${num(d.ventasMes?.cantidad)} ventas · Últimos 30 días: ${pesos(d.ventas30?.total)} en ${num(d.ventas30?.cantidad)} ventas.`, IZQ, doc.y, { width: ANCHO })
      .fontSize(10).fillColor('#222');

    // ---------- Plata ----------
    titulo('Plata por bolsillo');
    if (d.bolsillos.length === 0) doc.text('No hay saldos registrados en Caja y bolsillos.');
    d.bolsillos.forEach(b => fila([b.nombre, pesos(b.saldo)]));
    doc.fontSize(9).fillColor('#666').text('Contar el efectivo de la caja al momento de la entrega y anotar la diferencia si la hay: ____________', IZQ, doc.y + 4, { width: ANCHO }).fontSize(10).fillColor('#222');

    // ---------- Mercancía ----------
    titulo('Mercancía');
    fila(['Productos con existencias', `${d.inventario.referencias} productos · ${Math.round(d.inventario.unidades)} unidades`]);
    fila(['Valor a precio de compra', pesos(d.inventario.costo)]);
    fila(['Valor a precio de venta', pesos(d.inventario.venta)]);
    fila(['Ganancia si se vende todo', pesos(d.inventario.venta - d.inventario.costo)]);
    if (d.inventario.sinCosto.length) {
      doc.fontSize(9).fillColor('#9c4221').text(`Ojo: ${d.inventario.sinCosto.length} producto(s) con existencias no tienen precio de compra y no suman al valor a costo: ${d.inventario.sinCosto.slice(0, 12).map(p => p.nombre).join(', ')}${d.inventario.sinCosto.length > 12 ? '…' : ''}.`, IZQ, doc.y + 2, { width: ANCHO }).fontSize(10).fillColor('#222');
    }
    if (d.inventario.bajos.length) {
      doc.moveDown(0.4).font('Helvetica-Bold').text(`Productos en el mínimo o agotados (${d.inventario.bajos.length})`, IZQ).font('Helvetica').moveDown(0.2);
      tabla([{ titulo: 'Producto', ancho: 0.7 }, { titulo: 'Quedan', ancho: 0.15, alinear: 'right' }, { titulo: 'Mínimo', ancho: 0.15, alinear: 'right' }],
        d.inventario.bajos.map(p => [p.nombre, num(p.stock_actual), num(p.stock_minimo)]));
    }

    // ---------- Fiados ----------
    titulo(`Fiados por cobrar (${d.fiados.length})`);
    if (d.fiados.length === 0) doc.text('Nadie debe en este momento.');
    else {
      tabla([{ titulo: 'Cliente', ancho: 0.42 }, { titulo: 'Celular', ancho: 0.22 }, { titulo: 'Último fiado', ancho: 0.16 }, { titulo: 'Debe', ancho: 0.2, alinear: 'right' }],
        d.fiados.map(f => [f.nombre, f.telefono || '', f.ultimo_fiado ? fechaCorta(f.ultimo_fiado) : '', pesos(f.deuda)]));
      fila(['Total por cobrar', pesos(d.totalFiados)]);
    }

    // ---------- Pendientes ----------
    titulo('Pendientes');
    doc.font('Helvetica-Bold').text(`Pedidos de clientes sin entregar (${d.pedidosClientes.length})`).font('Helvetica').moveDown(0.2);
    if (d.pedidosClientes.length === 0) doc.text('Ninguno.');
    else {
      tabla([{ titulo: 'Cliente', ancho: 0.34 }, { titulo: 'Fecha', ancho: 0.14 }, { titulo: 'Tipo', ancho: 0.16 }, { titulo: 'Estado', ancho: 0.18 }, { titulo: 'Total', ancho: 0.18, alinear: 'right' }],
        d.pedidosClientes.map(p => [p.mesa_nombre, fechaCorta(p.fecha_creacion), p.es_domicilio ? 'Domicilio' : 'Recoge',
          `${p.etapa === 'en_camino' ? 'En camino' : p.etapa === 'empacado' ? 'Empacado' : p.estado === 'pendiente' ? 'Sin confirmar' : 'Confirmado'}${p.pagado ? ' · pagado' : ''}`,
          pesos(p.total)]));
    }
    doc.moveDown(0.5).font('Helvetica-Bold').text(`Pedidos a proveedores sin recibir (${d.pedidosProveedor.length})`, IZQ).font('Helvetica').moveDown(0.2);
    if (d.pedidosProveedor.length === 0) doc.text('Ninguno.');
    else {
      tabla([{ titulo: 'Proveedor', ancho: 0.5 }, { titulo: 'Pedido el', ancho: 0.2 }, { titulo: 'Valor', ancho: 0.3, alinear: 'right' }],
        d.pedidosProveedor.map(p => [p.proveedor || 'Proveedor', p.fecha_pedido ? fechaCorta(p.fecha_pedido) : '', pesos(p.total)]));
    }
    doc.moveDown(0.5).font('Helvetica-Bold').text(`Pagos fijos de este mes sin pagar (${d.pagosFijos.length})`, IZQ).font('Helvetica').moveDown(0.2);
    if (d.pagosFijos.length === 0) doc.text('Ninguno.');
    else {
      tabla([{ titulo: 'Pago', ancho: 0.6 }, { titulo: 'Día', ancho: 0.15, alinear: 'right' }, { titulo: 'Valor', ancho: 0.25, alinear: 'right' }],
        d.pagosFijos.map(p => [p.nombre, num(p.dia_mes), pesos(p.monto)]));
    }

    // ---------- Conteo ----------
    doc.addPage();
    titulo('Inventario para verificar (conteo de quien recibe)');
    doc.fontSize(9).fillColor('#666').text('Contar cada producto y anotar lo que hay en la columna "Conteo". Si no coincide con "Sistema", ajustarlo luego en Inventario.', IZQ, doc.y, { width: ANCHO }).fillColor('#222').moveDown(0.4);
    let categoria = null;
    const filasConteo = [];
    for (const p of d.conStock) {
      if (p.categoria !== categoria) {
        categoria = p.categoria;
        filasConteo.push([`— ${categoria || 'Sin categoría'} —`, '', '', '', '']);
      }
      filasConteo.push([p.nombre, num(p.stock_actual), pesos(p.precio_compra), pesos(Math.max(0, num(p.stock_actual)) * num(p.precio_compra)), '________']);
    }
    tabla([{ titulo: 'Producto', ancho: 0.46 }, { titulo: 'Sistema', ancho: 0.1, alinear: 'right' }, { titulo: 'Costo c/u', ancho: 0.14, alinear: 'right' },
      { titulo: 'Valor', ancho: 0.15, alinear: 'right' }, { titulo: 'Conteo', ancho: 0.15, alinear: 'right' }], filasConteo);

    // ---------- Firmas ----------
    espacio(140);
    doc.moveDown(2).fontSize(10).fillColor('#222');
    const yF = doc.y + 30;
    doc.moveTo(IZQ, yF).lineTo(IZQ + ANCHO * 0.42, yF).strokeColor('#444').stroke();
    doc.moveTo(IZQ + ANCHO * 0.58, yF).lineTo(IZQ + ANCHO, yF).stroke();
    doc.text('Entrega (nombre y firma)', IZQ, yF + 4, { width: ANCHO * 0.42, align: 'center' });
    doc.text('Recibe (nombre y firma)', IZQ + ANCHO * 0.58, yF + 4, { width: ANCHO * 0.42, align: 'center' });
    doc.text('Fecha: ________________', IZQ, yF + 30);

    doc.end();
  });
};

module.exports.datosEntrega = datosEntrega;
