import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, Copy, Check } from 'lucide-react';
import api from '../services/api';

// Venta al por mayor: se activa el menú mayorista (en el menú público sale un
// selector discreto "Detal / Por mayor"), con pedido mínimo y un enlace que
// abre el menú directo en precios de por mayor para mandárselo a negocios.
const ConfigMayorista = ({ moduloId, avisar }) => {
  const [datos, setDatos] = useState(null);
  const [form, setForm] = useState({ pedido_minimo: '', mensaje: '' });
  const [guardando, setGuardando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const r = await api.get('/mayorista');
      setDatos(r.data);
      setForm({ pedido_minimo: r.data.pedido_minimo || '', mensaje: r.data.mensaje || '' });
    } catch (err) {
      console.error('Error cargando venta al por mayor:', err);
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar, moduloId]);

  const guardar = async (activo) => {
    try {
      setGuardando(true);
      const r = await api.put('/mayorista', { activo, pedido_minimo: Number(form.pedido_minimo) || 0, mensaje: form.mensaje });
      setDatos(d => ({ ...d, ...r.data }));
      avisar(activo ? '✅ Venta al por mayor activa' : 'Venta al por mayor apagada');
    } catch (err) {
      avisar(`❌ ${err.response?.data?.error || 'No se pudo guardar'}`);
    } finally {
      setGuardando(false);
    }
  };

  const enlace = `${window.location.origin}/menu/${moduloId}?canal=mayor`;
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch { /* sin portapapeles */ }
  };

  if (!datos) return null;

  return (
    <div className="card conf-card">
      <div className="conf-switch-fila">
        <div>
          <h3 className="conf-titulo"><Boxes size={18} /> Venta al por mayor</h3>
          <p className="conf-ayuda">
            {datos.activo
              ? 'Activa: en tu menú sale un selector discreto "Detal · Por mayor". Al por mayor se ven solo los productos para negocios, con su precio y cantidad mínima.'
              : 'Vende a otros negocios con precios por cantidad. Los productos se marcan como "Por mayor" o "Ambos" al crearlos o editarlos.'}
          </p>
        </div>
        <button type="button" role="switch" aria-checked={datos.activo} aria-label="Venta al por mayor"
          className={`conf-switch ${datos.activo ? 'on' : ''}`} onClick={() => guardar(!datos.activo)} disabled={guardando}>
          <span />
        </button>
      </div>

      {datos.productos === 0 ? (
        <p className="conf-aviso">
          Todavía no tienes productos para vender al por mayor. En <Link to="/productos" className="conf-link">Productos</Link>,
          al crear o editar uno, elige <b>"Por mayor"</b> o <b>"Ambos"</b> y escribe su precio y la cantidad mínima.
        </p>
      ) : (
        <p className="conf-ayuda">Tienes <b>{datos.productos}</b> {datos.productos === 1 ? 'producto' : 'productos'} para vender al por mayor.</p>
      )}

      {datos.activo && (
        <>
          <div className="conf-campos">
            <label className="conf-campo">
              <span>Pedido mínimo en pesos (opcional)</span>
              <input type="number" min="0" step="1000" inputMode="numeric" placeholder="Ej. 200000" value={form.pedido_minimo}
                onChange={(e) => setForm(f => ({ ...f, pedido_minimo: e.target.value }))} />
            </label>
            <label className="conf-campo conf-campo--ancho">
              <span>Mensaje para los negocios (opcional)</span>
              <input type="text" maxLength={200} placeholder="Ej. Entregas los martes y viernes. Pago contra entrega."
                value={form.mensaje} onChange={(e) => setForm(f => ({ ...f, mensaje: e.target.value }))} />
            </label>
          </div>
          <div className="conf-acciones conf-acciones-fin">
            <button type="button" className="btn-guardar conf-btn-guardar" onClick={() => guardar(true)} disabled={guardando}>
              {guardando ? 'Guardando...' : '💾 Guardar'}
            </button>
          </div>

          <h4 className="conf-subtitulo">🔗 Enlace para negocios</h4>
          <p className="conf-ayuda">Abre tu menú directo en precios al por mayor. Mándaselo a tus clientes mayoristas.</p>
          <div className="conf-enlace">
            <input type="text" value={enlace} readOnly onFocus={(e) => e.target.select()} aria-label="Enlace del menú al por mayor" />
            <button type="button" className={`conf-btn conf-btn-primario ${copiado ? 'copiado' : ''}`} onClick={copiar}>
              {copiado ? <><Check size={16} /> Copiado</> : <><Copy size={16} /> Copiar</>}
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default ConfigMayorista;
