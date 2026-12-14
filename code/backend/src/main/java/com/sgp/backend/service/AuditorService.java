package com.sgp.backend.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sgp.backend.entity.AsignacionHistorial;
import com.sgp.backend.entity.Location;
import com.sgp.backend.entity.Person;
import com.sgp.backend.entity.Solicitud;
import com.sgp.backend.entity.SolicitudResolutorAssignment;
import com.sgp.backend.entity.TipoResolucion;
import com.sgp.backend.entity.User;
import com.sgp.backend.repository.AsignacionHistorialRepository;
import com.sgp.backend.repository.LocationRepository;
import com.sgp.backend.repository.PersonRepository;
import com.sgp.backend.repository.SolicitudRepository;
import com.sgp.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Servicio especializado para el Panel de Auditoría y Control (rol AUDITOR / ADMINISTRADOR).
 * Provee consultas de historial por beneficiario o localidad, métricas de carga y demoras del equipo,
 * e informes gerenciales por período con desglose completo de subsidios.
 */
@Service
@RequiredArgsConstructor
public class AuditorService {

    private final SolicitudRepository solicitudRepository;
    private final PersonRepository personRepository;
    private final LocationRepository locationRepository;
    private final UserRepository userRepository;
    private final AsignacionHistorialRepository asignacionHistorialRepository;
    private final ObjectMapper objectMapper;

    private static final Set<String> ESTADOS_ABIERTOS = Set.of(
            "pendiente", "en proceso", "en resolucion", "consideracion"
    );

    /**
     * Busca beneficiarios (personas o instituciones) por nombre, DNI o N° de Orden de solicitud.
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> buscarBeneficiarios(String query) {
        if (query == null || query.trim().isEmpty()) {
            return Collections.emptyList();
        }
        String q = query.trim();
        String qLower = q.toLowerCase();

        List<Solicitud> allSolicitudes = solicitudRepository.findAll();
        Map<Long, Long> countByPerson = new HashMap<>();
        for (Solicitud s : allSolicitudes) {
            if (s.getPerson() != null && s.getPerson().getId() != null) {
                countByPerson.merge(s.getPerson().getId(), 1L, Long::sum);
            }
        }

        Map<Long, Map<String, Object>> results = new LinkedHashMap<>();

        // 1. Si el texto parece un número de orden, priorizar el beneficiario de esa solicitud exacta
        String cleanedNum = q.replaceFirst("^#", "");
        if (cleanedNum.matches("^\\d+$")) {
            try {
                Long solId = Long.parseLong(cleanedNum);
                solicitudRepository.findById(solId).ifPresent(sol -> {
                    if (sol.getPerson() != null) {
                        Person p = sol.getPerson();
                        Map<String, Object> item = toBeneficiarioItem(p, countByPerson.getOrDefault(p.getId(), 0L));
                        item.put("encontradoPorOrden", solId);
                        results.put(p.getId(), item);
                    }
                });
            } catch (NumberFormatException ignored) {
            }
        }

        // 2. Buscar por nombre o DNI en el padrón de personas/instituciones
        for (Person p : personRepository.findAll()) {
            if (results.size() >= 20) break;
            if (p.getId() == null || results.containsKey(p.getId())) continue;
            boolean matchName = p.getName() != null && p.getName().toLowerCase().contains(qLower);
            boolean matchDni = p.getDni() != null && p.getDni().toLowerCase().contains(qLower);
            if (matchName || matchDni) {
                results.put(p.getId(), toBeneficiarioItem(p, countByPerson.getOrDefault(p.getId(), 0L)));
            }
        }

        // Ordenar priorizando coincidencia por N° de orden y luego mayor cantidad de solicitudes
        return results.values().stream()
                .sorted((a, b) -> {
                    boolean aOrd = a.containsKey("encontradoPorOrden");
                    boolean bOrd = b.containsKey("encontradoPorOrden");
                    if (aOrd != bOrd) return aOrd ? -1 : 1;
                    return Long.compare((long) b.get("totalSolicitudes"), (long) a.get("totalSolicitudes"));
                })
                .limit(20)
                .collect(Collectors.toList());
    }

    /**
     * Devuelve el perfil completo, resumen por categoría (Subsidios, Agenda, Declaraciones, Otros)
     * e historial cronológico de solicitudes de un beneficiario.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> getResumenBeneficiario(Long personId) {
        Person person = personRepository.findById(personId)
                .orElseThrow(() -> new RuntimeException("Beneficiario no encontrado: " + personId));

        List<Solicitud> solicitudes = solicitudRepository.findAll().stream()
                .filter(s -> s.getPerson() != null && personId.equals(s.getPerson().getId()))
                .sorted(Comparator.comparing(Solicitud::getEntryDate, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Solicitud::getId, Comparator.reverseOrder()))
                .collect(Collectors.toList());

        Map<String, Object> beneficiarioMap = new LinkedHashMap<>();
        beneficiarioMap.put("id", person.getId());
        beneficiarioMap.put("name", person.getName());
        beneficiarioMap.put("type", normalizarTipoBeneficiario(person.getType()));
        beneficiarioMap.put("subType", person.getSubType());
        beneficiarioMap.put("dni", person.getDni());
        beneficiarioMap.put("phone", person.getPhone());
        beneficiarioMap.put("email", person.getEmail());
        beneficiarioMap.put("address", person.getAddress());
        beneficiarioMap.put("locationName", resolveLocationName(person.getLocation()));

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("beneficiario", beneficiarioMap);
        response.put("resumen", buildResumenSolicitudes(solicitudes));
        response.put("solicitudes", solicitudes.stream().map(this::toSolicitudResumen).collect(Collectors.toList()));
        return response;
    }

    /**
     * Devuelve el resumen territorial y listado completo de solicitudes de una localidad
     * (incluyendo sus barrios dependientes y filtro opcional por barrio).
     */
    @Transactional(readOnly = true)
    public Map<String, Object> getResumenLocalidad(Long locationId, String barrio) {
        Location loc = locationRepository.findById(locationId)
                .orElseThrow(() -> new RuntimeException("Localidad no encontrada: " + locationId));

        List<Solicitud> solicitudesLocalidad = solicitudRepository.findAll().stream()
                .filter(s -> perteneceALocalidad(s.getLocation(), locationId))
                .collect(Collectors.toList());

        // Barrios presentes en esta localidad para filtro secundario (unificados sin distinguir mayúsculas)
        Map<String, String> barriosUnicosMap = new LinkedHashMap<>();
        for (Solicitud s : solicitudesLocalidad) {
            String b = resolveBarrioName(s);
            if (b != null && !b.isBlank() && !"-".equals(b)) {
                barriosUnicosMap.putIfAbsent(b.toLowerCase(Locale.ROOT), b);
            }
        }
        List<String> barriosDisponibles = barriosUnicosMap.values().stream()
                .sorted(String.CASE_INSENSITIVE_ORDER)
                .collect(Collectors.toList());

        List<Solicitud> filtradas = solicitudesLocalidad;
        if (barrio != null && !barrio.trim().isEmpty()) {
            String bTarget = barrio.trim().toLowerCase();
            filtradas = solicitudesLocalidad.stream()
                    .filter(s -> resolveBarrioName(s).toLowerCase().equals(bTarget))
                    .collect(Collectors.toList());
        }

        filtradas = filtradas.stream()
                .sorted(Comparator.comparing(Solicitud::getEntryDate, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Solicitud::getId, Comparator.reverseOrder()))
                .collect(Collectors.toList());

        long beneficiariosUnicos = filtradas.stream()
                .map(Solicitud::getPerson)
                .filter(Objects::nonNull)
                .map(Person::getId)
                .filter(Objects::nonNull)
                .distinct()
                .count();

        Map<String, Object> localidadMap = new LinkedHashMap<>();
        localidadMap.put("id", loc.getId());
        localidadMap.put("name", loc.getName());
        localidadMap.put("barriosDisponibles", barriosDisponibles);
        localidadMap.put("barrioFiltro", barrio != null ? barrio.trim() : "");

        Map<String, Object> resumen = buildResumenSolicitudes(filtradas);
        resumen.put("beneficiariosUnicos", beneficiariosUnicos);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("localidad", localidadMap);
        response.put("resumen", resumen);
        response.put("solicitudes", filtradas.stream().map(this::toSolicitudResumen).collect(Collectors.toList()));
        return response;
    }

