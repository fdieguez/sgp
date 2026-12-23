import { test, expect } from '@playwright/test';

const BASE_URL = 'http://localhost:5173';
const API_URL = 'http://localhost:8080';
const ARTIFACT_DIR = 'C:/Users/fran/.gemini/antigravity/brain/730f85a5-4e63-4e07-94fc-c4d220506c36';

async function loginUI(page, email, password) {
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 });
}

test.describe('Suite E2E SGP v1.8.0 (BD producción en local)', () => {
    test.setTimeout(120000);

    test('1. Dashboard Administrador Supremo: resumen ligero, integraciones y móvil sin desborde', async ({ page }) => {
        await page.setViewportSize({ width: 1366, height: 860 });
        await loginUI(page, 'admin@sgp.com', 'SGP_Admin_#J57f_Prod_Secure_!');

        await expect(page.getByTestId('admin-dashboard-view')).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('admin-resumen-uso')).toBeVisible();
        await expect(page.getByTestId('admin-integraciones')).toBeVisible();

        // Verificar métricas clave y que se muestre el calendario real de Verónica
        await expect(page.getByTestId('admin-resumen-uso')).toContainText('Total Solicitudes');
        await expect(page.getByTestId('admin-resumen-uso')).toContainText('Carga Reciente');
        await expect(page.getByTestId('admin-resumen-uso')).toContainText('Usuarios Activos');
        await expect(page.getByTestId('admin-resumen-uso')).toContainText('Carga por Área de Resolución');
        await expect(page.getByTestId('admin-integraciones')).toContainText('mveronicagonzalez79@gmail.com');
        // No debe mostrar el placeholder técnico spreadsheet-agenda-default-id
        await expect(page.getByTestId('admin-integraciones')).not.toContainText('spreadsheet-agenda-default-id');

        await page.screenshot({ path: `${ARTIFACT_DIR}/captura_v180_1_admin_dashboard.png`, fullPage: true });

        // Validar diseño responsive móvil (0 px de desborde horizontal)
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(300);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(1);
    });

    test('2. Rol VEEDOR: creación desde menú Admin, selección de áreas y acceso solo lectura a Agenda de Verónica', async ({ page, request }) => {
        const tempEmail = `veedor.e2e.${Date.now()}@sgp.com`;
        await page.setViewportSize({ width: 1366, height: 860 });
        await loginUI(page, 'admin@sgp.com', 'SGP_Admin_#J57f_Prod_Secure_!');

        // Obtener token admin para limpieza garantizada
        const adminToken = await page.evaluate(() => localStorage.getItem('token'));

        try {
            // Navegar a Configuración -> Usuarios y abrir modal Nuevo Usuario
            await page.goto(`${BASE_URL}/settings`, { waitUntil: 'networkidle' });
            await page.getByRole('button', { name: /Nuevo Usuario/i }).click();

            // Completar formulario y marcar rol VEEDOR
            const modal = page.locator('form');
            await modal.locator('input[type="text"]').nth(0).fill('Veedor');
            await modal.locator('input[type="text"]').nth(1).fill('Prueba');
            await modal.locator('input[type="email"]').fill(tempEmail);
            await modal.locator('input[type="password"]').fill('Veedor_Test_2026!');
            await modal.locator('input[type="tel"]').fill('3425998877');

            // Desmarcar OPERADOR y marcar VEEDOR
            await modal.locator('input[type="checkbox"][value="OPERADOR"]').uncheck();
            await modal.locator('input[type="checkbox"][value="VEEDOR"]').check();

            // Debe mostrarse el selector de Tipos de Resolución (Agenda, Subsidio en Dinero, Subsidio en Especie, etc.)
            const tiposSelector = page.getByTestId('tipos-resolucion-selector');
            await expect(tiposSelector).toBeVisible();
            await expect(tiposSelector).toContainText('AGENDA');
            await expect(tiposSelector).toContainText('SUBSIDIO EN DINERO');
            await expect(tiposSelector).toContainText('SUBSIDIO EN ESPECIE');

            // Seleccionar AGENDA
            await page.getByTestId('tipo-resolucion-checkbox-agenda').check();
            await page.screenshot({ path: `${ARTIFACT_DIR}/captura_v180_2_veedor_modal_usuarios.png` });

            await modal.getByRole('button', { name: /Crear Usuario/i }).click();
            await expect(page.locator('table')).toContainText(tempEmail, { timeout: 10000 });

            // Iniciar sesión como el Veedor recién creado
            await loginUI(page, tempEmail, 'Veedor_Test_2026!');
            await page.waitForURL('**/mis-solicitudes', { timeout: 15000 });

            await expect(page.getByTestId('badge-modo-veedor')).toBeVisible();
            await expect(page.getByTestId('badge-modo-veedor')).toContainText('AGENDA');

            // Verificar que NO existe botón Nueva Solicitud ni botón Configuración en Navbar
            await expect(page.getByRole('button', { name: /Nueva Solicitud/i })).toHaveCount(0);
            await expect(page.getByTestId('navbar-settings-btn')).toHaveCount(0);

            // Buscar caso #514 (tomado y aprobado por Verónica) -> el Veedor DEBE poder verlo
            await page.getByTestId('input-orden-exacto').fill('514');
            await page.getByTestId('btn-buscar-general').click();
            await expect(page.locator('tbody')).toContainText('#514', { timeout: 10000 });

            await page.screenshot({ path: `${ARTIFACT_DIR}/captura_v180_3_veedor_agenda_solo_lectura.png` });

            // Abrir modal de #514 en modo solo lectura y confirmar que NO hay botón Guardar ni Aprobar
            await page.locator('tbody tr').first().getByTitle(/Solo lectura/i).click();
            await expect(page.getByText(/Editar Solicitud|Ver Solicitud|Solicitud #514/i).first()).toBeVisible({ timeout: 10000 });
            await expect(page.getByRole('button', { name: /Guardar Solicitud/i })).toHaveCount(0);
            await expect(page.getByTestId('btn-aprobar-resolucion')).toHaveCount(0);
        } finally {
            // Limpiar usuario temporal de prueba
            if (adminToken) {
                const res = await request.get(`${API_URL}/api/users`, {
                    headers: { Authorization: `Bearer ${adminToken}`, 'X-Active-Role': 'ADMINISTRADOR' }
                });
                if (res.ok()) {
                    const list = await res.json();
                    const created = list.find(u => u.email === tempEmail);
                    if (created) {
                        await request.delete(`${API_URL}/api/users/${created.id}`, {
                            headers: { Authorization: `Bearer ${adminToken}`, 'X-Active-Role': 'ADMINISTRADOR' }
                        });
                    }
                }
            }
        }
    });

    test('3. Multi-asignación (casos #597 y #399): Resolutor de Subsidios en Dinero ve y puede poner en Consideración tras Agenda aprobada', async ({ page }) => {
        await page.setViewportSize({ width: 1366, height: 860 });
        await loginUI(page, 'martinnocioni@gmail.com', 'Martin_SGP_b7kP*');

        // Seleccionar rol RESOLUTOR -> Subsidio en Dinero
        await page.waitForURL('**/select-rol', { timeout: 15000 });
        await page.getByTestId('select-role-resolutor').click();
        await page.getByTestId('select-tipo-subsidio-en-dinero').click();
        await page.waitForURL('**/mis-solicitudes', { timeout: 15000 });

        // Caso #399 (saneado de completadas -> en resolucion): tiene AGENDA + DECLARACION aprobadas y SUBSIDIO EN DINERO pendiente
        await page.getByTestId('input-orden-exacto').fill('399');
        await page.getByTestId('btn-buscar-general').click();
        await expect(page.locator('tbody')).toContainText('#399', { timeout: 10000 });
        await expect(page.locator('tbody')).toContainText('En Resolución');

        // Caso #597: tiene AGENDA aprobada por Verónica y SUBSIDIO EN DINERO pendiente en pool
        await page.getByTestId('input-orden-exacto').fill('597');
        await page.getByTestId('btn-buscar-general').click();
        await expect(page.locator('tbody')).toContainText('#597', { timeout: 10000 });

        // Abrir modal de #597 y verificar que puede cambiar estado a Consideración y ve el botón directo
        await page.locator('tbody tr').first().getByTitle(/Detalles/i).click();
        await expect(page.getByTestId('btn-poner-consideracion-modal')).toBeVisible({ timeout: 10000 });
        await expect(page.getByTestId('solicitud-status-select')).toBeEnabled();

        await page.screenshot({ path: `${ARTIFACT_DIR}/captura_v180_4_consideracion_modal.png` });
    });

    test('4. Subsidio en Especie post-aprobación (caso #514): Operador completa Fecha de pago y Número de factura preservando Resueltas', async ({ page }) => {
        await page.setViewportSize({ width: 1366, height: 860 });
        await loginUI(page, 'celeste_solari19@hotmail.com', 'Celeste_SGP_Npg8#');
        await page.waitForURL('**/mis-solicitudes', { timeout: 15000 });

        await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('indicador-cargando-tabla')).toHaveCount(0, { timeout: 15000 });
        await page.getByTestId('input-orden-exacto').fill('514');
        await page.getByTestId('input-orden-exacto').press('Enter');
        await expect(page.locator('tbody')).toContainText('#514', { timeout: 10000 });
        await expect(page.locator('tbody')).toContainText('Resueltas');

        await page.locator('tbody tr').first().getByTitle(/Detalles/i).click();
        // Un Operador NO debe poder agregar nuevos resolutores a una solicitud ya Resuelta
        await expect(page.getByTestId('btn-agregar-asignacion')).toHaveCount(0);
        await expect(page.getByText('Fecha de pago', { exact: false }).first()).toBeVisible({ timeout: 10000 });
        await expect(page.getByText('Número de factura', { exact: false }).first()).toBeVisible();

        // Localizar inputs por label dentro del bloque de atributos de Subsidio en Especie
        const fechaPagoInput = page.locator('label:has-text("Fecha de pago") + input');
        const nroFacturaInput = page.locator('label:has-text("Número de factura") + input');
        await expect(fechaPagoInput).toBeEnabled();
        await expect(nroFacturaInput).toBeEnabled();

        await fechaPagoInput.fill('2026-12-22');
        await nroFacturaInput.fill('00003-00027811');
        await page.screenshot({ path: `${ARTIFACT_DIR}/captura_v180_5_especie_pago_factura.png` });

        // Guardar y confirmar que preserva 'Resueltas' y persiste ambos valores
        await page.getByRole('button', { name: /Guardar Solicitud/i }).click();
        await expect(page.getByRole('button', { name: /Guardar Solicitud/i })).toHaveCount(0, { timeout: 10000 });

        // Re-abrir #514 para verificar persistencia
        await expect(page.locator('tbody')).toContainText('Resueltas');
        await page.locator('tbody tr').first().getByTitle(/Detalles/i).click();
        await expect(page.locator('label:has-text("Fecha de pago") + input')).toHaveValue('2026-12-22', { timeout: 10000 });
        await expect(page.locator('label:has-text("Número de factura") + input')).toHaveValue('00003-00027811');
    });

    test('5. Filtro Avanzado por Tipo de Resolución: combinar Resueltas + Subsidio en Especie / Subsidio en Dinero', async ({ page }) => {
        await page.setViewportSize({ width: 1366, height: 860 });
        await loginUI(page, 'admin@sgp.com', 'SGP_Admin_#J57f_Prod_Secure_!');
        await page.goto(`${BASE_URL}/mis-solicitudes`, { waitUntil: 'networkidle' });

        // Abrir panel de Filtros Avanzados
        await page.getByTitle(/Mostrar u ocultar el panel de filtros avanzados/i).click();
        await expect(page.getByTestId('panel-filtros-avanzados')).toBeVisible();
        await expect(page.getByTestId('filter-tipo-resolucion-trigger')).toBeVisible();

        // Seleccionar Estado = Resueltas y Tipo de Resolución = Subsidio en Especie
        await page.getByTestId('filter-status-trigger').click();
        await page.getByTestId('filter-status-opt-completadas').click();
        await page.getByTestId('filter-status-trigger').click();

        await page.getByTestId('filter-tipo-resolucion-trigger').click();
        await page.getByTestId('filter-tipo-resolucion-opt-SUBSIDIO EN ESPECIE').click();
        await page.getByTestId('filter-tipo-resolucion-trigger').click();

        await page.getByTestId('btn-buscar-avanzado').click();
        await page.waitForTimeout(1000);

        const rowsText = await page.locator('tbody').innerText();
        expect(rowsText).toContain('SUBSIDIO EN ESPECIE');
        expect(rowsText).toContain('Resueltas');

        await page.screenshot({ path: `${ARTIFACT_DIR}/captura_v180_6_filtro_tipo_resolucion.png` });
    });
});
