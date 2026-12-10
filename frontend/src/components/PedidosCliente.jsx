import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import EstadoPagoPedido from './EstadoPagoPedido';
import ListaEmpaque from './ListaEmpaque';
import EnvioMensajero from './EnvioMensajero';
import RegistrarPedido from './RegistrarPedido';
import { textosNegocio, tipoNegocioUsuario } from '../utils/tipoNegocio';
import { useModulo } from '../hooks/useModulo';
import { enlaceAvisoCliente } from '../utils/etapaPedido';
import './PedidosCliente.css';

const ESTADO_INFO = {
  pendiente: { color: '#feebc8', textColor: '#9c4221', label: '⏳ Pendiente' },
  confirmado: { color: '#bee3f8', textColor: '#2c5282', label: '👀 Confirmado' },
  completado: { color: '#c6f6d5', textColor: '#22543d', label: '✅ Completado' },
  cancelado: { color: '#e2e8f0', textColor: '#4a5568', label: '❌ Cancelado' }
};

// Etapa de preparación (pedido activo): se muestra en vez de "Confirmado".
const ETAPA_INFO = {
  empacado: { color: '#e9d8fd', textColor: '#553c9a', label: '📦 Empacado', labelRecoger: '🛍️ Listo para recoger' },
  en_camino: { color: '#fefcbf', textColor: '#744210', label: '🛵 En camino' }
};

const formatearMoneda = (valor) => `$${Number(valor || 0).toLocaleString('es-CO')}`;

// Conversión estándar de la llave pública VAPID (base64 URL-safe) al
// Uint8Array que pide pushManager.subscribe(applicationServerKey: ...).
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// Polling simple (no websockets) para que los pedidos nuevos del menú QR
// aparezcan sin que el usuario tenga que recargar la página a mano.
const INTERVALO_POLLING_MS = 30000;

