// Métricas de uso para el super admin y para la plataforma Kyro (contrato kyro.estado/1).
//
// De cada negocio: ventas y cuánto se vendió en el periodo, pedidos del menú en línea, productos,
// usuarios, la última vez que alguien lo usó y en qué estado está:
//   activo   = lo usó en los últimos 7 días       bajando  = entre 8 y 30 días
//   inactivo = hace más de 30 días                nuevo    = nunca lo ha usado
//   apagado  = el negocio está desactivado
// "Usar" es vender o que alguien del equipo entre a la app (usuarios.ultima_actividad).

const DIA = 24 * 60 * 60 * 1000;

const ESTADOS = {
  activo: 'Lo usa',
  bajando: 'Poco uso',
  nuevo: 'Sin estrenar',
  inactivo: 'Lo dejó',
  apagado: 'Desactivado'
};

const variacion = (actual, anterior) => (anterior ? Math.round(((actual - anterior) * 100) / anterior) : null);
const n = (v) => Number(v) || 0;

function hace(dias) {
  if (dias === null) return 'Nunca';
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias < 30) return `Hace ${dias} días`;
  if (dias < 365) return `Hace ${Math.floor(dias / 30)} mes${Math.floor(dias / 30) === 1 ? '' : 'es'}`;
  return 'Hace más de un año';
}

function estadoDe(activo, ultima, ahora) {
  if (!activo) return 'apagado';
  if (!ultima) return 'nuevo';
  const dias = Math.floor((ahora - new Date(ultima).getTime()) / DIA);
  if (dias <= 7) return 'activo';
  if (dias <= 30) return 'bajando';
  return 'inactivo';
}

