import axios from 'axios';
import { leer, borrar, cerrarSesionLocal } from '../utils/almacen';

// ✅ USAR VARIABLE DE ENTORNO
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

// Configurar la base URL
const api = axios.create({
  baseURL: `${API_BASE_URL}/api`,
});

// Interceptor para agregar el token y el módulo activo
api.interceptors.request.use(
  (config) => {
    // Token
    const token = leer('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Módulo activo - OBTENER DEL LOCALSTORAGE
    try {
      const moduloActivoStr = leer('moduloActivo');
      if (moduloActivoStr) {
        const moduloActivo = JSON.parse(moduloActivoStr);
        if (moduloActivo && moduloActivo.id) {
          // Agregar modulo_id a la query string o al body
          if (config.method === 'get' || config.method === 'delete') {
            // Para GET y DELETE, agregar a params
            config.params = {
              ...config.params,
              modulo_id: moduloActivo.id
            };
          } else if (config.method === 'post' || config.method === 'put') {
            // Para POST y PUT, agregar al body
            config.data = {
              ...config.data,
              modulo_id: moduloActivo.id
            };
          }
        }
      }
    } catch (error) {
      console.error('Error obteniendo módulo activo:', error);
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Interceptor para manejar errores de autenticación
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const mensaje = error.response?.data?.error || '';
    const esLogin = /\/login$/.test(error.config?.url || '');

    // Solo se cierra la sesión cuando de verdad venció o no es válida.
    // Un 403 de "no tienes permiso para esta sección" NO debe sacar al
    // usuario: antes cualquier 403 lo mandaba al login.
    const sesionInvalida = status === 401 || (status === 403 && /token inv[aá]lido|expirad/i.test(mensaje));
    if (sesionInvalida && !esLogin) {
      cerrarSesionLocal();
      if (window.location.pathname !== '/login') window.location.replace('/login');
      return Promise.reject(error);
    }

    // El módulo guardado en este dispositivo ya no está asignado al usuario
    // (ej. el super admin le cambió los módulos): se olvida y se recarga una
    // vez para que tome el primero que sí tiene, sin cerrar la sesión.
    if (status === 403 && /acceso a este m[oó]dulo|m[oó]dulos asignados/i.test(mensaje) && leer('moduloActivo')) {
      borrar('moduloActivo');
      let yaRecargo = false;
      try { yaRecargo = sessionStorage.getItem('modulo-reiniciado') === '1'; sessionStorage.setItem('modulo-reiniciado', '1'); } catch { /* sin almacenamiento */ }
      if (!yaRecargo) window.location.reload();
    }
    return Promise.reject(error);
  }
);

export default api;