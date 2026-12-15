// Prueba de carga del menú público (k6: https://k6.io).
//
// Simula clientes que abren el menú por QR o enlace, lo miran un rato y,
// unos pocos, hacen un pedido. Es el momento de más gente al tiempo: una noche
// llena en el estadero, todos escaneando el QR de la mesa.
//
// Uso (contra una copia, nunca contra producción):
//   k6 run -e BASE=http://localhost:3000 -e MENU=elixir backend/tests/carga/menu.k6.js
//   k6 run -e PICO=200 -e PEDIDOS=0.05 ...        (200 personas, 5 % pide)
//
// Los pedidos de prueba quedan con la mesa "Prueba Carga ..." para borrarlos después.
import http from 'k6/http';
import { check, sleep, fail } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';

const BASE = __ENV.BASE || 'http://localhost:3000';
const MENU = __ENV.MENU || 'elixir';
const PICO = Number(__ENV.PICO || 100);
const PEDIDOS = Number(__ENV.PEDIDOS || 0.05);

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE) && __ENV.PERMITIR_REMOTO !== '1') {
  fail(`BASE=${BASE} no es local. Esta prueba no se corre contra producción (usa PERMITIR_REMOTO=1 solo con una copia aparte).`);
}

const tMenu = new Trend('t_menu', true);
const tPedido = new Trend('t_pedido', true);
const errores = new Rate('errores');
const pedidosOk = new Counter('pedidos_ok');
const pedidosRechazados = new Counter('pedidos_rechazados');

// Cada persona virtual sale con su propia IP (en producción cada celular trae la suya;
// sin esto el tope de 20 pedidos por IP frenaría la prueba).
const ipDe = (vu) => `10.${(vu >> 16) & 255}.${(vu >> 8) & 255}.${vu & 255}`;

export const options = {
  scenarios: {
    mesas: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: Math.round(PICO / 10) },
        { duration: '1m', target: Math.round(PICO / 2) },
        { duration: '1m', target: PICO },
        { duration: '1m', target: PICO },
        { duration: '20s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    errores: ['rate<0.01'],
    t_menu: ['p(95)<1500'],
    t_pedido: ['p(95)<2000'],
  },
};

const pausa = (a, b) => sleep(a + Math.random() * (b - a));

export function setup() {
  const r = http.get(`${BASE}/api/menu/${MENU}`);
  if (r.status !== 200) fail(`El menú ${MENU} respondió ${r.status}`);
  const productos = JSON.parse(r.body).productos.filter((p) => p.ignora_stock || p.stock_actual > 5).map((p) => p.id);
  if (!productos.length) fail('El menú no tiene productos con stock');
  return { productos };
}

export default function ({ productos }) {
  const ip = { 'X-Forwarded-For': ipDe(__VU) };
  const r = http.get(`${BASE}/api/menu/${MENU}`, { headers: ip, tags: { paso: 'menu' } });
  tMenu.add(r.timings.duration);
  errores.add(!check(r, { 'menu 200': (x) => x.status === 200 }));
  pausa(5, 20); // mira la carta

  if (Math.random() < PEDIDOS) {
    const items = Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => ({
      producto_id: productos[Math.floor(Math.random() * productos.length)],
      cantidad: 1,
    }));
    const p = http.post(
      `${BASE}/api/menu/${MENU}/pedidos`,
      JSON.stringify({ mesa_nombre: `Prueba Carga ${__VU}-${__ITER}`, telefono: `300${String(__VU).padStart(7, '0')}`, items }),
      { headers: { 'Content-Type': 'application/json', ...ip }, tags: { paso: 'pedido' } },
    );
    tPedido.add(p.timings.duration);
    if (p.status === 201) pedidosOk.add(1);
    else if (p.status < 500) pedidosRechazados.add(1);
    // 400 por stock agotado es una respuesta correcta, no un error del servidor
    errores.add(!check(p, { 'pedido sin error de servidor': (x) => x.status < 500 }));
  }
  pausa(10, 30); // vuelve a mirar más tarde
}
