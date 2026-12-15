import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ModuloProvider } from './context/ModuloContext';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import Ventas from './components/Ventas';
import Productos from './components/Productos';
import Estadisticas from './components/Estadisticas';
import Negocios from './components/Negocios';
import UsoNegocios from './components/UsoNegocios';
import Reportes from './components/Reportes';
import Proveedores from './components/Proveedores';
import Pedidos from './components/Pedidos';
import Clientes from './components/Clientes';
import BuscarFactura from './components/BuscarFactura';
import Inventario from './components/Inventario';
import Finanzas from './components/Finanzas';
import FinanzasNegocio from './components/FinanzasNegocio';
import PedidosCliente from './components/PedidosCliente';
import RutaEntregas from './components/RutaEntregas';
import ConfiguracionNegocio from './components/ConfiguracionNegocio';
import Marketing from './components/Marketing';
import MenuPublico from './components/MenuPublico';
import MenuPedidoConfirmacion from './components/MenuPedidoConfirmacion';
import MisPedidosMenu from './components/MisPedidosMenu';
import MenuPrivacidad from './components/MenuPrivacidad';
import Juegos from './components/juegos/Juegos';
import JuegoDomino from './components/juegos/JuegoDomino';
import MarcoJuego from './components/juegos/MarcoJuego';
import RelojAjedrez from './components/juegos/RelojAjedrez';
import AnotadorCartas from './components/juegos/AnotadorCartas';
import TiroAlBlanco from './components/juegos/TiroAlBlanco';
import MarcadorPingPong from './components/juegos/MarcadorPingPong';
import api from './services/api';
import { leer, guardar, borrar } from './utils/almacen';
import './App.css';

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = leer('token');
    const userData = leer('user');
    
    if (token && userData) {
      try {
        setUser(JSON.parse(userData));
      } catch (error) {
        console.error('Error cargando usuario:', error);
        borrar('token');
        borrar('user');
        borrar('moduloActivo');
      }
    }
    setLoading(false);
  }, []);

  const login = (userData, token) => {
    setUser(userData);
    guardar('token', token);
    guardar('user', JSON.stringify(userData));
    
    // Si el usuario tiene módulos, seleccionar el primero automáticamente
    if (userData.modulos && userData.modulos.length > 0) {
      guardar('moduloActivo', JSON.stringify(userData.modulos[0]));
    }
  };

  // Los permisos del trabajador pueden cambiar mientras tiene la sesión
  // abierta (el admin se los da o se los quita): se refrescan al navegar.
  const refrescarPermisos = async () => {
    try {
      const res = await api.get('/usuarios/mis-permisos');
      setUser(prev => {
        if (!prev) return prev;
        if (JSON.stringify(prev.permisos || {}) === JSON.stringify(res.data.permisos)) return prev;
        const actualizado = { ...prev, permisos: res.data.permisos };
        guardar('user', JSON.stringify(actualizado));
        return actualizado;
      });
    } catch {
      // Sin conexión o sesión vencida: se queda con lo que tenía.
    }
  };

  const logout = () => {
    setUser(null);
    borrar('token');
    borrar('user');
    borrar('moduloActivo');
    // carrito/cliente son datos de la sesión de venta en curso: si no se
    // limpian, el siguiente usuario que inicie sesión en este navegador ve
    // el carrito y los datos de cliente del usuario anterior.
    borrar('carrito');
    borrar('cliente');
  };

  if (loading) {
    return <div className="loading">Cargando...</div>;
  }

  return (
    <ModuloProvider user={user}>
      <Router>
        <div className="app" data-version="2.0.0-proveedores">
          <Routes>
            <Route
              path="/login"
              element={
                !user ? <Login onLogin={login} /> : <Navigate to="/" />
              }
            />
            {/* Menú QR: páginas públicas standalone, sin login ni sidebar */}
            <Route path="/menu/:moduloId" element={<MenuPublico />} />
            <Route path="/menu/:moduloId/pedido/:token" element={<MenuPedidoConfirmacion />} />
            <Route path="/menu/:moduloId/mis-pedidos" element={<MisPedidosMenu />} />
            <Route path="/menu/:moduloId/privacidad" element={<MenuPrivacidad />} />
            <Route path="/menu/:moduloId/juegos" element={<Juegos />} />
            <Route path="/menu/:moduloId/juegos/domino" element={<JuegoDomino />} />
            <Route path="/menu/:moduloId/juegos/ajedrez" element={<RelojAjedrez />} />
            <Route path="/menu/:moduloId/juegos/cartas" element={<AnotadorCartas />} />
            <Route path="/menu/:moduloId/juegos/tiro" element={<TiroAlBlanco />} />
            <Route path="/menu/:moduloId/juegos/pingpong" element={<MarcadorPingPong />} />
            <Route path="/menu/:moduloId/juegos/:juegoId" element={<MarcoJuego />} />
            <Route
              path="/"
              element={
                user ? <Dashboard user={user} onLogout={logout} onRefrescarPermisos={refrescarPermisos} /> : <Navigate to="/login" />
              } 
            >
              <Route path="ventas" element={<Ventas user={user} />} />
              <Route path="productos" element={<Productos user={user} />} />
              <Route path="inventario" element={<Inventario user={user} />} />
              <Route path="estadisticas" element={<Estadisticas user={user} />} />
              <Route path="negocios" element={<Negocios user={user} />} />
              <Route path="uso" element={<UsoNegocios />} />
              <Route index element={<Navigate to="/ventas" />} />
              <Route path="reportes" element={<Reportes user={user} />} />
              <Route path="proveedores" element={<Proveedores user={user} />} />
              <Route path="pedidos" element={<Pedidos user={user} />} />
              <Route path="clientes" element={<Clientes user={user} />} />
              <Route path="facturas" element={<BuscarFactura user={user} />} />
              <Route path="finanzas" element={<Finanzas user={user} />} />
              <Route path="finanzas-negocio" element={<FinanzasNegocio user={user} />} />
              <Route path="pedidos-cliente" element={<PedidosCliente user={user} />} />
              <Route path="ruta-entregas" element={<RutaEntregas user={user} />} />
              <Route path="configuracion" element={<ConfiguracionNegocio user={user} />} />
              <Route path="marketing" element={<Marketing user={user} />} />
            </Route>
          </Routes>
        </div>
      </Router>
    </ModuloProvider>
  );
}

export default App;