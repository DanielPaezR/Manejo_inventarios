const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const { JWT_SECRET } = require('../config/jwtSecret');
const { registrarActividad } = require('../helpers/metricasUso');

// Las sesiones duran 30 días (para no pedir el login a cada rato en el
// celular). Para que un usuario desactivado no siga entrando con un token
// viejo, se revisa que siga activo, y se toma su rol actual de la base (si
// el super admin le cambia el rol, aplica sin volver a iniciar sesión). El
// resultado se guarda 1 minuto.
const poolAuth = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false },
  max: 3,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});
const activosCache = new Map(); // id -> { activo, rol, hasta }
const estadoUsuario = async (id) => {
  const guardado = activosCache.get(id);
  if (guardado && guardado.hasta > Date.now()) return guardado;
  try {
    const { rows } = await poolAuth.query('SELECT activo, rol FROM usuarios WHERE id = $1', [id]);
    const estado = { activo: rows[0]?.activo === true, rol: rows[0]?.rol || null, hasta: Date.now() + 60 * 1000 };
    activosCache.set(id, estado);
    if (activosCache.size > 5000) activosCache.clear();
    return estado;
  } catch {
    // Si la base no responde, no se saca a nadie por eso.
    return { activo: true, rol: null };
  }
};
// Al editar o desactivar un usuario, que el cambio aplique de inmediato.
const olvidarUsuario = (id) => activosCache.delete(Number(id));

/**
 * Middleware de autenticación JWT
 * Verifica que el token sea válido y adjunta el usuario al request
 */
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ error: 'Token requerido' });
  }

  jwt.verify(token, JWT_SECRET, async (err, user) => {
    // 401 = la sesión no sirve (el frontend vuelve al login). Los 403 quedan
    // solo para "no tienes permiso", que no deben cerrar la sesión.
    if (err) {
      return res.status(401).json({ error: 'Token inválido o expirado' });
    }
    const estado = await estadoUsuario(user.id);
    if (!estado.activo) {
      return res.status(401).json({ error: 'Tu usuario está desactivado' });
    }
    if (estado.rol) user.rol = estado.rol;
    registrarActividad(poolAuth, user.id);
    req.user = user;
    next();
  });
};

/**
 * Middleware para verificar rol de administrador
 * Requiere que el usuario sea admin o super_admin
 */
const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'No autenticado' });
  }
  
  if (req.user.rol !== 'admin' && req.user.rol !== 'super_admin') {
    return res.status(403).json({ error: 'Se requieren permisos de administrador' });
  }
  
  next();
};

/**
 * Middleware para verificar rol de super administrador
 * Requiere que el usuario sea super_admin
 */
const requireSuperAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'No autenticado' });
  }
  
  if (req.user.rol !== 'super_admin') {
    return res.status(403).json({ error: 'Se requieren permisos de super administrador' });
  }
  
  next();
};

/**
 * Middleware para verificar que el usuario pertenece a un negocio
 * Útil para rutas que necesitan el negocio_id del usuario
 */
const requireNegocio = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'No autenticado' });
    }

    // Si es super_admin, puede pasar sin negocio específico
    if (req.user.rol === 'super_admin') {
      return next();
    }

    // Verificar que el usuario tiene negocio_id
    const { Pool } = require('pg');
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000,
    });

    const result = await pool.query(
      'SELECT negocio_id FROM usuarios WHERE id = $1 AND activo = true',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    if (!result.rows[0].negocio_id) {
      return res.status(400).json({ error: 'Usuario no tiene negocio asignado' });
    }

    req.negocioId = result.rows[0].negocio_id;
    next();
  } catch (error) {
    console.error('Error en requireNegocio:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
};

module.exports = {
  olvidarUsuario,
  authenticateToken,
  requireAdmin,
  requireSuperAdmin,
  requireNegocio
};