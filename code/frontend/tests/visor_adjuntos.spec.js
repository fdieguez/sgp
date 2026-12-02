import { test, expect } from '@playwright/test';
import fs from 'fs';

const API_URL = process.env.API_URL || 'http://localhost:8080';

// Bytes mínimos válidos para los tipos de archivo más comunes
const PNG_1X1_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const JPG_1X1_BASE64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';
const PDF_MINIMO = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >> endobj
xref
0 4
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
trailer << /Size 4 /Root 1 0 R >>
startxref
190
%%EOF`;

/**
 * Suite E2E de Playwright para validar el nuevo Visor Embebido de Adjuntos (v1.5.7).
 * Verifica previsualización, controles de imagen y descarga real con nombre y extensión
 * originales para los tipos de archivo más comunes, utilizando el rol LECTOR.
 */
test.describe('Visor embebido y descarga de adjuntos (Rol LECTOR)', () => {
    test.describe.configure({ mode: 'serial' });

    let adminToken = '';
    let solicitudId = null;
    const adjuntosCreados = {};

    const casosArchivo = [
        {
            key: 'jpg',
            nombre: 'dni_frente_prueba.jpg',
            mime: 'image/jpeg',
            buffer: Buffer.from(JPG_1X1_BASE64, 'base64'),
            tipoEsperado: 'image'
        },
        {
            key: 'png',
            nombre: 'comprobante_cbu_áéíóú.png',
            mime: 'image/png',
            buffer: Buffer.from(PNG_1X1_BASE64, 'base64'),
            tipoEsperado: 'image'
        },
        {
            key: 'pdf',
            nombre: 'presupuesto_subsidio.pdf',
            mime: 'application/pdf',
            buffer: Buffer.from(PDF_MINIMO, 'utf-8'),
            tipoEsperado: 'pdf'
        },
        {
            key: 'csv',
            nombre: 'listado_beneficiarios.csv',
            mime: 'text/csv',
            buffer: Buffer.from('DNI,Nombre,Localidad\n30111222,Maria Gomez,Santa Fe\n', 'utf-8'),
            tipoEsperado: 'text'
        },
        {
            key: 'xlsx',
            nombre: 'rendicion_gastos.xlsx',
            mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            buffer: Buffer.from('PK\x03\x04archivo-xlsx-prueba', 'utf-8'),
            tipoEsperado: 'other'
        },
        {
            key: 'docx',
            nombre: 'nota_solicitud.docx',
            mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            buffer: Buffer.from('PK\x03\x04archivo-docx-prueba', 'utf-8'),
            tipoEsperado: 'other'
        }
    ];

    test.beforeAll(async ({ request }) => {
        // 1. Autenticar como administrador para cargar los adjuntos de prueba vía API
        const loginRes = await request.post(`${API_URL}/api/auth/login`, {
            data: {
                email: 'admin@sgp.com',
                password: process.env.ADMIN_PASS || 'SGP_Admin_#J57f_Prod_Secure_!'
            }
        });
        expect(loginRes.ok()).toBeTruthy();
        const loginData = await loginRes.json();
        adminToken = loginData.token;

        // 2. Obtener una solicitud existente en la BD local
        const solRes = await request.get(`${API_URL}/api/solicitudes?size=1`, {
            headers: { Authorization: `Bearer ${adminToken}` }
        });
        expect(solRes.ok()).toBeTruthy();
        const solData = await solRes.json();
        const lista = Array.isArray(solData) ? solData : (solData.content || []);
        expect(lista.length).toBeGreaterThan(0);
        solicitudId = lista[0].id;

        // 3. Subir un adjunto por cada formato común
        for (const caso of casosArchivo) {
            const uploadRes = await request.post(`${API_URL}/api/solicitudes/${solicitudId}/adjuntos`, {
                headers: { Authorization: `Bearer ${adminToken}` },
                multipart: {
                    file: {
                        name: caso.nombre,
                        mimeType: caso.mime,
                        buffer: caso.buffer
                    }
                }
            });
            expect(uploadRes.ok(), `Falló la subida de ${caso.nombre}`).toBeTruthy();
            const adj = await uploadRes.json();
            adjuntosCreados[caso.key] = adj.id;
        }
    });

    test.afterAll(async ({ request }) => {
        // Eliminar todos los adjuntos temporales creados para dejar limpia la BD local
        if (!adminToken) return;
        for (const id of Object.values(adjuntosCreados)) {
            await request.delete(`${API_URL}/api/solicitudes/adjuntos/${id}`, {
                headers: { Authorization: `Bearer ${adminToken}` }
            });
        }
    });

    /**
     * Inicia sesión como usuario con rol LECTOR (el perfil que abre links desde la planilla).
     */
    const loginComoLector = async (page) => {
        await page.goto('/login');
        await page.locator('input[type="email"]').fill('auditor.sheets@gmail.com');
        await page.locator('input[type="password"]').fill('Lector_SGP_KUZh#');
        await page.click('button:has-text("Ingresar")');
        await page.waitForURL(/.*\/lector.*/, { timeout: 15000 });
    };

    test('Imagen JPG: previsualiza inline, permite zoom/rotación y descarga con extensión .jpg', async ({ page }) => {
        await loginComoLector(page);
        const adjId = adjuntosCreados.jpg;

        await page.goto(`/descargar-adjunto/${adjId}`);

        // Verificar que la pestaña permanece en la ruta SGP (nunca redirige a blob:)
        await expect(page).toHaveURL(new RegExp(`/descargar-adjunto/${adjId}$`));
        await expect(page.getByTestId('visor-nombre-archivo')).toHaveText('dni_frente_prueba.jpg');
        await expect(page.getByTestId('visor-imagen')).toBeVisible();

        // Probar controles de zoom y rotación
        await page.getByTestId('btn-zoom-in').click();
        await expect(page.locator('text=125%')).toBeVisible();
        await page.getByTestId('btn-rotar-imagen').click();
        await expect(page.getByTestId('visor-imagen')).toHaveAttribute('style', /rotate\(90deg\)/);

        // Descargar y verificar nombre exacto + contenido no vacío
        const downloadPromise = page.waitForEvent('download');
        await page.getByTestId('btn-descargar-adjunto').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe('dni_frente_prueba.jpg');
        const downloadedPath = await download.path();
        expect(fs.statSync(downloadedPath).size).toBeGreaterThan(0);
    });

    test('Imagen PNG con tildes (UTF-8): previsualiza y descarga conservando acentos y .png', async ({ page }) => {
        await loginComoLector(page);
        const adjId = adjuntosCreados.png;

        await page.goto(`/descargar-adjunto/${adjId}`);
        await expect(page.getByTestId('visor-nombre-archivo')).toHaveText('comprobante_cbu_áéíóú.png');
        await expect(page.getByTestId('visor-imagen')).toBeVisible();

        const downloadPromise = page.waitForEvent('download');
        await page.getByTestId('btn-descargar-adjunto').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe('comprobante_cbu_áéíóú.png');
        const downloadedPath = await download.path();
        expect(fs.statSync(downloadedPath).size).toBeGreaterThan(0);
    });

    test('PDF: previsualiza embebido en iframe y descarga con extensión .pdf', async ({ page }) => {
        await loginComoLector(page);
        const adjId = adjuntosCreados.pdf;

        await page.goto(`/descargar-adjunto/${adjId}`);
        await expect(page.getByTestId('visor-nombre-archivo')).toHaveText('presupuesto_subsidio.pdf');
        await expect(page.getByTestId('visor-pdf')).toBeVisible();

        const downloadPromise = page.waitForEvent('download');
        await page.getByTestId('btn-descargar-adjunto').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe('presupuesto_subsidio.pdf');
        const downloadedPath = await download.path();
        expect(fs.statSync(downloadedPath).size).toBeGreaterThan(0);
    });

    test('CSV/Texto: previsualiza contenido textual y descarga con extensión .csv', async ({ page }) => {
        await loginComoLector(page);
        const adjId = adjuntosCreados.csv;

        await page.goto(`/descargar-adjunto/${adjId}`);
        await expect(page.getByTestId('visor-nombre-archivo')).toHaveText('listado_beneficiarios.csv');
        await expect(page.getByTestId('visor-texto')).toContainText('Maria Gomez');

        const downloadPromise = page.waitForEvent('download');
        await page.getByTestId('btn-descargar-adjunto').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe('listado_beneficiarios.csv');
    });

    test('Excel XLSX y Word DOCX: muestra tarjeta limpia y descarga con extensión original', async ({ page }) => {
        await loginComoLector(page);

        // Caso XLSX
        await page.goto(`/descargar-adjunto/${adjuntosCreados.xlsx}`);
        await expect(page.getByTestId('visor-nombre-archivo')).toHaveText('rendicion_gastos.xlsx');
        await expect(page.getByTestId('visor-no-previsualizable')).toBeVisible();

        const dlXlsxPromise = page.waitForEvent('download');
        await page.getByTestId('btn-descargar-adjunto-card').click();
        const dlXlsx = await dlXlsxPromise;
        expect(dlXlsx.suggestedFilename()).toBe('rendicion_gastos.xlsx');

        // Caso DOCX
        await page.goto(`/descargar-adjunto/${adjuntosCreados.docx}`);
        await expect(page.getByTestId('visor-nombre-archivo')).toHaveText('nota_solicitud.docx');
        await expect(page.getByTestId('visor-no-previsualizable')).toBeVisible();

        const dlDocxPromise = page.waitForEvent('download');
        await page.getByTestId('btn-descargar-adjunto').click();
        const dlDocx = await dlDocxPromise;
        expect(dlDocx.suggestedFilename()).toBe('nota_solicitud.docx');
    });
});
