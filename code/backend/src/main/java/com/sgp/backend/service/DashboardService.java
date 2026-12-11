package com.sgp.backend.service;

import com.sgp.backend.dto.DashboardStatsDTO;
import com.sgp.backend.repository.SolicitudRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.sgp.backend.entity.User;
import com.sgp.backend.repository.UserRepository;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import com.sgp.backend.entity.Solicitud;
import com.sgp.backend.entity.SolicitudResolutorAssignment;
import org.springframework.data.jpa.domain.Specification;
import jakarta.persistence.criteria.Subquery;
import jakarta.persistence.criteria.Root;

@Service
@RequiredArgsConstructor
public class DashboardService {

    private final SolicitudRepository solicitudRepository;
    private final UserRepository userRepository;
    private final com.sgp.backend.repository.AsignacionHistorialRepository asignacionHistorialRepository;

    public DashboardStatsDTO getStats(String type, Integer year) {
        Specification<Solicitud> spec = Specification.where(null);

        // Aplicar filtrado basado en roles (alineado con SolicitudService)
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated()) {
            String email = auth.getName();
            User user = userRepository.findByEmail(email).orElse(null);
            if (user != null) {
                String userRole = com.sgp.backend.security.SecurityUtils.getActiveRole(user);
                // Si es ADMIN, DISTRIBUIDOR, OPERADOR o AUDITOR, tiene acceso completo a todas las estadísticas sin filtrar
                if (userRole != null && !userRole.contains("ADMIN") && !userRole.contains("DISTRIBUIDOR") && !userRole.contains("OPERADOR") && !userRole.contains("AUDITOR")) {
                    spec = spec.and((root, query, cb) -> {
                        List<jakarta.persistence.criteria.Predicate> orPredicates = new java.util.ArrayList<>();
                        
                        if (userRole.contains("OPERADOR")) {
                            orPredicates.add(cb.equal(root.get("createdBy"), user));
                        }
                        if (userRole.contains("RESPONSABLE")) {
                            final String zoneStr = user.getZone();
                            jakarta.persistence.criteria.Predicate respPredicate = cb.equal(root.get("responsable"), user);
                            if (zoneStr != null && !zoneStr.trim().isEmpty()) {
                                String[] zones = zoneStr.split(",");
                                List<jakarta.persistence.criteria.Predicate> zonePreds = new java.util.ArrayList<>();
                                for (String z : zones) {
                                    String trimmedZ = z.trim().toLowerCase();
                                    if (!trimmedZ.isEmpty()) {
                                        zonePreds.add(cb.equal(cb.lower(cb.trim(root.get("zone"))), trimmedZ));
                                    }
                                }
                                if (!zonePreds.isEmpty()) {
                                    jakarta.persistence.criteria.Predicate unassignedInZone = cb.and(
                                            cb.isNull(root.get("responsable")),
                                            cb.or(zonePreds.toArray(new jakarta.persistence.criteria.Predicate[0]))
                                    );
                                    orPredicates.add(cb.or(respPredicate, unassignedInZone));
                                } else {
                                    orPredicates.add(respPredicate);
                                }
                            } else {
                                orPredicates.add(respPredicate);
                            }
                        }
                        if (userRole.contains("RESOLUTOR")) {
                            List<String> tiposAsignados = user.getTiposResolucion() != null
                                    ? user.getTiposResolucion().stream()
                                        .map(com.sgp.backend.entity.TipoResolucion::getTipo)
                                        .filter(t -> t != null && !t.trim().isEmpty())
                                        .map(t -> t.trim().toUpperCase())
                                        .collect(java.util.stream.Collectors.toList())
                                    : java.util.Collections.emptyList();

                            Subquery<Long> subquery = query.subquery(Long.class);
                            Root<SolicitudResolutorAssignment> assignmentRoot = subquery.from(SolicitudResolutorAssignment.class);
                            if (tiposAsignados.isEmpty()) {
                                subquery.select(assignmentRoot.get("solicitud").get("id"))
                                        .where(cb.equal(assignmentRoot.get("resolutor"), user));
                            } else {
                                // Incluye asignaciones ya tomadas por el resolutor + asignaciones en pool de sus tipos habilitados
                                subquery.select(assignmentRoot.get("solicitud").get("id"))
                                        .where(cb.or(
                                                cb.equal(assignmentRoot.get("resolutor"), user),
                                                cb.and(
                                                        cb.isNull(assignmentRoot.get("resolutor")),
                                                        cb.upper(assignmentRoot.get("tipoResolucion")).in(tiposAsignados)
                                                )
                                        ));
                            }
                            
                            orPredicates.add(cb.or(
                                cb.equal(root.get("resolutor"), user),
                                cb.in(root.get("id")).value(subquery)
                            ));
                        }
                        
                        if (orPredicates.isEmpty()) {
                            return cb.disjunction();
                        }
                        
                        return cb.or(orPredicates.toArray(new jakarta.persistence.criteria.Predicate[0]));
                    });
                }
            }
        }

