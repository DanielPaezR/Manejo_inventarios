import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import apiPublico from '../../services/apiPublico';
import { JUEGOS, juegoPorId, leerPerfil, mejorLocal, obtenerCampeones, obtenerMisPremios, useJuegosActivos } from './comunes';
import './Juegos.css';
import './ZonaJuegos.css';

// Zona de juegos del negocio: juegos para el celular con podio semanal, y
// herramientas para los juegos de mesa (dominó; ajedrez y cartas después).
const HERRAMIENTAS = [
  { id: 'domino', nombre: 'Contador de dominó', icono: '🁫', descripcion: 'Marca las fichas que salen y mira cuántas quedan de cada número.' },
  { id: 'ajedrez', nombre: 'Reloj de ajedrez', icono: '♞', descripcion: 'Tiempo para dos jugadores, con incremento. El celular va en medio de la mesa.' },
  { id: 'cartas', nombre: 'Anotador de cartas', icono: '🂡', descripcion: 'Lleva los puntos de cada jugador ronda por ronda, para cualquier juego.' },
  { id: 'tiro', nombre: 'Tiro al blanco', icono: '🎯', descripcion: 'Anota los 7 tiros de cada uno y mira quién gana.' },
  { id: 'pingpong', nombre: 'Marcador de ping pong', icono: '🏓', descripcion: 'Toca tu lado al ganar el punto: lleva sets, saque y punto de partido.' }
];

const FLOTANTES = ['🎮', '🏆', '⭐', '🎲', '🍎', '🧠', '⚡', '🐍'];

const Juegos = () => {
  const { moduloId } = useParams();
  const [negocio, setNegocio] = useState('');
  const [campeones, setCampeones] = useState({});
  const [premios, setPremios] = useState({ premio: { activo: false }, ganados: [] });
  const perfil = leerPerfil();
  const activos = useJuegosActivos(moduloId);

  useEffect(() => {
    document.title = 'Zona de juegos';
    apiPublico.get(`/menu/${moduloId}`).then(r => setNegocio(r.data.modulo?.nombre_publico || '')).catch(() => {});
    obtenerCampeones(moduloId).then(setCampeones);
    obtenerMisPremios(moduloId).then(setPremios);
  }, [moduloId]);

  if (activos === false) {
    return (
      <div className="jg">
        <div className="jg-inicio" style={{ '--jg-c1': '#374151', '--jg-c2': '#1f2937' }}>
          <div className="jg-inicio__emoji">🎲</div>
          <p>Los juegos no están disponibles en este negocio.</p>
          <Link to={`/menu/${moduloId}`} className="jg-btn jg-btn--grande">Volver</Link>
        </div>
      </div>
    );
  }

  const listaCampeones = Object.entries(campeones).map(([juego, c]) => ({ juego: juegoPorId(juego), ...c })).filter(c => c.juego);

  return (
    <div className="jg jg-zona">
      <header className="jz-hero">
        <div className="jz-flotantes" aria-hidden="true">
          {FLOTANTES.map((e, i) => <span key={i} style={{ '--i': i }}>{e}</span>)}
        </div>
        <Link to={`/menu/${moduloId}`} className="jg-volver jz-volver" aria-label="Volver al menú">‹</Link>
        <small>{negocio || 'Zona de juegos'}</small>
        <h1>Zona de<br />juegos</h1>
        <p>Juega desde tu celular, rompe récords y sube al podio de la semana.</p>
        {perfil.nombre && <span className="jz-jugador">{perfil.avatar} Hola, {perfil.nombre}</span>}
      </header>

      {premios.ganados.map(g => (
        <section key={g.codigo} className="jz-ganaste">
          <span className="jz-ganaste__emoji" aria-hidden="true">🎁</span>
          <div>
            <strong>¡{g.avatar} {g.nombre}, fuiste campeón de {g.juego}!</strong>
            <p>Ganaste: {premios.premio.descripcion}. Muestra este código en caja:</p>
            <b className="jz-ganaste__codigo">{g.codigo}</b>
            <small>Válido hasta el {new Date(g.vence).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' })}</small>
          </div>
        </section>
      ))}

      {premios.premio.activo && (
        <section className="jz-premio">
          <span aria-hidden="true">🎁</span>
          <p><strong>Premio de la semana:</strong> {premios.premio.descripcion}. Lo gana quien termine primero en el podio semanal de cada juego (se cierra el domingo a medianoche).</p>
        </section>
      )}

      {listaCampeones.length > 0 && (
        <section className="jz-seccion">
          <h2>🏆 Campeones de la semana</h2>
          <div className="jz-campeones">
            {listaCampeones.map(c => (
              <Link key={c.juego.id} to={`/menu/${moduloId}/juegos/${c.juego.id}`} className="jz-campeon"
                style={{ '--jg-c1': c.juego.colores[0], '--jg-c2': c.juego.colores[1] }}>
                <span className="jz-campeon__avatar">{c.avatar}</span>
                <strong>{c.nombre}</strong>
                <small>{c.juego.emoji} {c.juego.nombre}</small>
                <b>{c.puntaje.toLocaleString('es-CO')}</b>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="jz-seccion">
        <h2>🎮 Juegos en el celular</h2>
        <p className="jz-nota">Para jugar solo o retar a otros clientes en el podio de la semana.</p>
        <div className="jz-juegos">
          {JUEGOS.map((j, i) => {
            const record = j.podio ? mejorLocal(j.id) : 0;
            return (
              <Link key={j.id} to={`/menu/${moduloId}/juegos/${j.id}`} className="jz-juego"
                style={{ '--jg-c1': j.colores[0], '--jg-c2': j.colores[1], '--i': i }}>
                <span className="jz-juego__emoji">{j.emoji}</span>
                <strong>{j.nombre}</strong>
                <small>{j.edades}</small>
                {record > 0 && <span className="jz-juego__record">Tu récord {record.toLocaleString('es-CO')}</span>}
                {j.podio && <span className="jz-juego__podio" title="Tiene podio">🏆</span>}
              </Link>
            );
          })}
        </div>
      </section>

      <section className="jz-seccion">
        <h2>🧰 Apoyos para la mesa</h2>
        <p className="jz-nota">Para los juegos de verdad que hay en el local: el celular lleva la cuenta por ustedes.</p>
        <div className="jz-apoyos">
          {HERRAMIENTAS.map((h, i) => (
            <Link key={h.id} to={`/menu/${moduloId}/juegos/${h.id}`} className="jz-apoyo" style={{ '--i': i }}>
              <span className="jz-apoyo__icono" aria-hidden="true">{h.icono}</span>
              <span className="jz-apoyo__texto"><strong>{h.nombre}</strong><small>{h.descripcion}</small></span>
              <span className="jg-tarjeta__ir" aria-hidden="true">›</span>
            </Link>
          ))}
        </div>
      </section>

      <Link to={`/menu/${moduloId}`} className="jg-btn jg-btn--full">🛍️ Ver lo que tenemos y hacer tu pedido</Link>
    </div>
  );
};

export default Juegos;
