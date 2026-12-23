-- ==============================================================================
-- Incorporación de rol VEEDOR (Tipo de Resolución: AGENDA) para usuarios existentes:
--   - Ivan Oesquer (oesquerivan@gmail.com) -> RESPONSABLE,VEEDOR + tel 3425009139
--   - Florencia Vildoza (fy.vildoza@gmail.com) -> RESPONSABLE,DISTRIBUIDOR,RESOLUTOR,VEEDOR
-- Sin modificar contraseñas ni vínculos de tipo_resolucion previos.
-- ==============================================================================
START TRANSACTION;

UPDATE users
SET role = 'RESPONSABLE,VEEDOR',
    phone = '3425009139'
WHERE email = 'oesquerivan@gmail.com';

UPDATE users
SET role = 'RESPONSABLE,DISTRIBUIDOR,RESOLUTOR,VEEDOR'
WHERE email = 'fy.vildoza@gmail.com';

SET @id_agenda = (SELECT id FROM tipo_resolucion WHERE UPPER(tipo) = 'AGENDA' LIMIT 1);
SET @id_ivan = (SELECT id FROM users WHERE email = 'oesquerivan@gmail.com' LIMIT 1);
SET @id_flor = (SELECT id FROM users WHERE email = 'fy.vildoza@gmail.com' LIMIT 1);

INSERT IGNORE INTO user_tipo_resolucion (user_id, tipo_resolucion_id) VALUES (@id_ivan, @id_agenda);
INSERT IGNORE INTO user_tipo_resolucion (user_id, tipo_resolucion_id) VALUES (@id_flor, @id_agenda);

COMMIT;

SELECT u.id, u.email, u.role, u.zone, u.phone,
       GROUP_CONCAT(tr.tipo ORDER BY tr.id SEPARATOR ', ') AS tipos_resolucion,
       u.activo+0 AS activo
FROM users u
LEFT JOIN user_tipo_resolucion utr ON utr.user_id = u.id
LEFT JOIN tipo_resolucion tr ON tr.id = utr.tipo_resolucion_id
WHERE u.email IN ('oesquerivan@gmail.com', 'fy.vildoza@gmail.com')
GROUP BY u.id, u.email, u.role, u.zone, u.phone, u.activo;