    /**
     * Calcula el estado operativo de los usuarios del sistema (tomadas, aprobadas, carga activa,
     * tiempos promedio de resolución y casos demorados por encima del umbral en días).
     */
    /**
     * Devuelve la lista dinámica de años calendario con solicitudes registradas
     * (incluyendo siempre el año en curso), ordenados de más reciente a más antiguo.
     */
    @Transactional(readOnly = true)
    public List<Integer> getAniosDisponibles() {
        Set<Integer> years = new TreeSet<>(Comparator.reverseOrder());
        years.add(LocalDate.now().getYear());
        for (Solicitud sol : solicitudRepository.findAll()) {
            if (sol.getEntryDate() != null) {
                years.add(sol.getEntryDate().getYear());
            }
        }
        return new ArrayList<>(years);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getEquipoYTiempos(int daysThreshold) {
        return getEquipoYTiempos(daysThreshold, null);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getEquipoYTiempos(int daysThreshold, Integer year) {
        int umbral = Math.max(1, daysThreshold);
        LocalDate hoy = LocalDate.now();
        List<Solicitud> todasGlobal = solicitudRepository.findAll();
        List<Solicitud> todas = (year != null)
                ? todasGlobal.stream().filter(sol -> sol.getEntryDate() != null && sol.getEntryDate().getYear() == year).collect(Collectors.toList())
                : todasGlobal;
        List<User> usuarios = userRepository.findAll();
        List<AsignacionHistorial> historial = asignacionHistorialRepository.findAll();

        // Conteo de derivaciones por distribuidor
        Map<String, Long> derivacionesPorEmail = new HashMap<>();
        for (AsignacionHistorial h : historial) {
            if (h.getAssignedByUsername() == null) continue;
            if ("ASSIGNED".equalsIgnoreCase(h.getActionType()) || "REASSIGNED".equalsIgnoreCase(h.getActionType())) {
                derivacionesPorEmail.merge(h.getAssignedByUsername().trim().toLowerCase(), 1L, Long::sum);
            }
        }

        List<Map<String, Object>> metricasUsuarios = new ArrayList<>();

        for (User u : usuarios) {
            String rol = u.getRole() != null ? u.getRole().trim().toUpperCase() : "";
            if ("LECTOR".equals(rol) || "AUDITOR".equals(rol)) continue;

            String emailLower = u.getEmail() != null ? u.getEmail().trim().toLowerCase() : "";
            String nombre = formatUserName(u);

            long tomadas = 0;
            long aprobadas = 0;
            long rechazadas = 0;
            long cargaActiva = 0;
            long demoradas = 0;
            long maxDiasDemora = 0;
            List<Long> tiemposResolucion = new ArrayList<>();

            // Evaluar participación según rol principal y asignaciones reales
            for (Solicitud s : todas) {
                boolean esCreador = s.getCreatedBy() != null && Objects.equals(s.getCreatedBy().getId(), u.getId());
                boolean esResponsable = s.getResponsable() != null && Objects.equals(s.getResponsable().getId(), u.getId());

                List<SolicitudResolutorAssignment> asignacionesUsuario = s.getResolutorAssignments() != null
                        ? s.getResolutorAssignments().stream()
                            .filter(a -> a.getResolutor() != null && Objects.equals(a.getResolutor().getId(), u.getId()))
                            .collect(Collectors.toList())
                        : Collections.emptyList();

                long diasDesdeIngreso = calcularDiasAbierta(s, hoy);
                boolean abierta = esEstadoAbierto(s.getStatus());

                if (!asignacionesUsuario.isEmpty()) {
                    for (SolicitudResolutorAssignment a : asignacionesUsuario) {
                        tomadas++;
                        if (Boolean.TRUE.equals(a.getApproved())) {
                            aprobadas++;
                            agregarTiempoResolucion(s, tiemposResolucion);
                        } else if (Boolean.TRUE.equals(a.getRejected())) {
                            rechazadas++;
                        } else if (abierta) {
                            cargaActiva++;
                            if (diasDesdeIngreso >= umbral) {
                                demoradas++;
                                maxDiasDemora = Math.max(maxDiasDemora, diasDesdeIngreso);
                            }
                        }
                    }
                } else if (esResponsable) {
                    tomadas++;
                    if (esCompletada(s.getStatus())) {
                        aprobadas++;
                        agregarTiempoResolucion(s, tiemposResolucion);
                    } else if (esRechazada(s.getStatus())) {
                        rechazadas++;
                    } else if (abierta) {
                        cargaActiva++;
                        if (diasDesdeIngreso >= umbral) {
                            demoradas++;
                            maxDiasDemora = Math.max(maxDiasDemora, diasDesdeIngreso);
                        }
                    }
                } else if (rol.contains("OPERADOR") && esCreador) {
                    tomadas++;
                    if (esCompletada(s.getStatus())) aprobadas++;
                    else if (esRechazada(s.getStatus())) rechazadas++;
                }
            }

            if (rol.contains("DISTRIBUIDOR")) {
                long deriv = derivacionesPorEmail.getOrDefault(emailLower, 0L);
                if (deriv > 0) {
                    tomadas = Math.max(tomadas, deriv);
                    aprobadas = Math.max(aprobadas, deriv);
                }
            }

            // Omitir usuarios sin actividad y sin roles operativos activos
            if (tomadas == 0 && cargaActiva == 0 && !rol.contains("RESOLUTOR") && !rol.contains("RESPONSABLE")) {
                continue;
            }

            double promedioDias = tiemposResolucion.isEmpty()
                    ? 0.0
                    : Math.round(tiemposResolucion.stream().mapToLong(Long::longValue).average().orElse(0.0) * 10.0) / 10.0;

            String nivelSaturacion = (demoradas >= 3 || cargaActiva >= 15)
                    ? "ALTA"
                    : (demoradas >= 1 || cargaActiva >= 7) ? "MEDIA" : "NORMAL";

            String tiposRes = u.getTiposResolucion() != null
                    ? u.getTiposResolucion().stream().map(TipoResolucion::getTipo).filter(Objects::nonNull).collect(Collectors.joining(", "))
                    : "";

            Map<String, Object> uMap = new LinkedHashMap<>();
            uMap.put("id", u.getId());
            uMap.put("nombre", nombre);
            uMap.put("email", u.getEmail());
            uMap.put("rol", rol);
            uMap.put("zona", u.getZone() != null ? u.getZone() : "-");
            uMap.put("tiposResolucion", tiposRes);
            uMap.put("tomadas", tomadas);
            uMap.put("aprobadas", aprobadas);
            uMap.put("rechazadas", rechazadas);
            uMap.put("cargaActiva", cargaActiva);
            uMap.put("demoradas", demoradas);
            uMap.put("maxDiasDemora", maxDiasDemora);
            uMap.put("promedioDiasResolucion", promedioDias);
            uMap.put("nivelSaturacion", nivelSaturacion);
            metricasUsuarios.add(uMap);
        }

        // Ordenar por demoradas desc, luego cargaActiva desc, luego aprobadas desc
        metricasUsuarios.sort((a, b) -> {
            int cmpDem = Long.compare((long) b.get("demoradas"), (long) a.get("demoradas"));
            if (cmpDem != 0) return cmpDem;
            int cmpCarga = Long.compare((long) b.get("cargaActiva"), (long) a.get("cargaActiva"));
            if (cmpCarga != 0) return cmpCarga;
            return Long.compare((long) b.get("aprobadas"), (long) a.get("aprobadas"));
        });

        // Listado puntual de solicitudes abiertas que superan el umbral de días (siempre global para no ocultar atrasos de años previos)
        List<Map<String, Object>> alertasDemora = new ArrayList<>();
        List<Long> tiemposGlobales = new ArrayList<>();
        long totalActivas = 0;

        for (Solicitud s : todasGlobal) {
            if (esCompletada(s.getStatus())) {
                agregarTiempoResolucion(s, tiemposGlobales);
            }
            if (!esEstadoAbierto(s.getStatus())) continue;
            totalActivas++;

            long diasAbierta = calcularDiasAbierta(s, hoy);
            if (diasAbierta >= umbral) {
                List<String> resolutoresPendientes = s.getResolutorAssignments() != null
                        ? s.getResolutorAssignments().stream()
                            .filter(a -> !Boolean.TRUE.equals(a.getApproved()) && !Boolean.TRUE.equals(a.getRejected()))
                            .map(a -> {
                                String tipo = a.getTipoResolucion() != null ? a.getTipoResolucion() : "";
                                String rName = a.getResolutor() != null ? formatUserName(a.getResolutor()) : "Sin tomar";
                                return tipo.isEmpty() ? rName : (rName + " (" + tipo + ")");
                            })
                            .collect(Collectors.toList())
                        : Collections.emptyList();

                Map<String, Object> alerta = new LinkedHashMap<>();
                alerta.put("id", s.getId());
                alerta.put("entryDate", s.getEntryDate() != null ? s.getEntryDate().toString() : null);
                alerta.put("diasAbierta", diasAbierta);
                alerta.put("status", s.getStatus());
                alerta.put("beneficiario", s.getPerson() != null ? s.getPerson().getName() : "Sin beneficiario");
                alerta.put("localidad", resolveLocationName(s.getLocation()));
                alerta.put("responsableNombre", s.getResponsable() != null ? formatUserName(s.getResponsable()) : "Sin asignar");
                alerta.put("resolutoresPendientes", resolutoresPendientes);
                alerta.put("description", s.getDescription());
                alertasDemora.add(alerta);
            }
        }

        alertasDemora.sort((a, b) -> Long.compare((long) b.get("diasAbierta"), (long) a.get("diasAbierta")));

        double promedioGeneralDias = tiemposGlobales.isEmpty()
                ? 0.0
                : Math.round(tiemposGlobales.stream().mapToLong(Long::longValue).average().orElse(0.0) * 10.0) / 10.0;

        Map<String, Object> usuarioMasCargado = metricasUsuarios.stream()
                .max(Comparator.comparingLong(m -> (long) m.get("cargaActiva")))
                .orElse(null);

        Map<String, Object> resumenEquipo = new LinkedHashMap<>();
        resumenEquipo.put("umbralDias", umbral);
        resumenEquipo.put("totalActivas", totalActivas);
        resumenEquipo.put("totalDemoradas", alertasDemora.size());
        resumenEquipo.put("promedioGeneralDias", promedioGeneralDias);
        resumenEquipo.put("usuarioMasCargado", usuarioMasCargado != null ? usuarioMasCargado.get("nombre") : "-");
        resumenEquipo.put("cantidadMasCargado", usuarioMasCargado != null ? usuarioMasCargado.get("cargaActiva") : 0L);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("resumenEquipo", resumenEquipo);
        response.put("usuarios", metricasUsuarios);
        response.put("alertasDemora", alertasDemora);
        return response;
    }

    /**
     * Genera el Informe Gerencial por período (7D, 15D, 30D, MES específico o ALL)
     * incluyendo comparativa con período anterior y bloque completo de Subsidios.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> getInformeGerencial(String periodo, String mes) {
        String pKey = (periodo != null && !periodo.isBlank()) ? periodo.trim().toUpperCase() : "30D";
        LocalDate hoy = LocalDate.now();
        LocalDate desde;
        LocalDate hasta;
        LocalDate desdeAnt = null;
        LocalDate hastaAnt = null;
        String etiqueta;

        switch (pKey) {
            case "7D":
                hasta = hoy;
                desde = hoy.minusDays(6);
                hastaAnt = desde.minusDays(1);
                desdeAnt = hastaAnt.minusDays(6);
                etiqueta = "Última semana (7 días)";
                break;
            case "15D":
                hasta = hoy;
                desde = hoy.minusDays(14);
                hastaAnt = desde.minusDays(1);
                desdeAnt = hastaAnt.minusDays(14);
                etiqueta = "Últimos 15 días";
                break;
            case "MES":
                YearMonth ym;
                try {
                    ym = (mes != null && !mes.isBlank()) ? YearMonth.parse(mes.trim()) : YearMonth.from(hoy);
                } catch (Exception e) {
                    ym = YearMonth.from(hoy);
                }
                desde = ym.atDay(1);
                hasta = ym.atEndOfMonth();
                YearMonth ymAnt = ym.minusMonths(1);
                desdeAnt = ymAnt.atDay(1);
                hastaAnt = ymAnt.atEndOfMonth();
                etiqueta = "Informe Mensual (" + ym.format(DateTimeFormatter.ofPattern("MM/yyyy")) + ")";
                break;
            case "ALL":
                desde = null;
                hasta = null;
                etiqueta = "Histórico Completo";
                break;
            case "30D":
            default:
                pKey = "30D";
                hasta = hoy;
                desde = hoy.minusDays(29);
                hastaAnt = desde.minusDays(1);
                desdeAnt = hastaAnt.minusDays(29);
                etiqueta = "Último mes (30 días)";
                break;
        }

        List<Solicitud> todas = solicitudRepository.findAll();

        final LocalDate fDesde = desde;
        final LocalDate fHasta = hasta;
        List<Solicitud> enPeriodo = todas.stream()
                .filter(s -> estaEnRango(s.getEntryDate(), fDesde, fHasta))
                .sorted(Comparator.comparing(Solicitud::getEntryDate, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Solicitud::getId, Comparator.reverseOrder()))
                .collect(Collectors.toList());

        final LocalDate fDesdeAnt = desdeAnt;
        final LocalDate fHastaAnt = hastaAnt;
        List<Solicitud> enPeriodoAnterior = (fDesdeAnt != null && fHastaAnt != null)
                ? todas.stream().filter(s -> estaEnRango(s.getEntryDate(), fDesdeAnt, fHastaAnt)).collect(Collectors.toList())
                : Collections.emptyList();

        // 1. Resumen General
        long ingresadas = enPeriodo.size();
        long ingresadasAnt = enPeriodoAnterior.size();
        long resueltas = enPeriodo.stream().filter(s -> esCompletada(s.getStatus())).count();
        long resueltasAnt = enPeriodoAnterior.stream().filter(s -> esCompletada(s.getStatus())).count();
        long pendientes = enPeriodo.stream().filter(s -> "pendiente".equalsIgnoreCase(safeTrim(s.getStatus()))).count();
        long enProceso = enPeriodo.stream().filter(s -> "en proceso".equalsIgnoreCase(safeTrim(s.getStatus()))).count();
        long enResolucion = enPeriodo.stream().filter(s -> "en resolucion".equalsIgnoreCase(safeTrim(s.getStatus()))).count();
        long consideracion = enPeriodo.stream().filter(s -> "consideracion".equalsIgnoreCase(safeTrim(s.getStatus()))).count();
        long rechazadas = enPeriodo.stream().filter(s -> esRechazada(s.getStatus())).count();

        double tasaResolucion = ingresadas > 0 ? Math.round((resueltas * 1000.0) / ingresadas) / 10.0 : 0.0;
        List<Long> tiemposPeriodo = new ArrayList<>();
        enPeriodo.stream().filter(s -> esCompletada(s.getStatus())).forEach(s -> agregarTiempoResolucion(s, tiemposPeriodo));
        double promedioDias = tiemposPeriodo.isEmpty()
                ? 0.0
                : Math.round(tiemposPeriodo.stream().mapToLong(Long::longValue).average().orElse(0.0) * 10.0) / 10.0;

        Map<String, Long> porCategoria = new LinkedHashMap<>();
        porCategoria.put("Subsidios", 0L);
        porCategoria.put("Agenda", 0L);
        porCategoria.put("Declaración de Interés", 0L);
        porCategoria.put("Otros", 0L);

        Map<String, Long> porOrigen = new LinkedHashMap<>();
        for (Solicitud s : enPeriodo) {
            String cat = clasificarCategoriaPrincipal(s);
            porCategoria.merge(cat, 1L, Long::sum);
            String orig = (s.getOrigin() != null && !s.getOrigin().isBlank()) ? s.getOrigin().trim() : "Sin especificar";
            porOrigen.merge(orig, 1L, Long::sum);
        }

        Map<String, Object> resumenGeneral = new LinkedHashMap<>();
        resumenGeneral.put("ingresadas", ingresadas);
        resumenGeneral.put("ingresadasAnterior", ingresadasAnt);
        resumenGeneral.put("variacionIngresadasPct", calcularVariacionPct(ingresadas, ingresadasAnt));
        resumenGeneral.put("resueltas", resueltas);
        resumenGeneral.put("resueltasAnterior", resueltasAnt);
        resumenGeneral.put("variacionResueltasPct", calcularVariacionPct(resueltas, resueltasAnt));
        resumenGeneral.put("tasaResolucionPct", tasaResolucion);
        resumenGeneral.put("backlogNeto", ingresadas - resueltas - rechazadas);
        resumenGeneral.put("pendientes", pendientes);
        resumenGeneral.put("enProceso", enProceso);
        resumenGeneral.put("enResolucion", enResolucion);
        resumenGeneral.put("consideracion", consideracion);
        resumenGeneral.put("rechazadas", rechazadas);
        resumenGeneral.put("promedioDiasResolucion", promedioDias);
        resumenGeneral.put("porCategoria", mapToChartList(porCategoria, "categoria", "cantidad"));
        resumenGeneral.put("porOrigen", mapToChartList(porOrigen, "origen", "cantidad"));

        // 2. Bloque Gerencial de Subsidios
        List<Solicitud> subsidios = enPeriodo.stream()
                .filter(this::esSubsidio)
                .collect(Collectors.toList());

        Map<String, Object> informeSubsidios = buildInformeSubsidios(subsidios);

        Map<String, Object> periodoInfo = new LinkedHashMap<>();
        periodoInfo.put("periodo", pKey);
        periodoInfo.put("etiqueta", etiqueta);
        periodoInfo.put("fechaDesde", desde != null ? desde.toString() : null);
        periodoInfo.put("fechaHasta", hasta != null ? hasta.toString() : null);
        periodoInfo.put("fechaDesdeAnterior", desdeAnt != null ? desdeAnt.toString() : null);
        periodoInfo.put("fechaHastaAnterior", hastaAnt != null ? hastaAnt.toString() : null);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("periodoInfo", periodoInfo);
        response.put("resumenGeneral", resumenGeneral);
        response.put("informeSubsidios", informeSubsidios);
        response.put("solicitudesPeriodo", enPeriodo.stream().map(this::toSolicitudResumen).collect(Collectors.toList()));
        return response;
    }

    // ===================== HELPERS PRIVADOS =====================

    private Map<String, Object> buildResumenSolicitudes(List<Solicitud> solicitudes) {
        long total = solicitudes.size();
        long completadas = 0, enCurso = 0, pendientes = 0, rechazadas = 0;

        long subTotal = 0, subAprobados = 0, subPendientes = 0, subRechazados = 0, subDinero = 0, subEspecie = 0;
        BigDecimal subMontoOtorgado = BigDecimal.ZERO;

        long agTotal = 0, agRealizadas = 0, agPendientes = 0, agRechazadas = 0;
        long decTotal = 0, decAprobadas = 0, decPendientes = 0, decRechazadas = 0;
        long otrosTotal = 0, otrosResueltos = 0, otrosPendientes = 0, otrosRechazados = 0;

        for (Solicitud s : solicitudes) {
            String st = safeTrim(s.getStatus()).toLowerCase();
            if ("completadas".equals(st)) completadas++;
            else if ("rechazada".equals(st) || "cancelada".equals(st)) rechazadas++;
            else if ("pendiente".equals(st)) pendientes++;
            else enCurso++;

            boolean tocado = false;

            if (esSubsidio(s)) {
                tocado = true;
                subTotal++;
                if (esCompletada(st)) {
                    subAprobados++;
                    if (s.getAmount() != null) subMontoOtorgado = subMontoOtorgado.add(s.getAmount());
                } else if (esRechazada(st)) {
                    subRechazados++;
                } else {
                    subPendientes++;
                }
                String tipoSub = resolveTipoSubsidio(s).toLowerCase();
                if (tipoSub.contains("especie")) subEspecie++;
                else subDinero++;
            }

            if (esAgenda(s)) {
                tocado = true;
                agTotal++;
                if (esAgendaRealizada(s)) agRealizadas++;
                else if (esRechazada(st)) agRechazadas++;
                else agPendientes++;
            }

            if (esDeclaracion(s)) {
                tocado = true;
                decTotal++;
                if (esCompletada(st) || tieneResolucionAprobada(s, "DECLARACION")) decAprobadas++;
                else if (esRechazada(st)) decRechazadas++;
                else decPendientes++;
            }

            if (!tocado) {
                otrosTotal++;
                if (esCompletada(st)) otrosResueltos++;
                else if (esRechazada(st)) otrosRechazados++;
                else otrosPendientes++;
            }
        }

        Map<String, Object> subsidiosMap = new LinkedHashMap<>();
        subsidiosMap.put("total", subTotal);
        subsidiosMap.put("aprobados", subAprobados);
        subsidiosMap.put("pendientes", subPendientes);
        subsidiosMap.put("enCurso", subPendientes);
        subsidiosMap.put("rechazados", subRechazados);
        subsidiosMap.put("montoTotalOtorgado", subMontoOtorgado);
        subsidiosMap.put("enDinero", subDinero);
        subsidiosMap.put("enEspecie", subEspecie);

        Map<String, Object> agendaMap = new LinkedHashMap<>();
        agendaMap.put("total", agTotal);
        agendaMap.put("realizadas", agRealizadas);
        agendaMap.put("pendientes", agPendientes);
        agendaMap.put("enCurso", agPendientes);
        agendaMap.put("rechazadas", agRechazadas);

        Map<String, Object> decMap = new LinkedHashMap<>();
        decMap.put("total", decTotal);
        decMap.put("aprobadas", decAprobadas);
        decMap.put("pendientes", decPendientes);
        decMap.put("enCurso", decPendientes);
        decMap.put("rechazadas", decRechazadas);

        Map<String, Object> otrosMap = new LinkedHashMap<>();
        otrosMap.put("total", otrosTotal);
        otrosMap.put("resueltos", otrosResueltos);
        otrosMap.put("pendientes", otrosPendientes);
        otrosMap.put("enCurso", otrosPendientes);
        otrosMap.put("rechazados", otrosRechazados);

        Map<String, Object> resumen = new LinkedHashMap<>();
        resumen.put("totalSolicitudes", total);
        resumen.put("completadas", completadas);
        resumen.put("enCurso", enCurso);
        resumen.put("pendientes", pendientes);
        resumen.put("rechazadas", rechazadas);
        resumen.put("subsidios", subsidiosMap);
        resumen.put("agenda", agendaMap);
        resumen.put("declaracionesInteres", decMap);
        resumen.put("otros", otrosMap);
        return resumen;
    }

    private Map<String, Object> buildInformeSubsidios(List<Solicitud> subsidios) {
        long cantidadSubsidios = subsidios.size();
        long aprobados = 0, enCurso = 0, rechazados = 0;
        BigDecimal montoTotalOtorgado = BigDecimal.ZERO;
        BigDecimal montoSolicitadoTotal = BigDecimal.ZERO;
        Set<Long> beneficiariosUnicos = new HashSet<>();

        Map<String, long[]> tiposBenCant = new LinkedHashMap<>();
        Map<String, BigDecimal> tiposBenMonto = new LinkedHashMap<>();
        for (String t : List.of("Personal", "Institucional", "Otros")) {
            tiposBenCant.put(t, new long[]{0L});
            tiposBenMonto.put(t, BigDecimal.ZERO);
        }

        Map<String, long[]> porTipoSubCant = new LinkedHashMap<>();
        Map<String, BigDecimal> porTipoSubMonto = new LinkedHashMap<>();

        Map<String, long[]> porLocCant = new LinkedHashMap<>();
        Map<String, BigDecimal> porLocMonto = new LinkedHashMap<>();

        Map<String, long[]> porBarrioCant = new LinkedHashMap<>();
        Map<String, BigDecimal> porBarrioMonto = new LinkedHashMap<>();
        Map<String, String> porBarrioLabel = new LinkedHashMap<>();

        Map<String, long[]> porProvCant = new LinkedHashMap<>();
        Map<String, BigDecimal> porProvMonto = new LinkedHashMap<>();

        Map<Long, Map<String, Object>> mayoresMap = new HashMap<>();

        for (Solicitud s : subsidios) {
            BigDecimal monto = s.getAmount() != null ? s.getAmount() : BigDecimal.ZERO;
            montoSolicitadoTotal = montoSolicitadoTotal.add(monto);

            boolean aprobada = esCompletada(s.getStatus());
            if (aprobada) {
                aprobados++;
                montoTotalOtorgado = montoTotalOtorgado.add(monto);
            } else if (esRechazada(s.getStatus())) {
                rechazados++;
            } else {
                enCurso++;
            }

            BigDecimal montoEfectivo = aprobada ? monto : BigDecimal.ZERO;

            // Beneficiario y tipo de beneficiario
            String tipoBen = "Otros";
            if (s.getPerson() != null && s.getPerson().getId() != null) {
                beneficiariosUnicos.add(s.getPerson().getId());
                tipoBen = normalizarTipoBeneficiario(s.getPerson().getType());

                Long pid = s.getPerson().getId();
                Map<String, Object> bEntry = mayoresMap.computeIfAbsent(pid, k -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("personId", pid);
                    m.put("nombre", s.getPerson().getName());
                    m.put("tipo", normalizarTipoBeneficiario(s.getPerson().getType()));
                    m.put("dni", s.getPerson().getDni() != null ? s.getPerson().getDni() : "-");
                    m.put("localidad", resolveLocationName(s.getLocation()));
                    m.put("cantidadSubsidios", 0L);
                    m.put("aprobados", 0L);
                    m.put("montoTotal", BigDecimal.ZERO);
                    return m;
                });
                bEntry.put("cantidadSubsidios", (long) bEntry.get("cantidadSubsidios") + 1L);
                if (aprobada) {
                    bEntry.put("aprobados", (long) bEntry.get("aprobados") + 1L);
                    bEntry.put("montoTotal", ((BigDecimal) bEntry.get("montoTotal")).add(monto));
                }
            }
            tiposBenCant.get(tipoBen)[0]++;
            tiposBenMonto.put(tipoBen, tiposBenMonto.get(tipoBen).add(montoEfectivo));

            // Tipo de subsidio
            String tipoSub = resolveTipoSubsidio(s);
            porTipoSubCant.computeIfAbsent(tipoSub, k -> new long[]{0L})[0]++;
            porTipoSubMonto.merge(tipoSub, montoEfectivo, BigDecimal::add);

            // Localidad y Barrio
            String locName = resolveLocationName(s.getLocation());
            porLocCant.computeIfAbsent(locName, k -> new long[]{0L})[0]++;
            porLocMonto.merge(locName, montoEfectivo, BigDecimal::add);

            String barrioName = resolveBarrioName(s);
            if (barrioName != null && !barrioName.isBlank() && !"-".equals(barrioName)) {
                // Agrupar sin distinguir mayúsculas/minúsculas para evitar duplicados como "otro" y "Otro"
                String barrioKey = barrioName.toLowerCase(Locale.ROOT);
                porBarrioLabel.merge(barrioKey, barrioName, (actual, nueva) ->
                        actual.equals(actual.toLowerCase(Locale.ROOT)) && !nueva.equals(nueva.toLowerCase(Locale.ROOT))
                                ? nueva : actual);
                porBarrioCant.computeIfAbsent(barrioKey, k -> new long[]{0L})[0]++;
                porBarrioMonto.merge(barrioKey, montoEfectivo, BigDecimal::add);
            }

            // Proveedor / Canal (¿Por dónde? o atributo Proveedor en JSON)
            String proveedor = resolveProveedor(s);
            porProvCant.computeIfAbsent(proveedor, k -> new long[]{0L})[0]++;
            porProvMonto.merge(proveedor, montoEfectivo, BigDecimal::add);
        }

        BigDecimal montoPromedio = aprobados > 0
                ? montoTotalOtorgado.divide(BigDecimal.valueOf(aprobados), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;

        List<Map<String, Object>> tiposBeneficiarioList = new ArrayList<>();
        for (String key : tiposBenCant.keySet()) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("tipo", key);
            row.put("cantidad", tiposBenCant.get(key)[0]);
            row.put("monto", tiposBenMonto.get(key));
            tiposBeneficiarioList.add(row);
        }

        List<Map<String, Object>> mayoresBeneficiarios = mayoresMap.values().stream()
                .sorted((a, b) -> {
                    int cmpMonto = ((BigDecimal) b.get("montoTotal")).compareTo((BigDecimal) a.get("montoTotal"));
                    if (cmpMonto != 0) return cmpMonto;
                    return Long.compare((long) b.get("cantidadSubsidios"), (long) a.get("cantidadSubsidios"));
                })
                .limit(15)
                .collect(Collectors.toList());

        Map<String, long[]> porBarrioCantFinal = new LinkedHashMap<>();
        Map<String, BigDecimal> porBarrioMontoFinal = new LinkedHashMap<>();
        for (Map.Entry<String, String> entry : porBarrioLabel.entrySet()) {
            String key = entry.getKey();
            String label = entry.getValue();
            porBarrioCantFinal.put(label, porBarrioCant.get(key));
            porBarrioMontoFinal.put(label, porBarrioMonto.getOrDefault(key, BigDecimal.ZERO));
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("cantidadSubsidios", cantidadSubsidios);
        result.put("aprobados", aprobados);
        result.put("enCurso", enCurso);
        result.put("rechazados", rechazados);
        result.put("cantidadBeneficiariosUnicos", beneficiariosUnicos.size());
        result.put("montoTotalOtorgado", montoTotalOtorgado);
        result.put("montoSolicitadoTotal", montoSolicitadoTotal);
        result.put("montoPromedio", montoPromedio);
        result.put("tiposBeneficiario", tiposBeneficiarioList);
        result.put("porTipoSubsidio", buildCantidadMontoList(porTipoSubCant, porTipoSubMonto, "tipo"));
        result.put("porLocalidad", buildCantidadMontoList(porLocCant, porLocMonto, "localidad"));
        result.put("porBarrio", buildCantidadMontoList(porBarrioCantFinal, porBarrioMontoFinal, "barrio"));
        result.put("porProveedor", buildCantidadMontoList(porProvCant, porProvMonto, "proveedor"));
        result.put("mayoresBeneficiarios", mayoresBeneficiarios);
        return result;
    }

    private List<Map<String, Object>> buildCantidadMontoList(
            Map<String, long[]> cantMap, Map<String, BigDecimal> montoMap, String labelKey) {
        return cantMap.entrySet().stream()
                .map(e -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put(labelKey, e.getKey());
                    row.put("cantidad", e.getValue()[0]);
                    row.put("monto", montoMap.getOrDefault(e.getKey(), BigDecimal.ZERO));
                    return row;
                })
                .sorted((a, b) -> {
                    int cmpMonto = ((BigDecimal) b.get("monto")).compareTo((BigDecimal) a.get("monto"));
                    if (cmpMonto != 0) return cmpMonto;
                    return Long.compare((long) b.get("cantidad"), (long) a.get("cantidad"));
                })
                .collect(Collectors.toList());
    }

    private Map<String, Object> toBeneficiarioItem(Person p, long totalSolicitudes) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", p.getId());
        m.put("name", p.getName());
        m.put("dni", p.getDni());
        m.put("type", normalizarTipoBeneficiario(p.getType()));
        m.put("phone", p.getPhone());
        m.put("locationName", resolveLocationName(p.getLocation()));
        m.put("totalSolicitudes", totalSolicitudes);
        return m;
    }

    private Map<String, Object> toSolicitudResumen(Solicitud s) {
        List<String> tiposRes = s.getResolutorAssignments() != null
                ? s.getResolutorAssignments().stream()
                    .map(SolicitudResolutorAssignment::getTipoResolucion)
                    .filter(Objects::nonNull)
                    .distinct()
                    .collect(Collectors.toList())
                : Collections.emptyList();

        List<String> resolutores = s.getResolutorAssignments() != null
                ? s.getResolutorAssignments().stream()
                    .map(SolicitudResolutorAssignment::getResolutor)
                    .filter(Objects::nonNull)
                    .map(this::formatUserName)
                    .distinct()
                    .collect(Collectors.toList())
                : Collections.emptyList();

        boolean flagSub = esSubsidio(s);
        boolean flagAg = esAgenda(s);
        boolean flagDec = esDeclaracion(s);
        boolean flagOtros = !flagSub && !flagAg && !flagDec;
        boolean flagComp = esCompletada(s.getStatus());
        boolean flagRech = esRechazada(s.getStatus());

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.getId());
        m.put("entryDate", s.getEntryDate() != null ? s.getEntryDate().toString() : null);
        m.put("resolutionDate", s.getResolutionDate() != null ? s.getResolutionDate().toString() : null);
        m.put("grantDate", s.getGrantDate() != null ? s.getGrantDate().toString() : null);
        m.put("fechaEvento", s.getFechaEvento() != null ? s.getFechaEvento().toString() : null);
        m.put("status", s.getStatus());
        m.put("type", s.getType());
        m.put("categoria", clasificarCategoriaPrincipal(s));
        m.put("esSubsidio", flagSub);
        m.put("esAgenda", flagAg);
        m.put("esDeclaracion", flagDec);
        m.put("esOtros", flagOtros);
        m.put("esCompletada", flagComp);
        m.put("esRechazada", flagRech);
        m.put("esEnCurso", !flagComp && !flagRech);
        m.put("esAgendaRealizada", flagAg && esAgendaRealizada(s));
        m.put("esDeclaracionAprobada", flagDec && (flagComp || tieneResolucionAprobada(s, "DECLARACION")));
        m.put("tipoSubsidio", flagSub ? resolveTipoSubsidio(s) : null);
        m.put("origin", s.getOrigin());
        m.put("description", s.getDescription());
        m.put("amount", s.getAmount());
        m.put("asistencia", s.getAsistencia());
        m.put("porDonde", s.getPorDonde());
        m.put("proveedor", flagSub ? resolveProveedor(s) : null);
        m.put("beneficiarioId", s.getPerson() != null ? s.getPerson().getId() : null);
        m.put("beneficiarioNombre", s.getPerson() != null ? s.getPerson().getName() : "Sin beneficiario");
        m.put("beneficiarioTipo", s.getPerson() != null ? normalizarTipoBeneficiario(s.getPerson().getType()) : "Otros");
        m.put("beneficiarioDni", s.getPerson() != null ? s.getPerson().getDni() : null);
        m.put("locationName", resolveLocationName(s.getLocation()));
        m.put("barrio", resolveBarrioName(s));
        m.put("responsableNombre", s.getResponsable() != null ? formatUserName(s.getResponsable()) : "Sin asignar");
        m.put("tiposResolucion", tiposRes);
        m.put("resolutores", resolutores);
        return m;
    }

    private boolean esSubsidio(Solicitud s) {
        if (s.getType() != null && s.getType().toUpperCase().contains("SUBSIDIO")) return true;
        if (s.getResolutorAssignments() != null) {
            return s.getResolutorAssignments().stream()
                    .anyMatch(a -> a.getTipoResolucion() != null && a.getTipoResolucion().toUpperCase().contains("SUBSIDIO"));
        }
        return false;
    }

    private boolean esAgenda(Solicitud s) {
        if (s.getType() != null && s.getType().toUpperCase().contains("AGENDA")) return true;
        if (s.getResolutorAssignments() != null) {
            return s.getResolutorAssignments().stream()
                    .anyMatch(a -> a.getTipoResolucion() != null && a.getTipoResolucion().toUpperCase().contains("AGENDA"));
        }
        return false;
    }

    private boolean esDeclaracion(Solicitud s) {
        if (s.getType() != null && s.getType().toUpperCase().contains("DECLARAC")) return true;
        if (s.getResolutorAssignments() != null) {
            return s.getResolutorAssignments().stream()
                    .anyMatch(a -> a.getTipoResolucion() != null && a.getTipoResolucion().toUpperCase().contains("DECLARAC"));
        }
        return false;
    }

    private boolean esAgendaRealizada(Solicitud s) {
        if (esCompletada(s.getStatus())) return true;
        if (tieneResolucionAprobada(s, "AGENDA")) return true;
        return s.getAsistencia() != null && !s.getAsistencia().isBlank();
    }

    private boolean tieneResolucionAprobada(Solicitud s, String keyword) {
        if (s.getResolutorAssignments() == null) return false;
        String kw = keyword.toUpperCase();
        return s.getResolutorAssignments().stream()
                .anyMatch(a -> a.getTipoResolucion() != null
                        && a.getTipoResolucion().toUpperCase().contains(kw)
                        && Boolean.TRUE.equals(a.getApproved()));
    }

    private String clasificarCategoriaPrincipal(Solicitud s) {
        if (esSubsidio(s)) return "Subsidios";
        if (esAgenda(s)) return "Agenda";
        if (esDeclaracion(s)) return "Declaración de Interés";
        return "Otros";
    }

    private String resolveTipoSubsidio(Solicitud s) {
        if (s.getResolutorAssignments() != null) {
            for (SolicitudResolutorAssignment a : s.getResolutorAssignments()) {
                if (a.getTipoResolucion() != null && a.getTipoResolucion().toUpperCase().contains("SUBSIDIO")) {
                    Map<String, Object> det = parseJsonDetalle(a.getDetalle());
                    Object tp = det.get("Tipo de pedido");
                    if (tp != null && !tp.toString().isBlank()) {
                        return tp.toString().trim();
                    }
                    if (a.getTipoResolucion().toUpperCase().contains("ESPECIE")) {
                        return "Institucional en especie";
                    }
                }
            }
        }
        if (s.getSubsidioType() != null && !s.getSubsidioType().isBlank()) {
            return s.getSubsidioType().trim();
        }
        if (s.getPerson() != null && "Personal".equalsIgnoreCase(normalizarTipoBeneficiario(s.getPerson().getType()))) {
            return "Personal";
        }
        return "Institucional en dinero";
    }

    /**
     * Determina si un subsidio corresponde a la modalidad "en especie"
     * (por asignación de resolución, tipo principal o atributo "Tipo de pedido").
     */
    private boolean esSubsidioEnEspecie(Solicitud s) {
        if (s.getResolutorAssignments() != null) {
            boolean hasEspecie = s.getResolutorAssignments().stream()
                    .anyMatch(a -> a.getTipoResolucion() != null && a.getTipoResolucion().toUpperCase().contains("ESPECIE"));
            if (hasEspecie) return true;
        }
        if (s.getType() != null && s.getType().toUpperCase().contains("ESPECIE")) return true;
        String tipoSub = resolveTipoSubsidio(s);
        return tipoSub != null && tipoSub.toLowerCase(Locale.ROOT).contains("especie");
    }

    private String resolveProveedor(Solicitud s) {
        if (s.getResolutorAssignments() != null) {
            for (SolicitudResolutorAssignment a : s.getResolutorAssignments()) {
                Map<String, Object> det = parseJsonDetalle(a.getDetalle());
                for (Map.Entry<String, Object> e : det.entrySet()) {
                    if (e.getKey() != null && e.getKey().toLowerCase().contains("proveedor")
                            && e.getValue() != null && !e.getValue().toString().isBlank()) {
                        return e.getValue().toString().trim();
                    }
                }
            }
        }
        if (s.getPorDonde() != null && !s.getPorDonde().isBlank()) {
            return s.getPorDonde().trim();
        }
        // Diferenciar subsidios en especie de subsidios en dinero sin canal informado para evitar ambigüedad
        return esSubsidioEnEspecie(s) ? "Subsidio en especie" : "Subsidio en dinero (sin especificar)";
    }

    private Map<String, Object> parseJsonDetalle(String detalle) {
        if (detalle == null || detalle.isBlank()) return Collections.emptyMap();
        try {
            return objectMapper.readValue(detalle, new TypeReference<Map<String, Object>>() {});
        } catch (Exception e) {
            return Collections.emptyMap();
        }
    }

    private String normalizarTipoBeneficiario(String rawType) {
        if (rawType == null || rawType.isBlank()) return "Otros";
        String t = rawType.trim().toLowerCase();
        if (t.contains("personal") || t.contains("individual") || t.contains("persona")) return "Personal";
        if (t.contains("instituc") || t.contains("institution") || t.contains("gob") || t.contains("club") || t.contains("escuela")) {
            return "Institucional";
        }
        return "Otros";
    }

    private boolean perteneceALocalidad(Location loc, Long locationId) {
        if (loc == null || locationId == null) return false;
        if (locationId.equals(loc.getId())) return true;
        return loc.getParent() != null && locationId.equals(loc.getParent().getId());
    }

    private String resolveLocationName(Location loc) {
        if (loc == null) return "Sin Localidad";
        if ("NEIGHBORHOOD".equalsIgnoreCase(loc.getType()) && loc.getParent() != null) {
            return loc.getParent().getName();
        }
        return loc.getName() != null ? loc.getName() : "Sin Localidad";
    }

    private String resolveBarrioName(Solicitud s) {
        String raw = null;
        if (s.getLocation() != null && "NEIGHBORHOOD".equalsIgnoreCase(s.getLocation().getType())) {
            raw = s.getLocation().getName();
        } else if (s.getBarrio() != null && !s.getBarrio().isBlank()) {
            raw = s.getBarrio();
        }
        return normalizarNombreBarrio(raw);
    }

    /**
     * Normaliza el nombre de un barrio limpiando espacios redundantes y unificando
     * cualquier variante histórica de "Otro" o "No identificado" en "No identificado".
     */
    private String normalizarNombreBarrio(String raw) {
        if (raw == null) return "-";
        String limpio = raw.trim().replaceAll("\\s+", " ");
        if (limpio.isEmpty() || "-".equals(limpio)) return "-";
        if ("otro".equalsIgnoreCase(limpio) || "no identificado".equalsIgnoreCase(limpio)) return "No identificado";
        return limpio;
    }

    private String formatUserName(User u) {
        if (u == null) return "-";
        String full = ((u.getFirstName() != null ? u.getFirstName() : "") + " " + (u.getLastName() != null ? u.getLastName() : "")).trim();
        return full.isEmpty() ? u.getEmail() : full;
    }

    private boolean esEstadoAbierto(String status) {
        return ESTADOS_ABIERTOS.contains(safeTrim(status).toLowerCase());
    }

    private boolean esCompletada(String status) {
        return "completadas".equalsIgnoreCase(safeTrim(status));
    }

    private boolean esRechazada(String status) {
        String st = safeTrim(status).toLowerCase();
        return "rechazada".equals(st) || "cancelada".equals(st);
    }

    private String safeTrim(String s) {
        return s == null ? "" : s.trim();
    }

    private long calcularDiasAbierta(Solicitud s, LocalDate hoy) {
        if (s.getEntryDate() == null) return 0;
        long d = ChronoUnit.DAYS.between(s.getEntryDate(), hoy);
        return Math.max(0, d);
    }

    private void agregarTiempoResolucion(Solicitud s, List<Long> lista) {
        if (s.getEntryDate() != null && s.getResolutionDate() != null) {
            long dias = ChronoUnit.DAYS.between(s.getEntryDate(), s.getResolutionDate());
            if (dias >= 0) lista.add(dias);
        }
    }

    private boolean estaEnRango(LocalDate fecha, LocalDate desde, LocalDate hasta) {
        if (desde == null && hasta == null) return true;
        if (fecha == null) return false;
        if (desde != null && fecha.isBefore(desde)) return false;
        if (hasta != null && fecha.isAfter(hasta)) return false;
        return true;
    }

    private Double calcularVariacionPct(long actual, long anterior) {
        if (anterior == 0) return actual > 0 ? 100.0 : 0.0;
        return Math.round(((actual - anterior) * 1000.0) / anterior) / 10.0;
    }

    private List<Map<String, Object>> mapToChartList(Map<String, Long> map, String labelKey, String valueKey) {
        return map.entrySet().stream()
                .map(e -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put(labelKey, e.getKey());
                    row.put(valueKey, e.getValue());
                    return row;
                })
                .sorted((a, b) -> Long.compare((long) b.get(valueKey), (long) a.get(valueKey)))
                .collect(Collectors.toList());
    }
}
