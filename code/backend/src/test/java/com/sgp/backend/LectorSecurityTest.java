package com.sgp.backend;

import com.sgp.backend.security.JwtUtils;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Pruebas de integración de seguridad para el rol LECTOR.
 * Verifica que el rol LECTOR conserve acceso a la visualización y descarga de documentos adjuntos
 * y a su propio perfil, pero reciba 403 Forbidden en solicitudes, proyectos y notificaciones.
 */
@SpringBootTest
@AutoConfigureMockMvc
public class LectorSecurityTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtils jwtUtils;

    @Test
    public void lectorPuedeAccederADocumentosYPerfilPeroNoASolicitudes() throws Exception {
        String lectorToken = "Bearer " + jwtUtils.generateToken("auditor.sheets@gmail.com");

        // 1. Endpoints que DEBEN seguir funcionando para LECTOR (sin 403)
        mockMvc.perform(get("/api/users/me").header("Authorization", lectorToken))
                .andExpect(status().isOk());

        // Para un adjunto inexistente debe llegar al controlador y devolver 404 (no 403)
        mockMvc.perform(get("/api/solicitudes/adjuntos/999999/view").header("Authorization", lectorToken))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/solicitudes/adjuntos/999999/download").header("Authorization", lectorToken))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/solicitudes/999999/adjuntos").header("Authorization", lectorToken))
                .andExpect(status().isOk());

        // 2. Endpoints que DEBEN quedar bloqueados con 403 Forbidden para LECTOR
        mockMvc.perform(get("/api/solicitudes").header("Authorization", lectorToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/solicitudes/1").header("Authorization", lectorToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/projects").header("Authorization", lectorToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/notifications").header("Authorization", lectorToken))
                .andExpect(status().isForbidden());
    }

    @Test
    public void administradorMantieneAccesoNormalASolicitudesYAdjuntos() throws Exception {
        String adminToken = "Bearer " + jwtUtils.generateToken("admin@sgp.com");

        mockMvc.perform(get("/api/solicitudes").header("Authorization", adminToken))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/solicitudes/adjuntos/999999/view").header("Authorization", adminToken))
                .andExpect(status().isNotFound());
    }
}
