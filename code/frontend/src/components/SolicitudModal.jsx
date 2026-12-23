import { useState, useEffect, useCallback, useRef } from 'react';
import { X, Save, User as UserIcon, MapPin, Clipboard, Phone, DollarSign, Calendar, Users, Plus, Trash2, History, FileText, UploadCloud, Download, ArrowRight, MessageSquare, Check, Eye, LayoutDashboard, UserCheck, AlertTriangle, Lock } from 'lucide-react';
import api from '../config/axios';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';
import TicketSeguimiento from './TicketSeguimiento';
import PersonAutocomplete from './PersonAutocomplete';
import { maskArgentinaPhoneInput, normalizeArgentinaPhone } from '../utils/phoneUtils';
import { canUserTakeSolicitud, parseZones } from '../utils/zoneUtils';

// Función de ayuda para formatear cualquier tipo de fecha a "yyyy-MM-dd" de forma segura
const formatDateISO = (dateVal) => {
    if (!dateVal) return '';
    if (Array.isArray(dateVal)) {
        const [y, m, d] = dateVal;
        const mm = m < 10 ? `0${m}` : m;
        const dd = d < 10 ? `0${d}` : d;
        return `${y}-${mm}-${dd}`;
    }
    if (typeof dateVal === 'string') {
        return dateVal.split('T')[0];
    }
    if (dateVal instanceof Date) {
        return dateVal.toISOString().split('T')[0];
    }
    try {
        return new Date(dateVal).toISOString().split('T')[0];
    } catch (e) {
        return '';
    }
};

// Catálogo de localidades oficiales de respaldo por si la red/API demora al abrir el formulario
const DEFAULT_CITIES = [
    { id: 1, name: "Santa Fe", type: "CITY" },
    { id: 2, name: "Santo Tomé", type: "CITY" },
    { id: 3, name: "Sauce Viejo", type: "CITY" },
    { id: 4, name: "Recreo", type: "CITY" },
    { id: 5, name: "San José del Rincón", type: "CITY" },
    { id: 6, name: "Laguna Paiva", type: "CITY" },
    { id: 7, name: "Monte Vera", type: "CITY" },
    { id: 8, name: "Nelson", type: "CITY" },
    { id: 9, name: "Llambi Campbell", type: "CITY" },
    { id: 10, name: "Candioti", type: "CITY" },
    { id: 11, name: "Emilia", type: "CITY" },
    { id: 12, name: "Arroyo Leyes", type: "CITY" },
    { id: 13, name: "Arroyo Aguiar", type: "CITY" },
    { id: 14, name: "Cabal", type: "CITY" },
    { id: 15, name: "Campo Andino", type: "CITY" },
    { id: 16, name: "Otra", type: "CITY" }
];

