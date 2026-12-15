import React, { useEffect, useState } from 'react';
import api from '../services/api';
import './UsoNegocios.css';

// Panel del super admin: quién usa el sistema, cuánto y qué negocios necesitan atención.
// Los datos salen de GET /api/superadmin/uso (backend/src/helpers/metricasUso.js).
const PERIODOS = [7, 30, 90];
const FILTROS = [
  { id: 'todos', nombre: 'Todos' },
  { id: 'activo', nombre: 'Lo usan' },
  { id: 'bajando', nombre: 'Poco uso' },
  { id: 'inactivo', nombre: 'Lo dejaron' },
  { id: 'nuevo', nombre: 'Sin estrenar' },
  { id: 'incompletos', nombre: 'Incompletos' }
];
const pesos = (v) => (v == null ? '—' : `$${Math.round(v).toLocaleString('es-CO')}`);
const numero = (v) => (v == null ? '—' : Number(v).toLocaleString('es-CO'));

function Variacion({ valor }) {
  if (valor == null) return null;
  return <span className={`uso-var ${valor >= 0 ? 'sube' : 'baja'}`}>{valor >= 0 ? '▲' : '▼'} {Math.abs(valor)} %</span>;
}

function Barras({ dias, valores }) {
  const max = Math.max(1, ...valores);
  return (
    <div className="uso-barras" role="img" aria-label="Ventas por día">
      {valores.map((v, i) => (
        <div key={dias[i]} className="uso-barra" title={`${dias[i]}: ${v} ventas`}>
          <span style={{ height: `${(v / max) * 100}%` }} />
        </div>
      ))}
    </div>
  );
}

const UsoNegocios = () => {
  const [dias, setDias] = useState(30);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState('todos');

  useEffect(() => {
    let vigente = true;
    setError('');
    api.get(`/superadmin/uso?dias=${dias}`)
      .then((r) => vigente && setDatos(r.data))
      .catch(() => vigente && setError('No se pudieron cargar las métricas.'));
    return () => { vigente = false; };
  }, [dias]);

  if (error) return <div className="uso"><p className="uso-error">{error}</p></div>;
  if (!datos) return <div className="uso"><p className="uso-cargando">Cargando métricas…</p></div>;

  const k = datos.kpi;
  const lista = datos.negocios.filter((n) =>
    filtro === 'todos' ? true : filtro === 'incompletos' ? n.activo && n.faltan.length : n.estado === filtro);

  return (
    <div className="uso">
      <header className="uso-cabecera">
        <div>
          <h1>Uso de los negocios</h1>
          <p>Quién usa el sistema, cuánto vende con él y a quién hay que llamar.</p>
        </div>
        <div className="uso-periodo" role="group" aria-label="Periodo">
          {PERIODOS.map((p) => (
            <button key={p} className={p === dias ? 'activo' : ''} onClick={() => setDias(p)}>{p} días</button>
          ))}
        </div>
      </header>

      <section className="uso-kpis">
        <div className="uso-kpi destacado">
          <small>Lo están usando</small>
          <strong>{k.usando} <em>de {k.activos}</em></strong>
          <span>negocios activos</span>
        </div>
        <div className="uso-kpi"><small>Ventas</small><strong>{numero(k.ventas)}</strong><Variacion valor={k.ventas_var} /></div>
        <div className="uso-kpi"><small>Vendido con el sistema</small><strong>{pesos(k.vendido)}</strong><Variacion valor={k.vendido_var} /></div>
        <div className="uso-kpi"><small>Venta promedio</small><strong>{pesos(k.ticket)}</strong></div>
        <div className="uso-kpi"><small>Pedidos del menú en línea</small><strong>{numero(k.pedidos)}</strong><Variacion valor={k.pedidos_var} /></div>
        <div className="uso-kpi"><small>Personas del equipo activas</small><strong>{numero(k.equipo)}</strong></div>
      </section>

      <section className="uso-tarjeta">
        <h2>Ventas por día</h2>
        <Barras dias={datos.grafica.dias} valores={datos.grafica.series[0].valores} />
      </section>

      {datos.alertas.length > 0 && (
        <ul className="uso-alertas">
          {datos.alertas.map((a, i) => (
            <li key={i} className={a.nivel}><strong>{a.texto}</strong>{a.detalle && <span>{a.detalle}</span>}</li>
          ))}
        </ul>
      )}

      <section className="uso-tarjeta">
        <div className="uso-filtros">
          {FILTROS.map((f) => (
            <button key={f.id} className={f.id === filtro ? 'activo' : ''} onClick={() => setFiltro(f.id)}>{f.nombre}</button>
          ))}
        </div>
        <div className="uso-tabla-envoltura">
          <table className="uso-tabla">
            <thead>
              <tr><th>Negocio</th><th>Estado</th><th>Último uso</th><th>Ventas</th><th>Vendido</th><th>Pedidos en línea</th><th>Equipo</th></tr>
            </thead>
            <tbody>
              {lista.map((n) => (
                <tr key={n.id}>
                  <td data-label="Negocio">
                    <strong>{n.nombre}</strong>
                    <small>{n.plan ? `Plan ${n.plan}` : 'Sin plan'} · {n.modulos} módulo{n.modulos === 1 ? '' : 's'} · {n.productos} productos</small>
                    {n.activo && n.faltan.length > 0 && <small className="uso-falta">Falta: {n.faltan.join(', ')}</small>}
                  </td>
                  <td data-label="Estado"><span className={`uso-estado ${n.estado}`}>{n.estado_txt}</span></td>
                  <td data-label="Último uso">{n.ultima_txt}</td>
                  <td data-label="Ventas">{numero(n.ventas)}</td>
                  <td data-label="Vendido">{pesos(n.vendido)}</td>
                  <td data-label="Pedidos en línea">{numero(n.pedidos_menu)}</td>
                  <td data-label="Equipo">{n.usuarios_activos} de {n.usuarios}</td>
                </tr>
              ))}
              {lista.length === 0 && <tr><td colSpan={7} className="uso-vacio">No hay negocios en este grupo.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default UsoNegocios;
