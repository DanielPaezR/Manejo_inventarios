import React, { useState, useEffect } from 'react';
import api from '../services/api';
import GestionModulos from './GestionModulos';
import RespaldosPanel from './RespaldosPanel';
import { pesos } from './PlanNegocio';
import './Negocios.css';

const Negocios = ({ user }) => {
  const [negocios, setNegocios] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [showGestionUsuarios, setShowGestionUsuarios] = useState(false);
  const [showEstadisticas, setShowEstadisticas] = useState(false);
  const [showGestionModulos, setShowGestionModulos] = useState(false);
  const [negocioSeleccionado, setNegocioSeleccionado] = useState(null);
  const [usuarios, setUsuarios] = useState([]);
  // Módulos del negocio seleccionado — se usa tanto en el modal "Ver
  // módulos" como en el checklist de acceso dentro de "Gestión de
  // Usuarios", así que se carga junto con `usuarios` en ambos casos.
  const [modulosDelNegocio, setModulosDelNegocio] = useState([]);
  const [estadisticas, setEstadisticas] = useState(null);
  const [loading, setLoading] = useState(false);
  const [mensaje, setMensaje] = useState('');

  const [formData, setFormData] = useState({
    nombre: '',
    direccion: '',
    telefono: '',
    email: '',
    ruc_nit: '',
    logo_url: '',
    tipo: 'tienda'
  });

  const [usuarioForm, setUsuarioForm] = useState({
    nombre: '',
    email: '',
    password: '',
    rol: 'trabajador'
  });

  useEffect(() => {
    cargarNegocios();
  }, []);

  const cargarNegocios = async () => {
    try {
      const response = await api.get('/negocios');
      setNegocios(response.data);
    } catch (error) {
      console.error('Error cargando negocios:', error);
      setMensaje('❌ Error al cargar negocios');
    }
  };

  // Igual que backend/src/helpers/planes.js (precio mensual sin IVA).
  const PLANES = [
    { id: '', nombre: 'Sin límites' },
    { id: 'emprende', nombre: 'Emprende', precio: 49900, resumen: '1 sede · 2 usuarios · para recoger' },
    { id: 'negocio', nombre: 'Negocio', precio: 89900, resumen: '1 sede · 5 usuarios · domicilios, proveedores, bolsillos' },
    { id: 'multisede', nombre: 'Multisede', precio: 149900, resumen: '3 sedes · usuarios ilimitados · ventas entre sedes' }
  ];
  const SEDE_ADICIONAL = 39900;
  const cambiarPlan = async (negocio, plan, sedesExtra = 0) => {
    try {
      const extra = plan === 'multisede' ? sedesExtra : 0;
      await api.put(`/negocios/${negocio.id}/plan`, { plan: plan || null, sedes_extra: extra });
      setNegocios(prev => prev.map(n => (n.id === negocio.id ? { ...n, plan: plan || null, sedes_extra: extra } : n)));
      setMensaje(`✅ ${negocio.nombre} ahora tiene el plan ${PLANES.find(p => p.id === plan)?.nombre}` +
        (extra ? ` con ${extra} sede${extra === 1 ? '' : 's'} adicional${extra === 1 ? '' : 'es'}` : ''));
    } catch (error) {
      setMensaje(`❌ ${error.response?.data?.error || 'No se pudo cambiar el plan'}`);
    } finally {
      setTimeout(() => setMensaje(''), 4000);
    }
  };

  const cargarUsuariosNegocio = async (negocioId) => {
    try {
      const response = await api.get(`/negocios/${negocioId}/usuarios`);
      setUsuarios(response.data);
    } catch (error) {
      console.error('Error cargando usuarios:', error);
      setMensaje('❌ Error al cargar usuarios');
    }
  };

  const cargarModulosNegocio = async (negocioId) => {
    try {
      const response = await api.get(`/negocios/${negocioId}/modulos`);
      setModulosDelNegocio(response.data);
    } catch (error) {
      console.error('Error cargando módulos:', error);
      setMensaje('❌ Error al cargar los módulos');
    }
  };

  const cargarEstadisticasNegocio = async (negocioId) => {
    try {
      const response = await api.get(`/estadisticas?negocio_id=${negocioId}`);
      setEstadisticas(response.data);
    } catch (error) {
      console.error('Error cargando estadísticas:', error);
      setMensaje('❌ Error al cargar estadísticas');
    }
  };

  const handleInputChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleUsuarioInputChange = (e) => {
    setUsuarioForm({
      ...usuarioForm,
      [e.target.name]: e.target.value
    });
  };

  const resetForm = () => {
    setFormData({
      nombre: '',
      direccion: '',
      telefono: '',
      email: '',
      ruc_nit: '',
      logo_url: '',
      tipo: 'tienda'
    });
    setShowForm(false);
  };

  const resetUsuarioForm = () => {
    setUsuarioForm({
      nombre: '',
      email: '',
      password: '',
      rol: 'trabajador'
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      await api.post('/negocios', formData);
      setMensaje('✅ Negocio creado correctamente');
      resetForm();
      cargarNegocios();
    } catch (error) {
      console.error('Error creando negocio:', error);
      setMensaje('❌ Error al crear el negocio');
    } finally {
      setLoading(false);
      setTimeout(() => setMensaje(''), 5000);
    }
  };

  const handleCrearUsuario = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      await api.post(`/negocios/${negocioSeleccionado.id}/usuarios`, usuarioForm);
      setMensaje('✅ Usuario creado correctamente');
      resetUsuarioForm();
      cargarUsuariosNegocio(negocioSeleccionado.id);
    } catch (error) {
      console.error('Error creando usuario:', error);
      setMensaje(`❌ ${error.response?.data?.error || 'Error al crear el usuario'}`);
    } finally {
      setLoading(false);
      setTimeout(() => setMensaje(''), 5000);
    }
  };

  // Edición de un usuario (nombre, correo, rol y contraseña nueva opcional).
  const [editandoUsuario, setEditandoUsuario] = useState(null); // id
  const [formEdicion, setFormEdicion] = useState({ nombre: '', email: '', rol: 'trabajador', password: '' });
  const [guardandoUsuario, setGuardandoUsuario] = useState(false);

  const empezarEdicion = (usuario) => {
    setEditandoUsuario(usuario.id);
    setFormEdicion({ nombre: usuario.nombre, email: usuario.email, rol: usuario.rol, password: '' });
  };

  const guardarEdicion = async (e) => {
    e.preventDefault();
    try {
      setGuardandoUsuario(true);
      await api.put(`/usuarios/${editandoUsuario}`, formEdicion);
      setMensaje(`✅ Usuario actualizado${formEdicion.password ? ' (con contraseña nueva)' : ''}`);
      setEditandoUsuario(null);
      cargarUsuariosNegocio(negocioSeleccionado.id);
    } catch (error) {
      setMensaje(`❌ ${error.response?.data?.error || 'No se pudo actualizar el usuario'}`);
    } finally {
      setGuardandoUsuario(false);
      setTimeout(() => setMensaje(''), 5000);
    }
  };

  const eliminarUsuario = async (usuarioId) => {
    if (!window.confirm('¿Estás seguro de que quieres eliminar este usuario?')) {
      return;
    }

    try {
      await api.delete(`/usuarios/${usuarioId}`);
      setMensaje('✅ Usuario eliminado correctamente');
      cargarUsuariosNegocio(negocioSeleccionado.id);
    } catch (error) {
      console.error('Error eliminando usuario:', error);
      setMensaje('❌ Error al eliminar el usuario');
    }
  };

  const abrirGestionUsuarios = async (negocio) => {
    setNegocioSeleccionado(negocio);
    setShowGestionUsuarios(true);
    await Promise.all([cargarUsuariosNegocio(negocio.id), cargarModulosNegocio(negocio.id)]);
  };

  const abrirEstadisticas = async (negocio) => {
    setNegocioSeleccionado(negocio);
    setShowEstadisticas(true);
    await cargarEstadisticasNegocio(negocio.id);
  };

  const abrirGestionModulos = (negocio) => {
    setNegocioSeleccionado(negocio);
    setShowGestionModulos(true);
  };

  const toggleAccesoModulo = async (usuarioId, moduloId, tieneAcceso) => {
    try {
      if (tieneAcceso) {
        await api.delete(`/usuarios/${usuarioId}/modulos/${moduloId}`);
      } else {
        await api.post(`/usuarios/${usuarioId}/modulos/${moduloId}`);
      }
      await cargarUsuariosNegocio(negocioSeleccionado.id);
    } catch (error) {
      console.error('Error cambiando acceso a módulo:', error);
      setMensaje(error.response?.data?.error || '❌ Error al cambiar el acceso al módulo');
      setTimeout(() => setMensaje(''), 4000);
    }
  };

  // Desactivar bloquea el login de los usuarios del negocio (POST
  // /api/login filtra WHERE activo = true) de forma reversible — no hay
  // borrado real. El prompt hace de confirmación y de captura del motivo
  // (opcional) en un solo paso; cancelar el prompt cancela la acción.
  const cambiarEstadoNegocio = async (negocio) => {
    if (negocio.activo) {
      const motivo = window.prompt(
        `¿Desactivar "${negocio.nombre}"? Esto bloqueará el inicio de sesión de sus usuarios.\n\nMotivo (opcional):`
      );
      if (motivo === null) return;

      try {
        await api.put(`/negocios/${negocio.id}/estado`, { activo: false, motivo: motivo || null });
        setMensaje(`✅ "${negocio.nombre}" desactivado`);
        cargarNegocios();
      } catch (error) {
        console.error('Error desactivando negocio:', error);
        setMensaje('❌ Error al desactivar el negocio');
      } finally {
        setTimeout(() => setMensaje(''), 4000);
      }
    } else {
      if (!window.confirm(`¿Reactivar "${negocio.nombre}"?`)) return;

      try {
        await api.put(`/negocios/${negocio.id}/estado`, { activo: true });
        setMensaje(`✅ "${negocio.nombre}" reactivado`);
        cargarNegocios();
      } catch (error) {
        console.error('Error reactivando negocio:', error);
        setMensaje('❌ Error al reactivar el negocio');
      } finally {
        setTimeout(() => setMensaje(''), 4000);
      }
    }
  };

  // El backend decide si borra de verdad o solo desactiva (según si el
  // negocio tiene módulos o usuarios asociados) — mismo patrón que
  // handleEliminarModulo en GestionModulos.jsx.
  const eliminarNegocio = async (negocio) => {
    if (!window.confirm(`¿Eliminar el negocio "${negocio.nombre}"?\n\nSi tiene módulos o usuarios asociados, se desactivará en vez de eliminarse.`)) {
      return;
    }

    try {
      const response = await api.delete(`/negocios/${negocio.id}`);
      setMensaje(response.data.eliminado ? `✅ ${response.data.message}` : `⚠️ ${response.data.message}`);
      cargarNegocios();
    } catch (error) {
      console.error('Error eliminando negocio:', error);
      setMensaje(error.response?.data?.error || '❌ Error al eliminar el negocio');
    } finally {
      setTimeout(() => setMensaje(''), 6000);
    }
  };

  return (
    <div className="negocios-container">
      {/* Modal Gestión de Usuarios */}
      {showGestionUsuarios && (
        <div className="modal-overlay">
          <div className="modal-container">
            <div className="modal-header">
              <h2>👥 Gestión de Usuarios - {negocioSeleccionado?.nombre}</h2>
              <button className="btn-close" onClick={() => setShowGestionUsuarios(false)}>×</button>
            </div>
            
            <div className="modal-content">
              {/* Formulario Crear Usuario */}
              <div className="usuario-form-section">
                <h3>➕ Crear Nuevo Usuario</h3>
                <form onSubmit={handleCrearUsuario} className="usuario-form">
                  <div className="form-grid">
                    <div className="form-group">
                      <label>Nombre *:</label>
                      <input
                        type="text"
                        name="nombre"
                        value={usuarioForm.nombre}
                        onChange={handleUsuarioInputChange}
                        required
                        placeholder="Nombre completo"
                      />
                    </div>
                    
                    <div className="form-group">
                      <label>Email *:</label>
                      <input
                        type="email"
                        name="email"
                        value={usuarioForm.email}
                        onChange={handleUsuarioInputChange}
                        required
                        placeholder="usuario@negocio.com"
                      />
                    </div>
                    
                    <div className="form-group">
                      <label>Contraseña *:</label>
                      <input
                        type="password"
                        name="password"
                        value={usuarioForm.password}
                        onChange={handleUsuarioInputChange}
                        required
                        placeholder="Mínimo 6 caracteres"
                        minLength="6"
                      />
                    </div>
                    
                    <div className="form-group">
                      <label>Rol *:</label>
                      <select
                        name="rol"
                        value={usuarioForm.rol}
                        onChange={handleUsuarioInputChange}
                        required
                      >
                        <option value="trabajador">Trabajador</option>
                        <option value="admin">Administrador</option>
                      </select>
                    </div>
                  </div>
                  
                  <button type="submit" disabled={loading} className="btn-primary">
                    {loading ? 'Creando...' : 'Crear Usuario'}
                  </button>
                </form>
              </div>

              {/* Lista de Usuarios Existentes */}
              <div className="usuarios-list-section">
                <h3>📋 Usuarios del Negocio</h3>
                <div className="usuarios-grid">
                  {usuarios.map(usuario => (
                    <div key={usuario.id} className="usuario-card">
                      <div className="usuario-card-top">
                        {editandoUsuario === usuario.id ? (
                          <form className="usuario-edicion" onSubmit={guardarEdicion}>
                            <label>
                              <span>Nombre</span>
                              <input type="text" required minLength={2} value={formEdicion.nombre}
                                onChange={(e) => setFormEdicion(f => ({ ...f, nombre: e.target.value }))} />
                            </label>
                            <label>
                              <span>Correo (con este inicia sesión)</span>
                              <input type="email" required value={formEdicion.email}
                                onChange={(e) => setFormEdicion(f => ({ ...f, email: e.target.value }))} />
                            </label>
                            <label>
                              <span>Rol</span>
                              <select value={formEdicion.rol} onChange={(e) => setFormEdicion(f => ({ ...f, rol: e.target.value }))}>
                                <option value="trabajador">Trabajador</option>
                                <option value="admin">Administrador</option>
                              </select>
                            </label>
                            <label>
                              <span>Contraseña nueva <small>(déjala vacía para no cambiarla)</small></span>
                              <input type="password" minLength={6} autoComplete="new-password" placeholder="Mínimo 6 caracteres"
                                value={formEdicion.password} onChange={(e) => setFormEdicion(f => ({ ...f, password: e.target.value }))} />
                            </label>
                            <div className="usuario-edicion__acciones">
                              <button type="button" className="btn-secondary" onClick={() => setEditandoUsuario(null)} disabled={guardandoUsuario}>Cancelar</button>
                              <button type="submit" className="btn-primary" disabled={guardandoUsuario}>{guardandoUsuario ? 'Guardando...' : 'Guardar cambios'}</button>
                            </div>
                          </form>
                        ) : (
                        <div className="usuario-info">
                          <h4>{usuario.nombre}</h4>
                          <p><strong>Email:</strong> {usuario.email}</p>
                          <p><strong>Rol:</strong>
                            <span className={`rol-badge ${usuario.rol}`}>
                              {usuario.rol === 'admin' ? 'Administrador' : 'Trabajador'}
                            </span>
                          </p>
                          <p><strong>Creado:</strong> {usuario.fecha_creacion ? new Date(usuario.fecha_creacion).toLocaleDateString() : '—'}</p>
                        </div>
                        )}
                        <div className="usuario-actions">
                          {editandoUsuario !== usuario.id && (
                            <button type="button" onClick={() => empezarEdicion(usuario)} className="btn-editar-usuario">
                              ✏️ Editar
                            </button>
                          )}
                          <button
                            onClick={() => eliminarUsuario(usuario.id)}
                            className="btn-eliminar"
                            disabled={usuario.email === user.email}
                          >
                            🗑️ Eliminar
                          </button>
                        </div>
                      </div>

                      {/* Acceso a módulos: se controla igual para admin y
                          trabajador vía usuario_modulos — super_admin
                          decide explícitamente a cuáles tiene acceso cada
                          credencial (ver POST /api/login). */}
                      {modulosDelNegocio.length > 0 && (
                        <div className="usuario-modulos-checklist">
                          <span className="usuario-modulos-label">Acceso a módulos:</span>
                          {modulosDelNegocio.map(modulo => {
                            const tieneAcceso = usuario.modulos_asignados?.some(m => m.id === modulo.id);
                            return (
                              <label key={modulo.id} className="usuario-modulo-check">
                                <input
                                  type="checkbox"
                                  checked={!!tieneAcceso}
                                  onChange={() => toggleAccesoModulo(usuario.id, modulo.id, tieneAcceso)}
                                />
                                {modulo.nombre}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Estadísticas */}
      {showEstadisticas && (
        <div className="modal-overlay">
          <div className="modal-container">
            <div className="modal-header">
              <h2>📊 Estadísticas - {negocioSeleccionado?.nombre}</h2>
              <button className="btn-close" onClick={() => setShowEstadisticas(false)}>×</button>
            </div>
            
            <div className="modal-content">
              {estadisticas ? (
                <div className="estadisticas-grid">
                  <div className="estadistica-card">
                    <h3>💰 Ventas Hoy</h3>
                    <p className="estadistica-valor">${estadisticas.ventasHoy.monto.toLocaleString()}</p>
                    <p className="estadistica-desc">{estadisticas.ventasHoy.total} ventas</p>
                  </div>
                  
                  <div className="estadistica-card">
                    <h3>📦 Stock Bajo</h3>
                    <p className="estadistica-valor">{estadisticas.productosStockBajo.total}</p>
                    <p className="estadistica-desc">productos</p>
                  </div>
                  
                  <div className="estadistica-card">
                    <h3>🔥 Top Productos</h3>
                    <div className="top-productos">
                      {estadisticas.topProductos.map((producto, index) => (
                        <div key={index} className="top-producto">
                          <span className="ranking">#{index + 1}</span>
                          <span className="producto-nombre">{producto.nombre}</span>
                          <span className="producto-vendido">{producto.total_vendido} und</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  
                  <div className="estadistica-card full-width">
                    <h3>📈 Ventas Última Semana</h3>
                    <div className="ventas-semana">
                      {estadisticas.ventasUltimaSemana.map((dia, index) => (
                        <div key={index} className="venta-dia">
                          <span className="dia">{new Date(dia.fecha).toLocaleDateString('es-ES', { weekday: 'short' })}</span>
                          <span className="ventas-cantidad">{dia.cantidad} ventas</span>
                          <span className="ventas-total">${dia.total.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <p>Cargando estadísticas...</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Gestión de Módulos (crear/eliminar módulos y acceso de trabajadores) */}
      {showGestionModulos && (
        <GestionModulos
          negocioId={negocioSeleccionado?.id}
          negocioNombre={negocioSeleccionado?.nombre}
          onClose={() => setShowGestionModulos(false)}
        />
      )}

      {/* Contenido Principal */}
      <div className="negocios-header">
        <button 
          onClick={() => setShowForm(true)}
          className="btn-primary"
        >
          🏢 Nuevo Negocio
        </button>
      </div>

      {mensaje && <div className="mensaje">{mensaje}</div>}

      {/* Formulario de Negocio */}
      {showForm && (
        <div className="form-overlay">
          <div className="form-container">
            <h2>Nuevo Negocio</h2>
            
            <form onSubmit={handleSubmit}>
              <div className="form-grid">
                <div className="form-group full-width">
                  <label>Nombre del Negocio *:</label>
                  <input
                    type="text"
                    name="nombre"
                    value={formData.nombre}
                    onChange={handleInputChange}
                    required
                    placeholder="Mi Negocio S.A.S"
                  />
                </div>

                <div className="form-group full-width">
                  <label>Tipo de negocio:</label>
                  <select name="tipo" value={formData.tipo} onChange={handleInputChange}>
                    <option value="tienda">Tienda (atiende clientes, catálogo)</option>
                    <option value="restaurante">Restaurante / estadero (atiende mesas, menú)</option>
                  </select>
                </div>

                <div className="form-group full-width">
                  <label>Dirección:</label>
                  <input
                    type="text"
                    name="direccion"
                    value={formData.direccion}
                    onChange={handleInputChange}
                    placeholder="Calle 123 # 45-67"
                  />
                </div>

                <div className="form-group">
                  <label>Teléfono:</label>
                  <input
                    type="text"
                    name="telefono"
                    value={formData.telefono}
                    onChange={handleInputChange}
                    placeholder="3001234567"
                  />
                </div>

                <div className="form-group">
                  <label>Email:</label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    placeholder="info@negocio.com"
                  />
                </div>

                <div className="form-group">
                  <label>NIT/RUC:</label>
                  <input
                    type="text"
                    name="ruc_nit"
                    value={formData.ruc_nit}
                    onChange={handleInputChange}
                    placeholder="123456789-0"
                  />
                </div>

                <div className="form-group">
                  <label>URL del Logo (opcional):</label>
                  <input
                    type="url"
                    name="logo_url"
                    value={formData.logo_url}
                    onChange={handleInputChange}
                    placeholder="https://ejemplo.com/logo.png"
                  />
                </div>
              </div>

              <div className="form-actions">
                <button type="submit" disabled={loading} className="btn-primary">
                  {loading ? 'Creando...' : 'Crear Negocio'}
                </button>
                <button type="button" onClick={resetForm} className="btn-secondary">
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <RespaldosPanel />

      {/* Lista de Negocios */}
      <div className="negocios-grid">
        {negocios.map(negocio => (
          <div key={negocio.id} className={`negocio-card ${!negocio.activo ? 'negocio-inactivo' : ''}`}>
            <div className="negocio-header">
              <h3>{negocio.nombre}</h3>
              <span className={`estado ${negocio.activo ? 'activo' : 'inactivo'}`}>
                {negocio.activo ? 'Activo' : 'Inactivo'}
              </span>
            </div>

            <div className="negocio-info">
              {negocio.direccion && (
                <p><strong>📍 Dirección:</strong> {negocio.direccion}</p>
              )}
              {negocio.telefono && (
                <p><strong>📞 Teléfono:</strong> {negocio.telefono}</p>
              )}
              {negocio.email && (
                <p><strong>📧 Email:</strong> {negocio.email}</p>
              )}
              {negocio.ruc_nit && (
                <p><strong>🔢 NIT/RUC:</strong> {negocio.ruc_nit}</p>
              )}
              <p><strong>🏷️ Tipo:</strong> {negocio.tipo === 'tienda' ? 'Tienda' : 'Restaurante / estadero'}</p>
              <p><strong>📅 Creado:</strong> {new Date(negocio.fecha_creacion).toLocaleDateString()}</p>
              <label className="negocio-plan">
                <strong>📦 Plan:</strong>
                <select value={negocio.plan || ''} onChange={(e) => cambiarPlan(negocio, e.target.value, negocio.sedes_extra || 0)}>
                  {PLANES.map(p => <option key={p.id} value={p.id}>{p.nombre}{p.precio ? ` · ${pesos(p.precio)}/mes` : ''}</option>)}
                </select>
              </label>
              {PLANES.find(p => p.id === (negocio.plan || ''))?.resumen && (
                <p className="negocio-plan-resumen">{PLANES.find(p => p.id === negocio.plan).resumen}</p>
              )}
              {negocio.plan === 'multisede' && (
                <label className="negocio-plan">
                  <strong>➕ Sedes adicionales:</strong>
                  <select value={negocio.sedes_extra || 0} onChange={(e) => cambiarPlan(negocio, 'multisede', Number(e.target.value))}>
                    {Array.from({ length: 11 }, (_, i) => (
                      <option key={i} value={i}>{i === 0 ? 'Ninguna' : `${i} (+${pesos(i * SEDE_ADICIONAL)}/mes)`}</option>
                    ))}
                  </select>
                </label>
              )}
              {!negocio.activo && negocio.motivo_desactivacion && (
                <p className="negocio-motivo-desactivacion">
                  <strong>⚠️ Motivo de desactivación:</strong> {negocio.motivo_desactivacion}
                </p>
              )}
            </div>

            <div className="negocio-actions">
              <button
                onClick={() => abrirGestionUsuarios(negocio)}
                className="btn-gestion-usuarios"
              >
                👥 Gestionar Usuarios
              </button>
              <button
                onClick={() => abrirGestionModulos(negocio)}
                className="btn-ver-modulos"
              >
                🧩 Gestionar módulos
              </button>
              <button
                onClick={() => abrirEstadisticas(negocio)}
                className="btn-estadisticas"
              >
                📊 Ver Estadísticas
              </button>
              <button
                onClick={() => cambiarEstadoNegocio(negocio)}
                className={negocio.activo ? 'btn-desactivar' : 'btn-reactivar'}
              >
                {negocio.activo ? '🚫 Desactivar' : '✅ Reactivar'}
              </button>
              <button
                onClick={() => eliminarNegocio(negocio)}
                className="btn-eliminar-negocio"
              >
                🗑️ Eliminar
              </button>
            </div>
          </div>
        ))}
      </div>

      {negocios.length === 0 && (
        <div className="empty-state">
          <p>No hay negocios registrados</p>
          <button 
            onClick={() => setShowForm(true)}
            className="btn-primary"
          >
            🏢 Crear Primer Negocio
          </button>
        </div>
      )}
    </div>
  );
};

export default Negocios;