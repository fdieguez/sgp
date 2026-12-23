package com.sgp.backend.controller;

import com.sgp.backend.entity.Solicitud;
import com.sgp.backend.service.SolicitudService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import com.sgp.backend.dto.SolicitudUpdateDTO;
import org.springframework.format.annotation.DateTimeFormat;

import java.util.List;

@RestController
@RequestMapping("/api/solicitudes")
@RequiredArgsConstructor
public class SolicitudController {

    private final SolicitudService solicitudService;
    private final com.sgp.backend.repository.AsignacionHistorialRepository asignacionHistorialRepository;
    private final com.sgp.backend.service.SyncService syncService;
    private final com.sgp.backend.repository.SheetsConfigRepository sheetsConfigRepository;

    @GetMapping
    public ResponseEntity<org.springframework.data.domain.Page<Solicitud>> getAllSolicitudes(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String orderIds,
            @RequestParam(required = false) String responsableId,
            @RequestParam(required = false) String locationId,
            @RequestParam(required = false) String origin,
            @RequestParam(required = false) String tipoPedido,
            @RequestParam(required = false) String tipoResolucion,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate dateTo,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "id,desc") String sort) {
        
        String[] sortParams = sort.split(",");
        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(page, size, org.springframework.data.domain.Sort.by(
                sortParams.length > 1 && sortParams[1].equalsIgnoreCase("asc") ? org.springframework.data.domain.Sort.Direction.ASC : org.springframework.data.domain.Sort.Direction.DESC,
                sortParams[0]
        ));
        
        return ResponseEntity.ok(solicitudService.getAllSolicitudes(status, search, orderIds, responsableId, locationId, origin, dateFrom, dateTo, tipoPedido, tipoResolucion, pageable));
    }

    @GetMapping("/config/{configId}")
    public ResponseEntity<org.springframework.data.domain.Page<Solicitud>> getSolicitudesByConfig(
            @PathVariable Long configId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String orderIds,
            @RequestParam(required = false) String responsableId,
            @RequestParam(required = false) String locationId,
            @RequestParam(required = false) String origin,
            @RequestParam(required = false) String tipoPedido,
            @RequestParam(required = false) String tipoResolucion,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate dateTo,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "id,desc") String sort) {
        
        String[] sortParams = sort.split(",");
        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(page, size, org.springframework.data.domain.Sort.by(
                sortParams.length > 1 && sortParams[1].equalsIgnoreCase("asc") ? org.springframework.data.domain.Sort.Direction.ASC : org.springframework.data.domain.Sort.Direction.DESC,
                sortParams[0]
        ));
        
        return ResponseEntity.ok(solicitudService.getSolicitudesByConfig(configId, status, search, orderIds, responsableId, locationId, origin, dateFrom, dateTo, tipoPedido, tipoResolucion, pageable));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Solicitud> getSolicitudById(@PathVariable Long id) {
        return ResponseEntity.ok(solicitudService.getSolicitudById(id));
    }

    @PostMapping("/bulk-assign")
    public ResponseEntity<Void> bulkAssign(@RequestBody java.util.Map<String, Object> payload) {
        List<Number> idsParam = (List<Number>) payload.get("ids");
        List<Long> ids = idsParam.stream().map(Number::longValue).collect(java.util.stream.Collectors.toList());
        Long responsableId = ((Number) payload.get("responsableId")).longValue();
        solicitudService.bulkAssign(ids, responsableId);
        return ResponseEntity.ok().build();
    }

    @PostMapping("/bulk-delete")
    @PreAuthorize("hasRole('ADMINISTRADOR')")
    public ResponseEntity<Void> bulkDelete(@RequestBody java.util.Map<String, Object> payload) {
        List<Number> idsParam = (List<Number>) payload.get("ids");
        List<Long> ids = idsParam.stream().map(Number::longValue).collect(java.util.stream.Collectors.toList());
        solicitudService.bulkDelete(ids);
        return ResponseEntity.ok().build();
    }

    @PostMapping
    public ResponseEntity<Solicitud> createSolicitud(@RequestBody Solicitud solicitud) {
        return ResponseEntity.ok(solicitudService.createSolicitud(solicitud));
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<Solicitud> updateStatus(@PathVariable Long id, @RequestBody String status) {
        return ResponseEntity.ok(solicitudService.updateStatus(id, status));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Solicitud> updateSolicitud(@PathVariable Long id, @RequestBody SolicitudUpdateDTO solicitudDTO) {
        return ResponseEntity.ok(solicitudService.updateSolicitud(id, solicitudDTO));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMINISTRADOR')")
    public ResponseEntity<Void> deleteSolicitud(@PathVariable Long id) {
        solicitudService.deleteSolicitud(id);
        return ResponseEntity.ok().build();
    }

    @GetMapping("/{id}/historial")
    public ResponseEntity<List<com.sgp.backend.entity.AsignacionHistorial>> getHistorial(@PathVariable Long id) {
        return ResponseEntity.ok(asignacionHistorialRepository.findBySolicitudIdOrderByActionDateDesc(id));
    }

    @PostMapping("/{id}/aprobar")
    public ResponseEntity<Void> aprobarSolicitud(@PathVariable Long id, @RequestBody java.util.Map<String, Object> body) {
        String observaciones = body.get("observaciones") != null ? body.get("observaciones").toString() : "";
        String asistencia = body.get("asistencia") != null ? body.get("asistencia").toString() : null;
        org.springframework.security.core.Authentication auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        solicitudService.aprobarAsignacion(id, auth.getName(), observaciones, asistencia, body);
        return ResponseEntity.ok().build();
    }

    /**
     * Permite a cualquier resolutor rechazar su asignación pendiente registrando el motivo obligatorio.
     */
    @PostMapping("/{id}/rechazar")
    public ResponseEntity<Void> rechazarSolicitud(@PathVariable Long id, @RequestBody java.util.Map<String, Object> body) {
        String observaciones = body.get("observaciones") != null ? body.get("observaciones").toString() : "";
        Long assignmentId = null;
        if (body.get("assignmentId") != null) {
            try {
                assignmentId = Long.valueOf(body.get("assignmentId").toString());
            } catch (NumberFormatException ignored) {
                assignmentId = null;
            }
        }
        org.springframework.security.core.Authentication auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        solicitudService.rechazarAsignacion(id, auth.getName(), observaciones, assignmentId);
        return ResponseEntity.ok().build();
    }

    /**
     * Crea un evento en Google Calendar para una solicitud de AGENDA ya aprobada
     * que todavía no posee un evento creado.
     */
    @PostMapping("/{id}/calendar-event")
    public ResponseEntity<?> crearEventoCalendar(
            @PathVariable Long id,
            @RequestBody java.util.Map<String, Object> body) {
        org.springframework.security.core.Authentication auth =
                org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        try {
            String googleEventId = solicitudService.crearEventoCalendarPostAprobacion(id, auth.getName(), body);
            return ResponseEntity.ok(java.util.Map.of("googleEventId", googleEventId != null ? googleEventId : ""));
        } catch (SecurityException e) {
            return ResponseEntity.status(403).body(java.util.Map.of("message", e.getMessage()));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(java.util.Map.of("message", e.getMessage()));
        } catch (RuntimeException e) {
            return ResponseEntity.badRequest().body(java.util.Map.of("message", e.getMessage() != null ? e.getMessage() : "Error al crear evento en Google Calendar."));
        }
    }

    @PostMapping("/{id}/tomar")
    public ResponseEntity<Solicitud> tomarSolicitud(@PathVariable Long id) {
        return ResponseEntity.ok(solicitudService.tomarSolicitud(id));
    }

    /**
     * Permite a un resolutor habilitado tomar una asignación del pool compartido y asignársela.
     */
    @PostMapping("/{id}/asignaciones/{assignmentId}/tomar")
    public ResponseEntity<Solicitud> tomarAsignacionResolutor(@PathVariable Long id, @PathVariable Long assignmentId) {
        return ResponseEntity.ok(solicitudService.tomarAsignacionResolutor(id, assignmentId));
    }

    @PostMapping("/{id}/consideracion")
    public ResponseEntity<Solicitud> ponerEnConsideracion(@PathVariable Long id) {
        Solicitud saved = solicitudService.ponerEnConsideracion(id);

        return ResponseEntity.ok(saved);
    }

    @PostMapping("/consideracion/batch")
    public ResponseEntity<?> ponerEnConsideracionBatch(@RequestBody java.util.Map<String, java.util.List<Long>> payload) {
        java.util.List<Long> ids = payload.get("ids");
        if (ids == null || ids.isEmpty()) {
            return ResponseEntity.badRequest().build();
        }

        // 1. Resolver planilla de salida y validar estructura ANTES de cambiar estados
        String spreadsheetId = sheetsConfigRepository.findAll().stream()
                .filter(c -> c.getSheetName() != null && !c.getSheetName().toUpperCase().contains("AGENDA")
                        && c.getSpreadsheetId() != null && !c.getSpreadsheetId().trim().isEmpty())
                .map(com.sgp.backend.entity.SheetsConfig::getSpreadsheetId)
                .findFirst()
                .orElse(null);

        if (spreadsheetId != null) {
            try {
                syncService.validarEstructuraPlanillaSalida(spreadsheetId);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(java.util.Map.of(
                        "success", false,
                        "code", "INVALID_SHEET_FORMAT",
                        "error", e.getMessage()
                ));
            } catch (Exception e) {
                System.err.println("⚠️ Advertencia de conectividad al validar planilla externa: " + e.getMessage());
            }
        }

        // 2. Cambiar estado a 'consideracion' y exportar el lote
        java.util.List<Solicitud> savedList = solicitudService.ponerEnConsideracionBatch(ids);

        try {
            if (!savedList.isEmpty()) {
                Solicitud first = savedList.get(0);
                String targetSheetId = (first.getSheetsConfig() != null && first.getSheetsConfig().getSpreadsheetId() != null)
                        ? first.getSheetsConfig().getSpreadsheetId()
                        : spreadsheetId;

                if (targetSheetId != null) {
                    syncService.exportarPlanillaSalida(targetSheetId, ids);
                }
            }
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(java.util.Map.of(
                    "success", false,
                    "code", "INVALID_SHEET_FORMAT",
                    "error", e.getMessage()
            ));
        } catch (Exception e) {
            System.err.println("⚠️ Error al exportar automáticamente el lote de solicitudes a Google Sheets: " + e.getMessage() + ". Continuando transicion de estado local.");
        }

        return ResponseEntity.ok(savedList);
    }

    @GetMapping("/stats")
    public ResponseEntity<java.util.Map<String, Object>> getSolicitudStats(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String orderIds,
            @RequestParam(required = false) String responsableId,
            @RequestParam(required = false) String locationId,
            @RequestParam(required = false) String origin,
            @RequestParam(required = false) String tipoPedido,
            @RequestParam(required = false) String tipoResolucion,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate dateTo) {
        return ResponseEntity.ok(solicitudService.getSolicitudStats(null, search, orderIds, responsableId, locationId, origin, dateFrom, dateTo, tipoPedido, tipoResolucion));
    }

    @GetMapping("/config/{configId}/stats")
    public ResponseEntity<java.util.Map<String, Object>> getSolicitudStatsByConfig(
            @PathVariable Long configId,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String orderIds,
            @RequestParam(required = false) String responsableId,
            @RequestParam(required = false) String locationId,
            @RequestParam(required = false) String origin,
            @RequestParam(required = false) String tipoPedido,
            @RequestParam(required = false) String tipoResolucion,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate dateTo) {
        return ResponseEntity.ok(solicitudService.getSolicitudStats(configId, search, orderIds, responsableId, locationId, origin, dateFrom, dateTo, tipoPedido, tipoResolucion));
    }
}
