package com.sgp.backend.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sgp.backend.entity.*;
import com.sgp.backend.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Pruebas unitarias para la exportación a Google Sheets (SyncService):
 * valida normalización de columna ID al inicio, ausencia de cruces entre columnas,
 * montos numéricos con fallback, preservación de columnas desconocidas y re-exportación idempotente.
 */
class SyncServiceExportTest {

    private GoogleSheetsService googleSheetsService;
    private SolicitudRepository solicitudRepository;
    private SyncService syncService;

    @BeforeEach
    void setUp() {
        googleSheetsService = Mockito.mock(GoogleSheetsService.class);
        solicitudRepository = Mockito.mock(SolicitudRepository.class);
        syncService = new SyncService(
                googleSheetsService,
                Mockito.mock(SheetsConfigRepository.class),
                Mockito.mock(ProjectRepository.class),
                new ObjectMapper(),
                solicitudRepository,
                Mockito.mock(UserRepository.class),
                Mockito.mock(PersonRepository.class),
                Mockito.mock(LocationRepository.class),
                Mockito.mock(AsignacionHistorialRepository.class),
                Mockito.mock(TipoResolucionRepository.class),
                Mockito.mock(jakarta.persistence.EntityManager.class),
                Mockito.mock(EmailService.class)
        );
    }

