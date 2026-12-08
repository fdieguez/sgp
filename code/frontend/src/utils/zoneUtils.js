/**
 * Utilidades para el manejo de zonas territoriales y validación de acceso al pool de responsables.
 */

/**
 * Separa un texto de zonas territoriales delimitadas por coma en una lista limpia.
 *
 * @param {string|null|undefined} zoneStr Cadena de zonas (ej. "OESTE, DEPORTIVO").
 * @returns {string[]} Lista de zonas recortadas y no vacías.
 */
export function parseZones(zoneStr) {
    if (!zoneStr) return [];
    return String(zoneStr)
        .split(',')
        .map(z => z.trim())
        .filter(Boolean);
}

/**
 * Verifica si un usuario tiene habilitada una zona territorial específica.
 * Los administradores o casos sin restricción de zona quedan habilitados automáticamente.
 *
 * @param {object|null|undefined} user Usuario autenticado.
 * @param {string|null|undefined} targetZone Zona territorial de la solicitud.
 * @returns {boolean} true si el usuario puede operar sobre la zona indicada.
 */
export function userMatchesZone(user, targetZone) {
    const role = (user?.role || '').toUpperCase();
    if (role.includes('ADMIN')) return true;

    const normalizedTarget = (targetZone || '').trim().toLowerCase();
    if (!normalizedTarget) return true;

    const userZones = parseZones(user?.zone).map(z => z.toLowerCase());
    if (userZones.length === 0) return true;

    return userZones.includes(normalizedTarget);
}

/**
 * Determina si el usuario autenticado puede auto-asignarse (tomar) una solicitud del pool.
 * Soporta tanto el objeto de tabla (`responsable`) como el estado del modal (`responsableId`).
 *
 * @param {object|null|undefined} user Usuario autenticado.
 * @param {object|null|undefined} solicitud Solicitud de tabla o estado del formulario.
 * @returns {boolean} true si corresponde habilitar la acción "Tomar Solicitud".
 */
export function canUserTakeSolicitud(user, solicitud) {
    if (!user || !solicitud || !solicitud.id) return false;

    const hasResponsable = 'responsableId' in solicitud
        ? Boolean(solicitud.responsableId)
        : Boolean(solicitud.responsable);
    if (hasResponsable) return false;

    const role = (user.role || '').toUpperCase();
    const isAllowedRole = role === 'RESPONSABLE' || role === 'ADMINISTRADOR' || role === 'ADMIN';
    if (!isAllowedRole) return false;

    return userMatchesZone(user, solicitud.zone);
}