        // Aplicar filtros dinámicos (Etapa 10)
        if (type != null && !type.trim().isEmpty() && !"ALL".equalsIgnoreCase(type.trim())) {
            spec = spec.and((root, query, cb) -> cb.equal(cb.upper(root.get("type")), type.trim().toUpperCase()));
        }
        if (year != null) {
            spec = spec.and((root, query, cb) -> cb.equal(cb.function("YEAR", Integer.class, root.get("entryDate")), year));
        }

        List<Solicitud> filteredSolicitudes = solicitudRepository.findAll(spec);

        long totalSolicitudes = filteredSolicitudes.size();
        long pendingSolicitudes = filteredSolicitudes.stream().filter(s -> s.getStatus() != null && "pendiente".equalsIgnoreCase(s.getStatus().trim())).count();
        long inProgressSolicitudes = filteredSolicitudes.stream().filter(s -> s.getStatus() != null && "en proceso".equalsIgnoreCase(s.getStatus().trim())).count();
        long inResolutionSolicitudes = filteredSolicitudes.stream().filter(s -> s.getStatus() != null && ("en resolucion".equalsIgnoreCase(s.getStatus().trim()) || "consideracion".equalsIgnoreCase(s.getStatus().trim()))).count();
        long completedSolicitudes = filteredSolicitudes.stream().filter(s -> s.getStatus() != null && "completadas".equalsIgnoreCase(s.getStatus().trim())).count();
        long rejectedSolicitudes = filteredSolicitudes.stream().filter(s -> s.getStatus() != null && "rechazada".equalsIgnoreCase(s.getStatus().trim())).count();

        BigDecimal totalDelivered = filteredSolicitudes.stream()
                .filter(s -> s.getStatus() != null && "completadas".equalsIgnoreCase(s.getStatus().trim()))
                .map(Solicitud::getAmount)
                .filter(amount -> amount != null)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Map<String, Long> solicitudesByOrigin = new HashMap<>();
        for (Solicitud s : filteredSolicitudes) {
            String origin = s.getOrigin();
            if (origin == null || origin.trim().isEmpty())
                origin = "UNKNOWN";
            solicitudesByOrigin.put(origin, solicitudesByOrigin.getOrDefault(origin, 0L) + 1);
        }

        // 1. Serie Temporal Mensual de Cantidades
        Map<String, Long> monthlyCounts = new HashMap<>();
        for (Solicitud s : filteredSolicitudes) {
            if (s.getEntryDate() != null) {
                String key = s.getEntryDate().getYear() + "-" + String.format("%02d", s.getEntryDate().getMonthValue());
                monthlyCounts.put(key, monthlyCounts.getOrDefault(key, 0L) + 1);
            }
        }
        java.util.List<Map<String, Object>> solicitudesMensuales = monthlyCounts.entrySet().stream()
                .sorted(Map.Entry.comparingByKey())
                .map(entry -> {
                    Map<String, Object> map = new HashMap<>();
                    map.put("mes", entry.getKey());
                    map.put("cantidad", entry.getValue());
                    return map;
                })
                .collect(java.util.stream.Collectors.toList());

