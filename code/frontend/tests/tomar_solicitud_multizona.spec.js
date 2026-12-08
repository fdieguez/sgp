import { test, expect } from '@playwright/test';
import { parseZones, userMatchesZone, canUserTakeSolicitud } from '../src/utils/zoneUtils.js';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const API_URL = process.env.API_URL || 'http://localhost:8080';

const CREDENTIALS = {
  ADMIN: { email: 'admin@sgp.com', pass: process.env.SGP_ADMIN_PASS || 'SGP_Admin_#J57f_Prod_Secure_!' },
  // Responsable multi-zona en nómina oficial: "OESTE, DEPORTIVO"
  RESP_MULTIZONA: { email: 'victorhugogonzalez618@gmail.com', pass: process.env.SGP_VICTOR_PASS || 'Victor@HAmW!Rk' },
  // Responsable mono-zona en nómina oficial: "OESTE"
  RESP_OESTE: { email: 'lucianobaez0505@gmail.com', pass: process.env.SGP_SEBA_PASS || 'Seba!ymVm#Bg' },
};

/**
 * Inicia sesión en la interfaz web seleccionando el rol indicado cuando aplica.
 */
async function iniciarSesion(page, email, password, rolASeleccionar = null) {
  await page.goto(`${BASE_URL}/login`);

  const logoutBtn = page.locator('button:has-text("Salir")');
  if (await logoutBtn.count() > 0) {
    await logoutBtn.click();
    await page.waitForURL(/.*login.*/);
  }

  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.click('button:has-text("Ingresar")');
  await page.waitForURL(/.*(dashboard|mis-solicitudes|settings|select-rol|auditor).*/);

  if (page.url().includes('/select-rol')) {
    if (rolASeleccionar) {
      await page.click(`[data-testid="select-role-${rolASeleccionar.toLowerCase()}"]`);
    } else {
      await page.locator('.grid button').first().click();
    }
    await page.waitForURL(/.*(dashboard|mis-solicitudes|settings).*/);
  }
}

/**
 * Busca una solicitud por texto usando la barra unificada de ProjectDetailsPage.
 */
async function buscarEnTabla(page, texto) {
  const inputBusqueda = page.getByTestId('input-busqueda-general');
  await inputBusqueda.fill(texto);
  await page.getByTestId('btn-buscar-general').click();
  await page.waitForTimeout(800);
}

/**
 * Obtiene un token JWT contra la API local.
 */
async function loginApi(request, email, password) {
  const res = await request.post(`${API_URL}/api/auth/login`, {
    data: { email, password },
  });
  expect(res.ok(), `Falló login API para ${email}: ${res.status()}`).toBeTruthy();
  const body = await res.json();
  return body.token;
}

test.describe('Validación unitaria de zoneUtils.js', () => {
  test('parseZones y canUserTakeSolicitud soportan responsables multi-zona y casos borde', () => {
    expect(parseZones('OESTE, DEPORTIVO')).toEqual(['OESTE', 'DEPORTIVO']);
    expect(parseZones('  sur ,  educacion , ')).toEqual(['sur', 'educacion']);
    expect(parseZones('')).toEqual([]);
    expect(parseZones(null)).toEqual([]);

    const respMulti = { id: 10, role: 'RESPONSABLE', zone: 'OESTE, DEPORTIVO' };
    const respMono = { id: 11, role: 'RESPONSABLE', zone: 'SUROESTE' };
    const admin = { id: 1, role: 'ADMINISTRADOR', zone: null };
    const operador = { id: 2, role: 'OPERADOR', zone: null };

    // Coincide con primera y segunda zona (sin distinguir mayúsculas/espacios)
    expect(canUserTakeSolicitud(respMulti, { id: 100, responsable: null, zone: 'OESTE' })).toBe(true);
    expect(canUserTakeSolicitud(respMulti, { id: 101, responsable: null, zone: ' deportivo ' })).toBe(true);

    // Zona distinta debe dar false
    expect(canUserTakeSolicitud(respMulti, { id: 102, responsable: null, zone: 'SUROESTE' })).toBe(false);
    expect(userMatchesZone(respMono, 'OESTE')).toBe(false);

    // Ya asignada en tabla o en modal (responsableId) debe dar false
    expect(canUserTakeSolicitud(respMulti, { id: 103, responsable: { id: 99 }, zone: 'OESTE' })).toBe(false);
    expect(canUserTakeSolicitud(respMulti, { id: 104, responsable: { id: 99 }, responsableId: 99, zone: 'OESTE' })).toBe(false);

    // En modal: si se desasigna responsableId = '' aunque exista campo heredado responsable, debe evaluar responsableId
    expect(canUserTakeSolicitud(respMulti, { id: 105, responsable: { id: 99 }, responsableId: '', zone: 'OESTE' })).toBe(true);

    // Admin puede tomar cualquier zona; Operador no puede tomar
    expect(canUserTakeSolicitud(admin, { id: 106, responsable: null, zone: 'COSTA' })).toBe(true);
    expect(canUserTakeSolicitud(operador, { id: 107, responsable: null, zone: 'OESTE' })).toBe(false);
  });
});

