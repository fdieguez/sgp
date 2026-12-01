import { test, expect } from '@playwright/test';

const BASE_URL = 'http://localhost:5173';
const ARTIFACTS_DIR = 'C:/Users/fran/.gemini/antigravity/brain/149c553f-fbc9-4fc5-853e-1cb712c912b7';

async function login(page, email, password) {
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 });
}

test.describe('Validación de cabeceras de planilla externa (sin modificar columnas)', () => {
    test('Resolutor Subsidio en Dinero: muestra modal con el orden correcto al Exportar, Importar o Poner en Consideración con columnas desordenadas', async ({ page }) => {
        test.setTimeout(60000);
        await page.setViewportSize({ width: 1280, height: 800 });
        await login(page, 'martinnocioni@gmail.com', 'Martin_SGP_b7kP*');

        await page.waitForSelector('text=Resolutor', { timeout: 15000 });
        await page.getByText('Resolutor', { exact: true }).click();
        await page.getByText('Subsidio en dinero', { exact: false }).first().click();
        await page.waitForURL((url) => !url.pathname.includes('/select-role'), { timeout: 15000 });

        if (!page.url().includes('/mis-solicitudes')) {
            await page.goto(`${BASE_URL}/mis-solicitudes`, { waitUntil: 'networkidle' });
        }
        await page.waitForSelector('[data-testid="btn-exportar-menu"]', { timeout: 15000 });

        const mockFormatError = {
            success: false,
            code: 'INVALID_SHEET_FORMAT',
            error: "Formato de planilla incorrecto. No se modificó la hoja externa.\nProblemas detectados:\n- La columna 'ID' debe estar en la columna A (actualmente se encontró en la columna J).\n- La columna 'Responsable' debe estar en B (actualmente está en A).\n\nOrden correcto requerido:\nA: ID | B: Responsable | C: Localidad | D: Barrio | E: Zona | F: Como llega | G: Solicitante | H: Tipo de pedido | I: Descripción | J: Monto en dinero | K: Por dónde? (GM - MC - SENADO) | L: Observaciones"
        };

        // 1. Validar Exportar -> Planilla Externa (Google Sheets)
        await page.route('**/api/planilla-salida/export', route =>
            route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify(mockFormatError) })
        );
        await page.getByTestId('btn-exportar-menu').click();
        await page.getByTestId('export-option-sheets').click();

        const modal = page.getByTestId('modal-error-formato-planilla');
        await expect(modal).toBeVisible({ timeout: 10000 });
        await expect(modal).toContainText('A: ID | B: Responsable');
        await expect(modal).toContainText('no modificó las columnas');

        await page.screenshot({
            path: `${ARTIFACTS_DIR}/fix_02_modal_error_formato_planilla.png`,
            fullPage: false
        });
        await page.getByTestId('btn-cerrar-error-formato').click();
        await expect(modal).toHaveCount(0);

        // 2. Validar Importar Planilla
        await page.route('**/api/planilla-salida/import/preview', route =>
            route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify(mockFormatError) })
        );
        await page.getByTestId('btn-importar-planilla').click();
        await expect(modal).toBeVisible({ timeout: 10000 });
        await page.getByTestId('btn-cerrar-error-formato').click();
        await expect(modal).toHaveCount(0);

        // 3. Validar Consideración
        await page.route('**/api/solicitudes/consideracion/batch', route =>
            route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify(mockFormatError) })
        );
        page.once('dialog', dialog => dialog.accept());
        await page.getByTestId('btn-consideracion-exportar-todos').click();
        await expect(modal).toBeVisible({ timeout: 10000 });
        await page.getByTestId('btn-cerrar-error-formato').click();
        await expect(modal).toHaveCount(0);
    });
});
