package com.sgp.backend;

import com.sgp.backend.entity.Person;
import com.sgp.backend.entity.Solicitud;
import com.sgp.backend.entity.SolicitudResolutorAssignment;
import com.sgp.backend.entity.User;
import com.sgp.backend.repository.PersonRepository;
import com.sgp.backend.repository.SolicitudRepository;
import com.sgp.backend.repository.UserRepository;
import com.sgp.backend.security.JwtUtils;
import com.sgp.backend.service.GoogleCalendarService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.util.ArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Pruebas de integración para la creación de eventos en Google Calendar post-aprobación
 * en solicitudes de AGENDA ya aprobadas que no cuentan con evento agendado.
 */
@SpringBootTest
@AutoConfigureMockMvc
public class PostApproveCalendarEventTest {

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

    @MockBean
    private GoogleCalendarService googleCalendarService;

    @Test
    public void permiteCrearEventoPostAprobacionYBloqueaDuplicadosYNoAutorizados() throws Exception {
        User resolutor = userRepository.findByEmail("resolutor@sgp.com").orElseThrow();

        Person p = new Person();
        p.setName("Club Prueba Calendar Post");
        p.setPhone("3425551234");
        p.setType("Institucional");
        p = personRepository.save(p);

        Solicitud sol = new Solicitud();
        sol.setType("AGENDA");
        sol.setStatus("completadas");
        sol.setDescription("Reunión institucional de prueba");
        sol.setEntryDate(LocalDate.now());
        sol.setPerson(p);
        sol.setResolutorAssignments(new ArrayList<>());

        SolicitudResolutorAssignment asgn = SolicitudResolutorAssignment.builder()
                .solicitud(sol)
                .resolutor(resolutor)
                .tipoResolucion("AGENDA")
                .approved(true)
                .observaciones("Aprobada sin agendar")
                .build();
        sol.getResolutorAssignments().add(asgn);
        sol = solicitudRepository.save(sol);

        String payload = """
                {
                  "title": "SGP Agenda #%d - Club Prueba",
                  "date": "2026-12-20",
                  "time": "10:30",
                  "location": "Santa Fe",
                  "description": "Reunión post aprobación",
                  "guestEmails": ["invitado@test.com"]
                }
                """.formatted(sol.getId());

        // 1. LECTOR debe recibir 403 Forbidden
        String lectorToken = "Bearer " + jwtUtils.generateToken("auditor.sheets@gmail.com");
        mockMvc.perform(post("/api/solicitudes/" + sol.getId() + "/calendar-event")
                        .header("Authorization", lectorToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isForbidden());

        // 2. RESOLUTOR de la Agenda aprobada puede crear el evento y persiste googleEventId
        when(googleCalendarService.createEvent(
                anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), eq(sol.getId()), anyList()
        )).thenReturn("evt_post_aprob_123");

        String resolutorToken = "Bearer " + jwtUtils.generateToken("resolutor@sgp.com");
        mockMvc.perform(post("/api/solicitudes/" + sol.getId() + "/calendar-event")
                        .header("Authorization", resolutorToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.googleEventId").value("evt_post_aprob_123"));

        Solicitud actualizada = solicitudRepository.findById(sol.getId()).orElseThrow();
        assertThat(actualizada.getGoogleEventId()).isEqualTo("evt_post_aprob_123");

        // 3. Segundo intento sobre la misma solicitud debe rechazarse con 400 (anti-duplicado)
        mockMvc.perform(post("/api/solicitudes/" + sol.getId() + "/calendar-event")
                        .header("Authorization", resolutorToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Esta solicitud ya tiene un evento creado en Google Calendar."));
    }
}