test.describe('E2E — Botón rápido Tomar Solicitud para Responsable Multi-Zona (v1.6.1)', () => {
  test.describe.configure({ mode: 'serial' });

  const sufijo = Date.now();
  const nombreZona1 = `Test MultiZona OESTE ${sufijo}`;
  const nombreZona2 = `Test MultiZona DEPORTIVO ${sufijo}`;
  const createdIds = [];
  let adminToken = null;

  test.beforeAll(async ({ request }) => {
    adminToken = await loginApi(request, CREDENTIALS.ADMIN.email, CREDENTIALS.ADMIN.pass);

    // Crear solicitud en el pool de OESTE (primera zona de Victor Hugo)
    const res1 = await request.post(`${API_URL}/api/solicitudes`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'X-Active-Role': 'ADMINISTRADOR',
      },
      data: {
        type: 'PEDIDO',
        description: `Prueba E2E botón rápido multi-zona OESTE ${sufijo}`,
        status: 'pendiente',
        origin: 'MANUAL',
        zone: 'OESTE',
        person: {
          name: nombreZona1,
          phone: '3424111222',
          type: 'Personal',
        },
      },
    });
    expect(res1.ok(), `Error creando solicitud OESTE: ${res1.status()}`).toBeTruthy();
    const sol1 = await res1.json();
    createdIds.push(sol1.id);

    // Crear solicitud en el pool de DEPORTIVO (segunda zona de Victor Hugo)
    const res2 = await request.post(`${API_URL}/api/solicitudes`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'X-Active-Role': 'ADMINISTRADOR',
      },
      data: {
        type: 'PEDIDO',
        description: `Prueba E2E botón rápido multi-zona DEPORTIVO ${sufijo}`,
        status: 'pendiente',
        origin: 'MANUAL',
        zone: 'DEPORTIVO',
        person: {
          name: nombreZona2,
          phone: '3424333444',
          type: 'Club',
        },
      },
    });
    expect(res2.ok(), `Error creando solicitud DEPORTIVO: ${res2.status()}`).toBeTruthy();
    const sol2 = await res2.json();
    createdIds.push(sol2.id);
  });

  test.afterAll(async ({ request }) => {
    if (!adminToken || createdIds.length === 0) return;
    for (const id of createdIds) {
      await request.delete(`${API_URL}/api/solicitudes/${id}`, {
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'X-Active-Role': 'ADMINISTRADOR',
        },
      });
    }
  });

  test('Responsable multi-zona (OESTE, DEPORTIVO) ve y usa el botón rápido en la tabla para ambas zonas', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await iniciarSesion(page, CREDENTIALS.RESP_MULTIZONA.email, CREDENTIALS.RESP_MULTIZONA.pass, 'RESPONSABLE');
    await page.goto(`${BASE_URL}/mis-solicitudes`);

    // 1. Verificar solicitud en primera zona (OESTE)
    await buscarEnTabla(page, nombreZona1);
    const row1 = page.locator('tbody tr', { hasText: nombreZona1 }).first();
    await expect(row1).toBeVisible();
    await expect(row1).toContainText('Pool: OESTE');

    const btnTomar1 = row1.locator('button[title="Tomar Solicitud (Asignármela)"]');
    await expect(btnTomar1).toBeVisible();

    // Verificar también consistencia dentro del modal antes de tomar desde la tabla
    await row1.locator('button[title="Ver / Editar Detalles"]').click();
    await expect(page.locator('button:has-text("Tomar Solicitud")')).toBeVisible();
    await page.keyboard.press('Escape');
    const btnCerrarModal = page.locator('button:has-text("Cancelar")');
    if (await btnCerrarModal.isVisible()) {
      await btnCerrarModal.click();
    }

    // Tomar desde el botón rápido de la fila
    page.once('dialog', (dialog) => dialog.accept());
    await btnTomar1.click();
    await expect(row1).not.toContainText('Pool: OESTE', { timeout: 10000 });
    await expect(row1).toContainText(/Victor Hugo/i);
    await expect(row1.locator('button[title="Tomar Solicitud (Asignármela)"]')).toHaveCount(0);

    // 2. Verificar solicitud en segunda zona (DEPORTIVO)
    await buscarEnTabla(page, nombreZona2);
    const row2 = page.locator('tbody tr', { hasText: nombreZona2 }).first();
    await expect(row2).toBeVisible();
    await expect(row2).toContainText('Pool: DEPORTIVO');

    const btnTomar2 = row2.locator('button[title="Tomar Solicitud (Asignármela)"]');
    await expect(btnTomar2).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await btnTomar2.click();
    await expect(row2).not.toContainText('Pool: DEPORTIVO', { timeout: 10000 });
    await expect(row2).toContainText(/Victor Hugo/i);
    await expect(row2.locator('button[title="Tomar Solicitud (Asignármela)"]')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('Otro responsable de OESTE ya no ve la solicitud tomada por Victor Hugo', async ({ page }) => {
    await iniciarSesion(page, CREDENTIALS.RESP_OESTE.email, CREDENTIALS.RESP_OESTE.pass, 'RESPONSABLE');
    await page.goto(`${BASE_URL}/mis-solicitudes`);

    await buscarEnTabla(page, nombreZona1);
    const row1 = page.locator('tbody tr', { hasText: nombreZona1 });
    await expect(row1).toHaveCount(0);
  });
});
