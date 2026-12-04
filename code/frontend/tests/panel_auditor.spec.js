import { test, expect } from '@playwright/test';
import fs from 'fs';

/**
 * Suite E2E de Playwright para validar el nuevo Panel de Auditoría y Control (v1.6.0)
 * contra datos reales de producción restaurados en local, iniciando sesión con rol AUDITOR.
 */
test.describe('Panel de Auditoría y Control (v1.6.0 - Rol AUDITOR)', () => {
    test.describe.configure({ mode: 'serial' });

    const loginAuditor = async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto('/login');
        await page.locator('input[type="email"]').fill('test.auditor@gmail.com');
        await page.locator('input[type="password"]').fill(process.env.AUDITOR_PASS || 'Auditor_SGP_6zBB!');
        await page.click('button:has-text("Ingresar")');
        await page.waitForURL(/.*\/dashboard.*/, { timeout: 20000 });
        await expect(page.getByTestId('auditor-tabs-nav')).toBeVisible({ timeout: 20000 });
    };

    test('1. Pestaña Resumen y Listado: carga gráficos, KPIs y listado completo solo lectura', async ({ page }) => {
        await loginAuditor(page);
        await expect(page.getByTestId('auditor-listado-completo')).toBeVisible({ timeout: 15000 });
        await expect(page.locator('text=Listado Completo de Solicitudes (Solo Lectura)')).toBeVisible();
    });

    test('2. Pestaña Beneficiarios y Localidades: búsqueda por N° de Orden y por Localidad', async ({ page }) => {
        await loginAuditor(page);

        await page.getByTestId('auditor-nav-historial').click();
        await expect(page.getByTestId('auditor-tab-historial')).toBeVisible();

        // Buscar por N° de orden real (513) -> resuelve automáticamente el beneficiario y su historial
        await page.getByTestId('input-buscar-beneficiario').fill('513');
        await page.getByTestId('btn-buscar-beneficiario').click();
        await expect(page.getByTestId('detalle-beneficiario-auditor')).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('detalle-beneficiario-auditor')).toContainText('Subsidios');
        await expect(page.getByTestId('detalle-beneficiario-auditor')).toContainText('Agenda / Reuniones');
        await expect(page.getByTestId('detalle-beneficiario-auditor')).toContainText('Declaraciones de Interés');

        // Cambiar a modo Por Localidad y seleccionar Santa Fe
        await page.getByTestId('modo-localidad').click();
        const selectLoc = page.getByTestId('select-auditor-localidad');
        await expect(selectLoc).toBeVisible();
        await selectLoc.selectOption({ label: 'Santa Fe' });
        await expect(page.getByTestId('detalle-localidad-auditor')).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('detalle-localidad-auditor')).toContainText('beneficiarios únicos');
    });

    test('3. Pestaña Equipo y Tiempos: muestra carga por usuario, promedios y alertas de demora', async ({ page }) => {
        await loginAuditor(page);

        await page.getByTestId('auditor-nav-equipo').click();
        await expect(page.getByTestId('auditor-tab-equipo')).toBeVisible({ timeout: 15000 });
        await expect(page.locator('text=Estado y Rendimiento por Usuario')).toBeVisible();
        await expect(page.locator('text=Alertas de Demora')).toBeVisible();

        // Cambiar umbral de demora a 7 días y luego a 30 días
        await page.getByTestId('umbral-dias-7').click();
        await expect(page.locator('text=Demoradas (≥ 7 días)')).toBeVisible({ timeout: 10000 });
        await page.getByTestId('umbral-dias-30').click();
        await expect(page.locator('text=Demoradas (≥ 30 días)')).toBeVisible({ timeout: 10000 });
    });

    test('4. Pestaña Informe Gerencial y Subsidios: períodos 7d/15d/30d/Mensual/Histórico y exportación Excel', async ({ page }) => {
        await loginAuditor(page);

        await page.getByTestId('auditor-nav-informe').click();
        await expect(page.getByTestId('auditor-tab-informe')).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('informe-titulo-periodo')).toContainText('30 días');

        // Probar cortes temporales solicitados
        await page.getByTestId('periodo-7D').click();
        await expect(page.getByTestId('informe-titulo-periodo')).toContainText('7 días', { timeout: 10000 });

        await page.getByTestId('periodo-15D').click();
        await expect(page.getByTestId('informe-titulo-periodo')).toContainText('15 días', { timeout: 10000 });

        await page.getByTestId('periodo-MES').click();
        await expect(page.getByTestId('input-mes-informe')).toBeVisible();

        await page.getByTestId('periodo-ALL').click();
        await expect(page.getByTestId('informe-titulo-periodo')).toContainText('Histórico', { timeout: 10000 });

        // Verificar secciones obligatorias del Informe Gerencial de Subsidios
        await expect(page.locator('text=2. Informe Gerencial de Subsidios')).toBeVisible();
        await expect(page.locator('text=Mayores Beneficiarios de Subsidios')).toBeVisible();
        await expect(page.locator('text=Por Proveedor / Canal')).toBeVisible();

        // Probar exportación Excel multi-hoja
        const downloadPromise = page.waitForEvent('download');
        await page.getByTestId('btn-exportar-informe-excel').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/^Informe_Gerencial_SGP_.*\.xlsx$/);
        const dlPath = await download.path();
        expect(fs.statSync(dlPath).size).toBeGreaterThan(0);
    });

    test('5. Experiencia Móvil (390x844): tarjetas táctiles, sin desborde horizontal ni botón redundante', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/login');
        await page.locator('input[type="email"]').fill('test.auditor@gmail.com');
        await page.locator('input[type="password"]').fill(process.env.AUDITOR_PASS || 'Auditor_SGP_6zBB!');
        await page.click('button:has-text("Ingresar")');
        await page.waitForURL(/.*\/dashboard.*/, { timeout: 20000 });
        await expect(page.getByTestId('auditor-tabs-nav')).toBeVisible({ timeout: 20000 });

        // El botón redundante "Ver Todas las Solicitudes" ya no debe existir para el Auditor
        await expect(page.locator('text=Ver Todas las Solicitudes')).toHaveCount(0);

        // En móvil debe mostrarse el listado en tarjetas táctiles y sin desborde horizontal
        await expect(page.getByTestId('auditor-listado-mobile-cards')).toBeVisible({ timeout: 15000 });

        const checkNoOverflow = async (label) => {
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            expect(overflow, `Desborde horizontal en móvil (${label}): ${overflow}px`).toBeLessThanOrEqual(4);
        };

        await checkNoOverflow('Resumen');

        await page.getByTestId('auditor-nav-historial').click();
        await expect(page.getByTestId('auditor-tab-historial')).toBeVisible();
        await checkNoOverflow('Beneficiarios');

        await page.getByTestId('auditor-nav-equipo').click();
        await expect(page.getByTestId('auditor-tab-equipo')).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('select-anio-equipo')).toBeVisible();
        await checkNoOverflow('Equipo');

        await page.getByTestId('auditor-nav-informe').click();
        await expect(page.getByTestId('auditor-tab-informe')).toBeVisible({ timeout: 15000 });
        await checkNoOverflow('Informe');
    });
});
