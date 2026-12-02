/**
 * Utilidades de normalización y máscara para teléfonos argentinos (10 dígitos sin +54, 0 ni 15).
 * Ejemplos normalizados:
 *   "+54 9 342 541-5619" -> "3425415619"
 *   "0342 15 541-5619"   -> "3425415619"
 *   "3425 41-5619"       -> "3425415619"
 */

/**
 * Normaliza un número de teléfono argentino a 10 dígitos puros (sin +54, 9, 0 ni 15).
 * Si el valor original ya tiene menos de 10 dígitos, devuelve solo los dígitos limpios.
 */
export function normalizeArgentinaPhone(rawValue) {
    if (rawValue === null || rawValue === undefined) return '';
    let digits = String(rawValue).replace(/\D/g, '');
    if (!digits) return '';

    // Quitar código de país argentino (+54 9 o +54) cuando excede los 10 dígitos locales
    if (digits.startsWith('549') && digits.length >= 13) {
        digits = digits.slice(3);
    } else if (digits.startsWith('54') && digits.length >= 12) {
        digits = digits.slice(2);
    }

    // Quitar prefijo móvil internacional '9' si quedaron 11 dígitos
    if (digits.startsWith('9') && digits.length === 11) {
        digits = digits.slice(1);
    }

    // Quitar '0' inicial de discado nacional (ej. 0342...)
    if (digits.startsWith('0') && digits.length >= 11) {
        digits = digits.slice(1);
    }

    // Quitar '15' intermedio de celular (ej. 11 15..., 342 15..., 3404 15...)
    if (digits.length === 12) {
        if (digits.startsWith('1115')) {
            digits = '11' + digits.slice(4);
        } else if (digits.slice(3, 5) === '15') {
            digits = digits.slice(0, 3) + digits.slice(5);
        } else if (digits.slice(4, 6) === '15') {
            digits = digits.slice(0, 4) + digits.slice(6);
        }
    }

    return digits;
}

/**
 * Máscara interactiva para inputs de teléfono:
 * - Si el usuario pega un número con +54, guiones o espacios, lo normaliza automáticamente.
 * - Solo permite dígitos y limita la longitud máxima a 10 dígitos locales argentinos.
 */
export function maskArgentinaPhoneInput(rawValue) {
    if (rawValue === null || rawValue === undefined) return '';
    const str = String(rawValue);
    const digitsOnly = str.replace(/\D/g, '');

    // Si tiene '+' o supera 10 dígitos (típico al pegar desde WhatsApp/contactos), aplicar normalización completa
    const cleaned = (str.includes('+') || digitsOnly.length > 10)
        ? normalizeArgentinaPhone(str)
        : digitsOnly;

    return cleaned.slice(0, 10);
}
