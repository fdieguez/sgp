import { test, expect } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = 'http://localhost:5173';
const BACKEND_URL = 'http://localhost:8080';

const LECTOR_EMAIL = 'auditor.sheets@gmail.com';
const LECTOR_PASSWORDS = ['Lector_SGP_KUZh#', 'Lector_SGP_2026#'];
const ADMIN_EMAIL = 'admin@sgp.com';
const ADMIN_PASSWORDS = ['SGP_Admin_#J57f_Prod_Secure_!', 'SGP_Admin_#2026_Prod_Secure_!'];

/**
 * Obtiene un token JWT válido probando las contraseñas conocidas del entorno local.
 */
async function obtenerLogin(request, email, passwords) {
  for (const password of passwords) {
    const res = await request.post(`${BACKEND_URL}/api/auth/login`, {
      data: { email, password }
    });
    if (res.ok()) {
      const data = await res.json();
      return { token: data.token, password };
    }
  }
  throw new Error(`No se pudo autenticar a ${email} en ${BACKEND_URL}`);
}

test.describe('Restricción estricta de rol LECTOR y preservación de descarga de adjuntos', () => {
  test.describe.configure({ mode: 'serial' });

  let lectorPass = null;
  let lectorToken = null;
  let adminToken = null;
  let adjuntoIdPrueba = null;
  let solicitudIdTemporal = null;

  test.beforeAll(async ({ request }) => {
    const lectorAuth = await obtenerLogin(request, LECTOR_EMAIL, LECTOR_PASSWORDS);
    lectorToken = lectorAuth.token;
    lectorPass = lectorAuth.password;

    const adminAuth = await obtenerLogin(request, ADMIN_EMAIL, ADMIN_PASSWORDS);
    adminToken = adminAuth.token;

    // Obtener una solicitud existente en local y subirle un PDF temporal (que luego se elimina en afterAll)
    const listRes = await request.get(`${BACKEND_URL}/api/solicitudes?page=0&size=1`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    expect(listRes.ok()).toBeTruthy();
    const listData = await listRes.json();
    const targetSolicitudId = listData.content[0].id;

    const pdfPath = path.resolve(__dirname, 'assets/documento_prueba.pdf');
    const uploadRes = await request.post(`${BACKEND_URL}/api/solicitudes/${targetSolicitudId}/adjuntos`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      multipart: {
        file: {
          name: 'documento_prueba.pdf',
          mimeType: 'application/pdf',
          buffer: fs.readFileSync(pdfPath)
        }
      }
    });
    expect(uploadRes.ok()).toBeTruthy();
    const uploaded = await uploadRes.json();
    adjuntoIdPrueba = uploaded.id;
  });

  test.afterAll(async ({ request }) => {
    // Limpiar el adjunto temporal creado para la prueba
    if (adjuntoIdPrueba && adminToken) {
      await request.delete(`${BACKEND_URL}/api/solicitudes/adjuntos/${adjuntoIdPrueba}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
    }
  });

  test('1. Backend bloquea solicitudes/proyectos/notificaciones (403) y permite adjuntos (200) al rol LECTOR', async ({ request }) => {
    const authHeaders = { Authorization: `Bearer ${lectorToken}` };

    const solRes = await request.get(`${BACKEND_URL}/api/solicitudes`, { headers: authHeaders });
    expect(solRes.status()).toBe(403);

    const projRes = await request.get(`${BACKEND_URL}/api/projects`, { headers: authHeaders });
    expect(projRes.status()).toBe(403);

    const notifRes = await request.get(`${BACKEND_URL}/api/notifications`, { headers: authHeaders });
    expect(notifRes.status()).toBe(403);

    const viewRes = await request.get(`${BACKEND_URL}/api/solicitudes/adjuntos/${adjuntoIdPrueba}/view`, { headers: authHeaders });
    expect(viewRes.status()).toBe(200);

    const dlRes = await request.get(`${BACKEND_URL}/api/solicitudes/adjuntos/${adjuntoIdPrueba}/download`, { headers: authHeaders });
    expect(dlRes.status()).toBe(200);
  });

  test('2. Login directo como LECTOR muestra Portal de Documentos y bloquea acceso a /mis-solicitudes y /dashboard', async ({ page }) => {
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    await page.locator('input[type="email"]').fill(LECTOR_EMAIL);
    await page.locator('input[type="password"]').fill(lectorPass);
    await page.click('button:has-text("Ingresar")');

    await page.waitForURL(/.*\/lector$/, { timeout: 15000 });
    await expect(page.getByText('Portal de Documentos SGP')).toBeVisible();
    await expect(page.getByText('ACCESO SOLO DOCUMENTOS · LECTOR')).toBeVisible();
    await expect(page.getByText('Mis Solicitudes')).toHaveCount(0);

    // Intentar acceder manualmente a rutas del panel debe redirigir siempre a /lector
    for (const ruta of ['/mis-solicitudes', '/dashboard', '/orders', '/help']) {
      await page.goto(`${BASE_URL}${ruta}`, { waitUntil: 'domcontentloaded' });
      await page.waitForURL(/.*\/lector$/, { timeout: 10000 });
      await expect(page.getByText('Portal de Documentos SGP')).toBeVisible();
    }

    // Cerrar sesión debe volver a /login
    await page.click('button:has-text("Cerrar Sesión")');
    await page.waitForURL(/.*\/login$/, { timeout: 10000 });
  });

  test('3. Enlace directo de documento (/descargar-adjunto/:id) con redirectTo funciona intacto para LECTOR', async ({ page }) => {
    const viewResponsePromise = page.waitForResponse(
      (resp) => resp.url().includes(`/api/solicitudes/adjuntos/${adjuntoIdPrueba}/view`) && resp.status() === 200,
      { timeout: 20000 }
    );

    // Acceder sin sesión al enlace directo de descarga
    await page.goto(`${BASE_URL}/descargar-adjunto/${adjuntoIdPrueba}`, { waitUntil: 'domcontentloaded' });
    await page.waitForURL(/.*\/login\?redirectTo=.*descargar-adjunto.*/, { timeout: 15000 });

    // Iniciar sesión como LECTOR
    await page.locator('input[type="email"]').fill(LECTOR_EMAIL);
    await page.locator('input[type="password"]').fill(lectorPass);
    await page.click('button:has-text("Ingresar")');

    // Debe redirigir al visualizador y recibir 200 OK del endpoint /view
    const viewResponse = await viewResponsePromise;
    expect(viewResponse.status()).toBe(200);
  });
});
