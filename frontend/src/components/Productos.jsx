import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { useModulo } from '../hooks/useModulo';
import { tienePermiso } from '../utils/permisos';
import SubidaImagen from './SubidaImagen';
import Burbuja from './Burbuja';
import GestionPromociones from './GestionPromociones';
import { BloqueoPlan } from './PlanNegocio';
import './Productos.css';

const FORM_VACIO = {
  codigo_ean: '', nombre: '', descripcion: '', precio_compra: '', precio_venta: '', stock_actual: '', stock_minimo: '',
  categoria_id: '', es_novedad: false, foto_url: '', ignora_stock: false, compartido_con: [],
  canal: 'detal', precio_mayor: '', minimo_mayor: 1, presentacion_mayor: ''
};

// ¿El producto sale en la pestaña elegida? (los de "ambos" salen en las dos)
const enVista = (p, vista) => vista === 'todos' || (p.canal || 'detal') === vista || p.canal === 'ambos';

const Productos = ({ user }) => {
  const { moduloActivo } = useModulo();
  const [productos, setProductos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [vista, setVista] = useState('todos'); // todos | detal | mayor
  const [showModal, setShowModal] = useState(false);
  const [editProducto, setEditProducto] = useState(null);
  const [unidadesMes, setUnidadesMes] = useState(null);
  const [formData, setFormData] = useState({ ...FORM_VACIO });
  // Otros módulos del mismo negocio (para elegir con cuáles compartir este
  // producto) — no son necesariamente los módulos a los que ESTE usuario
  // tiene acceso, así que se piden aparte en vez de reusar useModulo().
  const [otrosModulos, setOtrosModulos] = useState([]);
  // Gestión de categorías (solo desde este modal, no hay página aparte)
  const [showCategoriasModal, setShowCategoriasModal] = useState(false);
  const [nuevaCategoriaNombre, setNuevaCategoriaNombre] = useState('');
  const [guardandoCategoria, setGuardandoCategoria] = useState(false);
  const [categoriaEditandoId, setCategoriaEditandoId] = useState(null);
  const [categoriaEditandoNombre, setCategoriaEditandoNombre] = useState('');

  // Cargar datos al iniciar o cambiar de módulo
  useEffect(() => {
    if (moduloActivo) {
      cargarProductos();
      cargarCategorias();
      cargarOtrosModulos();
    }
  }, [moduloActivo]);

  const cargarOtrosModulos = async () => {
    if (!user?.negocio_id) return;
    try {
      const response = await api.get(`/negocios/${user.negocio_id}/modulos`);
      setOtrosModulos(response.data.filter(m => m.id !== moduloActivo?.id));
    } catch (error) {
      console.error('Error cargando otros módulos del negocio:', error);
    }
  };

  const cargarProductos = async () => {
    try {
      setLoading(true);
      const response = await api.get('/productos');
      setProductos(response.data);
    } catch (error) {
      console.error('Error cargando productos:', error);
      alert('Error al cargar productos');
    } finally {
      setLoading(false);
    }
  };

  const cargarCategorias = async () => {
    try {
      const response = await api.get('/categorias');
      setCategorias(response.data);
    } catch (error) {
      console.error('Error cargando categorías:', error);
    }
  };

  const handleAgregarCategoria = async (e) => {
    e.preventDefault();
    if (!nuevaCategoriaNombre.trim()) return;

    try {
      setGuardandoCategoria(true);
      await api.post('/categorias', { nombre: nuevaCategoriaNombre.trim() });
      setNuevaCategoriaNombre('');
      await cargarCategorias();
    } catch (error) {
      console.error('Error creando categoría:', error);
      alert(error.response?.data?.error || 'Error al crear la categoría');
    } finally {
      setGuardandoCategoria(false);
    }
  };

  const iniciarEdicionCategoria = (categoria) => {
    setCategoriaEditandoId(categoria.id);
    setCategoriaEditandoNombre(categoria.nombre);
  };

  const handleRenombrarCategoria = async (id) => {
    if (!categoriaEditandoNombre.trim()) return;

    try {
      await api.put(`/categorias/${id}`, { nombre: categoriaEditandoNombre.trim() });
      setCategoriaEditandoId(null);
      setCategoriaEditandoNombre('');
      await cargarCategorias();
    } catch (error) {
      console.error('Error renombrando categoría:', error);
      alert(error.response?.data?.error || 'Error al renombrar la categoría');
    }
  };

  // Los productos de la categoría no se pierden: quedan en "General"
  // (sin categoría) y la categoría se elimina.
  const handleEliminarCategoria = async (id) => {
    const categoria = categorias.find(c => c.id === id);
    const cantidad = productos.filter(p => p.categoria_id === id).length;
    const aviso = cantidad > 0
      ? `

Sus ${cantidad} producto(s) pasarán a "General".`
      : '';
    if (!confirm(`¿Eliminar la categoría "${categoria?.nombre || ''}"?${aviso}`)) return;

    try {
      await api.delete(`/categorias/${id}`);
      await cargarCategorias();
      cargarProductos();
      if (String(formData.categoria_id) === String(id)) {
        setFormData(prev => ({ ...prev, categoria_id: '' }));
      }
    } catch (error) {
      console.error('Error eliminando categoría:', error);
      alert(error.response?.data?.error || 'Error al eliminar la categoría');
    }
  };

  const buscarProductos = async () => {
    try {
      setLoading(true);
      const response = await api.get('/productos', {
        params: { search }
      });
      setProductos(response.data);
    } catch (error) {
      console.error('Error buscando productos:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    try {
      const data = {
        ...formData,
        precio_compra: parseFloat(formData.precio_compra) || 0,
        precio_venta: parseFloat(formData.precio_venta) || 0,
        precio_mayor: parseFloat(formData.precio_mayor) || null,
        minimo_mayor: parseInt(formData.minimo_mayor) || 1,
        stock_actual: parseInt(formData.stock_actual) || 0,
        stock_minimo: parseInt(formData.stock_minimo) || 5,
        // '' ("Sin categoría") no es un entero válido para la columna
        // categoria_id; sin esto, guardar/actualizar sin categoría rompía
        // con un 500 (invalid input syntax for type integer).
        categoria_id: formData.categoria_id ? parseInt(formData.categoria_id) : null
      };

      if (editProducto) {
        await api.put(`/productos/${editProducto.id}`, data);
        alert('Producto actualizado correctamente');
      } else {
        await api.post('/productos', data);
        alert('Producto creado correctamente');
      }
      
      setShowModal(false);
      setEditProducto(null);
      setFormData({ ...FORM_VACIO });
      cargarProductos();
    } catch (error) {
      console.error('Error guardando producto:', error);
      alert(error.response?.data?.error || 'Error al guardar el producto');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('¿Estás seguro de eliminar este producto?')) return;
    
    try {
      await api.delete(`/productos/${id}`);
      alert('Producto eliminado correctamente');
      cargarProductos();
    } catch (error) {
      console.error('Error eliminando producto:', error);
      alert('Error al eliminar el producto');
    }
  };

  const handleEdit = (producto) => {
    setEditProducto(producto);
    setUnidadesMes(null);
    api.get(`/productos/${producto.id}/contexto`).then(r => setUnidadesMes(r.data.unidades_28)).catch(() => {});
    setFormData({
      codigo_ean: producto.codigo_ean || '',
      nombre: producto.nombre,
      descripcion: producto.descripcion || '',
      precio_compra: producto.precio_compra || '',
      precio_venta: producto.precio_venta || '',
      stock_actual: producto.stock_actual || '',
      stock_minimo: producto.stock_minimo || '',
      categoria_id: producto.categoria_id || '',
      es_novedad: producto.es_novedad || false,
      foto_url: producto.foto_url || '',
      ignora_stock: producto.ignora_stock || false,
      compartido_con: producto.compartido_con || [],
      canal: producto.canal || 'detal',
      precio_mayor: producto.precio_mayor || '',
      minimo_mayor: producto.minimo_mayor || 1,
      presentacion_mayor: producto.presentacion_mayor || ''
    });
    setShowModal(true);
  };

  // Verificar permisos
  const puedeEditar = tienePermiso(user, 'productos');
  // Productos compartidos de OTRO módulo aparecen en este listado (para
  // venderlos), pero solo su módulo dueño puede editarlos/borrarlos — el
  // backend ya lo exige (WHERE modulo_id = dueño en PUT/DELETE), esto solo
  // oculta la acción en la UI para que no parezca posible.
  const esPropio = (producto) => producto.modulo_id === moduloActivo?.id;

  if (!moduloActivo) {
    return (
      <div className="productos-container">
        <div className="alert alert-warning">
          ⚠️ No hay módulo activo. Selecciona un módulo para ver los productos.
        </div>
      </div>
    );
  }

  return (
    <div className="productos-container">
      <div className="productos-actions">
        <div className="search-box">
          <input
            type="text"
            placeholder="🔍 Buscar por nombre o código..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && buscarProductos()}
          />
          <button onClick={buscarProductos} className="btn-buscar">Buscar</button>
          <button onClick={cargarProductos} className="btn-limpiar">Limpiar</button>
        </div>
        
        {puedeEditar && (
          <button onClick={() => { setEditProducto(null); setFormData({ ...FORM_VACIO }); setShowModal(true); }} className="btn-agregar">
            + Nuevo Producto
          </button>
        )}
      </div>

      {puedeEditar && productos.length > 0 && (
        <BloqueoPlan titulo="Promociones y combos" funcion="promociones"><GestionPromociones productos={productos} /></BloqueoPlan>
      )}

      {productos.some(p => p.canal && p.canal !== 'detal') && (
        <div className="prod-vistas" role="tablist" aria-label="Filtrar productos">
          {[['todos', 'Todos'], ['detal', 'Al detal'], ['mayor', 'Por mayor']].map(([id, txt]) => (
            <button key={id} type="button" role="tab" aria-selected={vista === id} className={vista === id ? 'activo' : ''} onClick={() => setVista(id)}>
              {txt} <small>{productos.filter(p => enVista(p, id)).length}</small>
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="loading">Cargando productos...</div>
      ) : (
        <div className="productos-table">
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Nombre</th>
                <th>Categoría</th>
                <th>Stock</th>
                <th>Precio Compra</th>
                <th>Precio Venta</th>
                {puedeEditar && <th>Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {productos.filter(p => enVista(p, vista)).map(producto => (
                <tr key={producto.id}>
                  <td>{producto.codigo_ean || 'N/A'}</td>
                  <td>
                    {producto.nombre}
                    {!esPropio(producto) && (
                      <span className="badge badge-otro-modulo" title="Producto de otro módulo, compartido contigo">
                        {' '}🔗 de {producto.modulo_dueno_nombre}
                      </span>
                    )}
                  </td>
                  <td>{producto.categoria_nombre || 'General'}</td>
                  <td className={producto.stock_actual <= producto.stock_minimo ? 'stock-bajo' : ''}>
                    {producto.stock_actual}
                    {producto.stock_actual <= producto.stock_minimo && ' ⚠️'}
                  </td>
                  <td>${Number(producto.precio_compra).toLocaleString()}</td>
                  <td>
                    {producto.canal !== 'mayor' && <>${Number(producto.precio_venta).toLocaleString()}</>}
                    {producto.canal && producto.canal !== 'detal' && Number(producto.precio_mayor) > 0 && (
                      <span className="prod-precio-mayor" title={`Al por mayor desde ${producto.minimo_mayor} unidades`}>
                        🏷️ ${Number(producto.precio_mayor).toLocaleString()} <small>x{producto.minimo_mayor}+</small>
                      </span>
                    )}
                  </td>
                  {puedeEditar && (
                    <td>
                      {esPropio(producto) ? (
                        <>
                          <button onClick={() => handleEdit(producto)} className="btn-editar">✏️</button>
                          <button onClick={() => handleDelete(producto.id)} className="btn-eliminar">🗑️</button>
                        </>
                      ) : (
                        <span className="sin-datos">Solo lectura</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal de producto */}
      {showModal && (
        <div className="modal" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editProducto ? 'Editar Producto' : 'Nuevo Producto'}</h3>
              <button onClick={() => setShowModal(false)}>✕</button>
            </div>
            
            <form onSubmit={handleSubmit}>
              <div className="form-row">
                <div className="form-group">
                  <label>Código EAN</label>
                  <input
                    type="text"
                    value={formData.codigo_ean}
                    onChange={(e) => setFormData({ ...formData, codigo_ean: e.target.value })}
                    placeholder="Código de barras"
                  />
                </div>
                <div className="form-group">
                  <label>Nombre *</label>
                  <input
                    type="text"
                    value={formData.nombre}
                    onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                    placeholder="Nombre del producto"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Descripción</label>
                <textarea
                  value={formData.descripcion}
                  onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
                  placeholder="Descripción del producto"
                  rows="2"
                />
              </div>

              <div className="form-group">
                <label>¿Dónde se vende?</label>
                <div className="prod-canal" role="radiogroup" aria-label="Dónde se vende">
                  {[['detal', '🛍️ Al detal', 'Menú y punto de venta'], ['mayor', '🏷️ Por mayor', 'Solo a otros negocios'], ['ambos', '🔁 Ambos', 'Un precio para cada uno']].map(([id, titulo, ayuda]) => (
                    <button key={id} type="button" role="radio" aria-checked={formData.canal === id}
                      className={formData.canal === id ? 'activo' : ''} onClick={() => setFormData({ ...formData, canal: id })}>
                      <b>{titulo}</b><small>{ayuda}</small>
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Precio Compra</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.precio_compra}
                    onChange={(e) => setFormData({ ...formData, precio_compra: e.target.value })}
                    placeholder="0.00"
                  />
                </div>
                {formData.canal !== 'mayor' && (
                  <div className="form-group">
                    <label>{formData.canal === 'ambos' ? 'Precio al detal *' : 'Precio Venta *'}</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.precio_venta}
                      onChange={(e) => setFormData({ ...formData, precio_venta: e.target.value })}
                      placeholder="0.00"
                      required
                    />
                  </div>
                )}
              </div>
              {formData.canal !== 'detal' && (
                <div className="prod-mayor">
                  <div className="form-row">
                    <div className="form-group">
                      <label>Precio por mayor (c/u) *</label>
                      <input type="number" step="0.01" min="0" value={formData.precio_mayor} required placeholder="0.00"
                        onChange={(e) => setFormData({ ...formData, precio_mayor: e.target.value })} />
                    </div>
                    <div className="form-group">
                      <label>Pedido mínimo (unidades)</label>
                      <input type="number" min="1" step="1" value={formData.minimo_mayor}
                        onChange={(e) => setFormData({ ...formData, minimo_mayor: e.target.value })} />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Presentación (opcional)</label>
                    <input type="text" maxLength={60} value={formData.presentacion_mayor} placeholder="Ej. Caja x 24, Paca x 12, Bulto 50 kg"
                      onChange={(e) => setFormData({ ...formData, presentacion_mayor: e.target.value })} />
                  </div>
                  {(() => {
                    const pm = parseFloat(formData.precio_mayor) || 0;
                    const pc = parseFloat(formData.precio_compra) || 0;
                    const pv = parseFloat(formData.precio_venta) || 0;
                    const min = parseInt(formData.minimo_mayor) || 1;
                    if (pm <= 0) return null;
                    const $ = (n) => `$${Math.round(n).toLocaleString('es-CO')}`;
                    if (pc > 0 && pc >= pm) return <Burbuja compacta tono="ojo" icono="⚠️">Al por mayor pierdes {$(pc - pm)} por unidad.</Burbuja>;
                    return (
                      <Burbuja compacta icono="🏷️">
                        {pc > 0 ? <>Al por mayor te deja <b>{$(pm - pc)}</b> por unidad ({Math.round(((pm - pc) / pm) * 100)}%). </> : null}
                        Cada pedido de este producto es de mínimo <b>{$(pm * min)}</b> ({min} unid.).
                        {formData.canal === 'ambos' && pv > 0 && pm < pv && <> Sale {Math.round(((pv - pm) / pv) * 100)}% más barato que al detal.</>}
                      </Burbuja>
                    );
                  })()}
                </div>
              )}
              {(() => {
                const pv = parseFloat(formData.precio_venta) || 0;
                const pc = parseFloat(formData.precio_compra) || 0;
                if (pv <= 0) return null;
                const $ = (n) => `$${Math.round(n).toLocaleString('es-CO')}`;
                if (pc <= 0) {
                  return <Burbuja compacta icono="🏷️">Escribe cuánto te cuesta para saber cuánto te deja cada venta.</Burbuja>;
                }
                if (pc >= pv) {
                  return <Burbuja compacta tono="ojo" icono="⚠️">Con este precio pierdes {$(pc - pv)} en cada unidad que vendes.</Burbuja>;
                }
                const ganancia = pv - pc;
                const margen = Math.round((ganancia / pv) * 100);
                const pvAntes = Number(editProducto?.precio_venta) || 0;
                const pcAntes = Number(editProducto?.precio_compra) || 0;
                const cambio = editProducto && (pv !== pvAntes || pc !== pcAntes) && pvAntes > 0 && pcAntes > 0;
                const gananciaAntes = pvAntes - pcAntes;
                return (
                  <Burbuja compacta tono={margen < 15 ? 'ojo' : 'info'} icono="💰">
                    Te deja <b>{$(ganancia)}</b> por unidad ({margen}%).
                    {cambio && <> Antes: {$(gananciaAntes)} ({Math.round((gananciaAntes / pvAntes) * 100)}%).</>}
                    {editProducto && unidadesMes > 0 && (
                      <> Vendes ~{unidadesMes} al mes: {cambio
                        ? <>pasarías de {$(gananciaAntes * unidadesMes)} a <b>{$(ganancia * unidadesMes)}</b> de ganancia al mes si vendes lo mismo.</>
                        : <>unos {$(ganancia * unidadesMes)} de ganancia al mes.</>}</>
                    )}
                  </Burbuja>
                );
              })()}

              <div className="form-row">
                <div className="form-group">
                  <label>Stock Actual</label>
                  <input
                    type="number"
                    value={formData.stock_actual}
                    onChange={(e) => setFormData({ ...formData, stock_actual: e.target.value })}
                    placeholder="0"
                  />
                </div>
                <div className="form-group">
                  <label>Stock Mínimo</label>
                  <input
                    type="number"
                    value={formData.stock_minimo}
                    onChange={(e) => setFormData({ ...formData, stock_minimo: e.target.value })}
                    placeholder="5"
                  />
                </div>
              </div>

              <div className="form-group">
                <div className="categoria-label-row">
                  <label>Categoría</label>
                  <button
                    type="button"
                    onClick={() => setShowCategoriasModal(true)}
                    className="btn-gestionar-categorias"
                  >
                    🗂️ Gestionar categorías
                  </button>
                </div>
                <select
                  value={formData.categoria_id}
                  onChange={(e) => setFormData({ ...formData, categoria_id: e.target.value })}
                >
                  <option value="">Sin categoría</option>
                  {categorias.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.nombre}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Foto del producto (opcional)</label>
                <SubidaImagen
                  valor={formData.foto_url}
                  onCambiar={(url) => setFormData({ ...formData, foto_url: url })}
                  botonTexto="📷 Subir foto"
                />
              </div>

              <div className="form-group form-group-checkbox">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={formData.es_novedad}
                    onChange={(e) => setFormData({ ...formData, es_novedad: e.target.checked })}
                  />
                  ✨ Marcar como novedad (aparece destacado en el menú)
                </label>
              </div>

              <div className="form-group form-group-checkbox">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={formData.ignora_stock}
                    onChange={(e) => setFormData({ ...formData, ignora_stock: e.target.checked })}
                  />
                  🍳 Se prepara al pedir (no depende del stock)
                </label>
              </div>

              {otrosModulos.length > 0 && (
                <div className="form-group">
                  <label>🔗 Compartir con módulos (se puede ver, vender y descontar stock desde ahí, pero solo tú puedes editarlo):</label>
                  {otrosModulos.map(modulo => (
                    <label key={modulo.id} className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={formData.compartido_con.includes(modulo.id)}
                        onChange={(e) => {
                          const compartidoCon = e.target.checked
                            ? [...formData.compartido_con, modulo.id]
                            : formData.compartido_con.filter(id => id !== modulo.id);
                          setFormData({ ...formData, compartido_con: compartidoCon });
                        }}
                      />
                      {modulo.nombre}
                    </label>
                  ))}
                </div>
              )}

              <div className="form-actions">
                <button type="submit" className="btn-guardar">
                  {editProducto ? 'Actualizar' : 'Guardar'}
                </button>
                <button type="button" onClick={() => setShowModal(false)} className="btn-cancelar">
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de gestión de categorías */}
      {showCategoriasModal && (
        <div className="modal" onClick={() => setShowCategoriasModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>🗂️ Gestionar categorías</h3>
              <button onClick={() => setShowCategoriasModal(false)}>✕</button>
            </div>

            {categorias.length === 0 ? (
              <p className="sin-datos">Aún no hay categorías</p>
            ) : (
              <div className="categorias-lista">
                {categorias.map(cat => (
                  <div key={cat.id} className="categoria-item">
                    {categoriaEditandoId === cat.id ? (
                      <>
                        <input
                          type="text"
                          value={categoriaEditandoNombre}
                          onChange={(e) => setCategoriaEditandoNombre(e.target.value)}
                          autoFocus
                        />
                        <button onClick={() => handleRenombrarCategoria(cat.id)} className="btn-icono" title="Guardar">
                          ✅
                        </button>
                        <button onClick={() => setCategoriaEditandoId(null)} className="btn-icono" title="Cancelar">
                          ✕
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="categoria-nombre">{cat.nombre}</span>
                        <button onClick={() => iniciarEdicionCategoria(cat)} className="btn-icono" title="Renombrar">
                          ✏️
                        </button>
                        <button onClick={() => handleEliminarCategoria(cat.id)} className="btn-icono" title="Eliminar">
                          🗑️
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAgregarCategoria} className="categoria-form-agregar">
              <input
                type="text"
                value={nuevaCategoriaNombre}
                onChange={(e) => setNuevaCategoriaNombre(e.target.value)}
                placeholder="Nueva categoría..."
              />
              <button type="submit" className="btn-guardar" disabled={guardandoCategoria}>
                {guardandoCategoria ? 'Agregando...' : '+ Agregar'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Productos;