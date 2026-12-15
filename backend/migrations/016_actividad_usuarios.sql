-- Última vez que cada usuario usó la app (métricas de uso del super admin y de Kyro).
-- Se escribe como mucho una vez cada 5 minutos por usuario (helpers/metricasUso.js).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ultima_actividad TIMESTAMP;
CREATE INDEX IF NOT EXISTS usuarios_ultima_actividad_idx ON usuarios (ultima_actividad);
