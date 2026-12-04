package com.sgp.backend.controller;

import com.sgp.backend.service.AuditorService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * Controlador REST dedicado al Panel de Auditoría y Control (rol AUDITOR y ADMINISTRADOR).
 */
@RestController
@RequestMapping("/api/auditor")
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('AUDITOR', 'ADMINISTRADOR')")
public class AuditorController {

    private final AuditorService auditorService;

    @GetMapping("/anios-disponibles")
    public ResponseEntity<List<Integer>> getAniosDisponibles() {
        return ResponseEntity.ok(auditorService.getAniosDisponibles());
    }

    @GetMapping("/buscar-beneficiarios")
    public ResponseEntity<List<Map<String, Object>>> buscarBeneficiarios(
            @RequestParam(required = false, defaultValue = "") String q) {
        return ResponseEntity.ok(auditorService.buscarBeneficiarios(q));
    }

    @GetMapping("/beneficiario/{personId}")
    public ResponseEntity<Map<String, Object>> getResumenBeneficiario(@PathVariable Long personId) {
        return ResponseEntity.ok(auditorService.getResumenBeneficiario(personId));
    }

    @GetMapping("/localidad/{locationId}")
    public ResponseEntity<Map<String, Object>> getResumenLocalidad(
            @PathVariable Long locationId,
            @RequestParam(required = false) String barrio) {
        return ResponseEntity.ok(auditorService.getResumenLocalidad(locationId, barrio));
    }

    @GetMapping("/equipo-tiempos")
    public ResponseEntity<Map<String, Object>> getEquipoYTiempos(
            @RequestParam(defaultValue = "14") int daysThreshold,
            @RequestParam(required = false) Integer year) {
        return ResponseEntity.ok(auditorService.getEquipoYTiempos(daysThreshold, year));
    }

    @GetMapping("/informe-gerencial")
    public ResponseEntity<Map<String, Object>> getInformeGerencial(
            @RequestParam(defaultValue = "30D") String periodo,
            @RequestParam(required = false) String mes) {
        return ResponseEntity.ok(auditorService.getInformeGerencial(periodo, mes));
    }
}
