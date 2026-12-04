import api from '../config/axios';

/**
 * Servicio HTTP para las consultas especializadas del Panel de Auditoría y Control.
 */
const auditorService = {
    buscarBeneficiarios: async (q) => {
        const res = await api.get('/api/auditor/buscar-beneficiarios', { params: { q } });
        return res.data;
    },

    getResumenBeneficiario: async (personId) => {
        const res = await api.get(`/api/auditor/beneficiario/${personId}`);
        return res.data;
    },

    getResumenLocalidad: async (locationId, barrio = '') => {
        const params = barrio ? { barrio } : {};
        const res = await api.get(`/api/auditor/localidad/${locationId}`, { params });
        return res.data;
    },

    getEquipoYTiempos: async (daysThreshold = 14) => {
        const res = await api.get('/api/auditor/equipo-tiempos', { params: { daysThreshold } });
        return res.data;
    },

    getInformeGerencial: async (periodo = '30D', mes = '') => {
        const params = { periodo };
        if (periodo === 'MES' && mes) params.mes = mes;
        const res = await api.get('/api/auditor/informe-gerencial', { params });
        return res.data;
    },

    getLocations: async () => {
        const res = await api.get('/api/locations');
        return (res.data || []).filter(l => l.type === 'CITY' || l.type === 'LOCALITY');
    },

    getSolicitudById: async (id) => {
        const res = await api.get(`/api/solicitudes/${id}`);
        return res.data;
    }
};

export default auditorService;