        // 2. Serie Temporal Mensual de Montos (Solo Subsidios)
        Map<String, BigDecimal> monthlyAmounts = new HashMap<>();
        for (Solicitud s : filteredSolicitudes) {
            if (s.getEntryDate() != null && s.getAmount() != null) {
                String key = s.getEntryDate().getYear() + "-" + String.format("%02d", s.getEntryDate().getMonthValue());
                monthlyAmounts.put(key, monthlyAmounts.getOrDefault(key, BigDecimal.ZERO).add(s.getAmount()));
            }
        }
        java.util.List<Map<String, Object>> montosMensualesSubsidios = monthlyAmounts.entrySet().stream()
                .sorted(Map.Entry.comparingByKey())
                .map(entry -> {
                    Map<String, Object> map = new HashMap<>();
                    map.put("mes", entry.getKey());
                    map.put("monto", entry.getValue());
                    return map;
                })
                .collect(java.util.stream.Collectors.toList());

        // 3. Distribución por Localidad (Etapa 10)
        Map<String, Long> solicitudesPorLocalidad = new HashMap<>();
        for (Solicitud s : filteredSolicitudes) {
            String loc = null;
            if (s.getLocation() != null) {
                com.sgp.backend.entity.Location locObj = s.getLocation();
                if ("NEIGHBORHOOD".equalsIgnoreCase(locObj.getType()) && locObj.getParent() != null) {
                    loc = locObj.getParent().getName();
                } else {
                    loc = locObj.getName();
                }
            } else {
                loc = s.getLocationName();
            }
            if (loc == null || loc.trim().isEmpty()) {
                loc = "Sin Localidad";
            }
            solicitudesPorLocalidad.put(loc.trim(), solicitudesPorLocalidad.getOrDefault(loc.trim(), 0L) + 1);
        }

        // 4. Distribución por Barrio / Zona dentro de Santa Fe (Etapa 10)
        Map<String, Long> solicitudesPorBarrioSantaFe = new HashMap<>();
        for (Solicitud s : filteredSolicitudes) {
            boolean isSantaFe = false;
            String barrio = s.getBarrio();
            
            if (s.getLocation() != null) {
                com.sgp.backend.entity.Location locObj = s.getLocation();
                if ("Santa Fe".equalsIgnoreCase(locObj.getName())) {
                    isSantaFe = true;
                } else if (locObj.getParent() != null && "Santa Fe".equalsIgnoreCase(locObj.getParent().getName())) {
                    isSantaFe = true;
                    if (barrio == null || barrio.trim().isEmpty()) {
                        barrio = locObj.getName();
                    }
                }
            } else {
                String locName = s.getLocationName();
                if (locName != null && "Santa Fe".equalsIgnoreCase(locName.trim())) {
                    isSantaFe = true;
                }
            }
            
            if (isSantaFe) {
                if (barrio == null || barrio.trim().isEmpty()) {
                    barrio = s.getZone();
                }
                if (barrio == null || barrio.trim().isEmpty()) {
                    barrio = "Sin Zona/Barrio";
                } else if ("otro".equalsIgnoreCase(barrio.trim()) || "no identificado".equalsIgnoreCase(barrio.trim())) {
                    barrio = "No identificado";
                }
                solicitudesPorBarrioSantaFe.put(barrio.trim(), solicitudesPorBarrioSantaFe.getOrDefault(barrio.trim(), 0L) + 1);
            }
        }

        // 5. Estadísticas de Subsidios agrupados por subsidioType
        Map<String, Map<String, Object>> typeStats = new HashMap<>();
        for (Solicitud s : filteredSolicitudes) {
            if ("SUBSIDIO".equalsIgnoreCase(s.getType())) {
                String subType = s.getSubsidioType();
                if (subType == null || subType.trim().isEmpty()) subType = "Otros";
                
                Map<String, Object> stats = typeStats.getOrDefault(subType, new HashMap<>());
                long count = (long) stats.getOrDefault("cantidad", 0L) + 1;
                BigDecimal amount = ((BigDecimal) stats.getOrDefault("monto", BigDecimal.ZERO)).add(s.getAmount() != null ? s.getAmount() : BigDecimal.ZERO);
                
                stats.put("tipo", subType);
                stats.put("cantidad", count);
                stats.put("monto", amount);
                typeStats.put(subType, stats);
            }
        }
        java.util.List<Map<String, Object>> estadisticasPorTipoSubsidio = new java.util.ArrayList<>(typeStats.values());

