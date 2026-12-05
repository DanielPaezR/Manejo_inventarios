// Acceso seguro a localStorage. En algunos navegadores (Safari con "Bloquear
// todas las cookies", ciertos modos privados o navegadores dentro de otras
// apps) localStorage lanza un error al usarlo: aquí nunca rompe la app.
export const leer = (clave) => {
  try { return window.localStorage.getItem(clave); } catch { return null; }
};

export const guardar = (clave, valor) => {
  try { window.localStorage.setItem(clave, valor); return true; } catch { return false; }
};

export const borrar = (clave) => {
  try { window.localStorage.removeItem(clave); } catch { /* sin almacenamiento */ }
};

// ¿Este navegador deja guardar la sesión entre recargas?
export const almacenamientoDisponible = () => {
  const prueba = '__prueba_sesion__';
  if (!guardar(prueba, '1')) return false;
  const ok = leer(prueba) === '1';
  borrar(prueba);
  return ok;
};

export const cerrarSesionLocal = () => {
  borrar('token');
  borrar('user');
  borrar('moduloActivo');
};
