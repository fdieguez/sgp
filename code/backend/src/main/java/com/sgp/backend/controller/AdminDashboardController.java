package com.sgp.backend.controller;

import com.sgp.backend.entity.SheetsConfig;
import com.sgp.backend.entity.Solicitud;
import com.sgp.backend.entity.SolicitudResolutorAssignment;
import com.sgp.backend.entity.User;
import com.sgp.backend.repository.DocumentoAdjuntoRepository;
import com.sgp.backend.repository.PersonRepository;
import com.sgp.backend.repository.SheetsConfigRepository;
import com.sgp.backend.repository.SolicitudRepository;
import com.sgp.backend.repository.SolicitudResolutorAssignmentRepository;
import com.sgp.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Controlador ligero para el panel de bienvenida del Administrador Supremo.
 * Expone métricas operativas de carga/uso del sistema y estado de integraciones
 * sin la densidad analítica del panel de Auditoría.
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminDashboardController {

    private final SolicitudRepository solicitudRepository;
    private final SolicitudResolutorAssignmentRepository assignmentRepository;
    private final UserRepository userRepository;
    private final PersonRepository personRepository;
    private final DocumentoAdjuntoRepository documentoAdjuntoRepository;
    private final SheetsConfigRepository sheetsConfigRepository;

    /**
     * Devuelve un resumen ejecutivo ligero de uso del sistema, carga por estado/área
     * e integraciones configuradas (Google Calendar y Planillas Externas).
     */
    @GetMapping("/resumen-sistema")
    @PreAuthorize("hasRole('ADMINISTRADOR')")
    public ResponseEntity<Map<String, Object>> getResumenSistema() {
        List<Solicitud> solicitudes = solicitudRepository.findAll();
        List<User> usuarios = userRepository.findAll();
        List<SolicitudResolutorAssignment> asignaciones = assignmentRepository.findAll();
        List<SheetsConfig> configs = sheetsConfigRepository.findAll();

        LocalDate hoy = LocalDate.now();
        LocalDate hace7Dias = hoy.minusDays(7);
        LocalDate hace30Dias = hoy.minusDays(30);

        Map<String, Long> porEstado = new LinkedHashMap<>();
        porEstado.put("pendiente", 0L);
        porEstado.put("en proceso", 0L);
        porEstado.put("en resolucion", 0L);
        porEstado.put("consideracion", 0L);
        porEstado.put("completadas", 0L);
        porEstado.put("rechazada", 0L);

        long ultimos7Dias = 0;
        long ultimos30Dias = 0;

        for (Solicitud s : solicitudes) {
            String st = s.getStatus() != null ? s.getStatus().trim().toLowerCase() : "pendiente";
            porEstado.put(st, porEstado.getOrDefault(st, 0L) + 1L);
            if (s.getEntryDate() != null) {
                if (!s.getEntryDate().isBefore(hace7Dias)) ultimos7Dias++;
                if (!s.getEntryDate().isBefore(hace30Dias)) ultimos30Dias++;
            }
        }

        // Conteo de carga por tipo de resolución (total y pendientes de aprobar/rechazar)
        Map<String, long[]> cargaPorTipoMap = new HashMap<>();
        for (SolicitudResolutorAssignment a : asignaciones) {
            String tipoRaw = a.getTipoResolucion() != null ? a.getTipoResolucion().trim().toUpperCase() : "OTRO";
            if ("SUBSIDIO".equals(tipoRaw)) tipoRaw = "SUBSIDIO EN DINERO";
            else if ("DECLARACIÓN DE INTERÉS".equals(tipoRaw)) tipoRaw = "DECLARACION DE INTERES";
            else if ("OTRA".equals(tipoRaw)) tipoRaw = "OTRO";

            long[] counts = cargaPorTipoMap.computeIfAbsent(tipoRaw, k -> new long[2]);
            counts[0]++;
            if (!Boolean.TRUE.equals(a.getApproved()) && !Boolean.TRUE.equals(a.getRejected())) {
                counts[1]++;
            }
        }

        List<Map<String, Object>> cargaPorArea = new ArrayList<>();
        cargaPorTipoMap.entrySet().stream()
                .sorted(Comparator.<Map.Entry<String, long[]>>comparingLong(e -> e.getValue()[0]).reversed())
                .forEach(entry -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("tipo", entry.getKey());
                    item.put("total", entry.getValue()[0]);
                    item.put("pendientes", entry.getValue()[1]);
                    cargaPorArea.add(item);
                });

        long usuariosActivos = usuarios.stream().filter(User::isActivo).count();

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("totalSolicitudes", solicitudes.size());
        response.put("solicitudesPorEstado", porEstado);
        response.put("abiertasTotal",
                porEstado.getOrDefault("pendiente", 0L)
                        + porEstado.getOrDefault("en proceso", 0L)
                        + porEstado.getOrDefault("en resolucion", 0L)
                        + porEstado.getOrDefault("consideracion", 0L));
        response.put("ultimos7Dias", ultimos7Dias);
        response.put("ultimos30Dias", ultimos30Dias);
        response.put("usuariosActivos", usuariosActivos);
        response.put("usuariosTotales", usuarios.size());
        response.put("beneficiariosTotales", personRepository.count());
        response.put("adjuntosTotales", documentoAdjuntoRepository.count());
        response.put("cargaPorArea", cargaPorArea);
        response.put("configs", configs);

        return ResponseEntity.ok(response);
    }
}
