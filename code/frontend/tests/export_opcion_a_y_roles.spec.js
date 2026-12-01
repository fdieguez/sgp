import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import fs from 'fs';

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

test.describe('Pruebas Exhaustivas: Excel Opción A (columnas separadas) y permisos de barra flotante', () => {
    test('Operador: sin barra flotante ni Asignar Responsable al seleccionar filas, y Excel exporta columnas separadas', async ({ page }) => {
        test.setTimeout(60000);
        await page.setViewportSize({ width: 1280, height: 800 });
        await login(page, 'celeste_solari19@hotmail.com', 'Celeste_SGP_Npg8#');

        if (!page.url().includes('/mis-solicitudes')) {
            await page.goto(`${BASE_URL}/mis-solicitudes`, { waitUntil: 'networkidle' });
        }
        await page.waitForSelector('tbody tr', { timeout: 15000 });

        // Seleccionar 2 filas con checkbox
        const checkboxes = page.locator('tbody tr input[type="checkbox"]');
        await checkboxes.nth(0).check();
        await checkboxes.nth(1).check();

        // Verificar que NO aparece la barra flotante ni Asignar Responsable para Operador
        await expect(page.getByTestId('bulk-actions-bar')).toHaveCount(0);
        await expect(page.getByTestId('bulk-assign-select')).toHaveCount(0);

        // El botón superior Exportar sí refleja las 2 seleccionadas
        const exportBtn = page.getByTestId('btn-exportar-menu');
        await expect(exportBtn).toContainText('2');

        await page.screenshot({
            path: `${ARTIFACTS_DIR}/fix_01_operador_sin_asignar_responsable.png`,
            fullPage: false
        });

        // Descargar Excel (.xlsx) y validar estructura Opción A real
        await exportBtn.click();
        const [xlsxDownload] = await Promise.all([
            page.waitForEvent('download'),
            page.getByTestId('export-option-xlsx').click()
        ]);
        const filePath = await xlsxDownload.path();
        const wb = XLSX.read(fs.readFileSync(filePath), { type: 'buffer' });
        const ws = wb.Sheets['Solicitudes'];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

        expect(rows.length).toBe(2);
        const headers = Object.keys(rows[0]);
        expect(headers).toContain('N° Orden');
        expect(headers).toContain('Tipo(s) de Resolución');
        expect(headers).toContain('Estado Resolución');
        // No debe existir la columna amontonada vieja "Resoluciones"
        expect(headers).not.toContain('Resoluciones');
    });

    test('Admin: Excel sin selección exporta todas las listadas con atributos dinámicos separados y sin rutas crudas', async ({ page }) => {
        test.setTimeout(60000);
        await page.setViewportSize({ width: 1280, height: 800 });
        await login(page, 'admin@sgp.com', 'SGP_Admin_#J57f_Prod_Secure_!');

        await page.goto(`${BASE_URL}/mis-solicitudes`, { waitUntil: 'networkidle' });
        await page.waitForSelector('tbody tr', { timeout: 15000 });

        const listedCount = await page.locator('tbody tr').count();
        expect(listedCount).toBeGreaterThan(0);

        await page.getByTestId('btn-exportar-menu').click();
        const [xlsxDownload] = await Promise.all([
            page.waitForEvent('download'),
            page.getByTestId('export-option-xlsx').click()
        ]);

        const filePath = await xlsxDownload.path();
        const wb = XLSX.read(fs.readFileSync(filePath), { type: 'buffer' });
        const ws = wb.Sheets['Solicitudes'];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

        expect(rows.length).toBe(listedCount);
        const headers = Object.keys(rows[0]);
        expect(headers).toContain('Tipo(s) de Resolución');
        expect(headers).toContain('Estado Resolución');
        expect(headers).not.toContain('Resoluciones');
        // Verificar que hay columnas dinámicas adicionales más allá de las 16 base
        expect(headers.length).toBeGreaterThan(16);

        // Ninguna celda debe exponer rutas internas crudas /api/solicitudes/adjuntos/
        const allValues = rows.flatMap(r => Object.values(r).map(v => String(v)));
        expect(allValues.some(v => v.includes('/api/solicitudes/adjuntos/'))).toBe(false);

        // Verificar que se exportan links reales de descarga (/descargar-adjunto/<ID>) y con hipervínculo clicable en Excel
        const adjuntoLinks = allValues.filter(v => /\/descargar-adjunto\/\d+/.test(v));
        expect(adjuntoLinks.length).toBeGreaterThan(0);
        const clickableCells = Object.keys(ws)
            .filter(addr => !addr.startsWith('!') && ws[addr]?.l?.Target && /\/descargar-adjunto\/\d+/.test(ws[addr].l.Target));
        expect(clickableCells.length).toBeGreaterThan(0);
    });

    test('Distribuidor: SÍ ve Asignar Responsable en la barra flotante al seleccionar filas', async ({ page }) => {
        test.setTimeout(60000);
        await page.setViewportSize({ width: 1280, height: 800 });
        await login(page, 'matias.ippolito@gmail.com', 'Matias_Dist_SGP_mi6J!');

        await page.waitForSelector('text=Distribuidor', { timeout: 15000 });
        await page.getByText('Distribuidor', { exact: false }).first().click();
        await page.waitForURL((url) => !url.pathname.includes('/select-role'), { timeout: 15000 });
        if (!page.url().includes('/mis-solicitudes')) {
            await page.goto(`${BASE_URL}/mis-solicitudes`, { waitUntil: 'networkidle' });
        }
        await page.waitForSelector('tbody tr', { timeout: 15000 });

        await page.locator('tbody tr input[type="checkbox"]').first().check();
        await expect(page.getByTestId('bulk-actions-bar')).toBeVisible();
        await expect(page.getByTestId('bulk-assign-select')).toBeVisible();
    });

    test('Resolutor Subsidio en Dinero: barra flotante sin Asignar Responsable y menú Exportar con Sheets/Excel/CSV', async ({ page }) => {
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
        await page.waitForSelector('tbody tr', { timeout: 15000 });

        await page.locator('tbody tr input[type="checkbox"]').first().check();
        await expect(page.getByTestId('bulk-actions-bar')).toBeVisible();
        await expect(page.getByTestId('bulk-assign-select')).toHaveCount(0);
        await expect(page.getByTestId('btn-bulk-consideracion-exportar')).toBeVisible();
        await expect(page.getByTestId('btn-bulk-solo-exportar')).toBeVisible();
        await expect(page.getByTestId('btn-bulk-importar')).toBeVisible();
    });
});
