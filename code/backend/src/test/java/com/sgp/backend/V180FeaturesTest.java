package com.sgp.backend;

import com.sgp.backend.entity.Person;
import com.sgp.backend.entity.Solicitud;
import com.sgp.backend.entity.SolicitudResolutorAssignment;
import com.sgp.backend.entity.TipoResolucion;
import com.sgp.backend.entity.User;
import com.sgp.backend.repository.PersonRepository;
import com.sgp.backend.repository.SolicitudRepository;
import com.sgp.backend.repository.TipoResolucionRepository;
import com.sgp.backend.repository.UserRepository;
import com.sgp.backend.security.JwtUtils;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Pruebas de integración para las funcionalidades de la versión v1.8.0:
 * 1) Rol VEEDOR de solo lectura por tipo de resolución.
 * 2) Resumen ligero del Dashboard de Administrador Supremo.
 * 3) Corrección de estado multi-asignación cuando se agrega Subsidio tras aprobar Agenda/Declaración.
 * 4) Edición post-aprobación de Fecha de pago y Número de factura en Subsidio en Especie.
 * 5) Filtro avanzado por tipoResolucion.
 */
@SpringBootTest
@AutoConfigureMockMvc
public class V180FeaturesTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtils jwtUtils;

    @Autowired
    private SolicitudRepository solicitudRepository;

    @Autowired
    private PersonRepository personRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private TipoResolucionRepository tipoResolucionRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    public void rolVeedorSoloLecturaVeTodasLasDeSuAreaYBloqueaMutaciones() throws Exception {
        TipoResolucion tipoAgenda = tipoResolucionRepository.findByTipoIgnoreCase("AGENDA").orElseThrow();
        User resolutorAgenda = userRepository.findByEmail("mveronicagonzalez79@gmail.com")
                .orElseGet(() -> userRepository.findByEmail("resolutor@sgp.com").orElseThrow());

        // Crear usuario Veedor temporal de AGENDA
        String veedorEmail = "veedor.agenda.test@sgp.com";
        userRepository.findByEmail(veedorEmail).ifPresent(userRepository::delete);

        User veedor = new User();
        veedor.setEmail(veedorEmail);
        veedor.setPassword(passwordEncoder.encode("Test1234!"));
        veedor.setRole("VEEDOR");
        veedor.setFirstName("Veedor");
        veedor.setLastName("Agenda");
        veedor.setPhone("3425000001");
        veedor.setActivo(true);
        veedor.setTiposResolucion(Set.of(tipoAgenda));
        veedor = userRepository.save(veedor);

        Person p = new Person();
        p.setName("Club Veedor Test");
        p.setPhone("3425111111");
        p.setType("Institucional");
        p = personRepository.save(p);

        // Solicitud de AGENDA tomada por otro resolutor (ej. Verónica)
        Solicitud solAgenda = new Solicitud();
        solAgenda.setType("AGENDA");
        solAgenda.setStatus("en resolucion");
        solAgenda.setDescription("Agenda tomada por Veronica para test veedor");
        solAgenda.setEntryDate(LocalDate.now());
        solAgenda.setPerson(p);
        solAgenda.setResolutorAssignments(new ArrayList<>());
        solAgenda.getResolutorAssignments().add(SolicitudResolutorAssignment.builder()
                .solicitud(solAgenda)
                .resolutor(resolutorAgenda)
                .tipoResolucion("AGENDA")
                .approved(false)
                .rejected(false)
                .build());
        solAgenda = solicitudRepository.save(solAgenda);

        // Solicitud exclusivamente de SUBSIDIO EN DINERO (no debe ser visible para Veedor de AGENDA)
        Solicitud solSubsidio = new Solicitud();
        solSubsidio.setType("SUBSIDIO");
        solSubsidio.setStatus("en resolucion");
        solSubsidio.setDescription("Subsidio puro no visible para veedor agenda");
        solSubsidio.setEntryDate(LocalDate.now());
        solSubsidio.setPerson(p);
        solSubsidio.setResolutorAssignments(new ArrayList<>());
        solSubsidio.getResolutorAssignments().add(SolicitudResolutorAssignment.builder()
                .solicitud(solSubsidio)
                .resolutor(null)
                .tipoResolucion("SUBSIDIO EN DINERO")
                .approved(false)
                .rejected(false)
                .build());
        solSubsidio = solicitudRepository.save(solSubsidio);

        try {
            String tokenVeedor = jwtUtils.generateToken(veedor.getEmail());

            // 1. Puede ver la solicitud de AGENDA tomada por Verónica
            mockMvc.perform(get("/api/solicitudes")
                            .param("orderIds", String.valueOf(solAgenda.getId()))
                            .header("Authorization", "Bearer " + tokenVeedor)
                            .header("X-Active-Role", "VEEDOR"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalElements").value(1))
                    .andExpect(jsonPath("$.content[0].id").value(solAgenda.getId()));

            // 2. NO ve la solicitud de SUBSIDIO EN DINERO ni puede acceder a su detalle
            mockMvc.perform(get("/api/solicitudes")
                            .param("orderIds", String.valueOf(solSubsidio.getId()))
                            .header("Authorization", "Bearer " + tokenVeedor)
                            .header("X-Active-Role", "VEEDOR"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalElements").value(0));

            mockMvc.perform(get("/api/solicitudes/" + solSubsidio.getId())
                            .header("Authorization", "Bearer " + tokenVeedor)
                            .header("X-Active-Role", "VEEDOR"))
                    .andExpect(status().isForbidden());

            // 3. Cualquier mutación (PUT/POST) es rechazada con 403 Forbidden
            mockMvc.perform(put("/api/solicitudes/" + solAgenda.getId())
                            .header("Authorization", "Bearer " + tokenVeedor)
                            .header("X-Active-Role", "VEEDOR")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"description\":\"Intento edición\"}"))
                    .andExpect(status().isForbidden());

            mockMvc.perform(post("/api/solicitudes/" + solAgenda.getId() + "/aprobar")
                            .header("Authorization", "Bearer " + tokenVeedor)
                            .header("X-Active-Role", "VEEDOR")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"observaciones\":\"Intento aprobar\"}"))
                    .andExpect(status().isForbidden());
        } finally {
            solicitudRepository.deleteById(solAgenda.getId());
            solicitudRepository.deleteById(solSubsidio.getId());
            personRepository.deleteById(p.getId());
            userRepository.deleteById(veedor.getId());
        }
    }

    @Test
    public void agregarSubsidioTrasAgendaAprobadaSoloResponsableOAdminYVuelveAEnResolucionYFiltroTipoResolucionFunciona() throws Exception {
        User admin = userRepository.findByEmail("admin@sgp.com").orElseThrow();
        User operador = userRepository.findAll().stream()
                .filter(u -> u.getRole() != null && u.getRole().equalsIgnoreCase("OPERADOR"))
                .findFirst().orElseThrow();
        User responsableTitular = userRepository.findAll().stream()
                .filter(u -> u.getRole() != null && u.getRole().toUpperCase().contains("RESPONSABLE")
                        && !u.getEmail().equalsIgnoreCase(admin.getEmail()))
                .findFirst().orElseThrow();

        String tokenAdmin = jwtUtils.generateToken(admin.getEmail());
        String tokenOperador = jwtUtils.generateToken(operador.getEmail());
        String tokenResponsable = jwtUtils.generateToken(responsableTitular.getEmail());

        Person p = new Person();
        p.setName("Entidad Multi Asignacion Test");
        p.setPhone("3425222222");
        p.setType("Institucional");
        p = personRepository.save(p);

        // Escenario caso #67: Solicitud asignada a un Responsable titular que quedó en 'completadas' tras aprobar AGENDA
        Solicitud sol = new Solicitud();
        sol.setType("AGENDA");
        sol.setStatus("completadas");
        sol.setDescription("Solicitud con Agenda aprobada a la que luego se suma Subsidio en Dinero");
        sol.setEntryDate(LocalDate.now());
        sol.setPerson(p);
        sol.setResponsable(responsableTitular);
        sol.setResolutorAssignments(new ArrayList<>());
        SolicitudResolutorAssignment agendaAsgn = SolicitudResolutorAssignment.builder()
                .solicitud(sol)
                .resolutor(admin)
                .tipoResolucion("AGENDA")
                .approved(true)
                .rejected(false)
                .build();
        sol.getResolutorAssignments().add(agendaAsgn);
        sol = solicitudRepository.save(sol);
        Long agendaId = sol.getResolutorAssignments().get(0).getId();

        try {
            String addSubsidioPayload = """
                    {
                      "type": "AGENDA",
                      "description": "Solicitud con Agenda aprobada a la que luego se suma Subsidio en Dinero",
                      "status": "completadas",
                      "responsableId": %d,
                      "assignments": [
                        { "id": %d, "tipoResolucion": "AGENDA", "resolutorEmail": "%s", "detalle": "{}" },
                        { "tipoResolucion": "SUBSIDIO EN DINERO", "resolutorEmail": "", "detalle": "{\\"Tipo de pedido\\":\\"Institucional en dinero\\",\\"Monto\\":\\"150000\\"}" }
                      ]
                    }
                    """.formatted(responsableTitular.getId(), agendaId, admin.getEmail());

            // 1. Un OPERADOR (no responsable ni admin) NO puede agregar un nuevo resolutor sobre una solicitud ya Resuelta (403)
            mockMvc.perform(put("/api/solicitudes/" + sol.getId())
                            .header("Authorization", "Bearer " + tokenOperador)
                            .header("X-Active-Role", "OPERADOR")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(addSubsidioPayload))
                    .andExpect(status().isForbidden());

            // 2. El RESPONSABLE titular SÍ puede agregar SUBSIDIO EN DINERO y la solicitud vuelve automáticamente a 'en resolucion'
            mockMvc.perform(put("/api/solicitudes/" + sol.getId())
                            .header("Authorization", "Bearer " + tokenResponsable)
                            .header("X-Active-Role", "RESPONSABLE")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(addSubsidioPayload))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("en resolucion"));

            // 3. Filtro avanzado por tipoResolucion=SUBSIDIO EN DINERO encuentra esta solicitud
            mockMvc.perform(get("/api/solicitudes")
                            .param("orderIds", String.valueOf(sol.getId()))
                            .param("tipoResolucion", "SUBSIDIO EN DINERO")
                            .header("Authorization", "Bearer " + tokenAdmin)
                            .header("X-Active-Role", "ADMINISTRADOR"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalElements").value(1));

            // 4. Filtro avanzado por tipoResolucion=SUBSIDIO EN ESPECIE NO incluye esta solicitud
            mockMvc.perform(get("/api/solicitudes")
                            .param("orderIds", String.valueOf(sol.getId()))
                            .param("tipoResolucion", "SUBSIDIO EN ESPECIE")
                            .header("Authorization", "Bearer " + tokenAdmin)
                            .header("X-Active-Role", "ADMINISTRADOR"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalElements").value(0));
        } finally {
            solicitudRepository.deleteById(sol.getId());
            personRepository.deleteById(p.getId());
        }
    }

    @Test
    public void subsidioEnEspeciePostAprobacionGuardaFechaPagoYNroFacturaYPreservaCompletadas() throws Exception {
        User admin = userRepository.findByEmail("admin@sgp.com").orElseThrow();
        String tokenAdmin = jwtUtils.generateToken(admin.getEmail());

        Person p = new Person();
        p.setName("Club Especie Post Test");
        p.setPhone("3425333333");
        p.setType("Institucional");
        p = personRepository.save(p);

        Solicitud sol = new Solicitud();
        sol.setType("SUBSIDIO");
        sol.setStatus("completadas");
        sol.setDescription("Subsidio en especie aprobado para carga de pago y factura");
        sol.setEntryDate(LocalDate.now());
        sol.setPerson(p);
        sol.setResolutorAssignments(new ArrayList<>());
        sol.getResolutorAssignments().add(SolicitudResolutorAssignment.builder()
                .solicitud(sol)
                .resolutor(admin)
                .tipoResolucion("SUBSIDIO EN ESPECIE")
                .approved(true)
                .rejected(false)
                .detalle("{\"Tipo de pedido\":\"Institucional en especie\",\"Monto solicitado\":\"250000\",\"Monto real\":\"245000\"}")
                .build());
        sol = solicitudRepository.save(sol);
        Long asgnId = sol.getResolutorAssignments().get(0).getId();

        try {
            String updatePayload = """
                    {
                      "type": "SUBSIDIO",
                      "description": "Subsidio en especie aprobado para carga de pago y factura",
                      "status": "completadas",
                      "assignments": [
                        {
                          "id": %d,
                          "tipoResolucion": "SUBSIDIO EN ESPECIE",
                          "resolutorEmail": "%s",
                          "detalle": "{\\"Tipo de pedido\\":\\"Institucional en especie\\",\\"Monto solicitado\\":\\"250000\\",\\"Monto real\\":\\"245000\\",\\"Fecha de pago\\":\\"2026-12-22\\",\\"Número de factura\\":\\"00003-00099999\\"}"
                        }
                      ]
                    }
                    """.formatted(asgnId, admin.getEmail());

            mockMvc.perform(put("/api/solicitudes/" + sol.getId())
                            .header("Authorization", "Bearer " + tokenAdmin)
                            .header("X-Active-Role", "ADMINISTRADOR")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(updatePayload))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("completadas"))
                    .andExpect(jsonPath("$.resolutorAssignments[0].detalle").value(org.hamcrest.Matchers.containsString("2026-12-22")))
                    .andExpect(jsonPath("$.resolutorAssignments[0].detalle").value(org.hamcrest.Matchers.containsString("00003-00099999")));

            Solicitud reloaded = solicitudRepository.findById(sol.getId()).orElseThrow();
            assertThat(reloaded.getStatus()).isEqualTo("completadas");

            // Resumen ligero del Dashboard de Administrador
            mockMvc.perform(get("/api/admin/resumen-sistema")
                            .header("Authorization", "Bearer " + tokenAdmin)
                            .header("X-Active-Role", "ADMINISTRADOR"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalSolicitudes").isNumber())
                    .andExpect(jsonPath("$.usuariosActivos").isNumber())
                    .andExpect(jsonPath("$.cargaPorArea").isArray());
        } finally {
            solicitudRepository.deleteById(sol.getId());
            personRepository.deleteById(p.getId());
        }
    }
}