    @Test
    void mapeoYConstruccionDeFilaRespetaEncabezadosSinCrucesNiPerdidas() {
        // Cabeceras con ID primero + estructura real de DESA + columna desconocida "Color de pelo"
        List<Object> h1 = List.of(
                "ID", "Responsable", "Localidad", "Barrio", "ZONA", "Como llega", "Solicitante",
                "TIPO DE PEDIDO", "Descripción", "Monto en dinero", "Color de pelo",
                "APELLIDO Y NOMBRE", "", "", "", "OBSERVACIONES",
                "INSTITUCION", "", "", "", "", "", "", "", "", ""
        );
        List<Object> h2 = List.of(
                "", "", "", "", "", "", "",
                "", "", "", "",
                "APELLIDO Y NOMBRE", "DNI", "Telefono", "Empresa", "OBSERVACIONES",
                "NOMBRE DE LA INSTITUCION", "DIRECCION DE LA INSTITUCION", "LOCALIDAD DE LA INSTITUCION",
                "NOMBRE RESPONSABLE", "DNI RESPONSABLE 1", "CARGO RESPONSABLE 1",
                "NOMBRE RESPONSABLE 2", "DNI RESPONSABLE 2", "CARGO RESPONSABLE 2", "NOTA DE PEDIDO"
        );

        Map<String, Integer> map = syncService.getColumnMapping(h1, h2);

        assertEquals(0, map.get("id"));
        assertEquals(1, map.get("responsable"), "Responsable territorial debe quedar en columna B y no ser pisado por Responsable 1/2");
        assertEquals(4, map.get("zona"));
        assertEquals(9, map.get("monto_solicitado"));
        assertNull(map.get("por_donde"), "No debe forzar por_donde sobre APELLIDO Y NOMBRE cuando la columna no existe");
        assertEquals(11, map.get("pers_nombre"));
        assertEquals(12, map.get("pers_dni"));
        assertEquals(13, map.get("pers_telefono"));
        assertEquals(14, map.get("pers_compania"));
        assertEquals(15, map.get("observaciones"));
        assertEquals(16, map.get("inst_nombre"));
        assertEquals(17, map.get("inst_direccion"));
        assertEquals(18, map.get("inst_localidad"));
        assertEquals(19, map.get("inst_resp1_nombre"));
        assertEquals(20, map.get("inst_resp1_dni"));
        assertEquals(21, map.get("inst_resp1_cargo"));
        assertEquals(22, map.get("inst_resp2_nombre"));
        assertEquals(23, map.get("inst_resp2_dni"));
        assertEquals(24, map.get("inst_resp2_cargo"));
        assertEquals(25, map.get("inst_nota_pedido"));

        // Construir solicitud institucional con monto solo en el detalle de resolución (s.amount = null)
        User resp = new User();
        resp.setFirstName("Carina");
        resp.setLastName("Devard");
        resp.setZone("MONTE VERA");

        Location ciudad = new Location();
        ciudad.setName("Monte Vera");
        ciudad.setType("CITY");

        Person person = new Person();
        person.setName("Club Atlético Prueba");
        person.setPhone("3425111222");
        person.setType("Institucional");

        Solicitud s = new Solicitud();
        s.setId(250L);
        s.setEntryDate(LocalDate.of(2026, 11, 20));
        s.setOrigin("Territorio");
        s.setResponsable(resp);
        s.setZone("MONTE VERA");
        s.setLocation(ciudad);
        s.setPerson(person);
        s.setDescription("Ayuda para refacción de techo");
        s.setObservation("Prioridad alta");
        s.setAmount(null); // Debe tomar 500000 desde el detalle JSON

        SolicitudResolutorAssignment asgn = new SolicitudResolutorAssignment();
        asgn.setTipoResolucion("SUBSIDIO EN DINERO");
        asgn.setDetalle("{\"Tipo de pedido\":\"Institucional en dinero\",\"Monto\":\"500000\","
                + "\"Nombre de institución\":\"Club Atlético Prueba\",\"Dirección de institución\":\"Ruta 2 Km 19\","
                + "\"Localidad\":\"Monte Vera\",\"Responsable 1: Nombre\":\"Juan Pérez\",\"Responsable 1: DNI\":\"20111222\","
                + "\"Responsable 1: Cargo\":\"Presidente\",\"Responsable 2: Nombre\":\"Ana Gómez\","
                + "\"Responsable 2: DNI\":\"25333444\",\"Responsable 2: Cargo\":\"Tesorera\"}");
        s.setResolutorAssignments(List.of(asgn));

        // 1. Fila nueva: columna desconocida "Color de pelo" (idx 10) debe quedar en blanco
        List<Object> nuevaFila = syncService.buildExportRow(s, map, h2.size(), null);
        assertEquals(250L, nuevaFila.get(0));
        assertEquals("Carina Devard", nuevaFila.get(1));
        assertEquals("MONTE VERA", nuevaFila.get(4));
        assertInstanceOf(BigDecimal.class, nuevaFila.get(9), "El monto debe exportarse como valor numérico BigDecimal");
        assertEquals(0, new BigDecimal("500000").compareTo((BigDecimal) nuevaFila.get(9)));
        assertEquals("", nuevaFila.get(10), "Columna desconocida debe quedar en blanco en fila nueva");
        assertEquals("3425111222", nuevaFila.get(13));
        assertEquals("Prioridad alta", nuevaFila.get(15));
        assertEquals("Club Atlético Prueba", nuevaFila.get(16));
        assertEquals("Ruta 2 Km 19", nuevaFila.get(17));
        assertEquals("Monte Vera", nuevaFila.get(18));
        assertEquals("Juan Pérez", nuevaFila.get(19));
        assertEquals("20111222", nuevaFila.get(20));
        assertEquals("Presidente", nuevaFila.get(21));
        assertEquals("Ana Gómez", nuevaFila.get(22));
        assertEquals("25333444", nuevaFila.get(23));
        assertEquals("Tesorera", nuevaFila.get(24));

        // 2. Re-exportación sobre fila existente: preserva valor manual de columna desconocida "Color de pelo"
        List<Object> filaPrevia = new ArrayList<>(Collections.nCopies(h2.size(), ""));
        filaPrevia.set(0, "250");
        filaPrevia.set(10, "Castaño");
        List<Object> filaActualizada = syncService.buildExportRow(s, map, h2.size(), filaPrevia);
        assertEquals("Castaño", filaActualizada.get(10), "Debe preservar columnas desconocidas en filas existentes");
        assertEquals("Carina Devard", filaActualizada.get(1));
    }

