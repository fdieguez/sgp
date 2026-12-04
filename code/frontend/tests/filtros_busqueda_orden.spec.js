import { test, expect } from '@playwright/test';
import path from 'path';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || '';

/**
 * Suite E2E de Playwright para validar:
 * 1) Ausencia de parpadeo y pérdida de foco al tipear o tildar múltiples filtros avanzados.
 * 2) Confirmación explícita mediante botón "Buscar" (general y avanzado) y tecla Enter.
 * 3) Búsqueda unívoca por uno o varios N° de Orden exactos separados por coma (Opción A).
 */
test.describe('Filtros con botón Buscar y N° de Orden exacto (v1.5.8)', () => {
    test.describe.configure({ mode: 'serial' });

    let sampleIds = [];

    const loginAdmin = async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto('/login');
        await page.locator('input[type="email"]').fill('admin@sgp.com');
        await page.locator('input[type="password"]').fill(process.env.ADMIN_PASS || 'SGP_Admin_#J57f_Prod_Secure_!');
        await page.click('button:has-text("Ingresar")');
        await page.waitForURL(/.*(dashboard|mis-solicitudes|select-rol).*/, { timeout: 20000 });
        await page.goto('/mis-solicitudes');
        await expect(page.getByTestId('barra-busqueda-unificada')).toBeVisible({ timeout: 20000 });
    };

    test.beforeAll(async ({ request }) => {
        const loginRes = await request.post(`${API_URL}/api/auth/login`, {
            data: {
                email: 'admin@sgp.com',
                password: process.env.ADMIN_PASS || 'SGP_Admin_#J57f_Prod_Secure_!'
            }
        });
        expect(loginRes.ok()).toBeTruthy();
        const { token } = await loginRes.json();

        const solRes = await request.get(`${API_URL}/api/solicitudes?size=5`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        expect(solRes.ok()).toBeTruthy();
        const data = await solRes.json();
        sampleIds = (data.content || []).map(s => s.id).slice(0, 3);
        expect(sampleIds.length).toBeGreaterThanOrEqual(3);
    });

    test('1. Tipear no dispara búsqueda anticipada ni quita el foco (incluso con 0 resultados)', async ({ page }) => {
        await loginAdmin(page);

        // Captura 1: Vista general con la nueva barra unificada Opción A
        if (SCREENSHOT_DIR) {
            await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'captura_1_barra_unificada.png') });
        }

        let solicitudesRequests = 0;
        page.on('request', req => {
            if (req.url().includes('/api/solicitudes') && !req.url().includes('/stats')) {
                solicitudesRequests++;
            }
        });

        const inputGeneral = page.getByTestId('input-busqueda-general');
        await inputGeneral.click();
        await inputGeneral.type('99999999', { delay: 40 });

        // No debe haber disparado ninguna búsqueda automática al tipear
        await page.waitForTimeout(400);
        expect(solicitudesRequests).toBe(0);
        await expect(inputGeneral).toBeFocused();

        // Ahora sí presionar Buscar -> devuelve 0 registros pero mantiene la pantalla y el input montados
        await page.getByTestId('btn-buscar-general').click();
        await expect(page.locator('text=Mostrando 0 de 0 registros')).toBeVisible({ timeout: 10000 });
        expect(solicitudesRequests).toBe(1);

        // Volver a tipear con 0 resultados: no debe desmontar ni perder foco
        await inputGeneral.click();
        await inputGeneral.type('1', { delay: 40 });
        await expect(inputGeneral).toBeFocused();
        expect(solicitudesRequests).toBe(1);

        // Limpiar búsqueda y restaurar registros
        await page.getByTestId('btn-limpiar-busqueda').click();
        await expect(page.locator('text=Mostrando 0 de 0 registros')).not.toBeVisible({ timeout: 10000 });
    });

    test('2. Buscador dedicado N° de Orden identifica unívocamente uno o varios IDs separados por coma', async ({ page }) => {
        await loginAdmin(page);

        const [id1, id2, id3] = sampleIds;
        const inputOrden = page.getByTestId('input-orden-exacto');

        // Caso A: Un solo N° de Orden con tecla Enter
        await inputOrden.fill(String(id1));
        await expect(page.getByTestId('badge-orden-count')).toHaveText('1 ID');
        await inputOrden.press('Enter');
        await expect(page.locator('text=Mostrando 1 de 1 registros')).toBeVisible({ timeout: 10000 });

        // Caso B: Múltiples N° de Orden separados por coma con botón Buscar
        await inputOrden.fill(`${id1}, ${id2}, ${id3}`);
        await expect(page.getByTestId('badge-orden-count')).toHaveText('3 IDs');
        await page.getByTestId('btn-buscar-general').click();
        await expect(page.locator('text=Mostrando 3 de 3 registros')).toBeVisible({ timeout: 10000 });

        // Captura 2: Búsqueda múltiple por N° de Orden exactos con badge 3 IDs y 3 resultados
        if (SCREENSHOT_DIR) {
            await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'captura_2_multiples_ordenes.png') });
        }

        // Limpiar búsqueda
        await page.getByTestId('btn-limpiar-busqueda').click();
        await expect(page.getByTestId('badge-orden-count')).not.toBeVisible();
    });

    test('3. Filtros avanzados permiten marcar múltiples checks sin buscar hasta presionar Buscar', async ({ page }) => {
        await loginAdmin(page);

        // Abrir panel de filtros avanzados
        await page.locator('button[title="Mostrar u ocultar el panel de filtros avanzados"]').click();
        await expect(page.getByTestId('panel-filtros-avanzados')).toBeVisible();

        let solicitudesRequests = 0;
        page.on('request', req => {
            if (req.url().includes('/api/solicitudes') && !req.url().includes('/stats')) {
                solicitudesRequests++;
            }
        });

        // Abrir dropdown de Estado y marcar 2 checkboxes consecutivos sin parpadeo ni cierre
        await page.getByTestId('filter-status-trigger').click();
        await page.getByTestId('filter-status-opt-pendiente').click();
        await page.getByTestId('filter-status-opt-en proceso').click();
        await expect(page.getByTestId('filter-status-menu')).toBeVisible();

        // Verificar que NO disparó búsqueda anticipada y muestra "Cambios sin aplicar"
        await page.waitForTimeout(400);
        expect(solicitudesRequests).toBe(0);
        await expect(page.locator('text=Cambios sin aplicar')).toBeVisible();

        // Captura 3: Panel de filtros avanzados con checks marcados y botón Buscar a la derecha
        if (SCREENSHOT_DIR) {
            await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'captura_3_filtros_avanzados.png') });
        }

        // Presionar botón Buscar del panel avanzado
        await page.getByTestId('btn-buscar-avanzado').click();
        await page.waitForTimeout(800);
        expect(solicitudesRequests).toBeGreaterThanOrEqual(1);
        await expect(page.locator('text=Cambios sin aplicar')).not.toBeVisible();

        // Captura 4: Resultados filtrados tras confirmar con Buscar
        if (SCREENSHOT_DIR) {
            await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'captura_4_resultado_aplicado.png') });
        }
    });
});
