-- Venta al por mayor (a otros negocios).
-- canal: dónde se vende el producto: 'detal' (como siempre), 'mayor' (solo
-- al por mayor) o 'ambos'. precio_mayor es el precio por unidad al por mayor,
-- minimo_mayor la cantidad mínima por pedido y presentacion_mayor un texto
-- opcional (ej. "Caja x 24").
ALTER TABLE productos
  ADD COLUMN IF NOT EXISTS canal VARCHAR(10) NOT NULL DEFAULT 'detal',
  ADD COLUMN IF NOT EXISTS precio_mayor NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS minimo_mayor INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS presentacion_mayor VARCHAR(60);
ALTER TABLE productos DROP CONSTRAINT IF EXISTS productos_canal_valido;
ALTER TABLE productos ADD CONSTRAINT productos_canal_valido CHECK (canal IN ('detal', 'mayor', 'ambos'));

-- Configuración por módulo: { activo, pedido_minimo, mensaje }
ALTER TABLE modulos ADD COLUMN IF NOT EXISTS mayorista JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Pedidos: por cuál menú llegó y el nombre del negocio que compra.
ALTER TABLE pedidos_cliente
  ADD COLUMN IF NOT EXISTS canal VARCHAR(10) NOT NULL DEFAULT 'detal',
  ADD COLUMN IF NOT EXISTS cliente_negocio VARCHAR(120);
