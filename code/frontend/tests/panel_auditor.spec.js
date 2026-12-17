import { test, expect } from '@playwright/test';
import fs from 'fs';

/**
 * Suite E2E de Playwright para validar el Panel de Auditoría y Control (v1.7.6)
 * y el Modo Claro accesible (Okabe-Ito) iniciando sesión con rol AUDITOR.
 */
test.describe('Panel de Auditoría y Control (v1.7.6 - Rol AUDITOR)', () => {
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

    test('1. Orden de pestañas, vista inicial Beneficiarios y pestaña Proyectos y Acciones', async ({ page }) => {
        await loginAuditor(page);

        // La pestaña inicial por defecto es Beneficiarios y Localidades
        await expect(page.getByTestId('auditor-tab-historial')).toBeVisible();

        // Validar orden exacto de las 4 pestañas activas (Demandas oculta temporalmente)
        const navButtons = page.locator('[data-testid="auditor-tabs-nav"] button');
        await expect(navButtons).toHaveCount(4);
        await expect(navButtons.nth(0)).toContainText('Beneficiarios y Localidades');
        await expect(navButtons.nth(1)).toContainText('Equipo y Tiempos');
        await expect(navButtons.nth(2)).toContainText('Subsidios');
        await expect(navButtons.nth(3)).toContainText('Proyectos y Acciones');
        await expect(page.getByTestId('auditor-nav-resumen')).toHaveCount(0);

        // Validar pantalla de Proyectos y Acciones (en desarrollo)
        await page.getByTestId('auditor-nav-proyectos').click();
        await expect(page.getByTestId('auditor-tab-proyectos')).toBeVisible();
        await expect(page.getByTestId('auditor-tab-proyectos')).toContainText('Próximamente');
    });

    test('2. Beneficiarios y Localidades: tarjetas clicables, 4 modales, botón Resumen e impresión', async ({ page }) => {
        await loginAuditor(page);

        // Cambiar a Todo el histórico para asegurar registros en pruebas
        await page.getByTestId('select-periodo-historial').selectOption('ALL');

        // Buscar por N° de orden real (513) -> resuelve beneficiario
        await page.getByTestId('input-buscar-beneficiario').fill('513');
        await page.getByTestId('btn-buscar-beneficiario').click();
        await expect(page.getByTestId('detalle-beneficiario-auditor')).toBeVisible({ timeout: 15000 });

        // Validar nombres nuevos de las 4 tarjetas y botón Resumen
        await expect(page.getByTestId('card-auditor-subsidios')).toContainText('SUBSIDIOS OTORGADOS');
        await expect(page.getByTestId('card-auditor-visitas')).toContainText('VISITAS Y REUNIONES');
        await expect(page.getByTestId('card-auditor-declaraciones')).toContainText('DECLARACIONES DE INTERÉS ENTREGADAS');
        await expect(page.getByTestId('card-auditor-otras')).toContainText('OTRAS GESTIONES REALIZADAS');
        await expect(page.getByTestId('btn-resumen-historial')).toBeVisible();

        // Probar apertura y cierre de los 4 modales de detalle (verificando pestañas Aprobadas / En curso y sin Exportar Excel)
        for (const key of ['subsidios', 'visitas', 'declaraciones', 'otras']) {
            await page.getByTestId(`card-auditor-${key}`).click();
            const modal = page.getByTestId(`modal-categoria-${key}`);
            await expect(modal).toBeVisible();
            await expect(page.getByTestId(`modal-tab-encurso-${key}`)).toBeVisible();
            await expect(modal.locator('button:has-text("Exportar Excel")')).toHaveCount(0);
            await modal.locator('button[aria-label="Cerrar modal"]').click();
            await expect(modal).toHaveCount(0);
        }

        // Probar modal Resumen global con síntesis ejecutiva narrativa y botón Imprimir resumen
        await page.getByTestId('btn-resumen-historial').click();
        const resumenModal = page.getByTestId('modal-resumen-global');
        await expect(resumenModal).toBeVisible();
        await expect(resumenModal).toContainText('Resumen del Beneficiario');
        const sintesisBen = resumenModal.getByTestId('resumen-narrativo-ejecutivo');
        await expect(sintesisBen).toBeVisible();
        await expect(sintesisBen).toContainText('Síntesis ejecutiva');
        expect((await sintesisBen.textContent()).trim().length).toBeGreaterThan(40);
        await expect(page.getByTestId('btn-imprimir-resumen')).toBeVisible();
        await resumenModal.locator('button[aria-label="Cerrar resumen"]').click();

        // Cambiar a modo Localidad y validar misma experiencia homogénea + truncado 2 líneas con tooltip hover
        await page.getByTestId('modo-localidad').click();
        const selectLoc = page.getByTestId('select-auditor-localidad');
        await selectLoc.selectOption({ label: 'Santa Fe' });
        await expect(page.getByTestId('detalle-localidad-auditor')).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('detalle-localidad-auditor')).toContainText('beneficiarios únicos');
        await expect(page.getByTestId('detalle-localidad-auditor').getByTestId('btn-resumen-historial')).toBeVisible();

        // Validar columna DETALLE limitada a 2 renglones + tooltip hover en modal Visitas y Reuniones
        await page.getByTestId('card-auditor-visitas').click();
        const modalVisitas = page.getByTestId('modal-categoria-visitas');
        await expect(modalVisitas).toBeVisible();
        const detalles = modalVisitas.getByTestId('detalle-truncado-texto');
        const countDet = await detalles.count();
        expect(countDet).toBeGreaterThan(0);
        await expect(detalles.first()).toHaveClass(/line-clamp-2/);
        // Buscar un detalle largo (>110 chars) y validar tooltip al pasar el mouse por encima
        for (let i = 0; i < countDet; i++) {
            const txt = await detalles.nth(i).textContent();
            if (txt && txt.length > 110) {
                await detalles.nth(i).hover();
                await expect(page.getByTestId('detalle-hover-tooltip')).toBeVisible();
                break;
            }
        }
        await modalVisitas.locator('button[aria-label="Cerrar modal"]').click();

        // Validar también síntesis ejecutiva y line-clamp-2 en el Resumen global de Localidad
        await page.getByTestId('detalle-localidad-auditor').getByTestId('btn-resumen-historial').click();
        const resLocModal = page.getByTestId('modal-resumen-global');
        await expect(resLocModal).toBeVisible();
        const sintesisLoc = resLocModal.getByTestId('resumen-narrativo-ejecutivo');
        await expect(sintesisLoc).toBeVisible();
        await expect(sintesisLoc).toContainText('Santa Fe');
        await expect(resLocModal.getByTestId('detalle-truncado-texto').first()).toHaveClass(/line-clamp-2/);
        await resLocModal.locator('button[aria-label="Cerrar resumen"]').click();
    });

    test('3. Pestaña Equipo y Tiempos: muestra carga por usuario, promedios y alertas de demora', async ({ page }) => {
        await loginAuditor(page);

        await page.getByTestId('auditor-nav-equipo').click();
        await expect(page.getByTestId('auditor-tab-equipo')).toBeVisible({ timeout: 15000 });
        await expect(page.locator('text=Estado y Rendimiento por Usuario')).toBeVisible();
        await expect(page.locator('text=Alertas de Demora')).toBeVisible();

        await page.getByTestId('umbral-dias-7').click();
        await expect(page.locator('text=Demoradas (≥ 7 días)')).toBeVisible({ timeout: 10000 });
        await page.getByTestId('umbral-dias-30').click();
        await expect(page.locator('text=Demoradas (≥ 30 días)')).toBeVisible({ timeout: 10000 });
    });

    test('4. Pestaña Subsidios: períodos 7d/15d/30d/Mensual/Histórico y exportación Excel', async ({ page }) => {
        await loginAuditor(page);

        await page.getByTestId('auditor-nav-informe').click();
        await expect(page.getByTestId('auditor-tab-informe')).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('informe-titulo-periodo')).toContainText('30 días');

        await page.getByTestId('periodo-7D').click();
        await expect(page.getByTestId('informe-titulo-periodo')).toContainText('7 días', { timeout: 10000 });

        await page.getByTestId('periodo-ALL').click();
        await expect(page.getByTestId('informe-titulo-periodo')).toContainText('Histórico', { timeout: 10000 });

        // Verificar que en Por Proveedor / Canal no exista el ambiguo "Sin especificar"
        const tablaProv = page.locator('h4:has-text("Por Proveedor / Canal")').locator('..').locator('tbody tr td:first-child');
        const provTexts = (await tablaProv.allTextContents()).map(t => t.trim());
        expect(provTexts.includes('Sin especificar'), `Todavía aparece el genérico "Sin especificar": ${JSON.stringify(provTexts)}`).toBe(false);

        // Verificar que en Subsidios por Barrio ya no exista "Otro" y "No identificado" figure una sola vez
        const tablaBarrios = page.locator('h4:has-text("Subsidios por Barrio")').locator('..').locator('tbody tr td:first-child');
        const barriosTexts = (await tablaBarrios.allTextContents()).map(t => t.trim());
        const otrosMatches = barriosTexts.filter(b => b.toLowerCase() === 'otro');
        expect(otrosMatches.length, `Todavía aparece "Otro" en barrios: ${JSON.stringify(otrosMatches)}`).toBe(0);
        const noIdMatches = barriosTexts.filter(b => b.toLowerCase() === 'no identificado');
        expect(noIdMatches.length, `Se encontraron duplicados de No identificado: ${JSON.stringify(noIdMatches)}`).toBeLessThanOrEqual(1);
        if (noIdMatches.length === 1) {
            expect(noIdMatches[0]).toBe('No identificado');
        }

        const downloadPromise = page.waitForEvent('download');
        await page.getByTestId('btn-exportar-informe-excel').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/^Informe_Gerencial_SGP_.*\.xlsx$/);
        const dlPath = await download.path();
        expect(fs.statSync(dlPath).size).toBeGreaterThan(0);
    });

    test('5. Modo Claro accesible (toggle Navbar) y Experiencia Móvil (390x844) sin desborde', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/login');
        await page.locator('input[type="email"]').fill('test.auditor@gmail.com');
        await page.locator('input[type="password"]').fill(process.env.AUDITOR_PASS || 'Auditor_SGP_6zBB!');
        await page.click('button:has-text("Ingresar")');
        await page.waitForURL(/.*\/dashboard.*/, { timeout: 20000 });
        await expect(page.getByTestId('auditor-tabs-nav')).toBeVisible({ timeout: 20000 });

        // Validar toggle rápido Sol/Luna en Navbar y ausencia de Configuración redundante para Auditor
        const themeToggle = page.getByTestId('navbar-theme-toggle');
        await expect(themeToggle).toBeVisible();
        await expect(page.getByTestId('navbar-settings-btn')).toHaveCount(0);
        const initialLight = await page.evaluate(() => document.documentElement.classList.contains('light-mode'));
        await themeToggle.click();
        const afterToggle = await page.evaluate(() => document.documentElement.classList.contains('light-mode'));
        expect(afterToggle).toBe(!initialLight);

        // Validar botón Ver más en móvil dentro del modal Visitas y Reuniones (sin desborde)
        await page.getByTestId('select-periodo-historial').selectOption('ALL');
        await page.getByTestId('modo-localidad').click();
        await page.getByTestId('select-auditor-localidad').selectOption({ label: 'Santa Fe' });
        await expect(page.getByTestId('detalle-localidad-auditor')).toBeVisible({ timeout: 15000 });
        await page.getByTestId('card-auditor-visitas').click();
        const modalMovil = page.getByTestId('modal-categoria-visitas');
        await expect(modalMovil).toBeVisible();
        const verMasBtns = modalMovil.getByTestId('btn-toggle-detalle-movil');
        if ((await verMasBtns.count()) > 0) {
            await expect(verMasBtns.first()).toContainText('Ver más');
            await verMasBtns.first().click();
            await expect(verMasBtns.first()).toContainText('Ver menos');
        }
        await modalMovil.locator('button[aria-label="Cerrar modal"]').click();

        const checkNoOverflow = async (label) => {
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            expect(overflow, `Desborde horizontal en móvil (${label}): ${overflow}px`).toBeLessThanOrEqual(4);
        };

        await checkNoOverflow('Beneficiarios');

        await page.getByTestId('auditor-nav-equipo').click();
        await expect(page.getByTestId('auditor-tab-equipo')).toBeVisible({ timeout: 15000 });
        await checkNoOverflow('Equipo');

        await page.getByTestId('auditor-nav-informe').click();
        await expect(page.getByTestId('auditor-tab-informe')).toBeVisible({ timeout: 15000 });
        await checkNoOverflow('Subsidios');

        await page.getByTestId('auditor-nav-proyectos').click();
        await expect(page.getByTestId('auditor-tab-proyectos')).toBeVisible();
        await checkNoOverflow('Proyectos');
    });
});