export default function SolicitudModal({ isOpen, onClose, onSuccess, initialData, configId, cachedLocations = [], openApproveOnMount = false, initialTab = 'detalles' }) {
    const { user } = useAuth();
    const isResponsable = user?.role === 'RESPONSABLE' || user?.role === 'RESOLUTOR';
    const userZones = parseZones(user?.responsable?.zone || user?.zone);
    const hasMultipleUserZones = isResponsable && userZones.length > 1;
    const isReadOnly = user?.role === 'AUDITOR' || user?.role === 'VEEDOR';
    const canSuggestResolutor = user?.role === 'RESPONSABLE';
    const isResolutor = user?.role === 'RESOLUTOR';
    // Determinar si el usuario actual es un Resolutor con la competencia 'SUBSIDIO'
    const isResolutorSubsidio = user?.role === 'RESOLUTOR' && user?.tiposResolucion?.some(t => (t?.tipo?.toUpperCase() || '').includes('SUBSIDIO'));
    const isResolutorSubsidioDinero = user?.role === 'RESOLUTOR' && user?.tiposResolucion?.some(t => (t?.tipo?.toUpperCase() || '').includes('SUBSIDIO') && (t?.tipo?.toUpperCase() || '').includes('DINERO'));
    const [formData, setFormData] = useState({
        type: 'PEDIDO',
        description: '',
        status: 'pendiente',
        origin: 'Directo de paco',
        tema: '',
        entryDate: new Date().toISOString().split('T')[0],
        person: { name: '', phone: '', dni: '', type: '', subType: '', socialMedia: '' },
        locationName: 'Santa Fe',
        barrio: '',
        direccion: '',
        fechaEvento: '',
        responsableId: '',
        amount: '',
        grantDate: '',
        subsidioType: '',
        resolutionApproved: false,
        assignments: [],
        asistencia: '',
        porDonde: '',
        googleEventId: ''
    });
    // Condición de autorización para seleccionar/ver la opción 'Consideración' (Administrador, Responsable o Resolutor de Subsidio, o si ya está en consideración).
    // Se desplaza esta declaración después de formData para evitar ReferenceError por acceso previo a la inicialización de formData.
    const canPonerConsideracion = user?.role === 'ADMINISTRADOR' || user?.role === 'ADMIN' || user?.role === 'RESPONSABLE' || isResolutorSubsidio === true || formData.status === 'consideracion';
    const canTomar = canUserTakeSolicitud(user, formData);
    const isSubsidio = (formData.type && formData.type.toUpperCase().includes('SUBSIDIO')) || (formData.assignments || []).some(a => a.tipoResolucion && a.tipoResolucion.toUpperCase().includes('SUBSIDIO'));
    // El DNI del solicitante no es obligatorio para entidades institucionales ni para subsidios exclusivamente en especie
    const isInstitucional = (formData.person?.type || '').trim().toLowerCase() === 'institucional';
    const hasOnlySubsidioEnEspecie = (formData.type || '').toUpperCase() !== 'SUBSIDIO' &&
        (formData.assignments || []).some(a => (a.tipoResolucion || '').toUpperCase().includes('SUBSIDIO')) &&
        (formData.assignments || []).every(a => !(a.tipoResolucion || '').toUpperCase().includes('SUBSIDIO') || (a.tipoResolucion || '').trim().toUpperCase() === 'SUBSIDIO EN ESPECIE');
    const requiresPersonDni = isSubsidio && !isInstitucional && !hasOnlySubsidioEnEspecie;

    // Permisos Etapa 2 (Punto 6 y Punto 8)
    const isNewSolicitud = !formData.id;
    const isOperadorOrAdmin = user?.role === 'OPERADOR' || user?.role === 'ADMINISTRADOR' || user?.role === 'ADMIN';
    const isDistribuidor = (user?.role || '').toUpperCase().includes('DISTRIBUIDOR');
    const isAssignedResponsable = Boolean(
        formData.responsableId && user?.id && Number(formData.responsableId) === Number(user.id)
    );
    // Solo Administradores, Operadores, Distribuidores o el Responsable asignado pueden cambiar libremente el estado;
    // un Resolutor de Subsidios también puede pasarlo a 'consideracion' para exportarlo a la planilla externa.
    const canEditStatus = !isReadOnly && (isNewSolicitud || isOperadorOrAdmin || isDistribuidor || isAssignedResponsable || isResolutorSubsidio);
    const canEditAllStatuses = !isReadOnly && (isNewSolicitud || isOperadorOrAdmin || isDistribuidor || isAssignedResponsable);

    const isCreator = Boolean(
        formData.createdBy && (
            (formData.createdBy.id && user?.id && Number(formData.createdBy.id) === Number(user.id)) ||
            (formData.createdBy.email && user?.email && formData.createdBy.email.toLowerCase() === user.email.toLowerCase())
        )
    );
    // Punto 6: La carga inicial solo puede cambiarla el Operador/Admin, o el Responsable si él mismo la cargó
    const canEditInitialData = isNewSolicitud || isOperadorOrAdmin || isCreator;
    // El canal/proveedor "¿Por dónde?" puede editarlo el Resolutor de Subsidios, Operador o Administrador
    const canEditPorDonde = !isReadOnly && (isOperadorOrAdmin || isResolutorSubsidio);

    const handleTomar = async () => {
        if (!formData.id) return;
        setLoading(true);
        try {
            await api.post(`/api/solicitudes/${formData.id}/tomar`);
            toast.success("¡Solicitud tomada y asignada a tu bandeja con éxito!");
            onSuccess();
            onClose();
        } catch (err) {
            console.error("Error al tomar la solicitud:", err);
            toast.error(err.response?.data?.message || err.response?.data?.error || "Error al tomar la solicitud.");
        } finally {
            setLoading(false);
        }
    };

    const [responsables, setResponsables] = useState([]);
    const descriptionRef = useRef(null);
    const [selectedZone, setSelectedZone] = useState('');
    const [locations, setLocations] = useState([]);
    const [tiposResolucion, setTiposResolucion] = useState([]);
    const [loading, setLoading] = useState(false);
    const [showApproveConfirm, setShowApproveConfirm] = useState(false);
    const [approveObservations, setApproveObservations] = useState('');
    const [showRejectConfirm, setShowRejectConfirm] = useState(false);
    const [rejectObservations, setRejectObservations] = useState('');
    const [asistencia, setAsistencia] = useState('');
    
    // Estados para eventos de calendario
    const [createCalendarEvent, setCreateCalendarEvent] = useState(false);
    const [showCalendarModal, setShowCalendarModal] = useState(false);
    const [calendarTitle, setCalendarTitle] = useState('');
    const [calendarDate, setCalendarDate] = useState('');
    const [calendarTime, setCalendarTime] = useState('');
    const [calendarLocation, setCalendarLocation] = useState('');
    const [calendarDescription, setCalendarDescription] = useState('');
    const [availableGuests, setAvailableGuests] = useState([]);
    const [selectedGuests, setSelectedGuests] = useState([]);

    // Estados para Vista 360 e Inconsistencias por DNI (CDU-07 y CDU-08)
    const [selectedPersonStats, setSelectedPersonStats] = useState(null);
    const [dniCollision, setDniCollision] = useState(null);

    const handleDniBlur = async () => {
        const dni = formData.person?.dni ? String(formData.person.dni).trim() : '';
        if (!dni || dni.length < 5) return;
        try {
            const res = await api.get(`/api/persons/by-dni/${encodeURIComponent(dni)}`);
            if (res.data) {
                const registered = res.data;
                const currentName = (formData.person?.name || '').trim().toLowerCase();
                const registeredName = (registered.name || '').trim().toLowerCase();
                if (registeredName && currentName && registeredName !== currentName && registered.id !== formData.person?.id) {
                    setDniCollision(registered);
                }
            }
        } catch (err) {
            // Sin colisión de DNI
        }
    };

    // Pestañas y estados adicionales
    const [activeTab, setActiveTab] = useState(initialTab || 'detalles');
    const [historial, setHistorial] = useState([]);
    const [adjuntos, setAdjuntos] = useState([]);
    const [isDragging, setIsDragging] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadingFields, setUploadingFields] = useState({});
    // Estados para subida diferida de adjuntos al crear solicitud (Alternativa 1)
    const [pendingDynamicFiles, setPendingDynamicFiles] = useState({});
    const [pendingGeneralFiles, setPendingGeneralFiles] = useState([]);
    const [saveProgress, setSaveProgress] = useState('');

    // Tipos de resolución habilitados en el perfil del usuario actual (para pool compartido multi-resolutor)
    const userTiposResolucion = (user?.tiposResolucion || [])
        .map(t => (t?.tipo || '').trim().toUpperCase())
        .filter(Boolean);

    // Verificar si el usuario actual tiene una asignación tomada, en pool de su tipo, aprobada o rechazada
    const myAssignment = formData.assignments?.find(a => a.resolutorEmail?.toLowerCase() === user?.email?.toLowerCase() && !a.approved && !a.rejected);
    const myPoolAssignment = formData.assignments?.find(
        a => !a.resolutorEmail && !a.approved && !a.rejected && userTiposResolucion.includes((a.tipoResolucion || '').trim().toUpperCase())
    );
    const activeResolutorAssignment = myAssignment || myPoolAssignment;
    const myApprovedAssignment = formData.assignments?.find(a => a.resolutorEmail?.toLowerCase() === user?.email?.toLowerCase() && a.approved);
    const myRejectedAssignment = formData.assignments?.find(a => a.resolutorEmail?.toLowerCase() === user?.email?.toLowerCase() && a.rejected);
    const isPendingResolutor = isResolutor && Boolean(activeResolutorAssignment && !activeResolutorAssignment.approved && !activeResolutorAssignment.rejected);
    const isApproveDisabled = loading || (activeResolutorAssignment?.tipoResolucion === 'AGENDA' && !asistencia);

    const isResolutorAgenda = isResolutor && userTiposResolucion.some(t => t.includes('AGENDA'));
    const isAdminRole = user?.role === 'ADMINISTRADOR' || user?.role === 'ADMIN';

    // Permiso para pasar directamente la solicitud a estado 'Consideración' (y exportar a planilla) desde el modal
    const hasPendingSubsidioDinero = (formData.assignments || []).some(a => {
        const t = (a.tipoResolucion || '').trim().toUpperCase();
        return (t === 'SUBSIDIO EN DINERO' || t === 'SUBSIDIO') && !a.approved && !a.rejected;
    });
    const canDirectConsideracionModal = !isReadOnly
        && Boolean(formData.id)
        && (isResolutorSubsidioDinero || isAdminRole)
        && hasPendingSubsidioDinero
        && (formData.status || '').trim().toLowerCase() !== 'consideracion';

    const handlePonerEnConsideracionModal = async () => {
        if (!formData.id) return;
        if (!window.confirm(`¿Deseás poner la solicitud #${formData.id} en estado "Consideración" y exportarla a la planilla externa?`)) return;
        setLoading(true);
        try {
            await api.post(`/api/solicitudes/${formData.id}/consideracion`);
            toast.success(`Solicitud #${formData.id} puesta en Consideración correctamente.`);
            onSuccess();
            onClose();
        } catch (err) {
            console.error("Error al poner en consideración desde el modal:", err);
            toast.error(err.response?.data?.message || err.response?.data?.error || "Error al poner la solicitud en consideración.");
        } finally {
            setLoading(false);
        }
    };

    // Permiso para crear evento de Google Calendar post-aprobación en solicitudes de AGENDA sin evento previo
    const approvedAgendaAssignment = formData.assignments?.find(
        a => (a.tipoResolucion || '').trim().toUpperCase() === 'AGENDA' && a.approved
    );
    const hasApprovedAgenda = Boolean(approvedAgendaAssignment)
        || (formData.type?.toUpperCase() === 'AGENDA' && (formData.status || '').toLowerCase() === 'completadas');
    const hasGoogleCalendarEvent = Boolean(formData.googleEventId && String(formData.googleEventId).trim());
    const canCreatePostApproveCalendarEvent = !isReadOnly
        && Boolean(formData.id)
        && (isAdminRole || isResolutorAgenda)
        && hasApprovedAgenda
        && !hasGoogleCalendarEvent;

    // Abrir automáticamente el sub-modal de aprobación si el usuario ingresó desde el botón rápido de una AGENDA
    useEffect(() => {
        if (isOpen && openApproveOnMount && isPendingResolutor) {
            setShowApproveConfirm(true);
        }
        if (!isOpen) {
            setShowCalendarModal(false);
        }
    }, [isOpen, openApproveOnMount, isPendingResolutor]);

    /**
     * Permite a un resolutor tomar una asignación disponible en el pool compartido de su tipo de resolución.
     */
    const handleTomarResolucion = async () => {
        if (!formData.id || !myPoolAssignment?.id) return;
        setLoading(true);
        try {
            await api.post(`/api/solicitudes/${formData.id}/asignaciones/${myPoolAssignment.id}/tomar`);
            toast.success(`Resolución (${myPoolAssignment.tipoResolucion}) tomada y asignada a tu bandeja.`);
            setFormData(prev => ({
                ...prev,
                assignments: (prev.assignments || []).map(a =>
                    a.id === myPoolAssignment.id
                        ? { ...a, resolutorEmail: user?.email || '', resolutorName: user?.name || user?.email || '' }
                        : a
                )
            }));
            onSuccess();
        } catch (err) {
            console.error("Error al tomar la resolución:", err);
            toast.error(err.response?.data?.message || err.response?.data?.error || "Error al tomar la resolución.");
        } finally {
            setLoading(false);
        }
    };

    const fetchAdjuntos = useCallback(async () => {
        if (!formData.id) return;
        try {
            const res = await api.get(`/api/solicitudes/${formData.id}/adjuntos`);
            setAdjuntos(res.data);
        } catch (err) {
            console.error("Error fetching adjuntos", err);
        }
    }, [formData.id]);

    const fetchHistorial = useCallback(async () => {
        if (!formData.id) return;
        try {
            const res = await api.get(`/api/solicitudes/${formData.id}/historial`);
            setHistorial(res.data);
        } catch (err) {
            console.error("Error fetching history", err);
        }
    }, [formData.id]);

    useEffect(() => {
        // Cargar inmediatamente los documentos adjuntos de la solicitud existente
        if (isOpen && formData.id) {
            fetchAdjuntos();
        }
    }, [isOpen, formData.id, fetchAdjuntos]);

    useEffect(() => {
        // Cargar el historial cuando la pestaña correspondiente esté activa
        if (isOpen && formData.id && activeTab === 'historial') {
            fetchHistorial();
        }
    }, [isOpen, formData.id, activeTab, fetchHistorial]);

    // Auto-ajusta la altura del campo Descripción / Pedido según el contenido (mín. 4 filas, máx. 320px)
    useEffect(() => {
        const el = descriptionRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(Math.max(el.scrollHeight, 110), 320)}px`;
    }, [formData.description, isOpen, activeTab]);


    const handleDragOver = (e) => {
        e.preventDefault();
        setIsDragging(true);
    };
    const handleDragLeave = (e) => {
        e.preventDefault();
        setIsDragging(false);
    };
    const handleDrop = async (e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            await handleFileUpload(e.dataTransfer.files[0]);
        }
    };
    // Límite de tamaño: 10 MB. Extensiones permitidas.
    const MAX_FILE_SIZE_MB = 10;
    const ALLOWED_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'xls', 'xlsx', 'csv', 'doc', 'docx', 'txt'];

    const validateFile = (file) => {
        if (!file) return false;
        
        // Validar tamaño
        const sizeMb = file.size / (1024 * 1024);
        if (sizeMb > MAX_FILE_SIZE_MB) {
            toast.error(`El archivo supera el límite de tamaño permitido de ${MAX_FILE_SIZE_MB} MB.`);
            return false;
        }

        // Validar extensión
        const name = file.name || '';
        const ext = name.substring(name.lastIndexOf('.') + 1).toLowerCase();
        if (!ALLOWED_EXTENSIONS.includes(ext)) {
            toast.error(`Extensión de archivo no permitida. Las permitidas son: ${ALLOWED_EXTENSIONS.join(', ')}`);
            return false;
        }

        return true;
    };

    const handleFileUpload = async (file) => {
        if (!file) return;
        if (!validateFile(file)) return;

        // Si la solicitud aún no se ha creado en base de datos, guardar en cola pendiente
        if (!formData.id) {
            setPendingGeneralFiles(prev => [...prev, file]);
            toast.success(`Archivo "${file.name}" seleccionado (se subirá al guardar la solicitud).`);
            return;
        }
        
        setIsUploading(true);
        const uploadData = new FormData();
        uploadData.append('file', file);
        try {
            await api.post(`/api/solicitudes/${formData.id}/adjuntos`, uploadData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            fetchAdjuntos();
            toast.success("Archivo subido con éxito");
        } catch (err) {
            console.error("Error subiendo archivo", err);
            const errMsg = err.response?.data || "Error al subir archivo";
            toast.error(typeof errMsg === 'string' ? errMsg : "Error al subir archivo");
        } finally {
            setIsUploading(false);
        }
    };

    const handleRemovePendingGeneralFile = (indexToRemove) => {
        setPendingGeneralFiles(prev => prev.filter((_, idx) => idx !== indexToRemove));
        toast.info("Archivo quitado de la lista pendiente.");
    };

    const handleViewInline = async (adjunto) => {
        try {
            const res = await api.get(`/api/solicitudes/adjuntos/${adjunto.id}/view`, { 
                responseType: 'blob' 
            });
            const contentType = res.headers['content-type'] || 'application/pdf';
            const fileBlob = new Blob([res.data], { type: contentType });
            const url = window.URL.createObjectURL(fileBlob);
            
            // Abrir en una pestaña nueva
            window.open(url, '_blank');
            
            // Revocar el object url después de un delay
            setTimeout(() => window.URL.revokeObjectURL(url), 2000);
        } catch (err) {
            console.error("Error visualizando archivo", err);
            toast.error("Error al abrir el archivo. Es posible que el archivo físico no exista.");
        }
    };

    const handleDownload = async (adjunto) => {
        try {
            const res = await api.get(`/api/solicitudes/adjuntos/${adjunto.id}/download`, { responseType: 'blob' });
            const url = window.URL.createObjectURL(new Blob([res.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', adjunto.originalFileName);
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => window.URL.revokeObjectURL(url), 100);
        } catch (err) {
            console.error("Error descargando archivo", err);
            toast.error("Error al descargar el archivo. Es posible que el archivo físico no exista.");
        }
    };
    const handleDeleteAdjunto = async (adjuntoId) => {
        if(!window.confirm("¿Seguro que deseas eliminar este archivo?")) return;
        try {
            await api.delete(`/api/solicitudes/adjuntos/${adjuntoId}`);
            toast.success("Archivo eliminado");
            fetchAdjuntos();
        } catch (err) {
            console.error("Error eliminando archivo", err);
            toast.error("Error al eliminar el archivo");
        }
    };
    const handleDynamicFileUpload = async (assignmentIndex, campoNombre, file) => {
        if (!file) return;
        if (!validateFile(file)) return;
        const key = `${assignmentIndex}_${campoNombre}`;

        // Si la solicitud aún no fue creada en base de datos, guardar en memoria para subida diferida
        if (!formData.id) {
            setPendingDynamicFiles(prev => ({ ...prev, [key]: file }));

            const newAssignments = [...formData.assignments];
            const currentData = typeof newAssignments[assignmentIndex].detalle === 'object' && newAssignments[assignmentIndex].detalle !== null
                ? newAssignments[assignmentIndex].detalle
                : {};

            newAssignments[assignmentIndex].detalle = {
                ...currentData,
                [campoNombre]: 'pending',
                [`${campoNombre}_filename`]: file.name,
                [`${campoNombre}_size`]: file.size
            };

            setFormData({ ...formData, assignments: newAssignments });
            toast.success(`Archivo "${file.name}" seleccionado (se subirá al guardar la solicitud).`);
            return;
        }

        setUploadingFields(prev => ({ ...prev, [key]: true }));
        const uploadData = new FormData();
        uploadData.append('file', file);

        try {
            const res = await api.post(`/api/solicitudes/${formData.id}/adjuntos`, uploadData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            
            const newAssignments = [...formData.assignments];
            const currentData = typeof newAssignments[assignmentIndex].detalle === 'object' && newAssignments[assignmentIndex].detalle !== null
                ? newAssignments[assignmentIndex].detalle
                : {};

            const downloadUrl = `/api/solicitudes/adjuntos/${res.data.id}/download`;
            newAssignments[assignmentIndex].detalle = {
                ...currentData,
                [campoNombre]: downloadUrl,
                [`${campoNombre}_filename`]: res.data.originalFileName,
                [`${campoNombre}_id`]: res.data.id
            };

            setFormData({ ...formData, assignments: newAssignments });
            toast.success("Archivo subido correctamente");
        } catch (err) {
            console.error("Error subiendo archivo dinámico", err);
            toast.error("Error al subir el archivo");
        } finally {
            setUploadingFields(prev => ({ ...prev, [key]: false }));
        }
    };

    const handleDynamicFileDelete = async (assignmentIndex, campoNombre, adjuntoId) => {
        const key = `${assignmentIndex}_${campoNombre}`;

        // Si es un archivo pendiente (no persistido en servidor aún), eliminarlo del estado local
        if (!formData.id || adjuntoId === 'pending' || !adjuntoId) {
            setPendingDynamicFiles(prev => {
                const updated = { ...prev };
                delete updated[key];
                return updated;
            });

            const newAssignments = [...formData.assignments];
            const currentData = typeof newAssignments[assignmentIndex].detalle === 'object' && newAssignments[assignmentIndex].detalle !== null
                ? newAssignments[assignmentIndex].detalle
                : {};
                
            const updatedData = { ...currentData };
            delete updatedData[campoNombre];
            delete updatedData[`${campoNombre}_filename`];
            delete updatedData[`${campoNombre}_id`];
            delete updatedData[`${campoNombre}_size`];
            
            newAssignments[assignmentIndex].detalle = updatedData;
            setFormData({ ...formData, assignments: newAssignments });
            toast.info("Archivo quitado.");
            return;
        }

        if (!window.confirm("¿Seguro que deseas eliminar este archivo?")) return;
        
        try {
            if (adjuntoId) {
                await api.delete(`/api/solicitudes/adjuntos/${adjuntoId}`);
            }
            
            const newAssignments = [...formData.assignments];
            const currentData = typeof newAssignments[assignmentIndex].detalle === 'object' && newAssignments[assignmentIndex].detalle !== null
                ? newAssignments[assignmentIndex].detalle
                : {};
                
            const updatedData = { ...currentData };
            delete updatedData[campoNombre];
            delete updatedData[`${campoNombre}_filename`];
            delete updatedData[`${campoNombre}_id`];
            delete updatedData[`${campoNombre}_size`];
            
            newAssignments[assignmentIndex].detalle = updatedData;
            setFormData({ ...formData, assignments: newAssignments });
            toast.success("Archivo eliminado");
        } catch (err) {
            console.error("Error al eliminar archivo dinámico", err);
            toast.error("Error al eliminar el archivo");
        }
    };

    const fetchResponsables = useCallback(async () => {
        try {
            const res = await api.get('/api/responsables');
            setResponsables(res.data);
        } catch (err) {
            console.error("Error fetching responsables", err);
        }
    }, []);

    const fetchLocations = useCallback(async () => {
        try {
            const res = await api.get('/api/locations');
            setLocations(res.data);
        } catch (err) {
            console.error("Error fetching locations", err);
        }
    }, []);

    const fetchTiposResolucion = useCallback(async () => {
        try {
            const res = await api.get('/api/tipos-resolucion');
            setTiposResolucion(res.data);
        } catch (err) {
            console.error("Error fetching tipos resolucion", err);
        }
    }, []);

    useEffect(() => {
        if (isOpen) {
            fetchResponsables();
            fetchLocations();
            fetchTiposResolucion();
            
            // Solo resetear el formulario si cambian los datos iniciales o si es una nueva apertura
            if (initialData) {
                const normStatus = initialData.status ? initialData.status.toLowerCase() : 'pendiente';

                // Resolver de forma robusta la ubicación inicial considerando posibles serializaciones
                // anidadas o identificadores referenciales devueltos por Jackson (@JsonIdentityInfo)
                let resolvedLocationName = '';
                let resolvedBarrio = '';

                let rawLoc = initialData.location;
                // Si viene solo un ID numérico, buscarlo en las listas de locations disponibles
                if (typeof rawLoc === 'number' || typeof rawLoc === 'string') {
                    const foundLoc = locations.find(l => l.id === Number(rawLoc)) ||
                                     cachedLocations.find(l => l.id === Number(rawLoc));
                    if (foundLoc) rawLoc = foundLoc;
                }

                if (rawLoc && typeof rawLoc === 'object') {
                    if (rawLoc.type === 'NEIGHBORHOOD') {
                        resolvedBarrio = rawLoc.name || '';
                        // Si parent es un objeto con name
                        if (rawLoc.parent && typeof rawLoc.parent === 'object' && rawLoc.parent.name) {
                            resolvedLocationName = rawLoc.parent.name;
                        } else if (rawLoc.parent) {
                            // Si parent es solo un ID numérico
                            const parentId = typeof rawLoc.parent === 'object' ? rawLoc.parent.id : Number(rawLoc.parent);
                            const foundParent = locations.find(l => l.id === parentId) ||
                                                cachedLocations.find(l => l.id === parentId);
                            resolvedLocationName = foundParent ? foundParent.name : 'Santa Fe';
                        } else {
                            resolvedLocationName = 'Santa Fe';
                        }
                    } else {
                        resolvedLocationName = rawLoc.name || '';
                    }
                }

                // Evitar re-setear si el ID es el mismo para no romper la experiencia del usuario si el padre re-renderiza
                setFormData(prev => {
                    if (prev.id === initialData.id && prev.status === normStatus) {
                         return prev;
                    }
                    return {
                        ...initialData,
                        status: normStatus,
                        type: initialData.type || ((initialData.amount !== undefined && initialData.amount !== null) ? 'SUBSIDIO' : ((initialData.asistencia !== undefined && initialData.asistencia !== null) ? 'AGENDA' : (configId ? 'SUBSIDIO' : 'PEDIDO'))),
                        person: initialData.person || { name: '', phone: '', dni: '', type: '', subType: '', socialMedia: '' },
                        tema: initialData.tema || '',
                        locationName: resolvedLocationName,
                        barrio: resolvedBarrio && ['otro', 'no identificado'].includes(resolvedBarrio.trim().toLowerCase()) ? 'No identificado' : resolvedBarrio,
                        direccion: initialData.direccion || '',
                        fechaEvento: formatDateISO(initialData.fechaEvento),
                        responsableId: initialData.responsable?.id || '',
                        amount: initialData.amount || '',
                        grantDate: formatDateISO(initialData.grantDate),
                        subsidioType: initialData.subsidioType || '',
                        zone: initialData.zone || initialData.responsable?.zone || '',
                        contactDate: formatDateISO(initialData.contactDate),
                        resolutionDate: formatDateISO(initialData.resolutionDate),
                        entryDate: formatDateISO(initialData.entryDate),
                        observation: initialData.observation || '',
                        resolution: initialData.resolution || '',
                        suggestedResolutionType: initialData.suggestedResolutionType || '',
                        resolutionApproved: initialData.resolutionApproved || false,
                        detail: initialData.detail || '',
                        firstContactControl: initialData.firstContactControl || false,
                        origin: initialData.origin || 'MANUAL',
                        asistencia: initialData.asistencia || '',
                        porDonde: initialData.porDonde || '',
                        googleEventId: initialData.googleEventId || '',
                        assignments: initialData.resolutorAssignments?.map(a => {
                            let parsedDetalle = a.detalle || '';
                            try {
                                if (a.detalle && typeof a.detalle === 'string' && a.detalle.startsWith('{')) {
                                    parsedDetalle = JSON.parse(a.detalle);
                                }
                            } catch (e) {}
                            return {
                                id: a.id || null,
                                resolutorEmail: a.resolutor?.email || '',
                                resolutorName: a.resolutor?.name || '',
                                tipoResolucion: a.tipoResolucion || '',
                                detalle: parsedDetalle,
                                approved: a.approved || false,
                                rejected: a.rejected || false,
                                observaciones: a.observaciones || ''
                            };
                        }) || []
                    };
                });
                setSelectedZone(initialData.zone || initialData.responsable?.zone || '');
                setAsistencia(initialData.asistencia || '');
                if (initialData.person?.id) {
                    api.get(`/api/persons/${initialData.person.id}/stats`)
                        .then(res => setSelectedPersonStats(res.data))
                        .catch(() => setSelectedPersonStats(null));
                } else {
                    setSelectedPersonStats(null);
                }
                setDniCollision(null);
                setActiveTab(initialTab || 'detalles');
            } else {
                setSelectedPersonStats(null);
                setDniCollision(null);
                const myRespId = isResponsable ? (user?.responsable?.id || user?.id || '') : '';
                const myZone = isResponsable ? (userZones[0] || '') : '';
                setFormData({
                    type: configId ? (configId.toString() === '1' ? 'AGENDA' : 'SUBSIDIO') : 'PEDIDO',
                    description: '',
                    status: (user?.role === 'RESPONSABLE') ? 'en proceso' : 'pendiente',
                    origin: 'Directo de paco',
                    tema: '',
                    entryDate: new Date().toISOString().split('T')[0],
                    person: { name: '', phone: '', dni: '', type: '', subType: '', socialMedia: '' },
                    locationName: 'Santa Fe',
                    barrio: '',
                    direccion: '',
                    fechaEvento: '',
                    responsableId: myRespId,
                    amount: '',
                    grantDate: '',
                    subsidioType: '',
                    zone: myZone,
                    contactDate: '',
                    resolutionDate: '',
                    observation: '',
                    resolution: '',
                    suggestedResolutionType: '',
                    resolutionApproved: false,
                    detail: '',
                    firstContactControl: false,
                    asistencia: '',
                    porDonde: '',
                    googleEventId: '',
                    assignments: []
                });
                setSelectedZone(myZone);
                setAsistencia('');
                setActiveTab('detalles');
                setPendingDynamicFiles({});
                setPendingGeneralFiles([]);
                setSaveProgress('');
                setAdjuntos([]);
            }
        } else {
            // Cuando se cierra, limpiamos el formulario para asegurar que la próxima apertura cargue datos frescos del backend
            setFormData({
                type: 'PEDIDO',
                description: '',
                status: 'pendiente',
                origin: 'Directo de paco',
                tema: '',
                entryDate: new Date().toISOString().split('T')[0],
                person: { name: '', phone: '', dni: '', type: '', subType: '', socialMedia: '' },
                locationName: 'Santa Fe',
                barrio: '',
                direccion: '',
                fechaEvento: '',
                responsableId: '',
                amount: '',
                grantDate: '',
                subsidioType: '',
                zone: '',
                contactDate: '',
                resolutionDate: '',
                observation: '',
                resolution: '',
                suggestedResolutionType: '',
                resolutionApproved: false,
                detail: '',
                firstContactControl: false,
                asistencia: '',
                porDonde: '',
                googleEventId: '',
                assignments: []
            });
            setSelectedZone('');
            setAsistencia('');
            setActiveTab('detalles');
            setPendingDynamicFiles({});
            setPendingGeneralFiles([]);
            setSaveProgress('');
            setAdjuntos([]);
        }
    }, [isOpen, initialData?.id, initialTab, fetchResponsables, fetchLocations, fetchTiposResolucion, isResponsable, user?.responsable?.id, user?.responsable?.zone, user?.id, user?.zone]);

    // Computar listas dinámicas con resiliencia ante demoras de red
    const sourceLocations = locations.length > 0 ? locations : (cachedLocations.length > 0 ? cachedLocations : DEFAULT_CITIES);
    const citiesFromSource = sourceLocations.filter(l => l.type?.toUpperCase() === 'CITY' || l.type?.toUpperCase() === 'LOCALITY');
    const availableCities = citiesFromSource.length > 0 ? citiesFromSource : DEFAULT_CITIES;
    const selectedCity = availableCities.find(c => c.name.toLowerCase() === (formData.locationName || '').trim().toLowerCase());
    const cityNeighborhoods = selectedCity
        ? locations
            .filter(l => {
                if (l.type !== 'NEIGHBORHOOD' || !l.parent) return false;
                const parentId = typeof l.parent === 'object' ? l.parent.id : l.parent;
                return parentId === selectedCity.id;
            })
            .map(l => (['otro', 'no identificado'].includes((l.name || '').trim().toLowerCase()) ? { ...l, name: 'No identificado' } : l))
        : [];
    // Evitar duplicar la opción "No identificado" si la localidad ya la posee registrada en base de datos
    const hasNoIdentificado = cityNeighborhoods.some(n => (n.name || '').trim().toLowerCase() === 'no identificado');
    const availableNeighborhoods = selectedCity
        ? (hasNoIdentificado ? cityNeighborhoods : [...cityNeighborhoods, { id: 'NO_IDENTIFICADO', name: 'No identificado' }])
        : [{ id: 'NO_IDENTIFICADO', name: 'No identificado' }];


    const handleSubmit = async (e, options = {}) => {
        if (e) e.preventDefault();
        const { silent = false, closeAfter = true } = options;

        // Validaciones estrictas de campos obligatorios (Etapa 9)
        if (!formData.description || !formData.description.trim()) {
            toast.error("El detalle/descripción de la solicitud es obligatorio.");
            return;
        }
        if (!formData.type || !formData.type.trim()) {
            toast.error("El tipo de solicitud es obligatorio.");
            return;
        }
        if (!formData.person || !formData.person.name || !formData.person.name.trim()) {
            toast.error("El nombre del beneficiario/solicitante es obligatorio.");
            return;
        }
        if (!formData.person || !formData.person.phone || !formData.person.phone.trim()) {
            toast.error("El teléfono del beneficiario/solicitante es obligatorio.");
            return;
        }
        if (canEditInitialData) {
            const cleanPhone = normalizeArgentinaPhone(formData.person.phone);
            if (cleanPhone.length !== 10) {
                toast.error("El teléfono debe tener 10 dígitos sin +54, 0 ni 15 (ej: 3425415619).");
                return;
            }
        }
        if (!formData.person || !formData.person.type || !formData.person.type.trim()) {
            toast.error("El tipo de solicitante es obligatorio.");
            return;
        }
        if (formData.person.type === 'Personal' && (!formData.person.subType || !formData.person.subType.trim())) {
            toast.error("El subtipo de solicitante es obligatorio para el tipo Personal.");
            return;
        }
        // Validaciones de Localidad y Barrio (Solo si el usuario tiene permiso para editar la carga inicial)
        if (canEditInitialData) {
            if (!formData.locationName || !formData.locationName.trim()) {
                toast.error("La localidad es obligatoria.");
                return;
            }
            const validCity = availableCities.some(c => c.name.toLowerCase() === (formData.locationName || '').trim().toLowerCase());
            if (!validCity) {
                toast.error("La localidad ingresada no es válida. Debe elegir una de la lista.");
                return;
            }
            if (!formData.barrio || !formData.barrio.trim()) {
                toast.error("El barrio es obligatorio.");
                return;
            }
            const validBarrio = availableNeighborhoods.some(n => {
                const entered = (formData.barrio || '').trim().toLowerCase();
                const official = n.name.toLowerCase();
                return official === entered || 
                       (entered === 'candioti' && (official === 'candioti norte' || official === 'candioti sur')) ||
                       official.startsWith(entered) || 
                       entered.startsWith(official);
            });
            if (!validBarrio) {
                toast.error("El barrio ingresado no es válido. Debe elegir una de la lista oficial.");
                return;
            }
        }
        if (user?.role !== 'OPERADOR' && user?.role !== 'DISTRIBUIDOR' && formData.id && !formData.responsableId) {
            toast.error("El responsable de la solicitud es obligatorio.");
            return;
        }

        // Validación obligatoria de DNI para subsidios personales/en dinero
        if (requiresPersonDni && (!formData.person?.dni || !String(formData.person.dni).trim())) {
            toast.error("El DNI del solicitante/beneficiario es obligatorio para tramitar un subsidio.");
            return;
        }

        // Validación no bloqueante para subsidios (Opción 1: Monto, Fecha de entrega y Tipo de subsidio son opcionales)
        if (formData.type && formData.type.toUpperCase().includes('SUBSIDIO')) {
            if (formData.amount && Number(formData.amount) < 0) {
                toast.error("El monto solicitado no puede ser negativo.");
                return;
            }
        }

        // Validación estricta de campos obligatorios para asignaciones de tipo AGENDA y DECLARACION DE INTERES
        for (const a of (formData.assignments || [])) {
            // Si el usuario es Resolutor (no Admin), no bloquear el guardado por campos de asignaciones de otra área en solo lectura
            if (isResolutor && !isOperadorOrAdmin) {
                const esMia = a.resolutorEmail && user?.email && a.resolutorEmail.toLowerCase() === user.email.toLowerCase();
                const esMiPool = !a.resolutorEmail && userTiposResolucion.includes((a.tipoResolucion || '').trim().toUpperCase());
                if (!esMia && !esMiPool) {
                    continue;
                }
            }
            if (a.tipoResolucion === 'AGENDA') {
                const det = typeof a.detalle === 'object' && a.detalle !== null ? a.detalle : {};
                if (!det['Tipo de actividad'] || !det['Tipo de actividad'].trim()) {
                    toast.error("El campo 'Tipo de actividad' en Agenda es obligatorio.");
                    return;
                }
                if (!det['Organizada por nosotros?'] || !det['Organizada por nosotros?'].trim()) {
                    toast.error("El campo 'Organizada por nosotros?' en Agenda es obligatorio.");
                    return;
                }
                if (!det['Descripción/temario'] || !det['Descripción/temario'].trim()) {
                    toast.error("El campo 'Descripción/temario' en Agenda es obligatorio.");
                    return;
                }
                if (!det['Asistentes'] || !det['Asistentes'].trim()) {
                    toast.error("El campo 'Asistentes' en Agenda es obligatorio.");
                    return;
                }
                if (!det['Declaración de interés'] || !det['Declaración de interés'].trim()) {
                    toast.error("El campo 'Declaración de interés' en Agenda es obligatorio.");
                    return;
                }
                if (!det['Aporte?'] || !det['Aporte?'].trim()) {
                    toast.error("El campo 'Aporte?' en Agenda es obligatorio.");
                    return;
                }
                if (det['Aporte?'] === 'si' && (!det['Descripción/monto'] || !det['Descripción/monto'].trim())) {
                    toast.error("El campo 'Descripción/monto' en Agenda es obligatorio cuando hay aporte.");
                    return;
                }
                if (!det['Día'] || !det['Día'].trim()) {
                    toast.error("El campo 'Día' en Agenda es obligatorio.");
                    return;
                }
                if (!det['Hora'] || !det['Hora'].trim()) {
                    toast.error("El campo 'Hora' en Agenda es obligatorio.");
                    return;
                }
                const locAgenda = det['Lugar - Localidad'] || formData.locationName;
                if (!locAgenda || !locAgenda.trim()) {
                    toast.error("El campo 'Lugar - Localidad' en Agenda es obligatorio.");
                    return;
                }
                const barAgenda = det['Lugar - Barrio'] || formData.barrio;
                if (!barAgenda || !barAgenda.trim()) {
                    toast.error("El campo 'Lugar - Barrio' en Agenda es obligatorio.");
                    return;
                }
                if (!det['Responsable'] || !det['Responsable'].trim()) {
                    toast.error("El campo 'Responsable' en Agenda es obligatorio.");
                    return;
                }
                if (!det['Observación'] || !det['Observación'].trim()) {
                    toast.error("El campo 'Observación' en Agenda es obligatorio.");
                    return;
                }
            }

            // Validación estricta de campos obligatorios para asignaciones de tipo DECLARACION DE INTERES (Etapa 11)
            if (a.tipoResolucion === 'DECLARACION DE INTERES' || a.tipoResolucion === 'DECLARACIÓN DE INTERÉS') {
                const det = typeof a.detalle === 'object' && a.detalle !== null ? a.detalle : {};
                if (!det['Nombre completo del evento'] || !det['Nombre completo del evento'].trim()) {
                    toast.error("El campo 'Nombre completo del evento' en Declaración de Interés es obligatorio.");
                    return;
                }
                if (!det['Actividad'] || !det['Actividad'].trim()) {
                    toast.error("El campo 'Actividad' en Declaración de Interés es obligatorio.");
                    return;
                }
                if (!det['Institución a declarar'] || !det['Institución a declarar'].trim()) {
                    toast.error("El campo 'Institución a declarar' en Declaración de Interés es obligatorio.");
                    return;
                }
                if (!det['Tipo'] || !det['Tipo'].trim()) {
                    toast.error("El campo 'Tipo' en Declaración de Interés es obligatorio.");
                    return;
                }
                if (!det['Descripción'] || !det['Descripción'].trim()) {
                    toast.error("El campo 'Descripción' en Declaración de Interés es obligatorio.");
                    return;
                }
                const locDec = det['Localidad'] || formData.locationName;
                if (!locDec || !locDec.trim()) {
                    toast.error("El campo 'Localidad' en Declaración de Interés es obligatorio.");
                    return;
                }
                if (!det['Fecha'] || !det['Fecha'].trim()) {
                    toast.error("El campo 'Fecha' en Declaración de Interés es obligatorio.");
                    return;
                }
                if (!det['Dirección'] || !det['Dirección'].trim()) {
                    toast.error("El campo 'Dirección' en Declaración de Interés es obligatorio.");
                    return;
                }
                if (!det['Fundamentos'] || !det['Fundamentos'].trim()) {
                    toast.error("El campo 'Fundamentos' en Declaración de Interés es obligatorio.");
                    return;
                }
                if (!det['Responsable'] || !det['Responsable'].trim()) {
                    toast.error("El campo 'Responsable' en Declaración de Interés es obligatorio.");
                    return;
                }
            }
        }

        setLoading(true);
        try {
            // Limpiar asignaciones: permitir asignaciones en Pool sin resolutorEmail asignado todavía
            const assignments = formData.assignments
                .filter(a => a.tipoResolucion && String(a.tipoResolucion).trim() !== '')
                .map(a => {
                    let detalleFinal = a.detalle;
                    if (typeof a.detalle === 'object' && a.detalle !== null) {
                        const copy = { ...a.detalle };
                        if (a.tipoResolucion === 'AGENDA') {
                            if (!copy['Lugar - Localidad'] && formData.locationName) {
                                copy['Lugar - Localidad'] = formData.locationName;
                            }
                            if (!copy['Lugar - Barrio'] && formData.barrio) {
                                copy['Lugar - Barrio'] = formData.barrio;
                            }
                        }
                        if ((a.tipoResolucion || '').includes('SUBSIDIO') || a.tipoResolucion === 'DECLARACION DE INTERES' || a.tipoResolucion === 'DECLARACIÓN DE INTERÉS') {
                            if (!copy['Localidad'] && formData.locationName) {
                                copy['Localidad'] = formData.locationName;
                            }
                        }
                        detalleFinal = JSON.stringify(copy);
                    }
                    return {
                        id: a.id || null,
                        tipoResolucion: a.tipoResolucion,
                        resolutorEmail: a.resolutorEmail || null,
                        detalle: detalleFinal || ''
                    };
                });

            let newId = null;
            if (formData.id) {
                // PUT usa un DTO plano (SolicitudUpdateDTO) para evitar el problema de
                // deserialización polimórfica de Jackson con la jerarquía abstracta de Solicitud.
                // Se envía responsableId (número) en lugar de responsable:{id} (objeto anidado).
                const updatePayload = {
                    type: formData.type,
                    description: formData.description,
                    status: formData.status,
                    origin: formData.origin,
                    tema: formData.tema || null,
                    entryDate: formData.entryDate || null,
                    person: formData.person,
                    locationName: formData.locationName,
                    barrio: formData.barrio,
                    direccion: formData.direccion || null,
                    fechaEvento: formData.fechaEvento || null,
                    zone: formData.zone || selectedZone || null,
                    contactDate: formData.contactDate || null,
                    resolutionDate: formData.resolutionDate || null,
                    resolution: formData.resolution,
                    detail: formData.detail,
                    observation: formData.observation,
                    firstContactControl: formData.firstContactControl,
                    // Clave: se envía el ID directo, no un objeto anidado. 
                    // Se envía 0 para indicar desasignación explícita.
                    responsableId: formData.responsableId ? Number(formData.responsableId) : 0,
                    suggestedResolutionType: formData.suggestedResolutionType || null,
                    resolutionApproved: formData.resolutionApproved,
                    // Campos de Subsidio
                    amount: formData.amount ? Number(formData.amount) : null,
                    grantDate: formData.grantDate || null,
                    subsidioType: formData.subsidioType || null,
                    porDonde: (formData.porDonde || '').trim(),
                    assignments
                };
                await api.put(`/api/solicitudes/${formData.id}`, updatePayload);
            } else {
                // POST mantiene el formato original con polimorfismo (entidad completa)
                // Punto 9: Si un responsable carga, el estado es "en proceso" (Asignadas) sin resolución, o "en resolucion" con resolución
                let calculatedStatus = formData.status;
                if (user?.role === 'RESPONSABLE') {
                    const hasAssignments = assignments && assignments.length > 0;
                    calculatedStatus = hasAssignments ? 'en resolucion' : 'en proceso';
                }
                const createPayload = {
                    ...formData,
                    status: calculatedStatus,
                    zone: formData.zone || selectedZone || null,
                    responsable: formData.responsableId ? { id: Number(formData.responsableId) } : (user?.role === 'RESPONSABLE' && user?.id ? { id: Number(user.id) } : null),
                    assignments
                };
                const response = await api.post('/api/solicitudes', createPayload);
                newId = response.data?.id;
            }

            // PROCESAR ARCHIVOS PENDIENTES SI SE ACABA DE CREAR LA SOLICITUD
            const hasPendingGeneral = !formData.id && pendingGeneralFiles.length > 0;
            const hasPendingDynamic = !formData.id && Object.keys(pendingDynamicFiles).length > 0;

            if (newId && (hasPendingGeneral || hasPendingDynamic)) {
                setSaveProgress("Subiendo archivos adjuntos...");
                
                // 1. Subir archivos generales pendientes
                for (const file of pendingGeneralFiles) {
                    const fd = new FormData();
                    fd.append('file', file);
                    try {
                        await api.post(`/api/solicitudes/${newId}/adjuntos`, fd, {
                            headers: { 'Content-Type': 'multipart/form-data' }
                        });
                    } catch (uploadErr) {
                        console.error("Error subiendo adjunto general pendiente", uploadErr);
                    }
                }

                // 2. Subir archivos dinámicos pendientes y actualizar asignaciones
                if (hasPendingDynamic) {
                    const updatedAssignments = [...assignments];
                    for (const [key, file] of Object.entries(pendingDynamicFiles)) {
                        const [asgnIdxStr, campoNombre] = key.split('_');
                        const asgnIdx = parseInt(asgnIdxStr, 10);
                        if (!isNaN(asgnIdx) && updatedAssignments[asgnIdx]) {
                            const fd = new FormData();
                            fd.append('file', file);
                            try {
                                const resAdjunto = await api.post(`/api/solicitudes/${newId}/adjuntos`, fd, {
                                    headers: { 'Content-Type': 'multipart/form-data' }
                                });
                                let detObj = {};
                                try {
                                    detObj = JSON.parse(updatedAssignments[asgnIdx].detalle || '{}');
                                } catch (_) {
                                    detObj = {};
                                }
                                detObj[campoNombre] = `/api/solicitudes/adjuntos/${resAdjunto.data.id}/download`;
                                detObj[`${campoNombre}_filename`] = resAdjunto.data.originalFileName;
                                detObj[`${campoNombre}_id`] = resAdjunto.data.id;
                                updatedAssignments[asgnIdx].detalle = JSON.stringify(detObj);
                            } catch (uploadErr) {
                                console.error(`Error subiendo archivo dinámico ${campoNombre}`, uploadErr);
                            }
                        }
                    }

                    // Sincronizar asignaciones con las URLs definitivas de los archivos subidos
                    try {
                        const syncPayload = {
                            type: formData.type,
                            description: formData.description,
                            status: formData.status,
                            origin: formData.origin,
                    tema: formData.tema || null,
                            entryDate: formData.entryDate || null,
                            person: formData.person,
                            locationName: formData.locationName,
                            barrio: formData.barrio,
                            direccion: formData.direccion || null,
                            fechaEvento: formData.fechaEvento || null,
                            zone: formData.zone || selectedZone || null,
                            responsableId: formData.responsableId ? Number(formData.responsableId) : 0,
                            amount: formData.amount ? Number(formData.amount) : null,
                            grantDate: formData.grantDate || null,
                            subsidioType: formData.subsidioType || null,
                            porDonde: (formData.porDonde || '').trim(),
                            assignments: updatedAssignments
                        };
                        await api.put(`/api/solicitudes/${newId}`, syncPayload);
                    } catch (syncErr) {
                        console.error("Error sincronizando asignaciones con adjuntos subidos", syncErr);
                    }
                }
            }

            if (!silent) {
                toast.success(formData.id ? "Solicitud actualizada con éxito" : `¡Solicitud #${newId} y adjuntos guardados con éxito!`);
            }
            if (closeAfter) {
                onSuccess();
                onClose();
            }
            return true;
        } catch (err) {
            console.error("Error saving solicitud", err);
            const errMsg = err.response?.data?.message || err.response?.data?.error || (typeof err.response?.data === 'string' ? err.response?.data : "Error al guardar la solicitud");
            toast.error(errMsg);
            return false;
        } finally {
            setLoading(false);
        }
    };

    /**
     * Rechaza la resolución pendiente del resolutor actual registrando el motivo obligatorio.
     */
    const handleRechazar = async () => {
        const motivo = rejectObservations ? rejectObservations.trim() : '';
        if (!motivo) {
            toast.error("Debe ingresar el motivo del rechazo.");
            return;
        }

        setLoading(true);
        try {
            await api.post(`/api/solicitudes/${formData.id}/rechazar`, {
                assignmentId: activeResolutorAssignment?.id || undefined,
                observaciones: motivo
            });

            const otrasPendientes = (formData.assignments || [])
                .filter(a => {
                    if (activeResolutorAssignment?.id && a.id) {
                        return a.id !== activeResolutorAssignment.id && !a.approved && !a.rejected;
                    }
                    return !(a.tipoResolucion === activeResolutorAssignment?.tipoResolucion) && !a.approved && !a.rejected;
                })
                .map(a => a.tipoResolucion)
                .filter(Boolean);

            if (otrasPendientes.length > 0) {
                toast.success(
                    `Tu resolución (${activeResolutorAssignment?.tipoResolucion || 'asignada'}) fue rechazada. El pedido #${formData.id} sigue En Resolución pendiente de: ${otrasPendientes.join(', ')}.`,
                    { duration: 6000 }
                );
            } else {
                const hayAprobadas = (formData.assignments || []).some(a => a.approved);
                toast.success(
                    hayAprobadas
                        ? `Resolución rechazada. Todas las áreas cerraron el pedido #${formData.id}.`
                        : `Resolución rechazada. La solicitud #${formData.id} pasó a Rechazado.`
                );
            }
            setShowRejectConfirm(false);
            setRejectObservations('');
            onSuccess();
            onClose();
        } catch (err) {
            console.error("Error al rechazar asignación", err);
            const errMsg = err.response?.data?.message || err.response?.data?.error || "Error al rechazar la resolución";
            toast.error(errMsg);
        } finally {
            setLoading(false);
        }
    };

    const handleAprobar = async () => {
        // Validaciones estrictas de campos nuevos al resolver como AGENDA
        if (activeResolutorAssignment?.tipoResolucion === 'AGENDA') {
            if (!asistencia || !asistencia.trim()) {
                toast.error("La selección de asistencia es obligatoria.");
                return;
            }
            if (createCalendarEvent) {
                if (!calendarTitle || !calendarTitle.trim()) {
                    toast.error("El título del evento en el calendario es obligatorio.");
                    return;
                }
                if (!calendarDate) {
                    toast.error("La fecha del evento en el calendario es obligatoria.");
                    return;
                }
                if (!calendarLocation || !calendarLocation.trim()) {
                    toast.error("La ubicación del evento en el calendario es obligatoria.");
                    return;
                }
            }
        }

        // 1. Guardar primero cualquier cambio realizado en la solicitud para evitar pérdida de datos
        const savedOk = await handleSubmit(null, { silent: true, closeAfter: false });
        if (!savedOk) {
            return;
        }

        // 2. Aprobar la resolución (observaciones son opcionales)
        setLoading(true);
        try {
            await api.post(`/api/solicitudes/${formData.id}/aprobar`, { 
                assignmentId: activeResolutorAssignment?.id || undefined,
                observaciones: approveObservations ? approveObservations.trim() : "",
                asistencia: activeResolutorAssignment?.tipoResolucion === 'AGENDA' ? asistencia : undefined,
                createEvent: createCalendarEvent ? 'true' : 'false',
                title: calendarTitle,
                date: calendarDate,
                time: calendarTime,
                location: calendarLocation,
                description: calendarDescription,
                guestEmails: createCalendarEvent ? selectedGuests : []
            });
            const otrasPendientes = (formData.assignments || [])
                .filter(a => {
                    if (activeResolutorAssignment?.id && a.id) {
                        return a.id !== activeResolutorAssignment.id && !a.approved;
                    }
                    return !(a.tipoResolucion === activeResolutorAssignment?.tipoResolucion) && !a.approved;
                })
                .map(a => a.tipoResolucion)
                .filter(Boolean);

            if (otrasPendientes.length > 0) {
                toast.success(
                    `Tu resolución (${activeResolutorAssignment?.tipoResolucion || 'asignada'}) quedó aprobada. El pedido #${formData.id} sigue En Resolución pendiente de: ${otrasPendientes.join(', ')}.`,
                    { duration: 6000 }
                );
            } else {
                toast.success(`Resolución aprobada. La solicitud #${formData.id} pasó a Resueltas.`);
            }
            onSuccess();
            onClose();
        } catch (err) {
            console.error("Error approving assignment", err);
            toast.error(err.response?.data?.message || err.response?.data?.error || "Error al finalizar la resolución");
        } finally {
            setLoading(false);
            setShowApproveConfirm(false);
        }
    };

    /**
     * Crea un evento en Google Calendar para una solicitud de AGENDA ya aprobada
     * que aún no tiene evento agendado (googleEventId vacío).
     */
    const handleCrearEventoCalendarPost = async () => {
        if (!calendarTitle || !calendarTitle.trim()) {
            toast.error("El título del evento en el calendario es obligatorio.");
            return;
        }
        if (!calendarDate) {
            toast.error("La fecha del evento en el calendario es obligatoria.");
            return;
        }
        if (!calendarLocation || !calendarLocation.trim()) {
            toast.error("La ubicación del evento en el calendario es obligatoria.");
            return;
        }

        setLoading(true);
        try {
            const res = await api.post(`/api/solicitudes/${formData.id}/calendar-event`, {
                title: calendarTitle.trim(),
                date: calendarDate,
                time: calendarTime,
                location: calendarLocation.trim(),
                description: calendarDescription,
                guestEmails: selectedGuests
            });
            const newEventId = res.data?.googleEventId || 'CREATED';
            setFormData(prev => ({ ...prev, googleEventId: newEventId }));
            toast.success(`Evento creado en Google Calendar para la solicitud #${formData.id}.`);
            setShowCalendarModal(false);
            if (onSuccess) onSuccess();
        } catch (err) {
            console.error("Error al crear evento en Google Calendar post-aprobación:", err);
            toast.error(err.response?.data?.message || err.response?.data?.error || "Error al crear el evento en Google Calendar.");
        } finally {
            setLoading(false);
        }
    };

    // Cargar invitados frecuentes de Agenda al habilitar la creación del evento (aprobación o post-aprobación)
    useEffect(() => {
        if ((createCalendarEvent || showCalendarModal) && availableGuests.length === 0) {
            const endpoint = configId ? `/api/config/${configId}/guests` : '/api/config/agenda/guests';
            api.get(endpoint)
                .then(res => {
                    const guests = res.data || [];
                    setAvailableGuests(guests);
                    // Por defecto preseleccionamos a todos los contactos frecuentes configurados
                    setSelectedGuests(guests.map(g => g.email));
                })
                .catch(err => {
                    console.error('Error cargando invitados para evento de agenda:', err);
                });
        }
    }, [createCalendarEvent, showCalendarModal, configId]);

    useEffect(() => {
        const shouldPrefillCalendar = showCalendarModal
            || (showApproveConfirm && (myAssignment?.tipoResolucion === 'AGENDA' || formData.type === 'AGENDA'));
        if (shouldPrefillCalendar) {
            const beneficiario = formData.person?.name || "Sin Beneficiario";
            setCalendarTitle(`SGP Agenda #${formData.id} - ${beneficiario}`);

            // Precargar fecha, hora y ubicación desde los atributos cargados en la resolución de Agenda
            const agendaAsgn = (myAssignment?.tipoResolucion === 'AGENDA' ? myAssignment : null)
                || approvedAgendaAssignment
                || (formData.assignments || []).find(a => (a.tipoResolucion || '').toUpperCase() === 'AGENDA');
            let agendaDet = {};
            if (agendaAsgn?.detalle) {
                if (typeof agendaAsgn.detalle === 'object') {
                    agendaDet = agendaAsgn.detalle;
                } else if (typeof agendaAsgn.detalle === 'string' && agendaAsgn.detalle.trim().startsWith('{')) {
                    try { agendaDet = JSON.parse(agendaAsgn.detalle); } catch (e) {}
                }
            }

            const rawAgendaDate = agendaDet['Día'] || agendaDet['Dia'] || agendaDet['Fecha'] || formData.fechaEvento || formData.resolutionDate;
            setCalendarDate(formatDateISO(rawAgendaDate) || new Date().toISOString().split('T')[0]);

            const rawAgendaTime = (agendaDet['Hora'] || '').toString().trim();
            setCalendarTime(rawAgendaTime.length >= 5 ? rawAgendaTime.slice(0, 5) : rawAgendaTime);

            const locCity = agendaDet['Lugar - Localidad'] || formData.locationName || '';
            const locBarrio = agendaDet['Lugar - Barrio'] || formData.barrio || '';
            const locDir = agendaDet['Dirección'] || formData.direccion || '';
            const locParts = [
                locDir,
                locBarrio ? `Barrio: ${locBarrio}` : '',
                locCity
            ].filter(Boolean);
            setCalendarLocation(locParts.join(', '));

            const obsRef = approveObservations || approvedAgendaAssignment?.observaciones || 'Sin observaciones';
            const asistRef = asistencia || formData.asistencia || 'No especificada';
            const desc = `Detalle del Caso: ${formData.description || 'Sin descripción'}\nObservaciones de la Resolución: ${obsRef}\nAsistencia Registrada: ${asistRef}`;
            setCalendarDescription(desc);
        }
    }, [showApproveConfirm, showCalendarModal, myAssignment, approvedAgendaAssignment, formData.assignments, formData.type, formData.id, formData.person, formData.fechaEvento, formData.resolutionDate, formData.locationName, formData.barrio, formData.direccion, formData.description, formData.asistencia, approveObservations, asistencia]);

    // Computar zonas únicas de responsables (soportando múltiples zonas separadas por coma)
    const uniqueZones = [...new Set(responsables.flatMap(r => (r.zone || '').split(',').map(z => z.trim()).filter(Boolean)))].sort();

    // Filtrar responsables por zona seleccionada
    const filteredResponsables = selectedZone
        ? responsables.filter(r => (r.zone || '').split(',').map(z => z.trim().toLowerCase()).includes(selectedZone.trim().toLowerCase()))
        : [];

    if (!isOpen) return null;

    // Las declaraciones de myAssignment, myApprovedAssignment, isPendingResolutor e isApproveDisabled fueron movidas al inicio del componente para evitar ReferenceError.

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-2xl w-full max-w-6xl overflow-hidden animate-in zoom-in-95 duration-200">
                <div className="flex items-center justify-between p-6 border-b border-gray-700 bg-gray-800/50">
                    <h2 className="text-xl font-bold flex items-center gap-2">
                        <Clipboard className="text-indigo-500" />
                        {isReadOnly ? `Detalle de la Solicitud #${formData.id} (Solo Lectura)` : (formData.id ? `Editar Solicitud #${formData.id}` : 'Nueva Solicitud')}
                    </h2>
                    <button onClick={onClose} title="Cerrar" className="text-gray-400 hover:text-white transition-colors">
                        <X className="h-6 w-6" />
                    </button>
                </div>

                <div className="flex border-b border-gray-700 px-6 bg-gray-900/20">
                    <button
                        type="button"
                        onClick={() => setActiveTab('detalles')}
                        className={`px-4 py-3 font-bold text-sm tracking-wide ${activeTab === 'detalles' ? 'text-indigo-400 border-b-2 border-indigo-500' : 'text-gray-500 hover:text-gray-300'}`}
                    >
                        Formulario / Detalles
                    </button>
                    <button
                        type="button"
                        disabled={!formData.id}
                        onClick={() => setActiveTab('comentarios')}
                        title={!formData.id ? "Debe guardar la solicitud primero para escribir notas" : ""}
                        className={`px-4 py-3 font-bold text-sm tracking-wide flex items-center gap-2 transition-all ${
                            !formData.id 
                                ? 'text-gray-600 opacity-50 cursor-not-allowed' 
                                : activeTab === 'comentarios' ? 'text-indigo-400 border-b-2 border-indigo-500' : 'text-gray-500 hover:text-gray-300'
                        }`}
                    >
                        <MessageSquare className="h-4 w-4" /> Notas Seguimiento
                    </button>
                    <button
                        type="button"
                        disabled={!formData.id}
                        onClick={() => setActiveTab('historial')}
                        title={!formData.id ? "El historial estará disponible una vez guardada la solicitud" : ""}
                        className={`px-4 py-3 font-bold text-sm tracking-wide flex items-center gap-2 transition-all ${
                            !formData.id 
                                ? 'text-gray-600 opacity-50 cursor-not-allowed' 
                                : activeTab === 'historial' ? 'text-indigo-400 border-b-2 border-indigo-500' : 'text-gray-500 hover:text-gray-300'
                        }`}
                    >
                        <History className="h-4 w-4" /> Historial
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('adjuntos')}
                        className={`px-4 py-3 font-bold text-sm tracking-wide flex items-center gap-2 transition-all ${
                            activeTab === 'adjuntos' ? 'text-indigo-400 border-b-2 border-indigo-500' : 'text-gray-500 hover:text-gray-300'
                        }`}
                    >
                        <FileText className="h-4 w-4" /> Adjuntos
                        {(!formData.id ? pendingGeneralFiles.length > 0 : adjuntos.length > 0) && (
                            <span className="bg-indigo-600 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                                {!formData.id ? pendingGeneralFiles.length : adjuntos.length}
                            </span>
                        )}
                    </button>
                </div>

                <div className="max-h-[76vh] overflow-y-auto custom-scrollbar">
                    {activeTab === 'detalles' && (
                        <form onSubmit={handleSubmit} className="p-6">
                            <fieldset disabled={isReadOnly} className="space-y-5">

                    {/* Banner de restricción de edición de carga original (Punto 6) */}
                    {!canEditInitialData && !isReadOnly && (
                        <div className="p-3 bg-amber-950/40 border border-amber-500/50 rounded-xl flex items-center gap-2.5 text-xs text-amber-200">
                            <Lock className="h-4 w-4 text-amber-400 shrink-0" />
                            <span>Los datos de la carga inicial solo pueden ser modificados por el Operador o el Responsable que cargó este pedido.</span>
                        </div>
                    )}

                    {/* Cartel destacado de resoluciones rechazadas (visible para todos los roles) */}
                    {(formData.assignments || []).some(a => a.rejected) && (
                        <div
                            data-testid="banner-resoluciones-rechazadas"
                            className="p-3.5 bg-red-950/50 border border-red-500/60 rounded-xl space-y-1.5 text-xs text-red-100"
                        >
                            <div className="font-bold text-red-300 flex items-center gap-2 uppercase tracking-wider text-[11px]">
                                <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
                                Resolución Rechazada
                            </div>
                            {(formData.assignments || []).filter(a => a.rejected).map((rej, idx) => (
                                <div key={rej.id || idx} className="pl-6 leading-snug">
                                    <span className="font-bold text-red-200">{rej.tipoResolucion}</span>
                                    {' — Rechazado por '}
                                    <span className="font-bold text-white">{rej.resolutorName || rej.resolutorEmail || 'Resolutor'}</span>
                                    {rej.observaciones ? `: "${rej.observaciones}"` : ''}
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Layout responsivo de dos columnas en escritorio (Opción A) */}
                    <div data-testid="solicitud-modal-two-col" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        {/* COLUMNA IZQUIERDA: Datos de la Solicitud */}
                        <div className="lg:col-span-6 space-y-5">

                    {/* Datos de la Persona */}
                    <div className="space-y-4 p-4 bg-gray-900/40 rounded-xl border border-gray-700">
                        <h3 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                            <UserIcon className="h-4 w-4 text-indigo-400" /> Solicitante
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="md:col-span-2">
                                <PersonAutocomplete
                                    value={formData.person.name}
                                    placeholder="Buscar por nombre o DNI (Autocompletado inteligente)..."
                                    required
                                    disabled={!canEditInitialData || isReadOnly}
                                    label="Nombre Completo / Institución"
                                    selectedPerson={selectedPersonStats || formData.person}
                                    showStatsBadge={true}
                                    onChange={(val) => setFormData({ ...formData, person: { ...formData.person, name: val } })}
                                    onSelect={(p) => {
                                        const newLocation = p.locationName || formData.locationName;
                                        setFormData({
                                            ...formData,
                                            person: {
                                                ...formData.person,
                                                id: p.id,
                                                name: p.name,
                                                phone: p.phone || formData.person.phone,
                                                dni: p.dni || formData.person.dni,
                                                type: p.type || formData.person.type,
                                                subType: p.subType || formData.person.subType
                                            },
                                            locationName: newLocation
                                        });
                                        setSelectedPersonStats(p);
                                        setDniCollision(null);
                                    }}
                                    onClear={() => {
                                        setFormData({
                                            ...formData,
                                            person: { ...formData.person, id: null, name: '' }
                                        });
                                        setSelectedPersonStats(null);
                                        setDniCollision(null);
                                    }}
                                />
                            </div>

                            {/* Alerta interactiva de Inconsistencia por DNI (CDU-08) */}
                            {dniCollision && (
                                <div className="md:col-span-2 p-3.5 bg-amber-950/40 border border-amber-500/50 rounded-xl space-y-2 animate-in fade-in duration-200">
                                    <div className="flex items-start gap-2.5">
                                        <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                                        <div className="text-xs text-amber-200">
                                            <p className="font-bold text-amber-300">Detección de Inconsistencia por DNI</p>
                                            <p className="mt-0.5">
                                                El DNI ingresado (<strong>{dniCollision.dni}</strong>) ya pertenece a <strong>{dniCollision.name}</strong> en el sistema. ¿Desea utilizar sus datos registrados?
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex justify-end gap-2 pt-1">
                                        <button
                                            type="button"
                                            onClick={() => setDniCollision(null)}
                                            className="px-3 py-1 text-xs text-gray-400 hover:text-white rounded-lg hover:bg-gray-800 transition-colors"
                                        >
                                            Mantener datos actuales
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setFormData({
                                                    ...formData,
                                                    person: {
                                                        ...formData.person,
                                                        id: dniCollision.id,
                                                        name: dniCollision.name,
                                                        phone: dniCollision.phone || formData.person.phone,
                                                        dni: dniCollision.dni,
                                                        type: dniCollision.type || formData.person.type,
                                                        subType: dniCollision.subType || formData.person.subType
                                                    },
                                                    locationName: dniCollision.locationName || formData.locationName
                                                });
                                                setSelectedPersonStats(dniCollision);
                                                setDniCollision(null);
                                                toast.success(`Datos actualizados con la ficha de ${dniCollision.name}`);
                                            }}
                                            className="px-3.5 py-1 text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white rounded-lg shadow transition-colors"
                                        >
                                            Sí, utilizar datos de {dniCollision.name}
                                        </button>
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="block text-sm text-gray-500 mb-1">Redes Sociales / Perfil</label>
                                <input
                                    type="text"
                                    placeholder="Ej: @usuario o link de perfil"
                                    disabled={!canEditInitialData || isReadOnly}
                                    className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                    value={formData.person.socialMedia || ''}
                                    onChange={(e) => setFormData({ ...formData, person: { ...formData.person, socialMedia: e.target.value } })}
                                />
                            </div>
                            <div>
                                <label className="block text-sm text-gray-500 mb-1">
                                    Teléfono <span className="text-[11px] text-gray-400 font-normal">(10 dígitos, sin +54)</span>
                                </label>
                                <input
                                    type="tel"
                                    inputMode="numeric"
                                    data-testid="solicitud-phone-input"
                                    placeholder="Ej: 3425415619"
                                    disabled={!canEditInitialData || isReadOnly}
                                    className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white disabled:opacity-50"
                                    value={formData.person.phone}
                                    onChange={(e) => setFormData({ ...formData, person: { ...formData.person, phone: maskArgentinaPhoneInput(e.target.value) } })}
                                    onBlur={(e) => setFormData({ ...formData, person: { ...formData.person, phone: normalizeArgentinaPhone(e.target.value).slice(0, 10) } })}
                                />
                            </div>
                            <div>
                                <label className="block text-sm text-gray-500 mb-1">Tipo Solicitante</label>
                                <select
                                    disabled={!canEditInitialData || isReadOnly}
                                    className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                    value={formData.person.type || ''}
                                    onChange={(e) => setFormData({ ...formData, person: { ...formData.person, type: e.target.value, subType: '' } })}
                                >
                                    <option value="">Seleccionar...</option>
                                    <option value="Institucional">Institucional</option>
                                    <option value="Personal">Personal</option>
                                </select>
                            </div>
                            {formData.person.type === 'Personal' && (
                                <div>
                                    <label className="block text-sm text-gray-500 mb-1">Subtipo Personal</label>
                                    <select
                                        disabled={!canEditInitialData || isReadOnly}
                                        className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                        value={formData.person.subType || ''}
                                        onChange={(e) => setFormData({ ...formData, person: { ...formData.person, subType: e.target.value } })}
                                    >
                                        <option value="">Seleccionar...</option>
                                        <option value="joven">Joven</option>
                                        <option value="emprendedor">Emprendedor</option>
                                        <option value="referente">Referente</option>
                                        <option value="otro">Otro</option>
                                    </select>
                                </div>
                            )}
                            {formData.person.type === 'Institucional' && (
                                <div>
                                    <label className="block text-sm text-gray-500 mb-1">Subtipo Institucional</label>
                                    <select
                                        disabled={!canEditInitialData || isReadOnly}
                                        className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                        value={formData.person.subType || ''}
                                        onChange={(e) => setFormData({ ...formData, person: { ...formData.person, subType: e.target.value } })}
                                    >
                                        <option value="">Seleccionar...</option>
                                        <option value="Club">Club</option>
                                        <option value="Iglesia">Iglesia</option>
                                        <option value="Escuela">Escuela</option>
                                        <option value="Gobierno Local">Gobierno Local</option>
                                        <option value="ONGs">ONGs</option>
                                        <option value="Grupo social">Grupo social</option>
                                        <option value="Comedor/Merendero">Comedor/Merendero</option>
                                        <option value="otro">Otro</option>
                                    </select>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="space-y-4 p-4 bg-gray-900/40 rounded-xl border border-gray-700">
                        <h3 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-indigo-400" /> Ubicación
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-sm text-gray-500 mb-1">Localidad</label>
                                <select
                                    required={canEditInitialData && !isReadOnly}
                                    disabled={!canEditInitialData || isReadOnly}
                                    className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                    value={formData.locationName}
                                    onChange={(e) => setFormData({ ...formData, locationName: e.target.value, barrio: '' })} // Reset barrio al cambiar ciudad
                                >
                                    <option value="">Seleccione Localidad...</option>
                                    {availableCities.map(c => (
                                        <option key={c.id} value={c.name}>{c.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm text-gray-500 mb-1">Barrio</label>
                                <select
                                    required={canEditInitialData && !isReadOnly}
                                    className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                    value={formData.barrio}
                                    onChange={(e) => setFormData({ ...formData, barrio: e.target.value })}
                                    disabled={!canEditInitialData || isReadOnly || !formData.locationName}
                                >
                                    <option value="">{selectedCity ? "Seleccione Barrio..." : "Primero elija localidad"}</option>
                                    {availableNeighborhoods.map(n => (
                                        <option key={n.id} value={n.name}>{n.name}</option>
                                    ))}
                                </select>
                            </div>
                            {user?.role !== 'OPERADOR' && user?.role !== 'DISTRIBUIDOR' && (
                                <div>
                                    <label className="block text-sm text-gray-500 mb-1">Zona / Eje</label>
                                    <input
                                        type="text"
                                        className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                        value={formData.zone || ''}
                                        disabled={isResponsable}
                                        onChange={(e) => setFormData({ ...formData, zone: e.target.value })}
                                        placeholder="Auto-asignada, o escriba aquí..."
                                    />
                                </div>
                            )}
                        </div>
                        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="md:col-span-2">
                                <label className="block text-sm text-gray-500 mb-1">
                                    Dirección <span className="text-xs text-indigo-400 font-normal">(Opcional — indicar dirección exacta si es un evento)</span>
                                </label>
                                <input
                                    type="text"
                                    data-testid="solicitud-direccion-input"
                                    disabled={!canEditInitialData || isReadOnly}
                                    className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                    value={formData.direccion || ''}
                                    onChange={(e) => setFormData({ ...formData, direccion: e.target.value })}
                                    placeholder="Ej: Bv. Gálvez 1540 / Club Unión..."
                                />
                            </div>
                            <div>
                                <label className="block text-sm text-gray-500 mb-1">
                                    Fecha del Evento <span className="text-xs text-indigo-400 font-normal">(Opcional)</span>
                                </label>
                                <input
                                    type="date"
                                    data-testid="solicitud-fecha-evento-input"
                                    disabled={!canEditInitialData || isReadOnly}
                                    className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                    value={formData.fechaEvento || ''}
                                    onChange={(e) => setFormData({ ...formData, fechaEvento: e.target.value })}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Descripción de la Solicitud */}
                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-1">Descripción / Pedido</label>
                        <textarea
                            ref={descriptionRef}
                            required
                            rows="4"
                            disabled={!canEditInitialData || isReadOnly}
                            className="w-full min-h-[110px] max-h-[320px] overflow-y-auto resize-y bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white leading-relaxed outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-80"
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-1">Observación</label>
                        <textarea
                            rows="2"
                            className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500"
                            value={formData.observation}
                            onChange={(e) => setFormData({ ...formData, observation: e.target.value })}
                        />
                    </div>

                    {/* Tema Solicitud, Origen y Fecha de Ingreso */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-400 mb-1">Tema Solicitud</label>
                            <select
                                disabled={!canEditInitialData || isReadOnly}
                                className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-50"
                                value={formData.tema || ''}
                                onChange={(e) => setFormData({ ...formData, tema: e.target.value })}
                            >
                                <option value="">Seleccionar Tema...</option>
                                <option value="DEPORTE">DEPORTE</option>
                                <option value="SALUD">SALUD</option>
                                <option value="CULTURA">CULTURA</option>
                                <option value="EDUCACIÓN">EDUCACIÓN</option>
                                <option value="SEGURIDAD">SEGURIDAD</option>
                                <option value="VIVIENDA">VIVIENDA</option>
                                <option value="TRABAJO / EMPRENDEDOR">TRABAJO / EMPRENDEDOR</option>
                                <option value="ECONOMÍA - PRODUCCIÓN">ECONOMÍA - PRODUCCIÓN</option>
                                <option value="TEMAS MUNICIPALES">TEMAS MUNICIPALES</option>
                                <option value="TEMAS PROVINCIALES">TEMAS PROVINCIALES</option>
                                <option value="ASISTENCIA / SUBSISTENCIA">ASISTENCIA / SUBSISTENCIA</option>
                                <option value="OTROS">OTROS</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-400 mb-1">Origen</label>
                            <select
                                disabled={!canEditInitialData || isReadOnly}
                                className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-50"
                                value={formData.origin || 'Directo de paco'}
                                onChange={(e) => setFormData({ ...formData, origin: e.target.value })}
                            >
                                <option value="Directo de paco">Directo de paco</option>
                                <option value="Territorio">Territorio</option>
                                <option value="Oficina">Oficina</option>
                                <option value="Nota / Expediente">Nota / Expediente</option>
                                <option value="Email">Email</option>
                                <option value="Instagram">Instagram</option>
                                <option value="Facebook">Facebook</option>
                                <option value="Derivado">Derivado</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-400 mb-1">Fecha de Ingreso</label>
                            <input
                                type="date"
                                className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white"
                                value={formData.entryDate}
                                onChange={(e) => setFormData({ ...formData, entryDate: e.target.value })}
                            />
                        </div>
                    </div>
                        </div>{/* Fin Columna Izquierda */}

                        {/* COLUMNA DERECHA: Gestión, Asignaciones y Resoluciones */}
                        <div className="lg:col-span-6 space-y-5">
                    {/* Bloque de Gestión: Tipo, Estado, Zona y Responsable */}
                    {(!!formData.id || user?.role !== 'OPERADOR') && (
                        <div className="p-4 bg-gray-900/40 rounded-xl border border-gray-700 space-y-4">
                            <h3 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                                <LayoutDashboard className="h-4 w-4 text-indigo-400" /> Gestión y Asignación
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {!!formData.id && user?.role !== 'DISTRIBUIDOR' && (
                                    <div>
                                        <label className="block text-sm font-medium text-gray-400 mb-1">Tipo</label>
                                        <select
                                            className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-50"
                                            value={formData.type}
                                            disabled={true}
                                            onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                                        >
                                            <option value="PEDIDO">Pedido</option>
                                            <option value="SUBSIDIO">Subsidio</option>
                                            <option value="AGENDA">Agenda</option>
                                        </select>
                                    </div>
                                )}
                                {!!formData.id && (
                                    <div>
                                        <label className="block text-sm font-medium text-gray-400 mb-1">
                                            Estado {!canEditStatus && <span className="text-xs text-gray-500 font-normal">(Solo lectura)</span>}
                                        </label>
                                        <select
                                            data-testid="solicitud-status-select"
                                            disabled={!canEditStatus || isReadOnly}
                                            className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                                            value={formData.status}
                                            onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                                        >
                                            <option value="pendiente" disabled={Boolean(formData.responsableId) || !canEditAllStatuses}>
                                                Pendiente {formData.responsableId ? '(Desasignar responsable para volver a pendiente)' : ''}
                                            </option>
                                            <option value="en proceso" disabled={!canEditAllStatuses}>Asignadas</option>
                                            <option value="en resolucion" disabled={!canEditAllStatuses}>En Resolución</option>
                                            <option value="completadas" disabled={!canEditAllStatuses}>Resueltas</option>
                                            <option value="rechazada" disabled={!canEditAllStatuses}>Rechazado</option>
                                            {/* Renderizar la opción 'Consideración' solo para usuarios autorizados (Administrador, Responsable o Resolutor de Subsidio) o si el estado actual ya es 'consideracion' */}
                                            {canPonerConsideracion && (
                                                <option value="consideracion">Consideración</option>
                                            )}
                                        </select>
                                    </div>
                                )}
                                {user?.role !== 'OPERADOR' && (
                                    <>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-400 mb-1">Zona Territorial</label>
                                            <select
                                                className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                                value={selectedZone}
                                                disabled={isResponsable && (!isNewSolicitud || !hasMultipleUserZones)}
                                                onChange={(e) => {
                                                    const z = e.target.value;
                                                    setSelectedZone(z);
                                                    // Si es un responsable eligiendo entre sus propias zonas, conserva su asignación propia
                                                    setFormData(prev => ({ 
                                                        ...prev, 
                                                        responsableId: isResponsable ? prev.responsableId : '',
                                                        zone: z
                                                    }));
                                                }}
                                            >
                                                <option value="">Seleccionar Zona...</option>
                                                {(isResponsable && hasMultipleUserZones ? userZones : uniqueZones).map(z => (
                                                    <option key={z} value={z}>{z}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-400 mb-1">Responsable</label>
                                            <select
                                                className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                                                value={formData.responsableId}
                                                disabled={isResponsable || !selectedZone}
                                                onChange={(e) => {
                                                    const respId = e.target.value;
                                                    const selectedResp = responsables.find(r => r.id.toString() === respId.toString());
                                                    const nextStatus = (respId && formData.status === 'pendiente')
                                                        ? 'en proceso'
                                                        : (!respId && formData.status === 'en proceso' ? 'pendiente' : formData.status);
                                                    setFormData({ 
                                                        ...formData, 
                                                        responsableId: respId,
                                                        status: nextStatus,
                                                        zone: selectedZone || (selectedResp ? selectedResp.zone : '')
                                                    });
                                                }}
                                            >
                                                <option value="">-- Sin Asignar (Pool de Zona) --</option>
                                                {filteredResponsables.map(r => (
                                                    <option key={r.id} value={r.id}>{r.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Campos específicos de Agenda para visualización de solo lectura */}
                    {formData.type === 'AGENDA' && formData.asistencia && (
                        <div className="p-4 bg-indigo-950/40 border border-indigo-850 rounded-xl animate-in slide-in-from-top-2">
                            <span className="text-xs font-semibold text-indigo-400 uppercase tracking-widest block mb-1">Asistencia de la Agenda</span>
                            <div className="text-sm font-bold text-white uppercase flex items-center gap-2">
                                <Check className="h-4 w-4 text-emerald-500" />
                                {formData.asistencia}
                            </div>
                        </div>
                    )}

                    {/* Campos específicos de Subsidio */}
                    {(formData.type?.toUpperCase().includes('SUBSIDIO')) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-in slide-in-from-top-2 p-4 bg-emerald-900/20 rounded-xl border border-emerald-800/50">
                            <div>
                                <label className="block text-sm font-medium text-emerald-400 mb-1 flex items-center gap-1">
                                    <UserIcon className="h-3 w-3" /> DNI Beneficiario {requiresPersonDni ? <span className="text-red-400 font-bold">*</span> : <span className="text-xs text-gray-400 font-normal">(Opcional)</span>}
                                </label>
                                <input
                                    type="text"
                                    required={requiresPersonDni}
                                    placeholder="Ej: 34567890"
                                    className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                    value={formData.person?.dni || ''}
                                    onChange={(e) => setFormData({ ...formData, person: { ...formData.person, dni: e.target.value } })}
                                    onBlur={handleDniBlur}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-emerald-400 mb-1 flex items-center gap-1">
                                    <DollarSign className="h-3 w-3" /> Monto (Opcional)
                                </label>
                                <input
                                    type="number"
                                    step="0.01"
                                    placeholder="Ej: 50000"
                                    className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                    value={formData.amount}
                                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-emerald-400 mb-1 flex items-center gap-1">
                                    <Calendar className="h-3 w-3" /> Fecha Entrega (Opcional)
                                </label>
                                <input
                                    type="date"
                                    className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                    value={formData.grantDate}
                                    onChange={(e) => setFormData({ ...formData, grantDate: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-emerald-400 mb-1 flex items-center gap-1">
                                    <LayoutDashboard className="h-3 w-3" /> Tipo Subsidio (Opcional)
                                </label>
                                <select
                                    className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                    value={formData.subsidioType || ''}
                                    onChange={(e) => setFormData({ ...formData, subsidioType: e.target.value })}
                                >
                                    <option value="">Seleccionar...</option>
                                    <option value="Culturales">Culturales</option>
                                    <option value="Deportes">Deportes</option>
                                    <option value="Viajes">Viajes</option>
                                    <option value="Emprendimientos">Emprendimientos</option>
                                    <option value="Subsistencia">Subsistencia</option>
                                    <option value="Otros">Otros</option>
                                </select>
                            </div>
                            <div className="sm:col-span-2">
                                <label className="block text-sm font-medium text-emerald-400 mb-1 flex items-center gap-1">
                                    <Clipboard className="h-3 w-3" /> ¿Por dónde? <span className="text-xs text-gray-400 font-normal">(Canal / Proveedor — editable por Resolutor de Subsidios)</span>
                                </label>
                                <input
                                    type="text"
                                    list="por-donde-sugerencias"
                                    data-testid="solicitud-por-donde-input"
                                    disabled={!canEditPorDonde}
                                    placeholder={canEditPorDonde ? "Ej: DIPUTADOS PERS, CHEQUE INSTITUCIONAL, CHEQUE PERSONAL..." : "Sin especificar"}
                                    className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60"
                                    value={formData.porDonde || ''}
                                    onChange={(e) => setFormData({ ...formData, porDonde: e.target.value })}
                                />
                            </div>
                        </div>
                    )}

                    {/* Campo ¿Por dónde? visible también cuando el pedido tiene asignación de Subsidio (ej. tipo PEDIDO o AGENDA) */}
                    {!(formData.type?.toUpperCase().includes('SUBSIDIO')) && (isSubsidio || Boolean(formData.porDonde)) && (
                        <div className="p-4 bg-emerald-900/20 rounded-xl border border-emerald-800/50">
                            <label className="block text-sm font-medium text-emerald-400 mb-1 flex items-center gap-1">
                                <Clipboard className="h-3 w-3" /> ¿Por dónde? <span className="text-xs text-gray-400 font-normal">(Canal / Proveedor — editable por Resolutor de Subsidios)</span>
                            </label>
                            <input
                                type="text"
                                list="por-donde-sugerencias"
                                data-testid="solicitud-por-donde-input"
                                disabled={!canEditPorDonde}
                                placeholder={canEditPorDonde ? "Ej: DIPUTADOS PERS, CHEQUE INSTITUCIONAL, CHEQUE PERSONAL..." : "Sin especificar"}
                                className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60"
                                value={formData.porDonde || ''}
                                onChange={(e) => setFormData({ ...formData, porDonde: e.target.value })}
                            />
                        </div>
                    )}

                    <datalist id="por-donde-sugerencias">
                        <option value="DIPUTADOS PERS" />
                        <option value="CHEQUE INSTITUCIONAL" />
                        <option value="CHEQUE PERSONAL" />
                    </datalist>

                    {user?.role !== 'OPERADOR' && user?.role !== 'DISTRIBUIDOR' && myApprovedAssignment && (
                        <div className="bg-emerald-900/40 p-4 rounded-xl border border-emerald-700/50 flex flex-col gap-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-bold text-emerald-400">✅ Resolución Finalizada</span>
                                {hasApprovedAgenda && hasGoogleCalendarEvent && (
                                    <span
                                        data-testid="badge-evento-calendar-creado"
                                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40"
                                    >
                                        <Calendar className="h-3.5 w-3.5" /> Evento creado en Google Calendar
                                    </span>
                                )}
                            </div>
                            {myApprovedAssignment.observaciones && (
                                <p className="text-xs text-emerald-200 italic">"{myApprovedAssignment.observaciones}"</p>
                            )}
                            {canCreatePostApproveCalendarEvent && (
                                <div className="pt-1">
                                    <button
                                        type="button"
                                        onClick={() => setShowCalendarModal(true)}
                                        disabled={loading}
                                        className="bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                        <Calendar className="h-3.5 w-3.5" />
                                        Crear evento en Google Calendar
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {user?.role !== 'OPERADOR' && user?.role !== 'DISTRIBUIDOR' && myRejectedAssignment && (
                        <div className="bg-red-900/30 p-4 rounded-xl border border-red-700/50 flex flex-col gap-1">
                            <span className="text-sm font-bold text-red-400">❌ Resolución Rechazada</span>
                            {myRejectedAssignment.observaciones && (
                                <p className="text-xs text-red-200 italic">"{myRejectedAssignment.observaciones}"</p>
                            )}
                        </div>
                    )}

                    {/* Sección de Asignaciones Múltiples (Resolutores) */}
                    {(user?.role === 'RESPONSABLE' || user?.role === 'ADMINISTRADOR' || formData.assignments.length > 0) && (
                    <div className="p-4 bg-indigo-900/10 rounded-xl border border-indigo-700/30 space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-semibold text-indigo-300 flex items-center gap-2">
                                <Users className="h-4 w-4" /> Asignaciones Múltiples (Resolutores)
                            </h3>
                            {!isResolutor && !isReadOnly && (
                                (formData.status || '').trim().toLowerCase() !== 'completadas' || isAssignedResponsable || isAdminRole
                            ) && (
                                <button
                                    type="button"
                                    data-testid="btn-agregar-asignacion"
                                    onClick={() => {
                                        setFormData({
                                            ...formData,
                                            assignments: [...formData.assignments, { resolutorEmail: '', tipoResolucion: '', detalle: '' }]
                                        });
                                    }}
                                    className="text-xs flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white px-2 py-1 rounded transition-colors"
                                >
                                    <Plus className="h-3 w-3" /> Agregar
                                </button>
                            )}
                        </div>

                        {formData.assignments.length === 0 ? (
                            <p className="text-xs text-gray-500 italic">No hay asignaciones secundarias.</p>
                        ) : (
                            <div className="space-y-3">
                                {formData.assignments.map((assignment, index) => (
                                    <div key={index} className="flex flex-col gap-2 p-3 bg-gray-900/60 rounded-lg border border-gray-700 relative group">
                                        <div className="flex items-center gap-2">
                                            <select
                                                className="flex-1 bg-gray-800 border border-gray-600 rounded px-2 py-1 text-sm text-white disabled:opacity-70"
                                                disabled={isResolutor || isReadOnly}
                                                value={assignment.tipoResolucion}
                                                onChange={(e) => {
                                                    const type = e.target.value;
                                                    const config = tiposResolucion.find(c => c.tipo === type);
                                                    const newAssignments = [...formData.assignments];
                                                    let currentDet = typeof assignment.detalle === 'object' && assignment.detalle !== null ? { ...assignment.detalle } : {};
                                                    // Autocompletado inteligente: prellena atributos vacíos con los datos ya cargados en la solicitud
                                                    const fillIfEmpty = (key, val) => {
                                                        if ((currentDet[key] === undefined || currentDet[key] === null || String(currentDet[key]).trim() === '') && val !== undefined && val !== null && String(val).trim() !== '') {
                                                            currentDet[key] = String(val).trim();
                                                        }
                                                    };
                                                    const upperType = (type || '').toUpperCase();
                                                    const assignedRespObj = responsables.find(r => String(r.id) === String(formData.responsableId));
                                                    const respNombre = assignedRespObj?.name || '';

                                                    if (upperType === 'AGENDA') {
                                                        fillIfEmpty('Lugar - Localidad', formData.locationName);
                                                        fillIfEmpty('Lugar - Barrio', formData.barrio);
                                                        fillIfEmpty('Dirección', formData.direccion);
                                                        fillIfEmpty('Día', formData.fechaEvento);
                                                        fillIfEmpty('Descripción/temario', formData.description);
                                                        fillIfEmpty('Descripción/monto', formData.amount);
                                                        fillIfEmpty('Responsable', respNombre);
                                                        const obsConDir = [formData.observation, formData.direccion ? `Dirección: ${formData.direccion}` : ''].filter(Boolean).join(' | ');
                                                        fillIfEmpty('Observación', obsConDir);
                                                    } else if (upperType.includes('DECLARACION') || upperType.includes('DECLARACIÓN')) {
                                                        fillIfEmpty('Localidad', formData.locationName);
                                                        fillIfEmpty('Dirección', formData.direccion);
                                                        fillIfEmpty('Fecha', formData.fechaEvento);
                                                        fillIfEmpty('Descripción', formData.description);
                                                        fillIfEmpty('Observaciones', formData.observation);
                                                        fillIfEmpty('Responsable', respNombre);
                                                        if (formData.person?.type !== 'Personal') {
                                                            fillIfEmpty('Institución a declarar', formData.person?.name);
                                                        }
                                                    } else if (upperType.includes('SUBSIDIO')) {
                                                        fillIfEmpty('Localidad', formData.locationName);
                                                        fillIfEmpty('Fecha del evento', formData.fechaEvento);
                                                        fillIfEmpty('Observaciones', formData.observation);
                                                        const defaultTipoPedido = formData.person?.type === 'Personal'
                                                            ? 'Personal'
                                                            : (upperType === 'SUBSIDIO EN ESPECIE' ? 'Institucional en especie' : 'Institucional en dinero');
                                                        if (upperType === 'SUBSIDIO EN ESPECIE') {
                                                            currentDet['Tipo de pedido'] = 'Institucional en especie';
                                                            fillIfEmpty('Monto solicitado', formData.amount);
                                                            fillIfEmpty('Descripción de bienes solicitados', formData.description);
                                                        } else {
                                                            if (!currentDet['Tipo de pedido'] || currentDet['Tipo de pedido'] === 'Institucional en especie') {
                                                                currentDet['Tipo de pedido'] = defaultTipoPedido;
                                                            }
                                                            fillIfEmpty('Monto', formData.amount);
                                                        }
                                                        const effectiveTipoPedido = currentDet['Tipo de pedido'] || defaultTipoPedido;
                                                        if (effectiveTipoPedido === 'Personal') {
                                                            fillIfEmpty('Nombre y apellido', formData.person?.name);
                                                            fillIfEmpty('DNI', formData.person?.dni);
                                                            fillIfEmpty('Teléfono', formData.person?.phone);
                                                            fillIfEmpty('Dirección de DNI', formData.direccion);
                                                        } else {
                                                            fillIfEmpty('Nombre de institución', formData.person?.name);
                                                            fillIfEmpty('Dirección de institución', formData.direccion);
                                                        }
                                                    } else if (upperType === 'OTRO' || upperType === 'OTRA') {
                                                        fillIfEmpty('Descripción corta', formData.tema || (formData.description || '').slice(0, 100));
                                                        fillIfEmpty('Detalle de resolución', formData.description);
                                                    }
                                                    newAssignments[index] = { 
                                                        ...assignment, 
                                                        tipoResolucion: type,
                                                        // Queda en Pool compartido (sin resolutor nominal) para que cualquier resolutor de este tipo pueda tomarlo
                                                        resolutorEmail: '',
                                                        resolutorName: '',
                                                        detalle: currentDet
                                                    };
                                                    setFormData({ ...formData, assignments: newAssignments });
                                                }}
                                            >
                                                <option value="">Seleccione Área...</option>
                                                {tiposResolucion.length === 0 && (
                                                    <option value="" disabled>No hay tipos de resolución (configúrelos en Settings)</option>
                                                )}
                                                {tiposResolucion.map(c => {
                                                    let displayTipo = c.tipo;
                                                    const upper = (c.tipo || '').toUpperCase();
                                                    if (upper === 'AGENDA') displayTipo = 'Agenda';
                                                    else if (upper === 'SUBSIDIO' || upper === 'SUBSIDIO EN DINERO') displayTipo = 'Subsidio en Dinero';
                                                    else if (upper === 'SUBSIDIO EN ESPECIE') displayTipo = 'Subsidio en Especie';
                                                    else if (upper.includes('DECLARACION') || upper.includes('DECLARACIÓN')) displayTipo = 'Declaración de interés';
                                                    else if (upper === 'OTRA' || upper === 'OTRO') displayTipo = 'Otro';
                                                    return (
                                                        <option key={c.id} value={c.tipo}>
                                                            {displayTipo}
                                                        </option>
                                                    );
                                                })}
                                            </select>
                                            {(() => {
                                                const isSubsidioAssoc = (assignment.tipoResolucion || '').toUpperCase().includes('SUBSIDIO');
                                                const isAssignedResolutor = Boolean(
                                                    (assignment.resolutorEmail && user?.email && assignment.resolutorEmail.toLowerCase() === user.email.toLowerCase())
                                                );
                                                const isPoolResolutorOfType = Boolean(
                                                    !assignment.resolutorEmail && userTiposResolucion.includes((assignment.tipoResolucion || '').trim().toUpperCase())
                                                );
                                                const canEditThisAsgn = isNewSolicitud || (isSubsidioAssoc ? (isCreator || isAssignedResponsable || isAssignedResolutor || isPoolResolutorOfType || isOperadorOrAdmin) : (!isResolutor || isAssignedResolutor || isPoolResolutorOfType || isOperadorOrAdmin || isCreator));
                                                
                                                return !isReadOnly && canEditThisAsgn && (!isResolutor || isOperadorOrAdmin) && (
                                                    <button 
                                                        type="button"
                                                        onClick={() => {
                                                            const newAssignments = formData.assignments.filter((_, i) => i !== index);
                                                            setFormData({ ...formData, assignments: newAssignments });
                                                        }}
                                                        className="text-red-400 hover:text-red-300 p-1"
                                                        title="Eliminar asignación"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </button>
                                                );
                                            })()}
                                        </div>
                                        <div className="flex flex-col mt-2">
                                                {(() => {
                                                    const config = tiposResolucion.find(c => c.tipo === assignment.tipoResolucion);
                                                    const isSubsidioAssoc = (assignment.tipoResolucion || '').toUpperCase().includes('SUBSIDIO');
                                                    const isAssignedResolutor = Boolean(
                                                        (assignment.resolutorEmail && user?.email && assignment.resolutorEmail.toLowerCase() === user.email.toLowerCase())
                                                    );
                                                    const isPoolResolutorOfType = Boolean(
                                                        !assignment.resolutorEmail && userTiposResolucion.includes((assignment.tipoResolucion || '').trim().toUpperCase())
                                                    );
                                                    // Punto 8: El responsable asignado, el creador, el resolutor asignado (o del pool de ese tipo) u operador/admin pueden editar los datos (nunca en modo solo lectura)
                                                    const canEditThis = !isReadOnly && (isNewSolicitud || (isSubsidioAssoc ? (isCreator || isAssignedResponsable || isAssignedResolutor || isPoolResolutorOfType || isOperadorOrAdmin) : (!isResolutor || isAssignedResolutor || isPoolResolutorOfType || isOperadorOrAdmin || isCreator)));
                                                    if (config && config.atributosConfig && config.atributosConfig.length > 0) {
                                                        const sortedCampos = [...config.atributosConfig].sort((a,b) => a.orden - b.orden);
                                                        const currentData = typeof assignment.detalle === 'object' && assignment.detalle !== null ? { ...assignment.detalle } : {};
                                                    if (assignment.tipoResolucion === 'AGENDA') {
                                                        if (!currentData['Lugar - Localidad'] && formData.locationName) {
                                                            currentData['Lugar - Localidad'] = formData.locationName;
                                                        }
                                                        if (!currentData['Lugar - Barrio'] && formData.barrio) {
                                                            currentData['Lugar - Barrio'] = formData.barrio;
                                                        }
                                                    }
                                                    if (assignment.tipoResolucion === 'DECLARACION DE INTERES' || assignment.tipoResolucion === 'DECLARACIÓN DE INTERÉS' || (assignment.tipoResolucion || '').includes('SUBSIDIO')) {
                                                        if (!currentData['Localidad'] && formData.locationName) {
                                                            currentData['Localidad'] = formData.locationName;
                                                        }
                                                    }
                                                    return (
                                                        <div className="space-y-4 p-4 bg-gray-800/80 border border-gray-600 rounded-lg shadow-inner">
                                                            {sortedCampos.map(ac => {
                                                                const campo = ac.atributo;

                                                                // Lógica condicional específica para SUBSIDIO
                                                                const isSubsidioAssoc = (assignment.tipoResolucion || '').toUpperCase().includes('SUBSIDIO');
                                                                if (isSubsidioAssoc) {
                                                                    let tipoPedido = currentData['Tipo de pedido'] || '';
                                                                    if (!tipoPedido) {
                                                                        if (formData.person?.type === 'Personal') tipoPedido = 'Personal';
                                                                        else if (assignment.tipoResolucion === 'SUBSIDIO EN ESPECIE') tipoPedido = 'Institucional en especie';
                                                                        else tipoPedido = 'Institucional en dinero';
                                                                    }
                                                                    const isEspecie = tipoPedido === 'Institucional en especie' || (assignment.tipoResolucion || '').trim().toUpperCase() === 'SUBSIDIO EN ESPECIE';

                                                                    // Retrocompatibilidad: si un subsidio en especie histórico tenía "Monto", reflejarlo en "Monto solicitado"
                                                                    if (isEspecie && currentData['Monto solicitado'] === undefined && currentData['Monto'] !== undefined && currentData['Monto'] !== '') {
                                                                        currentData['Monto solicitado'] = currentData['Monto'];
                                                                    }

                                                                    const camposPersonal = [
                                                                        'Nombre y apellido', 'DNI', 'Teléfono', 'Compañía', 'Dirección de DNI',
                                                                        'DNI frente', 'DNI dorso', 'Constancia de CBU'
                                                                    ];
                                                                    const camposInstitucionalDinero = [
                                                                        'Dirección de institución', 'Localidad',
                                                                        'Responsable 1: Nombre', 'Responsable 1: DNI', 'Responsable 1: Cargo',
                                                                        'Responsable 2: Nombre', 'Responsable 2: DNI', 'Responsable 2: Cargo',
                                                                        'Nota de pedido'
                                                                    ];
                                                                    const camposInstitucionalEspecie = [
                                                                        'Fecha del evento', 'Descripción de bienes solicitados', 'Descripción del monto y bienes solicitados',
                                                                        'Monto solicitado', 'Monto real', 'Fecha de pago', 'Número de factura'
                                                                    ];

                                                                    // En Subsidio en Especie se reemplaza "Monto" por "Monto solicitado" y "Monto real"
                                                                    if (campo.nombre === 'Monto' && isEspecie) {
                                                                        return null;
                                                                    }
                                                                    // Campos exclusivos de tipo Personal
                                                                    if (camposPersonal.includes(campo.nombre) && tipoPedido !== 'Personal') {
                                                                        return null;
                                                                    }
                                                                    // Nombre de institución es común a Institucional en dinero e Institucional en especie
                                                                    if (campo.nombre === 'Nombre de institución' && tipoPedido !== 'Institucional en dinero' && tipoPedido !== 'Institucional en especie') {
                                                                        return null;
                                                                    }
                                                                    // Campos exclusivos de Institucional en dinero
                                                                    if (camposInstitucionalDinero.includes(campo.nombre) && tipoPedido !== 'Institucional en dinero') {
                                                                        return null;
                                                                    }
                                                                    // Campos exclusivos de Subsidio en especie
                                                                    if (camposInstitucionalEspecie.includes(campo.nombre) && !isEspecie) {
                                                                        return null;
                                                                    }
                                                                }

                                                                // Lógica condicional específica para AGENDA (Etapa 11)
                                                                if (assignment.tipoResolucion === 'AGENDA') {
                                                                    if (campo.nombre === 'Descripción/monto' && currentData['Aporte?'] !== 'si') {
                                                                        return null;
                                                                    }
                                                                }

                                                                // Campo de Localidad para SUBSIDIO: Input de texto libre con sugerencias mediante datalist
                                                                if (isSubsidioAssoc && campo.nombre === 'Localidad') {
                                                                    const datalistId = `datalist-localidades-subsidio-${index}`;
                                                                    return (
                                                                        <div key={campo.id}>
                                                                            <label className="block text-[11px] text-gray-400 mb-1 uppercase tracking-wider font-semibold">
                                                                                {campo.nombre} {ac.requerido && <span className="text-red-400">*</span>}
                                                                            </label>
                                                                            <input
                                                                                type="text"
                                                                                list={datalistId}
                                                                                placeholder="Escribir o seleccionar localidad..."
                                                                                value={currentData[campo.nombre] !== undefined ? currentData[campo.nombre] : (campo.nombre === 'DNI' ? (formData.person?.dni || '') : '')}
                                                                                onChange={e => {
                                                                                    const val = e.target.value;
                                                                                    const newAssignments = [...formData.assignments];
                                                                                    newAssignments[index].detalle = { ...currentData, [campo.nombre]: val };
                                                                                    if ((campo.nombre === 'DNI' || campo.nombre.includes('DNI')) && val) {
                                                                                        setFormData(prev => ({
                                                                                            ...prev,
                                                                                            person: { ...prev.person, dni: val },
                                                                                            assignments: newAssignments
                                                                                        }));
                                                                                    } else {
                                                                                        setFormData({ ...formData, assignments: newAssignments });
                                                                                    }
                                                                                }}
                                                                                className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-sm text-white focus:ring-2 focus:ring-indigo-500 outline-none block disabled:opacity-50"
                                                                                disabled={!canEditThis}
                                                                            />
                                                                            <datalist id={datalistId}>
                                                                                {availableCities.map(c => (
                                                                                    <option key={c.id} value={c.name} />
                                                                                ))}
                                                                            </datalist>
                                                                        </div>
                                                                    );
                                                                }

                                                                // Desplegable de Localidad para AGENDA y DECLARACION DE INTERES
                                                                if (campo.nombre === 'Lugar - Localidad' || ((assignment.tipoResolucion === 'DECLARACION DE INTERES' || assignment.tipoResolucion === 'DECLARACIÓN DE INTERÉS') && campo.nombre === 'Localidad')) {
                                                                    return (
                                                                        <div key={campo.id}>
                                                                            <label className="block text-[11px] text-gray-400 mb-1 uppercase tracking-wider font-semibold">
                                                                                {campo.nombre} {ac.requerido && <span className="text-red-400">*</span>}
                                                                            </label>
                                                                            <select
                                                                                value={currentData[campo.nombre] || ''}
                                                                                onChange={e => {
                                                                                    const newAssignments = [...formData.assignments];
                                                                                    const updated = { ...currentData, [campo.nombre]: e.target.value };
                                                                                    if (campo.nombre === 'Lugar - Localidad') {
                                                                                        updated['Lugar - Barrio'] = '';
                                                                                    }
                                                                                    newAssignments[index].detalle = updated;
                                                                                    setFormData({ ...formData, assignments: newAssignments });
                                                                                }}
                                                                                className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-sm text-white focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-50"
                                                                                disabled={!canEditThis}
                                                                            >
                                                                                <option value="">Seleccionar Localidad...</option>
                                                                                {availableCities.map(c => (
                                                                                    <option key={c.id} value={c.name}>{c.name}</option>
                                                                                ))}
                                                                            </select>
                                                                        </div>
                                                                    );
                                                                }

                                                                // Desplegable de Barrio para AGENDA
                                                                if (campo.nombre === 'Lugar - Barrio') {
                                                                    const agendaCityName = (currentData['Lugar - Localidad'] || '').trim().toLowerCase();
                                                                    const selectedAgendaCity = availableCities.find(c => c.name.toLowerCase() === agendaCityName);
                                                                    const agendaNeighborhoods = selectedAgendaCity
                                                                        ? locations
                                                                            .filter(l => {
                                                                                const parentId = typeof l.parent === 'object' ? l.parent?.id : l.parent;
                                                                                return l.type === 'NEIGHBORHOOD' && parentId === selectedAgendaCity.id;
                                                                            })
                                                                            .map(l => (['otro', 'no identificado'].includes((l.name || '').trim().toLowerCase()) ? { ...l, name: 'No identificado' } : l))
                                                                        : [];
                                                                    const hasAgendaNoIdentificado = agendaNeighborhoods.some(b => (b.name || '').trim().toLowerCase() === 'no identificado');
                                                                    const rawAgendaBarrio = currentData['Lugar - Barrio'] || '';
                                                                    const agendaBarrioValue = ['otro', 'no identificado'].includes(rawAgendaBarrio.trim().toLowerCase())
                                                                        ? 'No identificado'
                                                                        : rawAgendaBarrio;

                                                                    return (
                                                                        <div key={campo.id}>
                                                                            <label className="block text-[11px] text-gray-400 mb-1 uppercase tracking-wider font-semibold">
                                                                                {campo.nombre} {ac.requerido && <span className="text-red-400">*</span>}
                                                                            </label>
                                                                            <select
                                                                                value={agendaBarrioValue}
                                                                                onChange={e => {
                                                                                    const newAssignments = [...formData.assignments];
                                                                                    newAssignments[index].detalle = { ...currentData, 'Lugar - Barrio': e.target.value };
                                                                                    setFormData({ ...formData, assignments: newAssignments });
                                                                                }}
                                                                                className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-sm text-white focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-50"
                                                                                disabled={!canEditThis || !agendaCityName}
                                                                            >
                                                                                <option value="">Seleccionar Barrio...</option>
                                                                                {agendaNeighborhoods.map(b => (
                                                                                    <option key={b.id} value={b.name}>{b.name}</option>
                                                                                ))}
                                                                                {!hasAgendaNoIdentificado && (
                                                                                    <option value="No identificado">No identificado</option>
                                                                                )}
                                                                            </select>
                                                                        </div>
                                                                    );
                                                                }

                                                                return (
                                                                <div key={campo.id}>
                                                                    <label className="block text-[11px] text-gray-400 mb-1 uppercase tracking-wider font-semibold">
                                                                        {campo.nombre} {ac.requerido && <span className="text-red-400">*</span>}
                                                                    </label>
                                                                    {campo.tipoDato === 'SELECT' ? (
                                                                        <select
                                                                            value={currentData[campo.nombre] || ''}
                                                                            onChange={e => {
                                                                                const val = e.target.value;
                                                                                const newDetalle = { ...currentData, [campo.nombre]: val };
                                                                                if (campo.nombre === 'Aporte?' && val !== 'si') {
                                                                                    delete newDetalle['Descripción/monto'];
                                                                                }
                                                                                // Precargar datos del solicitante si se selecciona tipo Personal en SUBSIDIO
                                                                                if ((assignment.tipoResolucion || '').includes('SUBSIDIO') && campo.nombre === 'Tipo de pedido' && val === 'Personal') {
                                                                                    if (!newDetalle['Nombre y apellido'] && formData.person?.name) {
                                                                                        newDetalle['Nombre y apellido'] = formData.person.name;
                                                                                    }
                                                                                    if (!newDetalle['DNI'] && formData.person?.dni) {
                                                                                        newDetalle['DNI'] = formData.person.dni;
                                                                                    }
                                                                                    if (!newDetalle['Teléfono'] && formData.person?.phone) {
                                                                                        newDetalle['Teléfono'] = formData.person.phone;
                                                                                    }
                                                                                }
                                                                                const newAssignments = [...formData.assignments];
                                                                                newAssignments[index].detalle = newDetalle;
                                                                                setFormData({ ...formData, assignments: newAssignments });
                                                                            }}
                                                                            className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-sm text-white focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-50"
                                                                            disabled={!canEditThis}
                                                                        >
                                                                            <option value="">Seleccionar...</option>
                                                                            {campo.opciones && campo.opciones.split(',').map(opt => (
                                                                                <option key={opt.trim()} value={opt.trim()}>{opt.trim()}</option>
                                                                            ))}
                                                                        </select>
                                                                    ) : campo.tipoDato === 'TEXTAREA' ? (
                                                                        <textarea
                                                                            value={currentData[campo.nombre] || ''}
                                                                            onChange={e => {
                                                                                const newAssignments = [...formData.assignments];
                                                                                newAssignments[index].detalle = { ...currentData, [campo.nombre]: e.target.value };
                                                                                setFormData({ ...formData, assignments: newAssignments });
                                                                            }}
                                                                            rows="2"
                                                                            className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-sm text-white focus:ring-2 focus:ring-indigo-500 outline-none block disabled:opacity-50"
                                                                            disabled={!canEditThis}
                                                                        />
                                                                    ) : campo.tipoDato === 'FILE' ? (
                                                                        <div className="mt-1 flex flex-col gap-2 p-3 bg-gray-900/40 border border-gray-700/50 rounded-lg">
                                                                            {currentData[campo.nombre] ? (
                                                                                <div className="flex items-center justify-between text-xs text-indigo-300">
                                                                                    {currentData[campo.nombre] === 'pending' ? (
                                                                                        <span className="font-semibold flex items-center gap-1.5 text-amber-300">
                                                                                            📎 {currentData[`${campo.nombre}_filename`] || 'Archivo seleccionado'}
                                                                                            <span className="text-[10px] bg-amber-950/60 text-amber-400 border border-amber-800/60 px-1.5 py-0.5 rounded font-mono">
                                                                                                Listo para subir
                                                                                            </span>
                                                                                        </span>
                                                                                    ) : (
                                                                                        <a 
                                                                                            href={`${api.defaults.baseURL || ''}${currentData[campo.nombre]}`} 
                                                                                            target="_blank" 
                                                                                            rel="noopener noreferrer" 
                                                                                            className="font-bold underline flex items-center gap-1 hover:text-indigo-200"
                                                                                            title="Descargar/Ver archivo"
                                                                                            onClick={async (e) => {
                                                                                                e.preventDefault();
                                                                                                try {
                                                                                                    const res = await api.get(currentData[campo.nombre], { responseType: 'blob' });
                                                                                                    const url = window.URL.createObjectURL(new Blob([res.data]));
                                                                                                    const link = document.createElement('a');
                                                                                                    link.href = url;
                                                                                                    link.setAttribute('download', currentData[`${campo.nombre}_filename`] || 'archivo');
                                                                                                    document.body.appendChild(link);
                                                                                                    link.click();
                                                                                                    link.remove();
                                                                                                    setTimeout(() => window.URL.revokeObjectURL(url), 100);
                                                                                                } catch (err) {
                                                                                                    console.error("Error al descargar archivo dinámico", err);
                                                                                                    toast.error("Error al descargar archivo");
                                                                                                }
                                                                                            }}
                                                                                        >
                                                                                            📎 {currentData[`${campo.nombre}_filename`] || 'Ver archivo'}
                                                                                        </a>
                                                                                    )}
                                                                                    {canEditThis && (
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => handleDynamicFileDelete(index, campo.nombre, currentData[`${campo.nombre}_id`])}
                                                                                            className="text-red-400 hover:text-red-300 font-semibold"
                                                                                        >
                                                                                            {currentData[campo.nombre] === 'pending' ? 'Quitar' : 'Eliminar'}
                                                                                        </button>
                                                                                    )}
                                                                                </div>
                                                                            ) : (
                                                                                <div>
                                                                                    {uploadingFields[`${index}_${campo.nombre}`] ? (
                                                                                        <div className="flex items-center gap-2 text-xs text-gray-400">
                                                                                            <span className="animate-spin text-indigo-500">⏳</span> Subiendo archivo...
                                                                                        </div>
                                                                                    ) : (
                                                                                        <div className="flex items-center justify-between gap-2">
                                                                                            <input
                                                                                                type="file"
                                                                                                disabled={!canEditThis}
                                                                                                onChange={async (e) => {
                                                                                                    if (e.target.files && e.target.files.length > 0) {
                                                                                                        await handleDynamicFileUpload(index, campo.nombre, e.target.files[0]);
                                                                                                    }
                                                                                                }}
                                                                                                className="w-full text-xs text-gray-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-600/30 file:text-indigo-300 hover:file:bg-indigo-600/40 disabled:opacity-50"
                                                                                            />
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ) : (() => {
                                                                        const nombreCampoNorm = (campo.nombre || '').toLowerCase();
                                                                        const esCampoPersona = (nombreCampoNorm.includes('responsable') && nombreCampoNorm.includes('nombre')) ||
                                                                                               nombreCampoNorm.includes('representante') ||
                                                                                               (nombreCampoNorm.includes('contacto') && !nombreCampoNorm.includes('fecha'));

                                                                        if (esCampoPersona) {
                                                                            return (
                                                                                <PersonAutocomplete
                                                                                    value={currentData[campo.nombre] || ''}
                                                                                    label=""
                                                                                    placeholder={`Buscar o ingresar ${campo.nombre}...`}
                                                                                    disabled={!canEditThis}
                                                                                    showStatsBadge={false}
                                                                                    onChange={val => {
                                                                                        const newAssignments = [...formData.assignments];
                                                                                        newAssignments[index].detalle = { ...currentData, [campo.nombre]: val };
                                                                                        setFormData({ ...formData, assignments: newAssignments });
                                                                                    }}
                                                                                    onSelect={p => {
                                                                                        const newAssignments = [...formData.assignments];
                                                                                        const updatedDetalle = { ...currentData, [campo.nombre]: p.name };
                                                                                        if (campo.nombre.includes('1') && p.dni) {
                                                                                            updatedDetalle['Responsable 1: DNI'] = p.dni;
                                                                                        } else if (campo.nombre.includes('2') && p.dni) {
                                                                                            updatedDetalle['Responsable 2: DNI'] = p.dni;
                                                                                        } else if (p.dni && updatedDetalle['DNI'] !== undefined) {
                                                                                            updatedDetalle['DNI'] = p.dni;
                                                                                        }
                                                                                        newAssignments[index].detalle = updatedDetalle;
                                                                                        setFormData({ ...formData, assignments: newAssignments });
                                                                                        toast.success(`Datos de ${p.name} autocompletados en ${campo.nombre}`);
                                                                                    }}
                                                                                    onClear={() => {
                                                                                        const newAssignments = [...formData.assignments];
                                                                                        newAssignments[index].detalle = { ...currentData, [campo.nombre]: '' };
                                                                                        setFormData({ ...formData, assignments: newAssignments });
                                                                                    }}
                                                                                />
                                                                            );
                                                                        }

                                                                        const esCampoTelefono = nombreCampoNorm.includes('teléfono') || nombreCampoNorm.includes('telefono');
                                                                        return (
                                                                            <input
                                                                                type={esCampoTelefono ? 'tel' : (campo.tipoDato === 'DATE' || campo.nombre === 'Día' ? 'date' : (campo.tipoDato === 'TIME' || campo.nombre === 'Hora' ? 'time' : (campo.tipoDato === 'NUMBER' ? 'number' : 'text')))}
                                                                                inputMode={esCampoTelefono ? 'numeric' : undefined}
                                                                                placeholder={esCampoTelefono ? 'Ej: 3425415619 (sin +54)' : undefined}
                                                                                value={currentData[campo.nombre] !== undefined ? currentData[campo.nombre] : (campo.nombre === 'DNI' ? (formData.person?.dni || '') : '')}
                                                                                onChange={e => {
                                                                                    const val = esCampoTelefono ? maskArgentinaPhoneInput(e.target.value) : e.target.value;
                                                                                    const newAssignments = [...formData.assignments];
                                                                                    newAssignments[index].detalle = { ...currentData, [campo.nombre]: val };
                                                                                    if ((campo.nombre === 'DNI' || campo.nombre.includes('DNI')) && val) {
                                                                                        setFormData(prev => ({
                                                                                            ...prev,
                                                                                            person: { ...prev.person, dni: val },
                                                                                            assignments: newAssignments
                                                                                        }));
                                                                                    } else {
                                                                                        setFormData({ ...formData, assignments: newAssignments });
                                                                                    }
                                                                                }}
                                                                                className="w-full bg-gray-900 border border-gray-600 rounded px-3 py-2 text-sm text-white focus:ring-2 focus:ring-indigo-500 outline-none block disabled:opacity-50"
                                                                                disabled={!canEditThis}
                                                                            />
                                                                        );
                                                                    })()}
                                                                </div>
                                                                );
                                                            })}
                                                        </div>
                                                    );
                                                } else {
                                                    return (
                                                        <input 
                                                            type="text"
                                                            placeholder="Detalle de la asignación..."
                                                            className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-sm text-gray-300 disabled:opacity-50"
                                                            disabled={!canEditThis}
                                                            value={typeof assignment.detalle === 'string' ? assignment.detalle : ''}
                                                            onChange={(e) => {
                                                                const newAssignments = [...formData.assignments];
                                                                newAssignments[index].detalle = e.target.value;
                                                                setFormData({ ...formData, assignments: newAssignments });
                                                            }}
                                                        />
                                                    );
                                                }
                                            })()}

                                            {assignment.resolutorEmail ? (
                                                <span className="text-[10px] text-gray-400 mt-2 ml-1">
                                                    {assignment.approved ? 'Resuelto por:' : (assignment.rejected ? 'Rechazado por:' : 'Asignado a:')}{' '}
                                                    <span className="font-semibold text-gray-300">
                                                        {assignment.resolutorName || assignment.resolutorEmail}
                                                    </span>
                                                </span>
                                            ) : assignment.tipoResolucion ? (
                                                <span className="inline-flex items-center gap-1 text-[10px] text-amber-300 bg-amber-950/40 border border-amber-800/50 px-2 py-0.5 rounded mt-2 w-fit">
                                                    Pool: <span className="font-bold">{assignment.tipoResolucion}</span> (Disponible para resolutores del área)
                                                </span>
                                            ) : null}
                                            {assignment.approved && (
                                                <div className="mt-2 p-2.5 bg-emerald-950/30 rounded-lg border border-emerald-800/40 text-xs text-emerald-200">
                                                    <span className="font-bold text-emerald-400 flex items-center gap-1.5 mb-1">
                                                        ✔️ Aprobado
                                                    </span>
                                                    {assignment.observaciones && (
                                                        <p className="text-[11px] text-emerald-100 italic">"{assignment.observaciones}"</p>
                                                    )}
                                                </div>
                                            )}
                                            {assignment.rejected && (
                                                <div className="mt-2 p-2.5 bg-red-950/30 rounded-lg border border-red-800/40 text-xs text-red-200">
                                                    <span className="font-bold text-red-400 flex items-center gap-1.5 mb-1">
                                                        ❌ Rechazado
                                                    </span>
                                                    {assignment.observaciones && (
                                                        <p className="text-[11px] text-red-100 italic">"{assignment.observaciones}"</p>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    )}
                    
                    {/* Carga rápida de adjuntos (Habilitada al crear y al editar) */}
                    <div className="p-4 bg-gray-900/40 rounded-xl border border-gray-700 mt-6 animate-in slide-in-from-bottom-2">
                        <h3 className="text-sm font-semibold text-gray-300 flex items-center gap-2 mb-3">
                            <FileText className="h-4 w-4 text-indigo-400" /> Adjuntos Rápidos
                        </h3>
                        <div className="flex flex-col gap-3">
                            <div className="flex items-center justify-between gap-4">
                                <label className={`bg-gray-800 hover:bg-gray-700 border border-gray-600 text-white px-4 py-2 rounded-lg font-bold cursor-pointer transition-colors flex items-center gap-2 text-sm ${isUploading ? 'opacity-50 pointer-events-none' : ''}`}>
                                    <UploadCloud className="h-4 w-4" />
                                    {isUploading ? 'Subiendo...' : 'Seleccionar Archivo'}
                                    <input type="file" className="hidden" disabled={isUploading} onChange={(e) => {
                                        if (e.target.files && e.target.files[0]) {
                                            handleFileUpload(e.target.files[0]);
                                        }
                                    }} />
                                </label>
                                <span className="text-xs text-gray-400 flex items-center gap-1">
                                    <span className="font-bold text-white bg-gray-800 px-2 py-0.5 rounded">
                                        {formData.id ? adjuntos.length : pendingGeneralFiles.length}
                                    </span>
                                    {formData.id ? 'adjuntos guardados.' : 'archivo(s) seleccionado(s) listos para subir.'}
                                </span>
                            </div>

                            {/* Mostrar lista de archivos generales pendientes de subida al crear */}
                            {!formData.id && pendingGeneralFiles.length > 0 && (
                                <div className="space-y-1.5 mt-2 pt-2 border-t border-gray-800">
                                    {pendingGeneralFiles.map((file, idx) => (
                                        <div key={idx} className="flex items-center justify-between p-2 bg-gray-800/60 rounded border border-gray-700 text-xs">
                                            <span className="text-indigo-300 font-medium flex items-center gap-1">
                                                📎 {file.name} <span className="text-gray-500">({(file.size / (1024 * 1024)).toFixed(2)} MB)</span>
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => handleRemovePendingGeneralFile(idx)}
                                                className="text-red-400 hover:text-red-300 font-bold px-2 py-0.5"
                                            >
                                                ✕ Quitar
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Mostrar lista de archivos adjuntos ya guardados al ver o editar */}
                            {formData.id && adjuntos.length > 0 && (
                                <div className="space-y-2 mt-2 pt-2 border-t border-gray-800">
                                    <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                                        Archivos guardados en esta solicitud:
                                    </p>
                                    <div className="grid gap-2 sm:grid-cols-2">
                                        {adjuntos.map(adj => (
                                            <div key={adj.id} className="p-2.5 bg-gray-800/80 rounded-lg border border-gray-700 flex items-center justify-between gap-2 text-xs hover:border-gray-600 transition-colors">
                                                <button
                                                    type="button"
                                                    onClick={() => handleViewInline(adj)}
                                                    className="truncate text-left font-medium text-indigo-300 hover:text-indigo-200 hover:underline flex items-center gap-1.5 min-w-0 flex-1"
                                                    title="Clic para visualizar"
                                                >
                                                    <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                                                    <span className="truncate">{adj.originalFileName}</span>
                                                </button>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleViewInline(adj)}
                                                        className="p-1 hover:bg-gray-700 rounded text-gray-400 hover:text-white transition-colors"
                                                        title="Visualizar documento"
                                                    >
                                                        <Eye className="h-3.5 w-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDownload(adj)}
                                                        className="p-1 hover:bg-gray-700 rounded text-gray-400 hover:text-white transition-colors"
                                                        title="Descargar documento"
                                                    >
                                                        <Download className="h-3.5 w-3.5" />
                                                    </button>
                                                    {!isReadOnly && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteAdjunto(adj.id)}
                                                            className="p-1 hover:bg-red-900/40 rounded text-red-400 hover:text-red-300 transition-colors"
                                                            title="Eliminar adjunto"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                        </div>{/* Fin Columna Derecha */}
                    </div>{/* Fin Grid Dos Columnas */}
                            </fieldset>
                        </form>
                    )}

                    {activeTab === 'comentarios' && formData.id && (
                        <div className="p-6">
                            <TicketSeguimiento solicitudId={formData.id} />
                        </div>
                    )}

                    {activeTab === 'historial' && formData.id && (
                        <div className="p-6 space-y-4">
                            {historial.length === 0 ? (
                                <div className="text-center py-10 bg-gray-900/30 rounded-2xl border border-gray-700/50">
                                    <History className="h-10 w-10 text-gray-600 mx-auto mb-3" />
                                    <p className="text-gray-400 text-sm">No hay registros de asignación para esta solicitud.</p>
                                </div>
                            ) : (
                                historial.map((record) => (
                                    <div key={record.id} className="bg-gray-900/40 p-4 rounded-2xl border border-gray-700/50 flex items-center justify-between">
                                        <div className="flex items-center gap-4">
                                            <div className={`p-2 rounded-lg ${
                                                record.actionType === 'CREATED' ? 'bg-amber-500/10 text-amber-400' :
                                                record.actionType === 'ASSIGNED' ? 'bg-emerald-500/10 text-emerald-400' :
                                                record.actionType === 'REASSIGNED' ? 'bg-indigo-500/10 text-indigo-400' :
                                                record.actionType.includes('RECHAZADA') ? 'bg-red-500/10 text-red-400' :
                                                record.actionType.startsWith('RESOLUCIÓN') ? 'bg-blue-500/10 text-blue-400' :
                                                'bg-red-500/10 text-red-400'
                                            }`}>
                                                {record.actionType === 'CREATED' ? <Plus className="h-5 w-5" /> : <ArrowRight className="h-5 w-5" />}
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border ${
                                                        record.actionType === 'CREATED' ? 'bg-amber-900/30 text-amber-400 border-amber-800' :
                                                        record.actionType === 'ASSIGNED' ? 'bg-emerald-900/30 text-emerald-400 border-emerald-800' :
                                                        record.actionType === 'REASSIGNED' ? 'bg-indigo-900/30 text-indigo-400 border-indigo-800' :
                                                        record.actionType.includes('RECHAZADA') ? 'bg-red-900/30 text-red-400 border-red-800' :
                                                        record.actionType.startsWith('RESOLUCIÓN') ? 'bg-blue-900/30 text-blue-400 border-blue-800' :
                                                        'bg-red-900/30 text-red-400 border-red-800'
                                                    }`}>
                                                        {record.actionType === 'CREATED' ? 'Cargado/Creado' :
                                                         record.actionType === 'ASSIGNED' ? 'Asignado' :
                                                         record.actionType === 'REASSIGNED' ? 'Re-asignado' :
                                                         record.actionType.includes('RECHAZADA') ? 'Resolución Rechazada' :
                                                         record.actionType.includes('TOMADA') ? 'Resolución Tomada' :
                                                         record.actionType.startsWith('RESOLUCIÓN') ? 'Resolución Aprobada' : 'Desasignado'}
                                                    </span>
                                                    <span className="text-xs text-gray-400">
                                                        {new Date(record.actionDate).toLocaleString()}
                                                    </span>
                                                </div>
                                                <div className="text-sm">
                                                    {record.actionType === 'CREATED' ? (
                                                        <span className="text-gray-300">
                                                            Solicitud registrada inicialmente en el sistema.
                                                        </span>
                                                    ) : record.actionType === 'ASSIGNED' ? (
                                                        <span className="text-gray-300">
                                                            Asignado al responsable <span className="font-bold text-white">{record.responsable ? record.responsable.name : 'Ninguno'}</span>
                                                        </span>
                                                    ) : record.actionType === 'REASSIGNED' ? (
                                                        <span className="text-gray-300">
                                                            Re-asignado al responsable <span className="font-bold text-white">{record.responsable ? record.responsable.name : 'Ninguno'}</span>
                                                        </span>
                                                    ) : record.actionType === 'UNASSIGNED' ? (
                                                        <span className="text-gray-300">
                                                            Se retiró la asignación de responsable (anterior: {record.responsable ? record.responsable.name : 'Desconocido'})
                                                        </span>
                                                    ) : (
                                                        <span className="text-gray-300">
                                                            <span className="font-bold text-white">{record.responsable ? record.responsable.name : 'Usuario'}</span> — {record.actionType}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-xs text-gray-500 mt-1">
                                                    {record.actionType === 'CREATED' ? 'Operador: ' : 'Acción realizada por: '}
                                                    <span className="font-medium text-gray-400">{record.assignedByUsername}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    )}
                    
                    {activeTab === 'adjuntos' && (
                        <div className="p-6 space-y-6">
                            {!isReadOnly && (
                                <div 
                                    onDragOver={handleDragOver}
                                    onDragLeave={handleDragLeave}
                                    onDrop={handleDrop}
                                    className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all ${isDragging ? 'border-indigo-500 bg-indigo-500/10' : 'border-gray-600 bg-gray-900/30'}`}
                                >
                                    <UploadCloud className={`h-12 w-12 mx-auto mb-4 ${isDragging ? 'text-indigo-400' : 'text-gray-500'}`} />
                                    <h3 className="text-lg font-bold text-white mb-2">Subir Documento</h3>
                                    <p className="text-gray-400 text-sm mb-4">Arrastra aquí tu archivo o haz clic para seleccionar</p>
                                    <label className={`bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-2 rounded-lg font-bold cursor-pointer transition-colors inline-block ${isUploading ? 'opacity-50 pointer-events-none' : ''}`}>
                                        {isUploading ? 'Subiendo...' : 'Seleccionar Archivo'}
                                        <input type="file" className="hidden" disabled={isUploading} onChange={(e) => {
                                            if (e.target.files && e.target.files[0]) {
                                                handleFileUpload(e.target.files[0]);
                                            }
                                        }} />
                                    </label>
                                </div>
                            )}

                            <div className="space-y-4">
                                <h3 className="text-sm font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                                    <FileText className="h-4 w-4" /> Archivos Adjuntos ({formData.id ? adjuntos.length : pendingGeneralFiles.length})
                                </h3>
                                {!formData.id ? (
                                    pendingGeneralFiles.length === 0 ? (
                                        <div className="text-center py-8 bg-gray-900/30 rounded-xl border border-gray-700/50">
                                            <p className="text-gray-500 text-sm">No hay documentos seleccionados aún. Arrastra archivos o haz clic arriba para agregarlos antes de guardar.</p>
                                        </div>
                                    ) : (
                                        <div className="grid gap-4 md:grid-cols-2">
                                            {pendingGeneralFiles.map((file, idx) => (
                                                <div key={idx} className="bg-gray-800 border border-gray-700 p-4 rounded-xl flex items-center justify-between group">
                                                    <div className="flex items-center gap-3 overflow-hidden">
                                                        <div className="p-2 bg-amber-500/10 rounded-lg text-amber-400 shrink-0">
                                                            <FileText className="h-6 w-6" />
                                                        </div>
                                                        <div className="truncate min-w-0 flex-1">
                                                            <p className="text-sm font-bold text-white truncate" title={file.name}>{file.name}</p>
                                                            <p className="text-xs text-amber-400">{(file.size / 1024 / 1024).toFixed(2)} MB • Listo para subir al guardar</p>
                                                        </div>
                                                    </div>
                                                    <button 
                                                        type="button" 
                                                        onClick={() => handleRemovePendingGeneralFile(idx)} 
                                                        className="p-2 text-red-400 hover:text-white bg-red-900/20 hover:bg-red-600 rounded-lg transition-colors shrink-0 ml-2" 
                                                        title="Quitar de la lista"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )
                                ) : (
                                    adjuntos.length === 0 ? (
                                        <div className="text-center py-8 bg-gray-900/30 rounded-xl border border-gray-700/50">
                                            <p className="text-gray-500 text-sm">No hay documentos adjuntos aún.</p>
                                        </div>
                                    ) : (
                                        <div className="grid gap-4 md:grid-cols-2">
                                            {adjuntos.map(adj => (
                                                <div key={adj.id} className="bg-gray-800 border border-gray-700 p-4 rounded-xl flex items-center justify-between group">
                                                    <div className="flex items-center gap-3 overflow-hidden">
                                                        <div className="p-2 bg-indigo-500/10 rounded-lg text-indigo-400 shrink-0">
                                                            <FileText className="h-6 w-6" />
                                                        </div>
                                                        <div className="truncate min-w-0 flex-1">
                                                            <button type="button" onClick={() => handleViewInline(adj)} className="text-sm font-bold text-white hover:text-indigo-300 truncate text-left transition-colors" title={`Visualizar ${adj.originalFileName}`}>{adj.originalFileName}</button>
                                                            <p className="text-xs text-gray-500">{(adj.size / 1024 / 1024).toFixed(2)} MB • {new Date(adj.uploadedAt).toLocaleDateString()}</p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2 shrink-0 ml-2">
                                                        <button type="button" onClick={() => handleViewInline(adj)} className="p-2 text-gray-400 hover:text-white bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors" title="Visualizar">
                                                            <Eye className="h-4 w-4" />
                                                        </button>
                                                        <button type="button" onClick={() => handleDownload(adj)} className="p-2 text-gray-400 hover:text-white bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors" title="Descargar">
                                                            <Download className="h-4 w-4" />
                                                        </button>
                                                        {!isReadOnly && (
                                                            <button type="button" onClick={() => handleDeleteAdjunto(adj.id)} className="p-2 text-red-400 hover:text-white bg-red-900/20 hover:bg-red-600 rounded-lg transition-colors" title="Eliminar">
                                                                <Trash2 className="h-4 w-4" />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <div className="p-6 border-t border-gray-700 bg-gray-800/50 flex justify-between items-center gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                        {!isReadOnly && isResolutor && myPoolAssignment?.id && (
                            <button
                                type="button"
                                onClick={handleTomarResolucion}
                                disabled={loading}
                                className="bg-cyan-600 hover:bg-cyan-500 text-white px-4 py-2 rounded-lg font-bold transition-all shadow-lg flex items-center gap-2 disabled:opacity-50"
                                title={`Tomar y asignarme la resolución (${myPoolAssignment.tipoResolucion})`}
                            >
                                <UserCheck className="h-4 w-4" />
                                Tomar Resolución ({myPoolAssignment.tipoResolucion})
                            </button>
                        )}
                        {!isReadOnly && isPendingResolutor && (
                            <>
                                <button
                                    type="button"
                                    data-testid="btn-aprobar-resolucion"
                                    onClick={() => setShowApproveConfirm(true)}
                                    disabled={loading}
                                    className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg font-bold transition-all shadow-lg flex items-center gap-2 disabled:opacity-50"
                                >
                                    <Save className="h-4 w-4" />
                                    Aprobar Resolución
                                </button>
                                <button
                                    type="button"
                                    data-testid="btn-rechazar-resolucion"
                                    onClick={() => {
                                        setRejectObservations('');
                                        setShowRejectConfirm(true);
                                    }}
                                    disabled={loading}
                                    className="bg-red-600 hover:bg-red-500 text-white px-4 py-2 rounded-lg font-bold transition-all shadow-lg flex items-center gap-2 disabled:opacity-50"
                                    title={`Rechazar la resolución (${activeResolutorAssignment?.tipoResolucion || ''}) indicando el motivo`}
                                >
                                    <X className="h-4 w-4" />
                                    Rechazar Resolución
                                </button>
                            </>
                        )}
                        {canDirectConsideracionModal && (
                            <button
                                type="button"
                                data-testid="btn-poner-consideracion-modal"
                                onClick={handlePonerEnConsideracionModal}
                                disabled={loading}
                                className="bg-orange-600 hover:bg-orange-500 text-white px-4 py-2 rounded-lg font-bold transition-all shadow-lg flex items-center gap-2 disabled:opacity-50"
                                title="Pone la solicitud en estado 'Consideración' y la exporta a la planilla externa"
                            >
                                <Download className="h-4 w-4" />
                                Poner en Consideración
                            </button>
                        )}
                        {canCreatePostApproveCalendarEvent && (
                            <button
                                type="button"
                                data-testid="btn-crear-evento-calendar-post"
                                onClick={() => setShowCalendarModal(true)}
                                disabled={loading}
                                className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg font-bold transition-all shadow-lg flex items-center gap-2 disabled:opacity-50"
                                title="Agendar evento en Google Calendar para esta Agenda ya aprobada"
                            >
                                <Calendar className="h-4 w-4" />
                                Crear evento en Google Calendar
                            </button>
                        )}
                        {!isReadOnly && canTomar && (
                            <button
                                type="button"
                                onClick={handleTomar}
                                disabled={loading}
                                className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg font-bold transition-all shadow-lg flex items-center gap-2"
                                title="Tomar y auto-asignarme esta solicitud"
                            >
                                <UserCheck className="h-4 w-4" />
                                Tomar Solicitud
                            </button>
                        )}
                    </div>
                    <div className="flex gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-lg text-gray-400 hover:text-white hover:bg-gray-700 transition-colors"
                        >
                            {isReadOnly ? 'Cerrar' : 'Cancelar'}
                        </button>
                        {!isReadOnly && (
                            <button
                                onClick={handleSubmit}
                                disabled={loading}
                                className="bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-2 rounded-lg font-bold transition-all shadow-lg flex items-center gap-2 disabled:opacity-50"
                            >
                                <Save className="h-4 w-4" />
                                {loading ? (saveProgress || 'Guardando...') : 'Guardar Solicitud'}
                            </button>
                        )}
                    </div>
                </div>

                {/* Sub-modal de confirmación de aprobación */}
                {showApproveConfirm && (
                    <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-300">
                        <div className="bg-gray-800 border border-emerald-500/50 rounded-2xl shadow-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto custom-scrollbar space-y-4 my-auto">
                            <h3 className="text-lg font-bold text-emerald-400 flex items-center gap-2">
                                <Save className="h-5 w-5" /> ¿Aprobar Resolución?
                            </h3>
                            <p className="text-sm text-gray-300">
                                Esta acción guardará los cambios realizados en la solicitud y marcará su resolución como aprobada.
                            </p>
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 uppercase mb-2">Mis Observaciones (Opcional)</label>
                                <textarea
                                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                                    rows="4"
                                    placeholder="Escriba aquí observaciones opcionales de la resolución..."
                                    value={approveObservations}
                                    onChange={(e) => setApproveObservations(e.target.value)}
                                />
                            </div>
                            {activeResolutorAssignment?.tipoResolucion === 'AGENDA' && (
                                <div className="space-y-2 bg-gray-900/50 p-3 rounded-xl border border-gray-700">
                                    <label className="block text-xs font-black text-gray-400 uppercase tracking-widest">Asistencia Obligatoria</label>
                                    <div className="flex gap-4">
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input
                                                type="radio"
                                                name="asistencia"
                                                value="con asistencia"
                                                checked={asistencia === 'con asistencia'}
                                                onChange={(e) => setAsistencia(e.target.value)}
                                                className="text-emerald-500 focus:ring-emerald-500 bg-gray-900 border-gray-700"
                                            />
                                            <span className="text-sm text-gray-300">Con Asistencia</span>
                                        </label>
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input
                                                type="radio"
                                                name="asistencia"
                                                value="sin asistencia"
                                                checked={asistencia === 'sin asistencia'}
                                                onChange={(e) => setAsistencia(e.target.value)}
                                                className="text-emerald-500 focus:ring-emerald-500 bg-gray-900 border-gray-700"
                                            />
                                            <span className="text-sm text-gray-300">Sin Asistencia</span>
                                        </label>
                                    </div>
                                </div>
                            )}

                            {activeResolutorAssignment?.tipoResolucion === 'AGENDA' && (
                                <div className="space-y-3 bg-blue-950/30 p-4 rounded-xl border border-blue-500/30">
                                    <label className="flex items-center gap-2 cursor-pointer mb-2">
                                        <input
                                            type="checkbox"
                                            checked={createCalendarEvent}
                                            onChange={(e) => setCreateCalendarEvent(e.target.checked)}
                                            className="w-4 h-4 text-blue-500 bg-gray-900 border-gray-600 rounded focus:ring-blue-500"
                                        />
                                        <span className="text-sm font-bold text-blue-300 flex items-center gap-1">
                                            <Calendar className="h-4 w-4" /> Crear evento en Google Calendar
                                        </span>
                                    </label>

                                    {createCalendarEvent && (
                                        <div className="space-y-3 animate-in slide-in-from-top-2 duration-200 pl-6 border-l-2 border-blue-500/30">
                                            <div>
                                                <label className="block text-[10px] text-gray-400 uppercase font-bold mb-1">Título</label>
                                                <input
                                                    type="text"
                                                    value={calendarTitle}
                                                    onChange={(e) => setCalendarTitle(e.target.value)}
                                                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2 text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                                                />
                                            </div>
                                            <div className="grid grid-cols-2 gap-3">
                                                <div>
                                                    <label className="block text-[10px] text-gray-400 uppercase font-bold mb-1">Fecha</label>
                                                    <input
                                                        type="date"
                                                        value={calendarDate}
                                                        onChange={(e) => setCalendarDate(e.target.value)}
                                                        className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2 text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] text-gray-400 uppercase font-bold mb-1">Hora (Opcional)</label>
                                                    <input
                                                        type="time"
                                                        value={calendarTime}
                                                        onChange={(e) => setCalendarTime(e.target.value)}
                                                        className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2 text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                                                    />
                                                </div>
                                            </div>
                                            <div>
                                                <label className="block text-[10px] text-gray-400 uppercase font-bold mb-1">Ubicación</label>
                                                <input
                                                    type="text"
                                                    value={calendarLocation}
                                                    onChange={(e) => setCalendarLocation(e.target.value)}
                                                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2 text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[10px] text-gray-400 uppercase font-bold mb-1">Descripción</label>
                                                <textarea
                                                    rows="3"
                                                    value={calendarDescription}
                                                    onChange={(e) => setCalendarDescription(e.target.value)}
                                                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2 text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                                                />
                                            </div>

                                            {/* Selector de Invitados Frecuentes (CDU-15) */}
                                            <div className="pt-2 border-t border-blue-500/20">
                                                <div className="flex items-center justify-between mb-1.5">
                                                    <label className="text-[10px] text-blue-300 uppercase font-bold flex items-center gap-1">
                                                        <Users className="h-3.5 w-3.5" /> Invitados al evento ({selectedGuests.length})
                                                    </label>
                                                    {availableGuests.length > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (selectedGuests.length === availableGuests.length) {
                                                                    setSelectedGuests([]);
                                                                } else {
                                                                    setSelectedGuests(availableGuests.map(g => g.email));
                                                                }
                                                            }}
                                                            className="text-[10px] text-indigo-400 hover:text-indigo-300 underline font-semibold"
                                                        >
                                                            {selectedGuests.length === availableGuests.length ? 'Deseleccionar todos' : 'Seleccionar todos'}
                                                        </button>
                                                    )}
                                                </div>

                                                {availableGuests.length === 0 ? (
                                                    <p className="text-[11px] text-gray-400 italic bg-gray-900/60 p-2 rounded-lg border border-gray-800">
                                                        No hay invitados frecuentes configurados en la Agenda. Puede registrarlos desde la Configuración de Agenda.
                                                    </p>
                                                ) : (
                                                    <div className="space-y-1 max-h-36 overflow-y-auto pr-1 bg-gray-900/70 p-2 rounded-lg border border-gray-800">
                                                        {availableGuests.map(guest => {
                                                            const isChecked = selectedGuests.includes(guest.email);
                                                            return (
                                                                <label
                                                                    key={guest.id}
                                                                    className="flex items-center justify-between p-1 rounded hover:bg-gray-800/60 cursor-pointer text-xs"
                                                                >
                                                                    <div className="flex items-center gap-2 min-w-0 pr-2">
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={isChecked}
                                                                            onChange={(e) => {
                                                                                if (e.target.checked) {
                                                                                    setSelectedGuests(prev => [...prev, guest.email]);
                                                                                } else {
                                                                                    setSelectedGuests(prev => prev.filter(em => em !== guest.email));
                                                                                }
                                                                            }}
                                                                            className="w-3.5 h-3.5 text-blue-500 bg-gray-950 border-gray-700 rounded focus:ring-blue-500"
                                                                        />
                                                                        <span className="text-gray-200 font-medium truncate">{guest.name}</span>
                                                                    </div>
                                                                    <span className="text-[10px] text-gray-500 font-mono truncate">{guest.email}</span>
                                                                </label>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="flex justify-end gap-3 pt-2">
                                <button
                                    onClick={() => setShowApproveConfirm(false)}
                                    className="px-4 py-2 text-gray-400 hover:text-white"
                                >
                                    Volver
                                </button>
                                <button
                                    onClick={handleAprobar}
                                    disabled={isApproveDisabled}
                                    className="bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-2 rounded-lg font-bold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {loading ? 'Confirmando...' : 'Confirmar y Finalizar'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Sub-modal para crear evento en Google Calendar post-aprobación (AGENDA ya aprobada sin evento) */}
                {showCalendarModal && (
                    <div
                        data-testid="modal-crear-calendar-post"
                        className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-300"
                    >
                        <div className="bg-gray-800 border border-blue-500/50 rounded-2xl shadow-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto custom-scrollbar space-y-4 my-auto">
                            <h3 className="text-lg font-bold text-blue-300 flex items-center gap-2">
                                <Calendar className="h-5 w-5" /> Crear evento en Google Calendar
                            </h3>
                            <p className="text-xs text-gray-300">
                                Revisá los datos precargados de la Agenda aprobada y seleccioná los invitados antes de agendar el evento.
                            </p>

                            <div className="space-y-3 bg-blue-950/30 p-4 rounded-xl border border-blue-500/30">
                                <div>
                                    <label className="block text-[10px] text-gray-400 uppercase font-bold mb-1">Título *</label>
                                    <input
                                        type="text"
                                        data-testid="calendar-post-title"
                                        value={calendarTitle}
                                        onChange={(e) => setCalendarTitle(e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2 text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[10px] text-gray-400 uppercase font-bold mb-1">Fecha *</label>
                                        <input
                                            type="date"
                                            data-testid="calendar-post-date"
                                            value={calendarDate}
                                            onChange={(e) => setCalendarDate(e.target.value)}
                                            className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2 text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] text-gray-400 uppercase font-bold mb-1">Hora (Opcional)</label>
                                        <input
                                            type="time"
                                            data-testid="calendar-post-time"
                                            value={calendarTime}
                                            onChange={(e) => setCalendarTime(e.target.value)}
                                            className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2 text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[10px] text-gray-400 uppercase font-bold mb-1">Ubicación *</label>
                                    <input
                                        type="text"
                                        data-testid="calendar-post-location"
                                        value={calendarLocation}
                                        onChange={(e) => setCalendarLocation(e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2 text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] text-gray-400 uppercase font-bold mb-1">Descripción</label>
                                    <textarea
                                        rows="3"
                                        data-testid="calendar-post-description"
                                        value={calendarDescription}
                                        onChange={(e) => setCalendarDescription(e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2 text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                </div>

                                {/* Selector de Invitados Frecuentes */}
                                <div className="pt-2 border-t border-blue-500/20">
                                    <div className="flex items-center justify-between mb-1.5">
                                        <label className="text-[10px] text-blue-300 uppercase font-bold flex items-center gap-1">
                                            <Users className="h-3.5 w-3.5" /> Invitados al evento ({selectedGuests.length})
                                        </label>
                                        {availableGuests.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (selectedGuests.length === availableGuests.length) {
                                                        setSelectedGuests([]);
                                                    } else {
                                                        setSelectedGuests(availableGuests.map(g => g.email));
                                                    }
                                                }}
                                                className="text-[10px] text-indigo-400 hover:text-indigo-300 underline font-semibold"
                                            >
                                                {selectedGuests.length === availableGuests.length ? 'Deseleccionar todos' : 'Seleccionar todos'}
                                            </button>
                                        )}
                                    </div>

                                    {availableGuests.length === 0 ? (
                                        <p className="text-[11px] text-gray-400 italic bg-gray-900/60 p-2 rounded-lg border border-gray-800">
                                            No hay invitados frecuentes configurados en la Agenda. Puede registrarlos desde la Configuración de Agenda.
                                        </p>
                                    ) : (
                                        <div className="space-y-1 max-h-36 overflow-y-auto pr-1 bg-gray-900/70 p-2 rounded-lg border border-gray-800">
                                            {availableGuests.map(guest => {
                                                const isChecked = selectedGuests.includes(guest.email);
                                                return (
                                                    <label
                                                        key={guest.id}
                                                        className="flex items-center justify-between p-1 rounded hover:bg-gray-800/60 cursor-pointer text-xs"
                                                    >
                                                        <div className="flex items-center gap-2 min-w-0 pr-2">
                                                            <input
                                                                type="checkbox"
                                                                checked={isChecked}
                                                                onChange={(e) => {
                                                                    if (e.target.checked) {
                                                                        setSelectedGuests(prev => [...prev, guest.email]);
                                                                    } else {
                                                                        setSelectedGuests(prev => prev.filter(em => em !== guest.email));
                                                                    }
                                                                }}
                                                                className="w-3.5 h-3.5 text-blue-500 bg-gray-950 border-gray-700 rounded focus:ring-blue-500"
                                                            />
                                                            <span className="text-gray-200 font-medium truncate">{guest.name}</span>
                                                        </div>
                                                        <span className="text-[10px] text-gray-500 font-mono truncate">{guest.email}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="flex justify-end gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowCalendarModal(false)}
                                    disabled={loading}
                                    className="px-4 py-2 text-gray-400 hover:text-white"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="button"
                                    data-testid="btn-confirmar-calendar-post"
                                    onClick={handleCrearEventoCalendarPost}
                                    disabled={loading || !calendarTitle.trim() || !calendarDate || !calendarLocation.trim()}
                                    className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-2 rounded-lg font-bold shadow-lg flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <Calendar className="h-4 w-4" />
                                    {loading ? 'Agendando...' : 'Crear Evento'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Sub-modal de confirmación de rechazo de resolución */}
                {showRejectConfirm && (
                    <div
                        data-testid="modal-confirmar-rechazo"
                        className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-300"
                    >
                        <div className="bg-gray-800 border border-red-500/50 rounded-2xl shadow-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto custom-scrollbar space-y-4 my-auto">
                            <h3 className="text-lg font-bold text-red-400 flex items-center gap-2">
                                <X className="h-5 w-5" /> ¿Rechazar Resolución ({activeResolutorAssignment?.tipoResolucion || 'Asignada'})?
                            </h3>
                            <p className="text-sm text-gray-300">
                                Esta acción marcará tu resolución como <strong>Rechazada</strong> y dejará registrado el motivo en el historial de la solicitud.
                            </p>
                            <div>
                                <label className="block text-xs font-semibold text-gray-400 uppercase mb-2">
                                    Motivo del rechazo <span className="text-red-400">*</span>
                                </label>
                                <textarea
                                    data-testid="reject-observaciones-input"
                                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white text-sm outline-none focus:ring-2 focus:ring-red-500"
                                    rows="4"
                                    placeholder="Explique brevemente el motivo por el cual se rechaza esta resolución..."
                                    value={rejectObservations}
                                    onChange={(e) => setRejectObservations(e.target.value)}
                                />
                            </div>
                            <div className="flex justify-end gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowRejectConfirm(false)}
                                    className="px-4 py-2 text-gray-400 hover:text-white"
                                >
                                    Volver
                                </button>
                                <button
                                    type="button"
                                    data-testid="btn-confirmar-rechazo"
                                    onClick={handleRechazar}
                                    disabled={loading || !rejectObservations.trim()}
                                    className="bg-red-600 hover:bg-red-500 text-white px-6 py-2 rounded-lg font-bold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {loading ? 'Rechazando...' : 'Confirmar Rechazo'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
