import React, { useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useJuegosActivos } from './comunes';
import { CabeceraApoyo, EditorJugadores, useEstadoGuardado, usePantallaEncendida, vibrarCorto } from './apoyos';
import './Juegos.css';
import './ZonaJuegos.css';
import './Apoyos.css';

// Marcador de ping pong: cada lado toca su mitad cuando gana el punto. Lleva
// los sets, quién saca (cada 2 puntos a 11, cada 5 a 21 y de a uno en el
// empate), el punto de set y de partido. Todo se deriva de la lista de
// puntos, así que deshacer siempre deja el marcador correcto.
const INICIAL = {
  fase: 'config',
  jugadores: ['Jugador 1', 'Jugador 2'],
  puntosSet: 11,
  mejorDe: 3,
  sacaPrimero: 0,
  invertido: false,
  sets: [], // [{ puntos: [0|1, ...] }] sets terminados
  puntos: [] // quién ganó cada punto del set en curso
};

const contar = (puntos) => puntos.reduce((c, p) => { c[p]++; return c; }, [0, 0]);

const ganadorSet = (marcador, objetivo) => {
  const [a, b] = marcador;
  if (a >= objetivo && a - b >= 2) return 0;
  if (b >= objetivo && b - a >= 2) return 1;
  return null;
};

// Quién saca: el primer saque del set alterna en cada set; cambia cada 2
// puntos (cada 5 a 21) y, desde el empate en 10-10 (20-20), en cada punto.
const quienSaca = (marcador, objetivo, primeroDelSet) => {
  const cada = objetivo >= 21 ? 5 : 2;
  const [a, b] = marcador;
  const total = a + b;
  const empate = objetivo - 1;
  const cambios = a >= empate && b >= empate
    ? Math.floor((2 * empate) / cada) + (total - 2 * empate)
    : Math.floor(total / cada);
  return (primeroDelSet + cambios) % 2;
};

