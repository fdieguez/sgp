package com.sgp.backend.controller;

import com.sgp.backend.entity.DocumentoAdjunto;
import com.sgp.backend.entity.Solicitud;
import com.sgp.backend.entity.User;
import com.sgp.backend.repository.DocumentoAdjuntoRepository;
import com.sgp.backend.repository.SolicitudRepository;
import com.sgp.backend.repository.UserRepository;
import com.sgp.backend.service.FileService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/solicitudes")
public class DocumentoAdjuntoController {

    /**
     * Mapa de respaldo de tipos MIME por extensión para garantizar una previsualización
     * y descarga consistente incluso si el navegador original cargó un Content-Type genérico.
     */
    private static final Map<String, String> MEDIA_TYPES_BY_EXTENSION = Map.ofEntries(
            Map.entry("pdf", "application/pdf"),
            Map.entry("png", "image/png"),
            Map.entry("jpg", "image/jpeg"),
            Map.entry("jpeg", "image/jpeg"),
            Map.entry("gif", "image/gif"),
            Map.entry("webp", "image/webp"),
            Map.entry("txt", "text/plain"),
            Map.entry("csv", "text/csv"),
            Map.entry("xls", "application/vnd.ms-excel"),
            Map.entry("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            Map.entry("doc", "application/msword"),
            Map.entry("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    );

    /**
     * Mapa inverso para asignar una extensión de respaldo cuando el nombre almacenado carece de ella.
     */
    private static final Map<String, String> EXTENSION_BY_MEDIA_TYPE = Map.ofEntries(
            Map.entry("application/pdf", "pdf"),
            Map.entry("image/png", "png"),
            Map.entry("image/jpeg", "jpg"),
            Map.entry("image/gif", "gif"),
            Map.entry("image/webp", "webp"),
            Map.entry("text/plain", "txt"),
            Map.entry("text/csv", "csv"),
            Map.entry("application/vnd.ms-excel", "xls"),
            Map.entry("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"),
            Map.entry("application/msword", "doc"),
            Map.entry("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx")
    );

    private final DocumentoAdjuntoRepository documentoAdjuntoRepository;
    private final SolicitudRepository solicitudRepository;
    private final UserRepository userRepository;
    private final FileService fileService;

    @Value("${sgp.attachments.max-size-mb:10}")
    private long maxSizeMb;

    @Value("${sgp.attachments.allowed-extensions:pdf,png,jpg,jpeg,xls,xlsx,csv,doc,docx,txt}")
    private String allowedExtensionsCsv;

    public DocumentoAdjuntoController(
            DocumentoAdjuntoRepository documentoAdjuntoRepository,
            SolicitudRepository solicitudRepository,
            UserRepository userRepository,
            FileService fileService) {
        this.documentoAdjuntoRepository = documentoAdjuntoRepository;
        this.solicitudRepository = solicitudRepository;
        this.userRepository = userRepository;
        this.fileService = fileService;
    }

    @PostMapping("/{solicitudId}/adjuntos")
    @org.springframework.security.access.prepost.PreAuthorize("hasAnyRole('ADMINISTRADOR', 'RESOLUTOR', 'RESPONSABLE', 'OPERADOR')")
    public ResponseEntity<?> uploadFile(@PathVariable Long solicitudId, @RequestParam("file") MultipartFile file) {
        Solicitud solicitud = solicitudRepository.findById(solicitudId)
                .orElseThrow(() -> new RuntimeException("Solicitud no encontrada"));

        // 1. Validar Tamaño del Archivo
        long maxSizeBytes = maxSizeMb * 1024 * 1024;
        if (file.getSize() > maxSizeBytes) {
            return ResponseEntity.badRequest().body("El archivo supera el límite de tamaño permitido de " + maxSizeMb + " MB.");
        }

        // 2. Validar Extensión del Archivo
        String originalName = file.getOriginalFilename();
        if (originalName == null || !originalName.contains(".")) {
            return ResponseEntity.badRequest().body("El archivo no tiene una extensión válida.");
        }

        String extension = originalName.substring(originalName.lastIndexOf(".") + 1).toLowerCase();
        List<String> allowedList = Arrays.asList(allowedExtensionsCsv.split(","));
        boolean isAllowed = allowedList.stream().anyMatch(ext -> ext.trim().equalsIgnoreCase(extension));
        if (!isAllowed) {
            return ResponseEntity.badRequest().body("Extensión de archivo no permitida. Las permitidas son: " + allowedExtensionsCsv);
        }

        User currentUser = null;
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated() && !auth.getName().equals("anonymousUser")) {
            currentUser = userRepository.findByEmail(auth.getName()).orElse(null);
        }

        String fileName = fileService.storeFile(file);

        // Normalizar el Content-Type si el cliente envió un tipo nulo o genérico
        String storedContentType = file.getContentType();
        if (storedContentType == null || storedContentType.isBlank()
                || MediaType.APPLICATION_OCTET_STREAM_VALUE.equalsIgnoreCase(storedContentType)) {
            storedContentType = MEDIA_TYPES_BY_EXTENSION.getOrDefault(extension, MediaType.APPLICATION_OCTET_STREAM_VALUE);
        }

        DocumentoAdjunto adjunto = DocumentoAdjunto.builder()
                .fileName(fileName)
                .originalFileName(file.getOriginalFilename())
                .contentType(storedContentType)
                .size(file.getSize())
                .solicitud(solicitud)
                .uploadedBy(currentUser)
                .uploadedAt(LocalDateTime.now())
                .build();

        return ResponseEntity.ok(documentoAdjuntoRepository.save(adjunto));
    }

    @GetMapping("/{solicitudId}/adjuntos")
    @org.springframework.security.access.prepost.PreAuthorize("hasAnyRole('ADMINISTRADOR', 'RESOLUTOR', 'RESPONSABLE', 'DISTRIBUIDOR', 'LECTOR', 'OPERADOR', 'AUDITOR')")
    public ResponseEntity<List<DocumentoAdjunto>> getAdjuntos(@PathVariable Long solicitudId) {
        return ResponseEntity.ok(documentoAdjuntoRepository.findBySolicitudIdOrderByUploadedAtDesc(solicitudId));
    }

    @GetMapping("/adjuntos/{adjuntoId}/download")
    @org.springframework.security.access.prepost.PreAuthorize("hasAnyRole('ADMINISTRADOR', 'RESOLUTOR', 'RESPONSABLE', 'DISTRIBUIDOR', 'LECTOR', 'OPERADOR', 'AUDITOR')")
    public ResponseEntity<?> downloadFile(@PathVariable Long adjuntoId) {
        return buildFileResponse(adjuntoId, false);
    }

    @GetMapping("/adjuntos/{adjuntoId}/view")
    @org.springframework.security.access.prepost.PreAuthorize("hasAnyRole('ADMINISTRADOR', 'RESOLUTOR', 'RESPONSABLE', 'DISTRIBUIDOR', 'LECTOR', 'OPERADOR', 'AUDITOR')")
    public ResponseEntity<?> viewFileInline(@PathVariable Long adjuntoId) {
        return buildFileResponse(adjuntoId, true);
    }

    @DeleteMapping("/adjuntos/{adjuntoId}")
    public ResponseEntity<Void> deleteAdjunto(@PathVariable Long adjuntoId) {
        java.util.Optional<DocumentoAdjunto> optionalAdjunto = documentoAdjuntoRepository.findById(adjuntoId);
        if (optionalAdjunto.isPresent()) {
            DocumentoAdjunto adjunto = optionalAdjunto.get();
            try {
                fileService.deleteFile(adjunto.getFileName());
            } catch (Exception e) {
                System.err.println("Advertencia al borrar archivo del disco: " + e.getMessage());
            }
            documentoAdjuntoRepository.delete(adjunto);
        }
        return ResponseEntity.ok().build();
    }

    /**
     * Construye la respuesta HTTP de descarga o visualización inline asegurando
     * Content-Type correcto y cabecera Content-Disposition codificada en UTF-8 (RFC 5987).
     */
    private ResponseEntity<?> buildFileResponse(Long adjuntoId, boolean inline) {
        java.util.Optional<DocumentoAdjunto> optionalAdjunto = documentoAdjuntoRepository.findById(adjuntoId);
        if (optionalAdjunto.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body("El archivo adjunto solicitado no existe o fue eliminado.");
        }
        DocumentoAdjunto adjunto = optionalAdjunto.get();

        try {
            Resource resource = fileService.loadFileAsResource(adjunto.getFileName());
            MediaType mediaType = resolveMediaType(adjunto);
            String downloadFileName = resolveFileName(adjunto, mediaType);

            ContentDisposition contentDisposition = ContentDisposition.builder(inline ? "inline" : "attachment")
                    .filename(downloadFileName, StandardCharsets.UTF_8)
                    .build();

            return ResponseEntity.ok()
                    .contentType(mediaType)
                    .header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition.toString())
                    .body(resource);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body("El archivo físico asociado a esta solicitud no existe o no pudo ser recuperado del almacenamiento.");
        }
    }

    /**
     * Determina el MediaType real del archivo priorizando la extensión conocida cuando
     * el valor guardado en base de datos es nulo, inválido o genérico (octet-stream).
     */
    private MediaType resolveMediaType(DocumentoAdjunto adjunto) {
        String extension = extractExtension(adjunto.getOriginalFileName());
        if (extension == null) {
            extension = extractExtension(adjunto.getFileName());
        }

        String rawContentType = adjunto.getContentType();
        if (rawContentType != null && !rawContentType.isBlank()
                && !MediaType.APPLICATION_OCTET_STREAM_VALUE.equalsIgnoreCase(rawContentType.trim())) {
            try {
                return MediaType.parseMediaType(rawContentType.trim());
            } catch (Exception ignored) {
                // Si el Content-Type guardado está corrupto, se recurre al mapa por extensión
            }
        }

        if (extension != null && MEDIA_TYPES_BY_EXTENSION.containsKey(extension)) {
            return MediaType.parseMediaType(MEDIA_TYPES_BY_EXTENSION.get(extension));
        }
        return MediaType.APPLICATION_OCTET_STREAM;
    }

    /**
     * Resuelve el nombre visible del archivo garantizando que conserve una extensión válida.
     */
    private String resolveFileName(DocumentoAdjunto adjunto, MediaType mediaType) {
        String candidate = adjunto.getOriginalFileName();
        if (candidate == null || candidate.isBlank()) {
            candidate = adjunto.getFileName();
        }
        if (candidate == null || candidate.isBlank()) {
            candidate = "adjunto-" + adjunto.getId();
        }
        candidate = candidate.trim().replace("\"", "");

        if (!candidate.contains(".")) {
            String mimeKey = mediaType.getType() + "/" + mediaType.getSubtype();
            String ext = EXTENSION_BY_MEDIA_TYPE.get(mimeKey.toLowerCase());
            if (ext != null) {
                candidate = candidate + "." + ext;
            }
        }
        return candidate;
    }

    private String extractExtension(String name) {
        if (name == null || !name.contains(".")) {
            return null;
        }
        int idx = name.lastIndexOf('.');
        if (idx < 0 || idx == name.length() - 1) {
            return null;
        }
        return name.substring(idx + 1).trim().toLowerCase();
    }
}
