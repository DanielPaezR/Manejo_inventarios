// Métricas de uso de los negocios:
//   GET /api/superadmin/uso?dias=30  → panel del super admin (sesión de super_admin)
//   GET /api/kyro/v1/estado?dias=30  → plataforma Kyro (Authorization: Bearer KYRO_API_TOKEN; sin variable, 503)
const crypto = require('crypto');
const { resumen, paraKyro } = require('../helpers/metricasUso');

module.exports = ({ app, pool, authenticateToken, requireSuperAdmin }) => {
  app.get('/api/superadmin/uso', authenticateToken, requireSuperAdmin, async (req, res) => {
    try {
      res.json(await resumen(pool, { dias: req.query.dias }));
    } catch (error) {
      console.error('Error en métricas de uso:', error);
      res.status(500).json({ error: 'Error interno del servidor' });
    }
  });

  app.get('/api/kyro/v1/estado', async (req, res) => {
    const esperado = process.env.KYRO_API_TOKEN || '';
    if (esperado.length < 24) return res.status(503).json({ error: 'API de Kyro no configurada' });
    const dado = (req.headers.authorization || '').replace(/^Bearer /, '');
    const a = Buffer.from(dado);
    const b = Buffer.from(esperado);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'No autorizado' });
    try {
      const proto = (req.get('x-forwarded-proto') || req.protocol).split(',')[0];
      const base = (process.env.PUBLIC_BASE_URL || `${proto}://${req.get('host')}`).replace(/\/+$/, '');
      res.json(paraKyro(await resumen(pool, { dias: req.query.dias }), base));
    } catch (error) {
      console.error('Error en estado para Kyro:', error);
      res.status(500).json({ error: 'Error interno del servidor' });
    }
  });

  return {};
};