        // 6. Serie Temporal Diaria de Cantidades (Cargas por Día)
        Map<java.time.LocalDate, Long> dailyCounts = new HashMap<>();
        for (Solicitud s : filteredSolicitudes) {
            if (s.getEntryDate() != null) {
                dailyCounts.put(s.getEntryDate(), dailyCounts.getOrDefault(s.getEntryDate(), 0L) + 1);
            }
        }
        java.util.List<Map<String, Object>> solicitudesDiarias = dailyCounts.entrySet().stream()
                .sorted(Map.Entry.comparingByKey())
                .map(entry -> {
                    Map<String, Object> map = new HashMap<>();
                    map.put("fecha", entry.getKey().toString());
                    map.put("diaNombre", String.format("%02d/%02d", entry.getKey().getDayOfMonth(), entry.getKey().getMonthValue()));
                    map.put("cantidad", entry.getValue());
                    return map;
                })
                .collect(java.util.stream.Collectors.toList());

        // 7. Ranking de Cargas por Usuario (Creadores / Operadores)
        Map<String, Map<String, Object>> creatorStats = new HashMap<>();
        for (Solicitud s : filteredSolicitudes) {
            User creator = s.getCreatedBy();
            String key = (creator != null) ? creator.getEmail() : "sin_creador";
            String name = (creator != null) 
                    ? ((creator.getFirstName() != null ? creator.getFirstName() : "") + " " + (creator.getLastName() != null ? creator.getLastName() : "")).trim()
                    : "Carga Inicial / Sistema";
            if (name.isEmpty() && creator != null) name = creator.getEmail();
            String role = (creator != null && creator.getRole() != null) ? creator.getRole() : "SISTEMA";

            Map<String, Object> userMap = creatorStats.getOrDefault(key, new HashMap<>());
            long count = (long) userMap.getOrDefault("cantidad", 0L) + 1;
            userMap.put("nombre", name);
            userMap.put("email", (creator != null) ? creator.getEmail() : "sistema@sgp.com");
            userMap.put("rol", role);
            userMap.put("cantidad", count);
            creatorStats.put(key, userMap);
        }
        java.util.List<Map<String, Object>> rankingCargasUsuarios = creatorStats.values().stream()
                .map(u -> {
                    long cant = (long) u.get("cantidad");
                    int pct = totalSolicitudes > 0 ? (int) Math.round((cant * 100.0) / totalSolicitudes) : 0;
                    u.put("porcentaje", pct);
                    return u;
                })
                .sorted((a, b) -> Long.compare((long) b.get("cantidad"), (long) a.get("cantidad")))
                .collect(java.util.stream.Collectors.toList());

        // 8. Ranking de Distribuidores (Asignaciones y derivaciones)
        Map<String, Map<String, Object>> distribuidorStats = new HashMap<>();
        List<com.sgp.backend.entity.AsignacionHistorial> allHistory = asignacionHistorialRepository.findAll();
        for (com.sgp.backend.entity.AsignacionHistorial h : allHistory) {
            String assignedBy = h.getAssignedByUsername();
            if (assignedBy == null || assignedBy.trim().isEmpty() || "Sistema".equalsIgnoreCase(assignedBy) || "anonymousUser".equalsIgnoreCase(assignedBy)) {
                continue;
            }
            if ("ASSIGNED".equalsIgnoreCase(h.getActionType()) || "REASSIGNED".equalsIgnoreCase(h.getActionType())) {
                String email = assignedBy.trim();
                User distUser = userRepository.findByEmail(email).orElse(null);
                String name = (distUser != null)
                        ? ((distUser.getFirstName() != null ? distUser.getFirstName() : "") + " " + (distUser.getLastName() != null ? distUser.getLastName() : "")).trim()
                        : email;
                if (name.isEmpty()) name = email;
                String role = (distUser != null && distUser.getRole() != null) ? distUser.getRole() : "DISTRIBUIDOR";

                Map<String, Object> dMap = distribuidorStats.getOrDefault(email, new HashMap<>());
                long count = (long) dMap.getOrDefault("cantidad", 0L) + 1;
                dMap.put("nombre", name);
                dMap.put("email", email);
                dMap.put("rol", role);
                dMap.put("cantidad", count);
                distribuidorStats.put(email, dMap);
            }
        }
        java.util.List<Map<String, Object>> rankingDistribuidores = distribuidorStats.values().stream()
                .sorted((a, b) -> Long.compare((long) b.get("cantidad"), (long) a.get("cantidad")))
                .collect(java.util.stream.Collectors.toList());