    @Test
    void validarCabecerasRechazaColumnasDesordenadasSinModificarLaPlanilla() throws Exception {
        // Caso real de DESA desordenada: Responsable en A, id en J (índice 9)
        List<Object> h1Desordenada = List.of(
                "Responsable", "Localidad", "Barrio", "ZONA", "Como llega", "Solicitante",
                "TIPO DE PEDIDO", "Descripción", "Monto en dinero", "id"
        );
        List<Object> h2Vacia = List.of("", "", "", "", "", "", "", "", "", "");

        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class,
                () -> syncService.validarCabecerasPlanilla(h1Desordenada, h2Vacia)
        );

        assertTrue(ex.getMessage().contains("Formato de planilla incorrecto"));
        assertTrue(ex.getMessage().contains("columna A"));
        assertTrue(ex.getMessage().contains("A: IDENTIFICADOR | B: RESPONSABLE"));
        // Garantizar que NUNCA se manipulan columnas en Google Sheets
        verify(googleSheetsService, never()).insertColumnAtStart(anyString(), anyString());
        verify(googleSheetsService, never()).deleteColumnAt(anyString(), anyString(), anyInt());
    }

    @Test
    void mapeoInteligenteReconoceLas29ColumnasExactasDeCopiaDeSubsOds() {
        List<Object> h1 = List.of(
                "", "", "", "", "", "", "", "", "", "", "",
                "PERSONAL", "", "INSTITUCION", "", "", "", "", "",
                "", "", "", "", "", "", "", "", "", ""
        );
        List<Object> h2 = List.of(
                "IDENTIFICADOR", "RESPONSABLE", "LOCALIDAD", "BARRIO", "ZONA", "COMO LLEGA", "SOLICITANTE",
                "TIPO DE PEDIDO", "DESCRIPCIÓN DEL PEDIDO", "MONTO EN\nDINERO", "POR DONDE?",
                "APELLIDO Y NOMBRE", "DNI", "TELEFONO", "COMPAÑIA", "DIRECCION DEL DNI",
                "CONSTANCIA DE CBU", "FOTO DNI FRENTE", "FOTO DNI ATRAS",
                "NOMBRE DE LA INSTITUCION", "DIRECCION DE LA INSTITUCION", "LOCALIDAD DE LA INSTITUCION",
                "NOMBRE RESPONSABLE", "DNI RESPONSABLE 1", "CARGO RESPONSABLE 1",
                "NOMBRE RESPONSABLE 2", "DNI RESPONSABLE 2", "CARGO RESPONSABLE 2", "NOTA DE PEDIDO"
        );

        assertDoesNotThrow(() -> syncService.validarCabecerasPlanilla(h1, h2));
        Map<String, Integer> map = syncService.getColumnMapping(h1, h2);

        assertEquals(0, map.get("id"));
        assertEquals(1, map.get("responsable"));
        assertEquals(2, map.get("localidad"));
        assertEquals(3, map.get("barrio"));
        assertEquals(4, map.get("zona"));
        assertEquals(5, map.get("origen"));
        assertEquals(6, map.get("solicitante_nombre"));
        assertEquals(7, map.get("tipo_pedido"));
        assertEquals(8, map.get("descripcion"));
        assertEquals(9, map.get("monto_solicitado"));
        assertEquals(10, map.get("por_donde"));
        assertEquals(11, map.get("pers_nombre"));
        assertEquals(12, map.get("pers_dni"));
        assertEquals(13, map.get("pers_telefono"));
        assertEquals(14, map.get("pers_compania"));
        assertEquals(15, map.get("pers_direccion"));
        assertEquals(16, map.get("pers_cbu"));
        assertEquals(17, map.get("pers_dni_frente"));
        assertEquals(18, map.get("pers_dni_dorso"));
        assertEquals(19, map.get("inst_nombre"));
        assertEquals(20, map.get("inst_direccion"));
        assertEquals(21, map.get("inst_localidad"));
        assertEquals(22, map.get("inst_resp1_nombre"));
        assertEquals(23, map.get("inst_resp1_dni"));
        assertEquals(24, map.get("inst_resp1_cargo"));
        assertEquals(25, map.get("inst_resp2_nombre"));
        assertEquals(26, map.get("inst_resp2_dni"));
        assertEquals(27, map.get("inst_resp2_cargo"));
        assertEquals(28, map.get("inst_nota_pedido"));
    }

    @Test
    void exportar200SolicitudesUsaUnaSolaLlamadaBatchUpdateParaEvitarRateLimit429() throws Exception {
        List<Solicitud> lote200 = new ArrayList<>();
        for (long i = 1; i <= 200; i++) {
            Solicitud s = new Solicitud();
            s.setId(i);
            s.setStatus("consideracion");
            s.setDescription("Solicitud " + i);
            s.setAmount(new BigDecimal("10000"));
            lote200.add(s);
        }
        when(solicitudRepository.findAll()).thenReturn(lote200);
        when(googleSheetsService.getSheetTitles("sheet-prod-real")).thenReturn(List.of("DESA"));

        List<Object> h1 = List.of("", "", "", "", "", "", "", "", "", "");
        List<Object> h2 = List.of(
                "IDENTIFICADOR", "RESPONSABLE", "LOCALIDAD", "BARRIO", "ZONA",
                "COMO LLEGA", "SOLICITANTE", "TIPO DE PEDIDO", "DESCRIPCIÓN DEL PEDIDO", "MONTO EN DINERO"
        );
        when(googleSheetsService.readSheet("sheet-prod-real", "'DESA'!A1:AZ2")).thenReturn(List.of(h1, h2));
        when(googleSheetsService.readSheet("sheet-prod-real", "'DESA'!A1:J")).thenReturn(List.of(h1, h2));

        int count = syncService.exportarPlanillaSalida("sheet-prod-real", null);

        assertEquals(200, count);
        // Debe hacer 1 sola llamada batchWriteSheet con las 200 filas y 0 llamadas writeSheet individuales
        verify(googleSheetsService, times(1)).batchWriteSheet(eq("sheet-prod-real"), argThat(list -> list.size() == 200));
        verify(googleSheetsService, never()).writeSheet(anyString(), anyString(), anyList());
    }

    @Test
    void normalizeArgentinaPhoneQuitaMas54GuionesCeroYQuince() {
        assertEquals("3425415619", syncService.normalizeArgentinaPhone("+54 9 342 541-5619"));
        assertEquals("3425415619", syncService.normalizeArgentinaPhone("+54 342 541-5619"));
        assertEquals("3425415619", syncService.normalizeArgentinaPhone("0342 15 541-5619"));
        assertEquals("3425415619", syncService.normalizeArgentinaPhone("3425 41-5619"));
        assertEquals("1155551234", syncService.normalizeArgentinaPhone("+54 9 11 5555-1234"));
        assertEquals("3404412345", syncService.normalizeArgentinaPhone("03404 15 41-2345"));
    }

    @Test
    void validarCabecerasAceptaOrdenOficialConColumnasDesconocidasAlFinal() {
        List<Object> h1Correcta = List.of(
                "ID", "Responsable", "Localidad", "Barrio", "ZONA", "Como llega",
                "Solicitante", "TIPO DE PEDIDO", "Descripción", "Monto en dinero", "Color de pelo"
        );
        List<Object> h2Vacia = List.of("", "", "", "", "", "", "", "", "", "", "");

        assertDoesNotThrow(() -> syncService.validarCabecerasPlanilla(h1Correcta, h2Vacia));
    }
}
