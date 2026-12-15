import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import apiPublico from '../services/apiPublico';
import './MenuPrivacidad.css';

// Aviso de privacidad del menú en línea (Ley 1581 de 2012): el negocio es el
// responsable de los datos de sus clientes y Kyro, como dueño del sistema, el encargado.
const MenuPrivacidad = () => {
  const { moduloId } = useParams();
  const [negocio, setNegocio] = useState('este negocio');

  useEffect(() => {
    apiPublico.get(`/menu/${moduloId}`)
      .then((r) => { const n = r.data?.modulo?.nombre_publico; if (n) { setNegocio(n); document.title = `Aviso de privacidad · ${n}`; } })
      .catch(() => {});
  }, [moduloId]);

  return (
    <main className="mp-aviso">
      <Link to={`/menu/${moduloId}`} className="mp-aviso__volver">← Volver al menú</Link>
      <h1>Aviso de privacidad</h1>
      <p className="mp-aviso__negocio">{negocio}</p>
      <p><b>{negocio}</b> es el responsable de tus datos. Los usa para preparar y entregar tu pedido, avisarte cómo va y, si el negocio tiene tarjeta de sellos, sumarte tus sellos.</p>
      <p>Se guardan el nombre o la mesa que escribas, tu celular, tus pedidos y, si pides a domicilio, la dirección y la ubicación que marques en el mapa. Si juegas en el menú, también el nombre con el que juegas y tus puntajes.</p>
      <p>El sistema es de Kyro Deployments (Colombia), que guarda y procesa estos datos por encargo de {negocio}, solo para prestar el servicio. Usa proveedores en la nube que pueden estar fuera de Colombia. Si le escribes al asistente del menú, tu mensaje se procesa con un servicio de inteligencia artificial (OpenAI).</p>
      <p>Nadie vende tus datos ni los usa para publicidad de otras empresas.</p>
      <p>Puedes pedir en cualquier momento ver, corregir o borrar tus datos, o que no te escriban más: díselo a {negocio} o escribe a <a href="mailto:kyrodeployments@gmail.com">kyrodeployments@gmail.com</a>.</p>
      <p className="mp-aviso__ley">Este aviso sigue la Ley 1581 de 2012 de Colombia sobre protección de datos personales.</p>
    </main>
  );
};

export default MenuPrivacidad;