const PedidosCliente = ({ user }) => {
  const { moduloActivo } = useModulo();
  const nombreNegocio = moduloActivo?.nombre_publico || moduloActivo?.negocio_nombre || moduloActivo?.nombre;
  const [pedidos, setPedidos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [expandidoId, setExpandidoId] = useState(null);
  const [registrando, setRegistrando] = useState(false);

  const [editandoId, setEditandoId] = useState(null);
  const [itemsEdit, setItemsEdit] = useState([]);
  const [mesaNombreEdit, setMesaNombreEdit] = useState('');
  const [productos, setProductos] = useState([]);
  const [productoAAgregar, setProductoAAgregar] = useState('');
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);

  const [accionEnCurso, setAccionEnCurso] = useState(null); // `${id}-${accion}`
  const [eliminandoCancelados, setEliminandoCancelados] = useState(false);

  const [modalCompletar, setModalCompletar] = useState(null); // { pedidoId }
  const [metodoPagoCompletar, setMetodoPagoCompletar] = useState('efectivo');
  const [clientes, setClientes] = useState([]);
  const [clienteIdCompletar, setClienteIdCompletar] = useState('');
  const [completando, setCompletando] = useState(false);


  // Notificaciones push de pedidos nuevos. Disponible para admin y
  // trabajador por igual (no depende de esAdmin) — cualquiera que atienda
  // el negocio puede querer enterarse de un pedido nuevo sin la app abierta.
  const [permisoNotificaciones, setPermisoNotificaciones] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [suscripcionActiva, setSuscripcionActiva] = useState(false);
  const [cargandoNotificaciones, setCargandoNotificaciones] = useState(false);
  const [mensajeNotificaciones, setMensajeNotificaciones] = useState('');

  const pollingRef = useRef(null);

  const cargarPedidos = useCallback(async ({ silencioso = false } = {}) => {
    if (!moduloActivo) return;
    try {
      if (!silencioso) setLoading(true);
      const response = await api.get('/pedidos-cliente');
      setPedidos(response.data);
    } catch (error) {
      console.error('Error cargando pedidos de cliente:', error);
      if (!silencioso) setMensaje('❌ Error al cargar los pedidos');
    } finally {
      if (!silencioso) setLoading(false);
    }
  }, [moduloActivo]);

  useEffect(() => {
    cargarPedidos();
  }, [cargarPedidos]);

  // Al cargar, revisa si este dispositivo ya tiene una suscripción push
  // activa (independiente del permiso del navegador, que puede estar en
  // 'granted' sin que exista una suscripción guardada todavía).
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    navigator.serviceWorker.ready
      .then(registration => registration.pushManager.getSubscription())
      .then(subscription => setSuscripcionActiva(!!subscription))
      .catch(error => console.error('Error verificando suscripción push:', error));
  }, []);

  // Refresco automático cada 30s, sin mostrar el spinner de carga inicial
  // ni pisar una edición en curso (perdería lo que el usuario está tecleando).
  useEffect(() => {
    if (!moduloActivo) return;
    pollingRef.current = setInterval(() => {
      if (editandoId === null) {
        cargarPedidos({ silencioso: true });
      }
    }, INTERVALO_POLLING_MS);
    return () => clearInterval(pollingRef.current);
  }, [moduloActivo, editandoId, cargarPedidos]);

  const cargarProductos = async () => {
    try {
      const response = await api.get('/productos');
      setProductos(response.data);
    } catch (error) {
      console.error('Error cargando productos:', error);
    }
  };

  const cargarClientes = async () => {
    try {
      const response = await api.get('/clientes');
      setClientes(response.data);
    } catch (error) {
      console.error('Error cargando clientes:', error);
    }
  };

  const toggleExpandido = (id) => {
    if (editandoId !== null) return; // no colapsar el pedido que se está editando
    setExpandidoId(prev => (prev === id ? null : id));
  };

  const iniciarEdicion = (pedido) => {
    setEditandoId(pedido.id);
    setExpandidoId(pedido.id);
    setMesaNombreEdit(pedido.mesa_nombre);
    setItemsEdit(pedido.detalles.map(d => ({
      producto_id: d.producto_id,
      nombre_producto: d.nombre_producto,
      cantidad: d.cantidad,
      precio_unitario: Number(d.precio_unitario)
    })));
    if (productos.length === 0) cargarProductos();
  };

  const cancelarEdicion = () => {
    setEditandoId(null);
    setItemsEdit([]);
    setProductoAAgregar('');
  };

  const actualizarCantidadEdit = (productoId, cantidad) => {
    setItemsEdit(prev => prev.map(item =>
      item.producto_id === productoId ? { ...item, cantidad } : item
    ));
  };

  const eliminarItemEdit = (productoId) => {
    setItemsEdit(prev => prev.filter(item => item.producto_id !== productoId));
  };

  const agregarProductoEdit = (productoId) => {
    const producto = productos.find(p => p.id === parseInt(productoId));
    if (!producto || itemsEdit.find(i => i.producto_id === producto.id)) return;
    setItemsEdit(prev => [...prev, {
      producto_id: producto.id,
      nombre_producto: producto.nombre,
      cantidad: 1,
      precio_unitario: Number(producto.precio_venta)
    }]);
  };

  const totalEdit = () => itemsEdit.reduce((sum, i) => sum + (Number(i.cantidad) || 0) * i.precio_unitario, 0);

  const guardarEdicion = async (id) => {
    if (!mesaNombreEdit.trim()) {
      setMensaje(`⚠️ ${textosNegocio(tipoNegocioUsuario()).faltaNombrePedido}`);
      return;
    }
    if (itemsEdit.length === 0) {
      setMensaje('⚠️ El pedido debe tener al menos un producto');
      return;
    }

    try {
      setGuardandoEdicion(true);
      await api.put(`/pedidos-cliente/${id}`, {
        mesa_nombre: mesaNombreEdit.trim(),
        items: itemsEdit.map(i => ({ producto_id: i.producto_id, cantidad: Number(i.cantidad) }))
      });
      setMensaje('✅ Pedido actualizado');
      setEditandoId(null);
      setItemsEdit([]);
      cargarPedidos();
    } catch (error) {
      console.error('Error guardando edición del pedido:', error);
      setMensaje(`❌ ${error.response?.data?.error || 'Error al guardar los cambios'}`);
    } finally {
      setGuardandoEdicion(false);
      setTimeout(() => setMensaje(''), 4000);
    }
  };

  const confirmarPedido = async (id) => {
    try {
      setAccionEnCurso(`${id}-confirmar`);
      await api.put(`/pedidos-cliente/${id}/confirmar`);
      setMensaje('✅ Pedido confirmado');
      cargarPedidos();
    } catch (error) {
      console.error('Error confirmando pedido:', error);
      setMensaje(`❌ ${error.response?.data?.error || 'Error al confirmar el pedido'}`);
    } finally {
      setAccionEnCurso(null);
      setTimeout(() => setMensaje(''), 4000);
    }
  };

  // Empacado → en camino (domicilios). etapa null lo devuelve a recibido.
  const cambiarEtapa = async (pedido, etapa) => {
    try {
      setAccionEnCurso(`${pedido.id}-etapa`);
      await api.put(`/pedidos-cliente/${pedido.id}/etapa`, { etapa });
      setMensaje(etapa === 'en_camino' ? '🛵 Pedido marcado en camino. Avísale al cliente con el botón de WhatsApp.'
        : etapa === 'empacado' ? `${pedido.es_domicilio ? '📦 Pedido empacado' : '🛍️ Pedido listo para recoger'}. Avísale al cliente con el botón de WhatsApp.`
          : '↩️ Etapa deshecha');
      setExpandidoId(pedido.id);
      cargarPedidos();
    } catch (error) {
      console.error('Error cambiando etapa:', error);
      setMensaje(`❌ ${error.response?.data?.error || 'No se pudo cambiar la etapa del pedido'}`);
    } finally {
      setAccionEnCurso(null);
      setTimeout(() => setMensaje(''), 4000);
    }
  };

  const cancelarPedido = async (id) => {
    if (!confirm('¿Cancelar este pedido? Esta acción no se puede deshacer.')) return;
    try {
      setAccionEnCurso(`${id}-cancelar`);
      await api.put(`/pedidos-cliente/${id}/cancelar`);
      setMensaje('✅ Pedido cancelado');
      cargarPedidos();
    } catch (error) {
      console.error('Error cancelando pedido:', error);
      setMensaje(`❌ ${error.response?.data?.error || 'Error al cancelar el pedido'}`);
    } finally {
      setAccionEnCurso(null);
      setTimeout(() => setMensaje(''), 4000);
    }
  };

  const eliminarPedido = async (id) => {
    if (!confirm('¿Eliminar este pedido? Esta acción no se puede deshacer.')) return;
    try {
      setAccionEnCurso(`${id}-eliminar`);
      await api.delete(`/pedidos-cliente/${id}`);
      setMensaje('✅ Pedido eliminado');
      cargarPedidos();
    } catch (error) {
      console.error('Error eliminando pedido:', error);
      setMensaje(`❌ ${error.response?.data?.error || 'Error al eliminar el pedido'}`);
    } finally {
      setAccionEnCurso(null);
      setTimeout(() => setMensaje(''), 4000);
    }
  };

  const eliminarTodosCancelados = async () => {
    const cantidadCancelados = pedidos.filter(p => p.estado === 'cancelado').length;
    if (!confirm(`¿Eliminar los ${cantidadCancelados} pedidos cancelados? Esta acción no se puede deshacer.`)) return;
    try {
      setEliminandoCancelados(true);
      const response = await api.delete('/pedidos-cliente/cancelados');
      setMensaje(`✅ ${response.data.eliminados} pedido(s) cancelado(s) eliminado(s)`);
      cargarPedidos();
    } catch (error) {
      console.error('Error eliminando pedidos cancelados:', error);
      setMensaje(`❌ ${error.response?.data?.error || 'Error al eliminar los pedidos cancelados'}`);
    } finally {
      setEliminandoCancelados(false);
      setTimeout(() => setMensaje(''), 4000);
    }
  };

  const abrirModalCompletar = (id) => {
    const pedido = pedidos.find(p => p.id === id);
    setModalCompletar({ pedidoId: id });
    setMetodoPagoCompletar(pedido?.pagado ? (pedido.metodo_pago_cliente || 'efectivo') : 'efectivo');
    setClienteIdCompletar('');
    if (clientes.length === 0) cargarClientes();
  };

  const confirmarCompletar = async () => {
    if (metodoPagoCompletar === 'credito' && !clienteIdCompletar) {
      setMensaje('⚠️ Selecciona un cliente para completar como crédito');
      return;
    }

    try {
      setCompletando(true);
      await api.put(`/pedidos-cliente/${modalCompletar.pedidoId}/completar`, {
        metodo_pago: metodoPagoCompletar,
        ...(clienteIdCompletar && { cliente_id: parseInt(clienteIdCompletar) })
      });
      setMensaje('✅ Pedido completado, venta registrada');
      setModalCompletar(null);
      cargarPedidos();
    } catch (error) {
      console.error('Error completando pedido:', error);
      setMensaje(`❌ ${error.response?.data?.error || 'Error al completar el pedido'}`);
    } finally {
      setCompletando(false);
      setTimeout(() => setMensaje(''), 4000);
    }
  };

  const activarNotificaciones = async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setMensajeNotificaciones('⚠️ Este navegador no soporta notificaciones push');
      setTimeout(() => setMensajeNotificaciones(''), 4000);
      return;
    }

    try {
      setCargandoNotificaciones(true);
      const permiso = await Notification.requestPermission();
      setPermisoNotificaciones(permiso);

      if (permiso !== 'granted') {
        setMensajeNotificaciones('⚠️ No activaste el permiso. Puedes hacerlo después desde la configuración de notificaciones del navegador para este sitio.');
        return;
      }

      const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
      if (!vapidPublicKey) {
        setMensajeNotificaciones('⚠️ Falta configurar la llave pública de notificaciones');
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
      });

      await api.post('/push/suscribir', subscription.toJSON());
      setSuscripcionActiva(true);
      setMensajeNotificaciones('✅ Notificaciones activadas');
    } catch (error) {
      console.error('Error activando notificaciones push:', error);
      setMensajeNotificaciones('❌ No se pudieron activar las notificaciones');
    } finally {
      setCargandoNotificaciones(false);
      setTimeout(() => setMensajeNotificaciones(''), 4000);
    }
  };

  const desactivarNotificaciones = async () => {
    try {
      setCargandoNotificaciones(true);
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();

      if (subscription) {
        await api.delete('/push/suscribir', { data: { endpoint: subscription.endpoint } });
        await subscription.unsubscribe();
      }

      setSuscripcionActiva(false);
      setMensajeNotificaciones('✅ Notificaciones desactivadas');
    } catch (error) {
      console.error('Error desactivando notificaciones push:', error);
      setMensajeNotificaciones('❌ No se pudieron desactivar las notificaciones');
    } finally {
      setCargandoNotificaciones(false);
      setTimeout(() => setMensajeNotificaciones(''), 4000);
    }
  };

  if (!moduloActivo) {
    return (
      <div className="pedidos-cliente-container">
        <div className="alert alert-warning">
          ⚠️ No hay módulo activo. Selecciona un módulo para gestionar pedidos de clientes.
        </div>
      </div>
    );
  }

  return (
    <div className="pedidos-cliente-container">
      <div className="pedidos-cliente-header">
        <div className="pedidos-cliente-header-acciones">
          {pedidos.some(p => p.estado === 'cancelado') && (
            <button
              onClick={eliminarTodosCancelados}
              disabled={eliminandoCancelados}
              className="btn-eliminar-cancelados"
            >
              {eliminandoCancelados ? 'Eliminando...' : '🗑️ Eliminar todos los cancelados'}
            </button>
          )}
          <button onClick={() => setRegistrando(true)} className="btn-registrar-pedido">➕ Registrar pedido</button>
          <button onClick={() => cargarPedidos()} className="btn-refresh">🔄</button>
        </div>
      </div>

      {registrando && (
        <RegistrarPedido
          onCerrar={() => setRegistrando(false)}
          onCreado={(pedido) => {
            setRegistrando(false);
            setMensaje(`✅ Pedido de ${pedido.mesa_nombre} registrado y confirmado`);
            setTimeout(() => setMensaje(''), 4000);
            cargarPedidos();
            setExpandidoId(pedido.id);
          }}
        />
      )}

      {(user?.rol === 'admin' || user?.rol === 'super_admin') && (
        <p className="config-menu-hint">
          El enlace para compartir, la foto y los domicilios ahora están en <Link to="/configuracion">⚙️ Configuración</Link>.
        </p>
      )}

      <div className="config-menu-card">
        <h3>🔔 Notificaciones de pedidos nuevos</h3>
        {permisoNotificaciones === 'denied' ? (
          <p className="notificaciones-estado">
            🚫 Bloqueadas en este navegador. Actívalas desde la configuración de notificaciones del sitio para recibir avisos de pedidos nuevos.
          </p>
        ) : suscripcionActiva ? (
          <div className="config-menu-fila">
            <span className="notificaciones-estado">✅ Activadas en este dispositivo</span>
            <button
              onClick={desactivarNotificaciones}
              disabled={cargandoNotificaciones}
              className="btn-cancelar"
            >
              {cargandoNotificaciones ? 'Desactivando...' : 'Desactivar'}
            </button>
          </div>
        ) : (
          <div className="config-menu-fila">
            <button
              onClick={activarNotificaciones}
              disabled={cargandoNotificaciones}
              className="btn-guardar"
            >
              {cargandoNotificaciones ? 'Activando...' : '🔔 Activar notificaciones de pedidos nuevos'}
            </button>
          </div>
        )}
        {mensajeNotificaciones && <p className="notificaciones-mensaje">{mensajeNotificaciones}</p>}
      </div>

      {mensaje && (
        <div className={`mensaje-flotante ${mensaje.includes('✅') ? 'exito' : mensaje.includes('❌') || mensaje.includes('⚠️') ? 'error' : 'info'}`}>
          {mensaje}
          <button onClick={() => setMensaje('')} className="btn-cerrar-mensaje">✕</button>
        </div>
      )}

      {loading ? (
        <div className="loading">Cargando pedidos...</div>
      ) : pedidos.length === 0 ? (
        <div className="sin-datos">
          <p>No hay pedidos de clientes todavía. Aparecerán aquí cuando alguien pida desde el menú QR.</p>
        </div>
      ) : (
        <div className="pedidos-cliente-lista">
          {pedidos.map(pedido => {
            const etapaInfo = ['pendiente', 'confirmado'].includes(pedido.estado) && ETAPA_INFO[pedido.etapa];
            const estado = etapaInfo
              ? { ...etapaInfo, label: !pedido.es_domicilio && etapaInfo.labelRecoger ? etapaInfo.labelRecoger : etapaInfo.label }
              : (ESTADO_INFO[pedido.estado] || ESTADO_INFO.pendiente);
            const expandido = expandidoId === pedido.id;
            const editando = editandoId === pedido.id;
            const enAccion = accionEnCurso?.startsWith(`${pedido.id}-`);

            return (
              <div key={pedido.id} className="pedido-cliente-card">
                <div className="pedido-cliente-resumen" onClick={() => toggleExpandido(pedido.id)}>
                  <div className="pedido-cliente-resumen-principal">
                    <span className="pedido-cliente-mesa">
                      {pedido.mesa_nombre}{pedido.cliente_negocio ? ` · ${pedido.cliente_negocio}` : ''}
                    </span>
                    {pedido.canal === 'mayor' && (
                      <span className="pedido-cliente-domicilio-badge pedido-badge-mayor" title="Pedido con precios al por mayor">🏷️ Por mayor</span>
                    )}
                    {pedido.es_domicilio && (
                      <span className="pedido-cliente-domicilio-badge">🛵 Domicilio</span>
                    )}
                    {pedido.origen === 'manual' && (
                      <span className="pedido-cliente-domicilio-badge" title="Registrado por el negocio">📝 Registrado</span>
                    )}
                    {pedido.comprobante_estado === 'en_revision' && !pedido.pagado && (
                      <span className="pedido-cliente-domicilio-badge">🧾 Comprobante</span>
                    )}
                    {pedido.pagado && ['pendiente', 'confirmado'].includes(pedido.estado) && (
                      <span className="pedido-cliente-domicilio-badge">💰 Pagado</span>
                    )}
                    <span
                      className="estado-badge-pedidos-cliente"
                      style={{ background: estado.color, color: estado.textColor }}
                    >
                      {estado.label}
                    </span>
                  </div>
                  {pedido.detalles?.length > 0 && (
                    <div className="pedido-cliente-miniaturas" aria-hidden="true">
                      {pedido.detalles.slice(0, 5).map(d => (
                        <span key={d.id} className="pedido-cliente-miniatura" title={`${d.cantidad}× ${d.nombre_producto}`}>
                          {d.foto_url ? <img src={d.foto_url} alt="" loading="lazy" /> : (d.nombre_producto || '?').charAt(0).toUpperCase()}
                          {Number(d.cantidad) > 1 && <b>{Number(d.cantidad)}</b>}
                        </span>
                      ))}
                      {pedido.detalles.length > 5 && <span className="pedido-cliente-miniatura mas">+{pedido.detalles.length - 5}</span>}
                    </div>
                  )}
                  <div className="pedido-cliente-resumen-datos">
                    <span>{pedido.detalles?.length || 0} producto(s)</span>
                    <span>{formatearMoneda(pedido.total)}</span>
                    <span>{new Date(pedido.fecha_creacion).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                </div>

                {expandido && (
                  <div className="pedido-cliente-detalle">
                    {!editando && ['pendiente', 'confirmado'].includes(pedido.estado) && (
                      <EstadoPagoPedido pedido={pedido} onCambio={() => cargarPedidos({ silencioso: true })} />
                    )}
                    {editando ? (
                      <div className="pedido-cliente-edicion">
                        <div className="form-group">
                          <label>{textosNegocio(tipoNegocioUsuario()).etiquetaNombrePedido}</label>
                          <input
                            type="text"
                            value={mesaNombreEdit}
                            onChange={(e) => setMesaNombreEdit(e.target.value)}
                          />
                        </div>

                        <table className="tabla-pedido-cliente-edicion">
                          <thead>
                            <tr>
                              <th>Producto</th>
                              <th>Cantidad</th>
                              <th>Precio</th>
                              <th>Subtotal</th>
                              <th></th>
                            </tr>
                          </thead>
                          <tbody>
                            {itemsEdit.map(item => (
                              <tr key={item.producto_id}>
                                <td>{item.nombre_producto}</td>
                                <td>
                                  <input
                                    type="number"
                                    min="1"
                                    value={item.cantidad}
                                    onChange={(e) => actualizarCantidadEdit(item.producto_id, e.target.value)}
                                    className="input-cantidad"
                                  />
                                </td>
                                <td>{formatearMoneda(item.precio_unitario)}</td>
                                <td>{formatearMoneda((Number(item.cantidad) || 0) * item.precio_unitario)}</td>
                                <td>
                                  <button onClick={() => eliminarItemEdit(item.producto_id)} className="btn-eliminar-detalle">✕</button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr>
                              <td colSpan="3"><strong>Total</strong></td>
                              <td colSpan="2"><strong>{formatearMoneda(totalEdit())}</strong></td>
                            </tr>
                          </tfoot>
                        </table>

                        <div className="pedido-cliente-agregar-producto">
                          <select
                            value={productoAAgregar}
                            onChange={(e) => {
                              agregarProductoEdit(e.target.value);
                              setProductoAAgregar('');
                            }}
                          >
                            <option value="">+ Agregar producto...</option>
                            {productos
                              .filter(p => !itemsEdit.find(i => i.producto_id === p.id))
                              .map(p => (
                                <option key={p.id} value={p.id}>{p.nombre} - Stock: {p.stock_actual}</option>
                              ))}
                          </select>
                        </div>

                        <div className="pedido-cliente-edicion-botones">
                          <button
                            onClick={() => guardarEdicion(pedido.id)}
                            className="btn-guardar"
                            disabled={guardandoEdicion}
                          >
                            {guardandoEdicion ? 'Guardando...' : '💾 Guardar cambios'}
                          </button>
                          <button onClick={cancelarEdicion} className="btn-cancelar" disabled={guardandoEdicion}>
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <ListaEmpaque pedido={pedido} editable={['pendiente', 'confirmado'].includes(pedido.estado) && !pedido.etapa} />
                        {pedido.monto_recibido && (
                          <p className="pedido-cliente-monto-recibido">💵 El cliente indicó que paga con: {formatearMoneda(pedido.monto_recibido)}</p>
                        )}
                        {pedido.es_domicilio && (
                          <p className="pedido-cliente-domicilio">🛵 Domicilio: {pedido.direccion_entrega}</p>
                        )}
                        {/* También en los entregados: si lo marcaron entregado antes de
                            tiempo, siguen teniendo a mano los datos del envío. */}
                        {pedido.es_domicilio && ['pendiente', 'confirmado', 'completado'].includes(pedido.estado) && (
                          <EnvioMensajero pedido={pedido} moduloId={moduloActivo?.id} />
                        )}
                        {pedido.estado === 'completado' && pedido.es_domicilio && enlaceAvisoCliente(pedido, 'en_camino', nombreNegocio) && (
                          <div className="pedido-cliente-acciones">
                            <a href={enlaceAvisoCliente(pedido, 'en_camino', nombreNegocio)} target="_blank" rel="noopener noreferrer" className="btn-whatsapp-pedido-cliente">
                              📲 Avisar al cliente que va en camino
                            </a>
                          </div>
                        )}

                        {(pedido.estado === 'pendiente' || pedido.estado === 'confirmado' || pedido.estado === 'cancelado') && (
                          <div className="pedido-cliente-acciones">
                            {pedido.estado === 'pendiente' && (
                              <button
                                onClick={() => confirmarPedido(pedido.id)}
                                disabled={enAccion}
                                className="btn-confirmar-pedido-cliente"
                              >
                                {accionEnCurso === `${pedido.id}-confirmar` ? 'Confirmando...' : '👀 Confirmar'}
                              </button>
                            )}
                            {pedido.estado !== 'cancelado' && !pedido.etapa && (
                              <button
                                onClick={() => cambiarEtapa(pedido, 'empacado')}
                                disabled={enAccion}
                                className="btn-etapa-pedido-cliente"
                              >
                                {pedido.es_domicilio ? '📦 Empacado' : '🛍️ Listo para recoger'}
                              </button>
                            )}
                            {pedido.estado !== 'cancelado' && pedido.etapa === 'empacado' && pedido.es_domicilio && (
                              <button
                                onClick={() => cambiarEtapa(pedido, 'en_camino')}
                                disabled={enAccion}
                                className="btn-etapa-pedido-cliente"
                              >
                                🛵 Enviar (en camino)
                              </button>
                            )}
                            {pedido.estado !== 'cancelado' && pedido.etapa && enlaceAvisoCliente(pedido, pedido.etapa, nombreNegocio) && (
                              <a
                                href={enlaceAvisoCliente(pedido, pedido.etapa, nombreNegocio)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-whatsapp-pedido-cliente"
                              >
                                📲 Avisar al cliente por WhatsApp
                              </a>
                            )}
                            {pedido.estado !== 'cancelado' && pedido.etapa && (
                              <button
                                onClick={() => cambiarEtapa(pedido, pedido.etapa === 'en_camino' ? 'empacado' : null)}
                                disabled={enAccion}
                                className="btn-editar-pedido-cliente"
                                title="Volver a la etapa anterior"
                              >
                                ↩️ Deshacer etapa
                              </button>
                            )}
                            {pedido.estado !== 'cancelado' && (
                              <button
                                onClick={() => iniciarEdicion(pedido)}
                                disabled={enAccion}
                                className="btn-editar-pedido-cliente"
                              >
                                ✏️ Editar
                              </button>
                            )}
                            {pedido.estado === 'confirmado' && (
                              <button
                                onClick={() => abrirModalCompletar(pedido.id)}
                                disabled={enAccion}
                                className="btn-completar-pedido-cliente"
                              >
                                ✅ {pedido.es_domicilio ? 'Entregado' : 'Completar'}
                              </button>
                            )}
                            {pedido.estado !== 'cancelado' && (
                              <button
                                onClick={() => cancelarPedido(pedido.id)}
                                disabled={enAccion}
                                className="btn-cancelar-pedido-cliente-panel"
                              >
                                {accionEnCurso === `${pedido.id}-cancelar` ? 'Cancelando...' : '❌ Cancelar'}
                              </button>
                            )}
                            {(pedido.estado === 'pendiente' || pedido.estado === 'cancelado') && (
                              <button
                                onClick={() => eliminarPedido(pedido.id)}
                                disabled={enAccion}
                                className="btn-eliminar-pedido-cliente"
                              >
                                {accionEnCurso === `${pedido.id}-eliminar` ? 'Eliminando...' : '🗑️ Eliminar'}
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {modalCompletar && (
        <div className="modal" onClick={() => !completando && setModalCompletar(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>✅ Completar pedido</h3>
              <button onClick={() => setModalCompletar(null)} disabled={completando}>✕</button>
            </div>

            <div className="pedido-cliente-modal-completar">
              <div className="form-group">
                <label>💳 Método de pago</label>
                <select
                  value={metodoPagoCompletar}
                  onChange={(e) => setMetodoPagoCompletar(e.target.value)}
                >
                  <option value="efectivo">💵 Efectivo</option>
                  <option value="tarjeta">💳 Tarjeta</option>
                  <option value="transferencia">🏦 Transferencia</option>
                  <option value="credito">📒 Crédito</option>
                </select>
              </div>

              {metodoPagoCompletar === 'credito' && (
                <div className="form-group">
                  <label>Cliente</label>
                  <select
                    value={clienteIdCompletar}
                    onChange={(e) => setClienteIdCompletar(e.target.value)}
                  >
                    <option value="">Seleccionar cliente...</option>
                    {clientes.map(c => (
                      <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button onClick={confirmarCompletar} className="btn-guardar" disabled={completando}>
                {completando ? 'Completando...' : '✅ Completar y registrar venta'}
              </button>
              <button onClick={() => setModalCompletar(null)} className="btn-cancelar" disabled={completando}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PedidosCliente;