        // 9. Ranking de Resolutores (Aprobadas vs Pendientes)
        Map<String, Map<String, Object>> resolutorStats = new HashMap<>();
        for (Solicitud s : filteredSolicitudes) {
            if (s.getResolutorAssignments() != null) {
                for (SolicitudResolutorAssignment a : s.getResolutorAssignments()) {
                    User res = a.getResolutor();
                    if (res == null) continue;
                    String email = res.getEmail();
                    String name = ((res.getFirstName() != null ? res.getFirstName() : "") + " " + (res.getLastName() != null ? res.getLastName() : "")).trim();
                    if (name.isEmpty()) name = email;

                    Map<String, Object> rMap = resolutorStats.getOrDefault(email, new HashMap<>());
                    long total = (long) rMap.getOrDefault("total", 0L) + 1;
                    long aprobadas = (long) rMap.getOrDefault("aprobadas", 0L) + (Boolean.TRUE.equals(a.getApproved()) ? 1 : 0);
                    long pendientes = total - aprobadas;

                    rMap.put("nombre", name);
                    rMap.put("email", email);
                    rMap.put("tipoResolucion", a.getTipoResolucion() != null ? a.getTipoResolucion() : "GENERAL");
                    rMap.put("total", total);
                    rMap.put("aprobadas", aprobadas);
                    rMap.put("pendientes", pendientes);
                    resolutorStats.put(email, rMap);
                }
            }
        }
        java.util.List<Map<String, Object>> rankingResolutores = resolutorStats.values().stream()
                .sorted((a, b) -> Long.compare((long) b.get("aprobadas"), (long) a.get("aprobadas")))
                .collect(java.util.stream.Collectors.toList());

        // 10. Ranking de Responsables (Asignadas vs Completadas)
        Map<String, Map<String, Object>> respStats = new HashMap<>();
        for (Solicitud s : filteredSolicitudes) {
            User resp = s.getResponsable();
            if (resp == null) continue;
            String email = resp.getEmail();
            String name = ((resp.getFirstName() != null ? resp.getFirstName() : "") + " " + (resp.getLastName() != null ? resp.getLastName() : "")).trim();
            if (name.isEmpty()) name = email;

            Map<String, Object> respMap = respStats.getOrDefault(email, new HashMap<>());
            long total = (long) respMap.getOrDefault("total", 0L) + 1;
            long completadas = (long) respMap.getOrDefault("completadas", 0L) + ("completadas".equalsIgnoreCase(s.getStatus()) ? 1 : 0);

            respMap.put("nombre", name);
            respMap.put("email", email);
            respMap.put("zona", resp.getZone() != null ? resp.getZone() : (s.getZone() != null ? s.getZone() : "Sin Zona"));
            respMap.put("total", total);
            respMap.put("completadas", completadas);
            respStats.put(email, respMap);
        }
        java.util.List<Map<String, Object>> rankingResponsables = respStats.values().stream()
                .sorted((a, b) -> Long.compare((long) b.get("total"), (long) a.get("total")))
                .collect(java.util.stream.Collectors.toList());

        return DashboardStatsDTO.builder()
                .totalSolicitudes(totalSolicitudes)
                .pendingSolicitudes(pendingSolicitudes)
                .inProgressSolicitudes(inProgressSolicitudes)
                .inResolutionSolicitudes(inResolutionSolicitudes)
                .completedSolicitudes(completedSolicitudes)
                .rejectedSolicitudes(rejectedSolicitudes)
                .totalSubsidiesDelivered(totalDelivered)
                .solicitudesByOrigin(solicitudesByOrigin)
                .solicitudesMensuales(solicitudesMensuales)
                .montosMensualesSubsidios(montosMensualesSubsidios)
                .solicitudesPorLocalidad(solicitudesPorLocalidad)
                .solicitudesPorBarrioSantaFe(solicitudesPorBarrioSantaFe)
                .estadisticasPorTipoSubsidio(estadisticasPorTipoSubsidio)
                .solicitudesDiarias(solicitudesDiarias)
                .rankingCargasUsuarios(rankingCargasUsuarios)
                .rankingDistribuidores(rankingDistribuidores)
                .rankingResolutores(rankingResolutores)
                .rankingResponsables(rankingResponsables)
                .build();
    }
}