const MarcadorPingPong = () => {
  const { moduloId } = useParams();
  const activos = useJuegosActivos(moduloId);
  usePantallaEncendida();
  const [estado, setEstado] = useEstadoGuardado(`pingpong-${moduloId}`, INICIAL);

  useEffect(() => { document.title = 'Marcador de ping pong'; }, []);

  const { jugadores, puntosSet, mejorDe, sacaPrimero, invertido, sets, puntos } = estado;
  const necesarios = Math.ceil(mejorDe / 2);

  const setsGanados = useMemo(() => sets.reduce((c, s) => {
    const g = ganadorSet(contar(s.puntos), puntosSet);
    if (g !== null) c[g]++;
    return c;
  }, [0, 0]), [sets, puntosSet]);

  const marcador = contar(puntos);
  const ganadorActual = ganadorSet(marcador, puntosSet);
  const ganadosConActual = ganadorActual === null ? setsGanados : setsGanados.map((n, i) => n + (i === ganadorActual ? 1 : 0));
  const ganadorPartido = ganadosConActual.findIndex(n => n >= necesarios);
  const primeroDelSet = (sacaPrimero + sets.length) % 2;
  // Mientras se juega el set se marca quién saca; al terminarlo, ya no.
  const saca = ganadorActual === null ? quienSaca(marcador, puntosSet, primeroDelSet) : null;

  // Punto de set / de partido: si quien va arriba gana el siguiente punto.
  const aviso = (() => {
    if (ganadorActual !== null) return null;
    for (const lado of [0, 1]) {
      const siguiente = [...marcador];
      siguiente[lado]++;
      if (ganadorSet(siguiente, puntosSet) === lado) {
        return { lado, texto: setsGanados[lado] + 1 >= necesarios ? 'Punto de partido' : 'Punto de set' };
      }
    }
    return null;
  })();

  const anotar = (lado) => {
    if (ganadorActual !== null) return;
    vibrarCorto(20);
    setEstado(e => ({ ...e, puntos: [...e.puntos, lado] }));
  };

  const deshacer = () => setEstado(e => {
    if (e.puntos.length > 0) return { ...e, puntos: e.puntos.slice(0, -1) };
    if (e.sets.length > 0) {
      const ultimo = e.sets[e.sets.length - 1];
      return { ...e, sets: e.sets.slice(0, -1), puntos: ultimo.puntos.slice(0, -1) };
    }
    return e;
  });

  // Al terminar un set se cambia de lado, como en la mesa.
  const siguienteSet = () => setEstado(e => ({ ...e, sets: [...e.sets, { puntos: e.puntos }], puntos: [], invertido: !e.invertido }));
  const cambiarLado = () => setEstado(e => ({ ...e, invertido: !e.invertido }));
  const revancha = () => setEstado(e => ({ ...e, sets: [], puntos: [], sacaPrimero: 1 - e.sacaPrimero }));
  const ajustes = () => setEstado(e => ({ ...e, fase: 'config' }));
  const empezar = () => setEstado(e => ({
    ...e,
    fase: 'juego',
    sets: [],
    puntos: [],
    invertido: false,
    jugadores: e.jugadores.map((j, i) => j.trim() || `Jugador ${i + 1}`)
  }));

  if (activos === false) {
    return (
      <div className="jg">
        <div className="jg-inicio" style={{ '--jg-c1': '#374151', '--jg-c2': '#1f2937' }}>
          <div className="jg-inicio__emoji">🏓</div>
          <p>Los juegos no están disponibles en este negocio.</p>
          <Link to={`/menu/${moduloId}`} className="jg-btn jg-btn--grande">Volver</Link>
        </div>
      </div>
    );
  }

  if (estado.fase === 'config') {
    const enCurso = sets.length > 0 || puntos.length > 0;
    return (
      <div className="jg ap">
        <CabeceraApoyo moduloId={moduloId} titulo="🏓 Marcador de ping pong" subtitulo="Toca tu lado cuando ganes el punto" />
        <section className="ap-tarjeta">
          <h2>¿Quiénes juegan?</h2>
          <EditorJugadores jugadores={jugadores} minimo={2} maximo={2}
            onCambiar={(j) => setEstado(e => ({ ...e, jugadores: j }))} />
          <p className="ping-nota">¿Juegan en parejas? Escribe el nombre de cada pareja.</p>
        </section>
        <section className="ap-tarjeta">
          <h2>Reglas</h2>
          <span className="ping-etiqueta">Puntos por set</span>
          <div className="ap-segmento">
            {[11, 21].map(n => (
              <button key={n} type="button" className={puntosSet === n ? 'activo' : ''}
                onClick={() => setEstado(e => ({ ...e, puntosSet: n }))}>A {n}</button>
            ))}
          </div>
          <span className="ping-etiqueta">Partido</span>
          <div className="ap-segmento ping-segmento-3">
            {[1, 3, 5].map(n => (
              <button key={n} type="button" className={mejorDe === n ? 'activo' : ''}
                onClick={() => setEstado(e => ({ ...e, mejorDe: n }))}>{n === 1 ? '1 set' : `Mejor de ${n}`}</button>
            ))}
          </div>
          <span className="ping-etiqueta">¿Quién saca primero?</span>
          <div className="ap-segmento">
            {jugadores.map((j, i) => (
              <button key={i} type="button" className={sacaPrimero === i ? 'activo' : ''}
                onClick={() => setEstado(e => ({ ...e, sacaPrimero: i }))}>🏓 {j.trim() || `Jugador ${i + 1}`}</button>
            ))}
          </div>
        </section>
        <button type="button" className="jg-btn jg-btn--full" onClick={empezar}>{enCurso ? 'Empezar partido nuevo' : '¡A jugar!'}</button>
        {enCurso && (
          <button type="button" className="jg-btn jg-btn--suave jg-btn--full ping-seguir" onClick={() => setEstado(e => ({ ...e, fase: 'juego' }))}>
            Seguir con el partido de ahora
          </button>
        )}
      </div>
    );
  }

  const orden = invertido ? [1, 0] : [0, 1];

  const Lado = ({ lado }) => (
    <button type="button"
      className={`ping-lado ping-lado--${lado} ${saca === lado ? 'saca' : ''} ${ganadorActual === lado ? 'gana' : ''}`}
      onClick={() => anotar(lado)} disabled={ganadorActual !== null}
      aria-label={`Punto para ${jugadores[lado]}: lleva ${marcador[lado]}`}>
      <span className="ping-nombre">{jugadores[lado]}</span>
      <span className="ping-puntos">{marcador[lado]}</span>
      <span className="ping-sets" aria-label={`Sets ganados: ${setsGanados[lado]}`}>
        {Array.from({ length: necesarios }, (_, k) => <i key={k} className={k < setsGanados[lado] ? 'lleno' : ''} />)}
      </span>
      <span className="ping-info">
        {ganadorActual === lado ? '🏆 Ganó el set'
          : aviso?.lado === lado ? `⚡ ${aviso.texto}`
            : saca === lado ? '🏓 Saca' : ' '}
      </span>
    </button>
  );

  return (
    <div className="ping">
      <div className="ping-barra">
        <Link to={`/menu/${moduloId}/juegos`} className="ra-boton" aria-label="Salir">‹</Link>
        <div className="ping-estado">
          <strong>{ganadorPartido >= 0 ? 'Final' : `Set ${sets.length + 1}`}</strong>
          <small>A {puntosSet} · {mejorDe === 1 ? '1 set' : `mejor de ${mejorDe}`}</small>
        </div>
        <button type="button" className="ra-boton" onClick={cambiarLado} aria-label="Cambiar de lado">⇄</button>
        <button type="button" className="ra-boton" onClick={deshacer} disabled={sets.length === 0 && puntos.length === 0} aria-label="Deshacer el último punto">↶</button>
        <button type="button" className="ra-boton" onClick={ajustes} aria-label="Ajustes">⚙</button>
      </div>

      <div className="ping-mesa">
        <Lado lado={orden[0]} />
        <Lado lado={orden[1]} />
      </div>

      {sets.length > 0 && (
        <div className="ping-historial" aria-label="Sets anteriores">
          {sets.map((s, i) => {
            const m = contar(s.puntos);
            return <span key={i}>S{i + 1}: {m[0]}-{m[1]}</span>;
          })}
        </div>
      )}

      {ganadorActual !== null && (
        <div className="ping-cartel" role="dialog" aria-live="polite">
          <div className="ping-cartel__caja">
            {ganadorPartido >= 0 ? (
              <>
                <div className="ap-final__copa">🏆</div>
                <h2>¡{jugadores[ganadorPartido]} ganó el partido!</h2>
                <p>Sets {ganadosConActual[0]} - {ganadosConActual[1]}</p>
                <div className="ping-resumen">
                  {[...sets, { puntos }].map((s, i) => {
                    const m = contar(s.puntos);
                    return <span key={i}>Set {i + 1}: <b>{m[0]}-{m[1]}</b></span>;
                  })}
                </div>
                <div className="ap-botones">
                  <button type="button" className="jg-btn jg-btn--suave" onClick={deshacer}>↶ Corregir</button>
                  <button type="button" className="jg-btn" onClick={revancha}>Revancha</button>
                </div>
              </>
            ) : (
              <>
                <h2>Set para {jugadores[ganadorActual]}</h2>
                <p className="ping-cartel__marcador">{marcador[0]} - {marcador[1]}</p>
                <p>Van {ganadosConActual[0]} - {ganadosConActual[1]} en sets. Cambien de lado para el siguiente.</p>
                <div className="ap-botones">
                  <button type="button" className="jg-btn jg-btn--suave" onClick={deshacer}>↶ Corregir</button>
                  <button type="button" className="jg-btn" onClick={siguienteSet}>Siguiente set</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MarcadorPingPong;
