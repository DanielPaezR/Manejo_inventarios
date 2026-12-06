// Rutas: configuración de la venta al por mayor del módulo (menú mayorista).
const mayorista = require('../helpers/mayorista');

module.exports = function registrarRutas(ctx) {
  const { app, pool, authenticateToken, checkAccess, requireAdmin } = ctx;

  app.get('/api/mayorista', authenticateToken, checkAccess, requireAdmin, async (req, res) => {
    try {
      const config = await mayorista.configDe(pool, req.moduloId);
      const { rows: [conteo] } = await pool.query(
        `SELECT COUNT(*) FILTER (WHERE canal IN ('mayor', 'ambos') AND precio_mayor > 0)::int AS productos
         FROM productos WHERE modulo_id = $1 AND activo = true`, [req.moduloId]);
      res.json({ ...config, productos: conteo.productos });
    } catch (error) {
      console.error('Error leyendo venta al por mayor:', error);
      res.status(500).json({ error: 'Error interno del servidor' });
    }
  });

  app.put('/api/mayorista', authenticateToken, checkAccess, requireAdmin, async (req, res) => {
    try {
      const config = mayorista.leerConfig(req.body);
      await pool.query('UPDATE modulos SET mayorista = $1 WHERE id = $2', [JSON.stringify(config), req.moduloId]);
      res.json(config);
    } catch (error) {
      console.error('Error guardando venta al por mayor:', error);
      res.status(500).json({ error: 'Error interno del servidor' });
    }
  });

  return {};
};