async function resumen(pool, { dias = 30, ahora = new Date() } = {}) {
  dias = Math.max(1, Math.min(Number(dias) || 30, 365));
  const desde = new Date(ahora.getTime() - dias * DIA);
  const antes = new Date(desde.getTime() - dias * DIA);

  const { rows: negocios } = await pool.query(
    `SELECT n.id, n.nombre, n.activo, n.fecha_creacion, n.plan,
       (SELECT COUNT(*) FROM modulos m WHERE m.negocio_id = n.id AND m.activo = true)::int AS modulos,
       (SELECT MIN(m.slug) FROM modulos m WHERE m.negocio_id = n.id AND m.activo = true) AS slug,
       (SELECT COUNT(*) FROM usuarios u WHERE u.negocio_id = n.id AND u.activo = true)::int AS usuarios,
       (SELECT COUNT(*) FROM usuarios u WHERE u.negocio_id = n.id AND u.activo = true
          AND u.ultima_actividad >= $1)::int AS usuarios_activos,
       (SELECT MAX(u.ultima_actividad) FROM usuarios u WHERE u.negocio_id = n.id) AS ultimo_acceso,
       (SELECT COUNT(*) FROM productos p JOIN modulos m ON m.id = p.modulo_id
          WHERE m.negocio_id = n.id AND p.activo = true)::int AS productos,
       (SELECT MAX(v.fecha_venta) FROM ventas v JOIN modulos m ON m.id = v.modulo_id
          WHERE m.negocio_id = n.id AND COALESCE(v.es_ajuste_manual, false) = false) AS ultima_venta,
       (SELECT COUNT(*) FROM ventas v JOIN modulos m ON m.id = v.modulo_id
          WHERE m.negocio_id = n.id AND COALESCE(v.es_ajuste_manual, false) = false AND v.fecha_venta >= $1)::int AS ventas,
       (SELECT COALESCE(SUM(v.total), 0) FROM ventas v JOIN modulos m ON m.id = v.modulo_id
          WHERE m.negocio_id = n.id AND COALESCE(v.es_ajuste_manual, false) = false AND v.fecha_venta >= $1) AS vendido,
       (SELECT COUNT(*) FROM pedidos_cliente pc JOIN modulos m ON m.id = pc.modulo_id
          WHERE m.negocio_id = n.id AND pc.fecha_creacion >= $1)::int AS pedidos_menu
     FROM negocios n
     ORDER BY n.nombre`,
    [desde]
  );

  const periodo = async (a, b) => {
    const { rows: [r] } = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM ventas v WHERE COALESCE(v.es_ajuste_manual, false) = false
            AND v.fecha_venta >= $1 AND v.fecha_venta < $2)::int AS ventas,
         (SELECT COALESCE(SUM(v.total), 0) FROM ventas v WHERE COALESCE(v.es_ajuste_manual, false) = false
            AND v.fecha_venta >= $1 AND v.fecha_venta < $2) AS vendido,
         (SELECT COUNT(*) FROM pedidos_cliente pc WHERE pc.fecha_creacion >= $1 AND pc.fecha_creacion < $2)::int AS pedidos,
         (SELECT COUNT(*) FROM usuarios u WHERE u.rol <> 'super_admin' AND u.activo = true
            AND u.ultima_actividad >= $1 AND u.ultima_actividad < $2)::int AS equipo`,
      [a, b]
    );
    return { ventas: n(r.ventas), vendido: n(r.vendido), pedidos: n(r.pedidos), equipo: n(r.equipo) };
  };
  const actual = await periodo(desde, ahora);
  const previo = await periodo(antes, desde);

  const { rows: porDia } = await pool.query(
    `SELECT (v.fecha_venta AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota')::date AS dia, COUNT(*)::int AS ventas
     FROM ventas v WHERE COALESCE(v.es_ajuste_manual, false) = false AND v.fecha_venta >= $1
     GROUP BY 1`,
    [desde]
  );
  const serieDias = [];
  const valores = [];
  const mapa = new Map(porDia.map((f) => [new Date(f.dia).toISOString().slice(0, 10), f.ventas]));
  for (let i = dias - 1; i >= 0; i--) {
    const d = new Date(ahora.getTime() - i * DIA - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    serieDias.push(d);
    valores.push(mapa.get(d) || 0);
  }

  const lista = negocios.map((x) => {
    const fechas = [x.ultima_venta, x.ultimo_acceso].filter(Boolean).map((f) => new Date(f).getTime());
    const ultima = fechas.length ? new Date(Math.max(...fechas)) : null;
    const estado = estadoDe(x.activo, ultima, ahora.getTime());
    const diasSin = ultima ? Math.floor((ahora.getTime() - ultima.getTime()) / DIA) : null;
    const faltan = [];
    if (!x.modulos) faltan.push('módulos');
    if (!x.productos) faltan.push('productos');
    if (!x.usuarios) faltan.push('usuarios');
    return {
      id: x.id, nombre: x.nombre, slug: x.slug, plan: x.plan || null, activo: x.activo,
      creado: x.fecha_creacion, ultima_actividad: ultima, dias_sin: diasSin, ultima_txt: hace(diasSin),
      estado, estado_txt: ESTADOS[estado], faltan,
      ventas: x.ventas, vendido: n(x.vendido), pedidos_menu: x.pedidos_menu,
      productos: x.productos, usuarios: x.usuarios, usuarios_activos: x.usuarios_activos, modulos: x.modulos
    };
  });
  const orden = { activo: 0, bajando: 1, nuevo: 2, inactivo: 3, apagado: 4 };
  lista.sort((a, b) => orden[a.estado] - orden[b.estado] || b.ventas - a.ventas || a.nombre.localeCompare(b.nombre));

  const activos = lista.filter((x) => x.activo);
  const alertas = [];
  const dejaron = activos.filter((x) => x.estado === 'bajando' || x.estado === 'inactivo');
  if (dejaron.length) {
    alertas.push({ nivel: 'aviso', texto: `${dejaron.length} negocio${dejaron.length === 1 ? '' : 's'} sin actividad en más de 7 días`,
      detalle: dejaron.slice(0, 6).map((x) => x.nombre).join(', ') + (dejaron.length > 6 ? '…' : '') });
  }
  const incompletos = activos.filter((x) => x.faltan.length);
  if (incompletos.length) {
    alertas.push({ nivel: 'aviso', texto: `${incompletos.length} negocio${incompletos.length === 1 ? '' : 's'} con la configuración incompleta`,
      detalle: incompletos.slice(0, 4).map((x) => `${x.nombre} (sin ${x.faltan.join(', ')})`).join(', ') + (incompletos.length > 4 ? '…' : '') });
  }
  const nuevos = activos.filter((x) => x.estado === 'nuevo');
  if (nuevos.length) {
    alertas.push({ nivel: 'info', texto: `${nuevos.length} negocio${nuevos.length === 1 ? '' : 's'} aún sin estrenar`,
      detalle: nuevos.slice(0, 6).map((x) => x.nombre).join(', ') });
  }

  return {
    dias, desde, hoy: ahora,
    kpi: {
      usando: activos.filter((x) => x.estado === 'activo').length, activos: activos.length, total: lista.length,
      ventas: actual.ventas, ventas_var: variacion(actual.ventas, previo.ventas),
      vendido: actual.vendido, vendido_var: variacion(actual.vendido, previo.vendido),
      ticket: actual.ventas ? Math.round(actual.vendido / actual.ventas) : null,
      pedidos: actual.pedidos, pedidos_var: variacion(actual.pedidos, previo.pedidos),
      equipo: actual.equipo
    },
    grafica: { dias: serieDias, series: [{ clave: 'ventas', nombre: 'Ventas', valores }] },
    negocios: lista,
    alertas
  };
}

// Lo mismo, en el formato común que Kyro muestra para cualquier producto.
function paraKyro(r, baseMenu) {
  const kpi = (clave, etiqueta, valor, variacionPct = null, unidad = null) => ({ clave, etiqueta, valor, variacion: variacionPct, unidad });
  return {
    contrato: 'kyro.estado/1', producto: 'erp-inventarios', nombre: 'ERP Inventarios',
    generado: new Date().toISOString(), periodo_dias: r.dias,
    totales: { negocios: r.kpi.total, activos: r.kpi.activos, usando: r.kpi.usando },
    kpi: [
      kpi('ventas', 'Ventas', r.kpi.ventas, r.kpi.ventas_var),
      kpi('vendido', 'Vendido (COP)', r.kpi.vendido, r.kpi.vendido_var),
      kpi('ticket', 'Venta promedio (COP)', r.kpi.ticket),
      kpi('pedidos', 'Pedidos del menú en línea', r.kpi.pedidos, r.kpi.pedidos_var),
      kpi('equipo', 'Personas del equipo activas', r.kpi.equipo)
    ],
    serie: r.grafica,
    negocios: r.negocios.map((x) => ({
      id: String(x.id), nombre: x.nombre, tipo: x.plan || undefined,
      enlace: x.slug && baseMenu ? `${baseMenu}/menu/${x.slug}` : null,
      estado: x.estado, estado_txt: x.estado_txt,
      ultima_actividad: x.ultima_actividad ? new Date(x.ultima_actividad).toISOString() : null,
      creado: x.creado ? new Date(x.creado).toISOString() : null,
      faltan: x.faltan,
      uso: [
        kpi('ventas', 'Ventas', x.ventas),
        kpi('vendido', 'Vendido (COP)', x.vendido),
        kpi('pedidos_menu', 'Pedidos en línea', x.pedidos_menu),
        kpi('productos', 'Productos', x.productos),
        kpi('usuarios_activos', 'Usuarios activos', x.usuarios_activos)
      ]
    })),
    alertas: r.alertas
  };
}

// Marca que el usuario está usando la app: como mucho una escritura cada 5 minutos por usuario.
const CADA_MS = 5 * 60 * 1000;
const ultimaMarca = new Map();
function registrarActividad(pool, usuarioId) {
  if (!usuarioId) return;
  const ahora = Date.now();
  if (ahora - (ultimaMarca.get(usuarioId) || 0) < CADA_MS) return;
  ultimaMarca.set(usuarioId, ahora);
  if (ultimaMarca.size > 5000) ultimaMarca.clear();
  pool.query('UPDATE usuarios SET ultima_actividad = now() WHERE id = $1', [usuarioId]).catch(() => {});
}

module.exports = { resumen, paraKyro, registrarActividad, estadoDe, ESTADOS };
