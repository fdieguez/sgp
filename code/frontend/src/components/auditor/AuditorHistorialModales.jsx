import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    X,
    DollarSign,
    CalendarDays,
    Award,
    FolderKanban,
    BarChart3,
    Layers,
    Clock,
    CheckCircle2,
    XCircle,
    ArrowUpDown,
    Printer,
    Users,
    FileText
} from 'lucide-react';

const MESES_ES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export const formatCurrencyARS = (val) => {
    const num = Number(val || 0);
    return new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        maximumFractionDigits: 0
    }).format(num);
};

/**
 * Parsea de forma segura una fecha ISO (YYYY-MM-DD) sin corrimiento de huso horario.
 */
const parseIsoDateParts = (iso) => {
    if (!iso || typeof iso !== 'string') return null;
    const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return {
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3])
    };
};

/**
 * Devuelve la fecha prioritaria para mostrar en cada categoría del Panel de Auditoría.
 */
export const getFechaPrioritaria = (s, categoriaKey, esAprobada = false) => {
    if (!s) return null;
    if (categoriaKey === 'visitas') {
        return s.fechaEvento || s.resolutionDate || s.entryDate || null;
    }
    if (categoriaKey === 'subsidios') {
        if (esAprobada) return s.grantDate || s.resolutionDate || s.entryDate || null;
        return s.entryDate || null;
    }
    if (esAprobada) {
        return s.resolutionDate || s.entryDate || null;
    }
    return s.entryDate || null;
};

export const formatMesAnio = (iso) => {
    const p = parseIsoDateParts(iso);
    if (!p || p.month < 1 || p.month > 12) return '-';
    return `${MESES_ES[p.month - 1]} ${p.year}`;
};

export const formatMesSolo = (iso, incluirAnio = false) => {
    const p = parseIsoDateParts(iso);
    if (!p || p.month < 1 || p.month > 12) return '-';
    return incluirAnio ? `${MESES_ES[p.month - 1]} ${p.year}` : MESES_ES[p.month - 1];
};

export const formatDia = (iso) => {
    const p = parseIsoDateParts(iso);
    if (!p) return '-';
    return String(p.day).padStart(2, '0');
};

/**
 * Filtra un listado de solicitudes según el período seleccionado (año puntual, últimos 5 años o histórico).
 */
export const filtrarSolicitudesPorPeriodo = (solicitudes = [], periodo = 'ALL', currentYear = new Date().getFullYear()) => {
    if (!Array.isArray(solicitudes)) return [];
    if (!periodo || periodo === 'ALL') return solicitudes;
    if (periodo === 'LAST_5Y') {
        const minYear = currentYear - 4;
        return solicitudes.filter((s) => {
            const p = parseIsoDateParts(s.entryDate);
            return p && p.year >= minYear && p.year <= currentYear;
        });
    }
    const targetYear = String(periodo);
    return solicitudes.filter((s) => s.entryDate && String(s.entryDate).startsWith(targetYear));
};

export const etiquetaPeriodo = (periodo) => {
    if (!periodo || periodo === 'ALL') return 'Todo el histórico';
    if (periodo === 'LAST_5Y') return 'Últimos 5 años';
    return String(periodo);
};

/**
 * Normaliza el tipo de subsidio a "Especies" o "Dinero" para las etiquetas visuales de los modales.
 */
export const normalizarBadgeSubsidio = (s) => {
    const raw = (s?.tipoSubsidio || '').toLowerCase();
    if (raw.includes('especie')) return 'Especies';
    return 'Dinero';
};

/**
 * Agrupa las solicitudes en las 4 categorías principales (Subsidios, Visitas, Declaraciones y Otras),
 * separando estrictamente Aprobadas/Realizadas, En curso (abiertas) y Rechazadas.
 */
export const agruparSolicitudesPorCategoria = (solicitudes = []) => {
    const initCat = () => ({
        aprobadas: [],
        enCurso: [],
        rechazadas: [],
        montoOtorgado: 0
    });

    const grupos = {
        subsidios: initCat(),
        visitas: initCat(),
        declaraciones: initCat(),
        otras: initCat()
    };

    for (const s of solicitudes) {
        const st = (s.status || '').trim().toLowerCase();
        const esCompletada = typeof s.esCompletada === 'boolean' ? s.esCompletada : st === 'completadas';
        const esRechazada = typeof s.esRechazada === 'boolean' ? s.esRechazada : (st === 'rechazada' || st === 'cancelada');

        const esSub = typeof s.esSubsidio === 'boolean' ? s.esSubsidio : s.categoria === 'Subsidios';
        const esAg = typeof s.esAgenda === 'boolean' ? s.esAgenda : s.categoria === 'Agenda';
        const esDec = typeof s.esDeclaracion === 'boolean' ? s.esDeclaracion : s.categoria === 'Declaración de Interés';
        const esOtros = typeof s.esOtros === 'boolean' ? s.esOtros : (!esSub && !esAg && !esDec);

        if (esSub) {
            if (esCompletada) {
                grupos.subsidios.aprobadas.push(s);
                grupos.subsidios.montoOtorgado += Number(s.amount || 0);
            } else if (esRechazada) {
                grupos.subsidios.rechazadas.push(s);
            } else {
                grupos.subsidios.enCurso.push(s);
            }
        }

        if (esAg) {
            const realizada = typeof s.esAgendaRealizada === 'boolean'
                ? s.esAgendaRealizada
                : (esCompletada || Boolean(s.asistencia && s.asistencia.trim()));
            if (realizada) {
                grupos.visitas.aprobadas.push(s);
            } else if (esRechazada) {
                grupos.visitas.rechazadas.push(s);
            } else {
                grupos.visitas.enCurso.push(s);
            }
        }

        if (esDec) {
            const entregada = typeof s.esDeclaracionAprobada === 'boolean' ? s.esDeclaracionAprobada : esCompletada;
            if (entregada) {
                grupos.declaraciones.aprobadas.push(s);
            } else if (esRechazada) {
                grupos.declaraciones.rechazadas.push(s);
            } else {
                grupos.declaraciones.enCurso.push(s);
            }
        }

        if (esOtros) {
            if (esCompletada) {
                grupos.otras.aprobadas.push(s);
            } else if (esRechazada) {
                grupos.otras.rechazadas.push(s);
            } else {
                grupos.otras.enCurso.push(s);
            }
        }
    }

    return grupos;
};

const CATEGORIA_META = {
    subsidios: {
        titulo: 'Subsidios Otorgados',
        subtituloBeneficiario: 'Detalle de subsidios otorgados al beneficiario.',
        subtituloLocalidad: 'Detalle de subsidios otorgados en la localidad.',
        tabAprobadas: 'Otorgados',
        Icon: DollarSign,
        iconBoxClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        kpiAccentClass: 'text-emerald-400'
    },
    visitas: {
        titulo: 'Visitas y Reuniones',
        subtituloBeneficiario: 'Registro de visitas institucionales y reuniones de trabajo.',
        subtituloLocalidad: 'Registro de visitas institucionales y reuniones en la localidad.',
        tabAprobadas: 'Realizadas',
        Icon: Users,
        iconBoxClass: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
        kpiAccentClass: 'text-indigo-400'
    },
    declaraciones: {
        titulo: 'Declaraciones de interés',
        subtituloBeneficiario: 'Registro de declaraciones de interés otorgadas al beneficiario.',
        subtituloLocalidad: 'Registro de declaraciones de interés otorgadas en la localidad.',
        tabAprobadas: 'Entregadas',
        Icon: Award,
        iconBoxClass: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
        kpiAccentClass: 'text-purple-400'
    },
    otras: {
        titulo: 'Otras actividades',
        subtituloBeneficiario: 'Registro de otras gestiones y trámites del beneficiario.',
        subtituloLocalidad: 'Registro de otras gestiones y trámites en la localidad.',
        tabAprobadas: 'Realizadas',
        Icon: FolderKanban,
        iconBoxClass: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
        kpiAccentClass: 'text-cyan-400'
    }
};

/**
 * Muestra la columna DETALLE limitada a 2 renglones como máximo.
 * - En escritorio: al pasar el mouse por encima muestra un tooltip flotante (Portal fixed) con el texto completo.
 * - En dispositivos móviles (y táctiles): incluye un botón discreto "Ver más / Ver menos" para expandir sin abrir la solicitud.
 */
function DetalleTruncado({ texto, prefijo = null, enResumenImprimible = false }) {
    const textRef = useRef(null);
    const [expandido, setExpandido] = useState(false);
    const [esLargo, setEsLargo] = useState(false);
    const [tooltipPos, setTooltipPos] = useState(null);

    const textoLimpio = texto || '-';

    useEffect(() => {
        const el = textRef.current;
        if (!el) return;
        const medir = () => {
            if (!expandido) {
                setEsLargo(el.scrollHeight > el.clientHeight + 2 || textoLimpio.length > 110);
            }
        };
        medir();
        window.addEventListener('resize', medir);
        return () => window.removeEventListener('resize', medir);
    }, [textoLimpio, expandido]);

    const handleMouseEnter = () => {
        if (expandido) return;
        const el = textRef.current;
        if (!el) return;
        const truncado = el.scrollHeight > el.clientHeight + 2 || textoLimpio.length > 110;
        if (!truncado) return;

        const rect = el.getBoundingClientRect();
        const maxWidth = Math.min(440, window.innerWidth - 24);
        const left = Math.max(12, Math.min(rect.left, window.innerWidth - maxWidth - 12));
        const spaceBelow = window.innerHeight - rect.bottom;
        const showAbove = spaceBelow < 210 && rect.top > spaceBelow;

        setTooltipPos({
            left,
            top: showAbove ? undefined : rect.bottom + 8,
            bottom: showAbove ? window.innerHeight - rect.top + 8 : undefined,
            maxWidth
        });
    };

    const handleMouseLeave = () => {
        setTooltipPos(null);
    };

    const handleToggleExpandir = (e) => {
        e.stopPropagation();
        setTooltipPos(null);
        setExpandido((prev) => !prev);
    };

    return (
        <div
            className="min-w-0 max-w-[210px] sm:max-w-md"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
        >
            <div
                ref={textRef}
                data-testid="detalle-truncado-texto"
                title={textoLimpio}
                className={`leading-snug break-words ${
                    expandido
                        ? ''
                        : `line-clamp-2 ${enResumenImprimible ? 'print:line-clamp-none' : ''}`
                }`}
            >
                {prefijo}
                {textoLimpio}
            </div>
            {esLargo && (
                <button
                    type="button"
                    data-testid="btn-toggle-detalle-movil"
                    onClick={handleToggleExpandir}
                    className="mt-1 text-[11px] font-bold text-indigo-400 hover:underline cursor-pointer print:hidden sm:hidden"
                >
                    {expandido ? 'Ver menos' : 'Ver más'}
                </button>
            )}
            {tooltipPos && !expandido && createPortal(
                <div
                    data-testid="detalle-hover-tooltip"
                    style={{
                        position: 'fixed',
                        left: `${tooltipPos.left}px`,
                        top: tooltipPos.top !== undefined ? `${tooltipPos.top}px` : undefined,
                        bottom: tooltipPos.bottom !== undefined ? `${tooltipPos.bottom}px` : undefined,
                        maxWidth: `${tooltipPos.maxWidth}px`
                    }}
                    className="z-[9999] pointer-events-none bg-gray-900 border border-gray-600 text-gray-100 text-xs leading-relaxed p-3 rounded-xl shadow-2xl whitespace-pre-wrap break-words"
                >
                    {textoLimpio}
                </div>,
                document.body
            )}
        </div>
    );
}

/**
 * Modal de detalle por categoría (Subsidios Otorgados, Visitas y Reuniones,
 * Declaraciones de interés y Otras actividades), con pestañas Aprobadas / En curso / Rechazadas
 * y ordenamiento por columna.
 */
export function CategoriaDetalleModal({
    isOpen,
    categoriaKey,
    grupos,
    entidadNombre,
    esLocalidad = false,
    periodoLabel = '',
    onClose,
    onVerSolicitud
}) {
    const [estadoTab, setEstadoTab] = useState('aprobadas');
    const [sortField, setSortField] = useState('fecha');
    const [sortDir, setSortDir] = useState('desc');

    useEffect(() => {
        if (isOpen) {
            setEstadoTab('aprobadas');
            setSortField('fecha');
            setSortDir('desc');
        }
    }, [isOpen, categoriaKey]);

    const meta = CATEGORIA_META[categoriaKey];
    const grupo = grupos?.[categoriaKey] || { aprobadas: [], enCurso: [], rechazadas: [], montoOtorgado: 0 };

    const items = useMemo(() => {
        const base = estadoTab === 'aprobadas'
            ? grupo.aprobadas
            : estadoTab === 'enCurso'
                ? grupo.enCurso
                : grupo.rechazadas;

        const esAprob = estadoTab === 'aprobadas';
        const copy = [...base];
        copy.sort((a, b) => {
            let cmp = 0;
            if (sortField === 'fecha') {
                const fa = getFechaPrioritaria(a, categoriaKey, esAprob) || '';
                const fb = getFechaPrioritaria(b, categoriaKey, esAprob) || '';
                cmp = fa.localeCompare(fb);
            } else if (sortField === 'dia') {
                const da = parseIsoDateParts(getFechaPrioritaria(a, categoriaKey, esAprob))?.day || 0;
                const db = parseIsoDateParts(getFechaPrioritaria(b, categoriaKey, esAprob))?.day || 0;
                cmp = da - db;
            } else if (sortField === 'tipo') {
                cmp = normalizarBadgeSubsidio(a).localeCompare(normalizarBadgeSubsidio(b));
            } else if (sortField === 'monto') {
                cmp = Number(a.amount || 0) - Number(b.amount || 0);
            }
            return sortDir === 'asc' ? cmp : -cmp;
        });
        return copy;
    }, [grupo, estadoTab, sortField, sortDir, categoriaKey]);

    if (!isOpen || !meta) return null;

    const Icon = meta.Icon;

    const toggleSort = (field) => {
        if (sortField === field) {
            setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortField(field);
            setSortDir('desc');
        }
    };

    const handleRowClick = (solicitudId) => {
        if (!solicitudId || !onVerSolicitud) return;
        onVerSolicitud(solicitudId);
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 print:hidden"
            onClick={onClose}
            data-testid={`modal-categoria-${categoriaKey}`}
        >
            <div
                className="bg-gray-900 border border-gray-700/80 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Encabezado */}
                <div className="px-5 py-4 border-b border-gray-800 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${meta.iconBoxClass}`}>
                            <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-lg sm:text-xl font-black text-white truncate">{meta.titulo}</h3>
                            <p className="text-xs text-gray-400 truncate">
                                {esLocalidad ? meta.subtituloLocalidad : meta.subtituloBeneficiario}
                                {entidadNombre ? ` · ${entidadNombre}` : ''}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar modal"
                        className="p-2 rounded-xl text-gray-400 hover:text-white hover:bg-gray-800 transition-colors cursor-pointer shrink-0"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Cuerpo desplazable */}
                <div className="p-5 space-y-4 overflow-y-auto flex-1">
                    {/* Caja KPI */}
                    {categoriaKey === 'subsidios' ? (
                        <div className="bg-gray-800/60 border border-gray-700/80 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-gray-700/80 gap-4 sm:gap-0">
                            <div className="flex items-center gap-3.5 sm:pr-5">
                                <Layers className="h-6 w-6 text-cyan-400 shrink-0" />
                                <div>
                                    <div className="text-xs text-gray-400 font-medium">Total otorgado</div>
                                    <div className="text-2xl font-black text-white">{grupo.aprobadas.length}</div>
                                </div>
                            </div>
                            <div className="flex items-center gap-3.5 pt-3 sm:pt-0 sm:pl-5">
                                <DollarSign className="h-6 w-6 text-emerald-400 shrink-0" />
                                <div>
                                    <div className="text-xs text-gray-400 font-medium">Monto total</div>
                                    <div className="text-2xl font-black text-white">{formatCurrencyARS(grupo.montoOtorgado)}</div>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="bg-gray-800/60 border border-gray-700/80 rounded-2xl p-4 grid grid-cols-2 divide-x divide-gray-700/80">
                            <div className="flex items-center gap-3.5 pr-4">
                                {categoriaKey === 'visitas' && <CalendarDays className="h-6 w-6 text-indigo-400 shrink-0" />}
                                {categoriaKey === 'declaraciones' && <Award className="h-6 w-6 text-purple-400 shrink-0" />}
                                {categoriaKey === 'otras' && <BarChart3 className="h-6 w-6 text-cyan-400 shrink-0" />}
                                <div>
                                    <div className="text-xs text-gray-400 font-medium">{meta.tabAprobadas}</div>
                                    <div className="text-2xl font-black text-white">{grupo.aprobadas.length}</div>
                                </div>
                            </div>
                            <div className="flex items-center gap-3.5 pl-4">
                                <Clock className="h-6 w-6 text-amber-400 shrink-0" />
                                <div>
                                    <div className="text-xs text-gray-400 font-medium">En curso</div>
                                    <div className="text-2xl font-black text-white">{grupo.enCurso.length}</div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Pestañas de estado (Aprobadas / En curso / Rechazadas si existen) */}
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            data-testid={`modal-tab-aprobadas-${categoriaKey}`}
                            onClick={() => setEstadoTab('aprobadas')}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                                estadoTab === 'aprobadas'
                                    ? 'bg-indigo-600 text-white border-indigo-500 shadow'
                                    : 'bg-gray-800/80 text-gray-300 border-gray-700 hover:text-white'
                            }`}
                        >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {meta.tabAprobadas} ({grupo.aprobadas.length})
                        </button>
                        <button
                            type="button"
                            data-testid={`modal-tab-encurso-${categoriaKey}`}
                            onClick={() => setEstadoTab('enCurso')}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                                estadoTab === 'enCurso'
                                    ? 'bg-indigo-600 text-white border-indigo-500 shadow'
                                    : 'bg-gray-800/80 text-gray-300 border-gray-700 hover:text-white'
                            }`}
                        >
                            <Clock className="h-3.5 w-3.5" />
                            En curso ({grupo.enCurso.length})
                        </button>
                        {grupo.rechazadas.length > 0 && (
                            <button
                                type="button"
                                data-testid={`modal-tab-rechazadas-${categoriaKey}`}
                                onClick={() => setEstadoTab('rechazadas')}
                                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                                    estadoTab === 'rechazadas'
                                        ? 'bg-red-600 text-white border-red-500 shadow'
                                        : 'bg-gray-800/80 text-gray-300 border-gray-700 hover:text-white'
                                }`}
                            >
                                <XCircle className="h-3.5 w-3.5" />
                                Rechazadas ({grupo.rechazadas.length})
                            </button>
                        )}
                    </div>

                    {/* Tabla de registros */}
                    <div className="bg-gray-950/60 border border-gray-800 rounded-xl overflow-hidden">
                        {items.length === 0 ? (
                            <div className="p-8 text-center text-xs text-gray-400">
                                No se registran solicitudes en esta solapa para el período seleccionado.
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-gray-900/90 text-gray-400 uppercase text-[10px] tracking-wider border-b border-gray-800">
                                        <tr>
                                            <th className="px-4 py-3">
                                                <button
                                                    type="button"
                                                    onClick={() => toggleSort('fecha')}
                                                    className="inline-flex items-center gap-1 font-bold hover:text-white cursor-pointer"
                                                >
                                                    MES <ArrowUpDown className="h-3 w-3" />
                                                </button>
                                            </th>
                                            {categoriaKey === 'subsidios' && (
                                                <th className="px-4 py-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleSort('tipo')}
                                                        className="inline-flex items-center gap-1 font-bold hover:text-white cursor-pointer"
                                                    >
                                                        TIPO <ArrowUpDown className="h-3 w-3" />
                                                    </button>
                                                </th>
                                            )}
                                            {categoriaKey === 'visitas' && (
                                                <th className="px-4 py-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleSort('dia')}
                                                        className="inline-flex items-center gap-1 font-bold hover:text-white cursor-pointer"
                                                    >
                                                        DÍA <ArrowUpDown className="h-3 w-3" />
                                                    </button>
                                                </th>
                                            )}
                                            <th className="px-4 py-3">DETALLE</th>
                                            {categoriaKey === 'subsidios' && (
                                                <th className="px-4 py-3 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleSort('monto')}
                                                        className="inline-flex items-center gap-1 font-bold hover:text-white cursor-pointer ml-auto"
                                                    >
                                                        MONTO <ArrowUpDown className="h-3 w-3" />
                                                    </button>
                                                </th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-800/70">
                                        {items.map((s) => {
                                            const fechaRef = getFechaPrioritaria(s, categoriaKey, estadoTab === 'aprobadas');
                                            const badgeSub = categoriaKey === 'subsidios' ? normalizarBadgeSubsidio(s) : null;
                                            return (
                                                <tr
                                                    key={s.id}
                                                    onClick={() => handleRowClick(s.id)}
                                                    title="Clic para ver el detalle completo de la solicitud"
                                                    className="hover:bg-gray-800/60 transition-colors cursor-pointer"
                                                >
                                                    <td className="px-4 py-3 text-gray-200 whitespace-nowrap font-medium">
                                                        {formatMesAnio(fechaRef)}
                                                    </td>
                                                    {categoriaKey === 'subsidios' && (
                                                        <td className="px-4 py-3 whitespace-nowrap">
                                                            <span
                                                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                                                    badgeSub === 'Especies'
                                                                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/35'
                                                                        : 'bg-purple-500/20 text-purple-300 border-purple-500/35'
                                                                }`}
                                                            >
                                                                {badgeSub}
                                                            </span>
                                                        </td>
                                                    )}
                                                    {categoriaKey === 'visitas' && (
                                                        <td className="px-4 py-3 font-black text-white whitespace-nowrap">
                                                            {formatDia(fechaRef)}
                                                        </td>
                                                    )}
                                                    <td className="px-4 py-3 text-gray-200 align-top">
                                                        {esLocalidad && s.beneficiarioNombre && (
                                                            <div className="text-[11px] font-bold text-indigo-300 mb-0.5 truncate max-w-md">
                                                                {s.beneficiarioNombre}
                                                            </div>
                                                        )}
                                                        <DetalleTruncado texto={s.description || `Solicitud #${s.id}`} />
                                                    </td>
                                                    {categoriaKey === 'subsidios' && (
                                                        <td className="px-4 py-3 text-right font-black text-white whitespace-nowrap">
                                                            {s.amount ? formatCurrencyARS(s.amount) : '-'}
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>

                {/* Pie de modal (sin botón de exportar Excel) */}
                <div className="px-5 py-3 border-t border-gray-800 flex items-center justify-between text-xs text-gray-400">
                    <span>
                        Mostrando {items.length} {items.length === 1 ? 'registro' : 'registros'}
                        {periodoLabel ? ` · Período: ${periodoLabel}` : ''}
                    </span>
                    <span className="text-[11px] text-gray-500 hidden sm:inline">
                        Tocá una fila para abrir la solicitud completa
                    </span>
                </div>
            </div>
        </div>
    );
}

/**
 * Une una lista de frases cortas en español natural usando comas y "y" antes del último ítem.
 */
const unirListaNatural = (partes) => {
    if (!partes || partes.length === 0) return '';
    if (partes.length === 1) return partes[0];
    if (partes.length === 2) return `${partes[0]} y ${partes[1]}`;
    return `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
};

/**
 * Formatea una fecha ISO como "mes de año" en minúscula (ej. "agosto de 2026").
 */
const formatMesAnioNarrativo = (iso) => {
    const p = parseIsoDateParts(iso);
    if (!p) return '';
    return `${MESES_ES[p.month - 1].toLowerCase()} de ${p.year}`;
};

/**
 * Formatea una fecha ISO como "DD/MM/YYYY" para lectura rápida.
 */
const formatFechaCorta = (iso) => {
    const p = parseIsoDateParts(iso);
    if (!p) return '';
    return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`;
};

/**
 * Construye un párrafo ejecutivo ágil (2 a 4 renglones) resumiendo la historia
 * de gestiones de un beneficiario (persona o institución) o de una localidad en el período activo.
 * Generación 100% determinística a partir de los datos reales sin llamadas externas.
 */
const construirResumenNarrativo = ({ grupos, entidadNombre, esLocalidad, entidadMeta, periodo }) => {
    const solicitudes = Array.isArray(entidadMeta?.solicitudes) ? entidadMeta.solicitudes : [];
    const total = solicitudes.length;
    const periodoTxt = etiquetaPeriodo(periodo).toLowerCase();

    // Determinar primera fecha de ingreso y último movimiento registrado
    let primeraFecha = null;
    let ultimaFecha = null;
    let enCursoUnicas = 0;
    let rechazadasUnicas = 0;

    for (const s of solicitudes) {
        if (s.entryDate && (!primeraFecha || s.entryDate < primeraFecha)) {
            primeraFecha = s.entryDate;
        }
        const mov = s.grantDate || s.resolutionDate || s.fechaEvento || s.entryDate;
        if (mov && (!ultimaFecha || mov > ultimaFecha)) {
            ultimaFecha = mov;
        }
        if (s.esEnCurso) enCursoUnicas++;
        else if (s.esRechazada) rechazadasUnicas++;
    }

    // Oración 1: Identidad y alcance temporal
    let oracion1 = '';
    if (esLocalidad) {
        const uniq = entidadMeta?.beneficiariosUnicos ?? 0;
        if (total === 0) {
            return `${entidadNombre} no registra gestiones en el período seleccionado (${periodoTxt}).`;
        }
        oracion1 = `${entidadNombre} acumula ${total} ${total === 1 ? 'gestión' : 'gestiones'} de ${uniq} ${uniq === 1 ? 'beneficiario único' : 'beneficiarios únicos'}${primeraFecha ? ` desde ${formatMesAnioNarrativo(primeraFecha)}` : ''} (${periodoTxt}).`;
    } else {
        const tipo = (entidadMeta?.type || '').trim();
        const subTipo = (entidadMeta?.subType || '').trim();
        const loc = (entidadMeta?.locationName || '').trim();
        let perfil = 'Beneficiario';
        if (tipo === 'Institucional') {
            perfil = subTipo ? `Institución (${subTipo})` : 'Institución';
        } else if (tipo === 'Personal') {
            perfil = subTipo ? `Beneficiario personal (${subTipo})` : 'Beneficiario personal';
        }
        const locTxt = loc && loc !== 'Sin Localidad' ? ` de ${loc}` : '';
        if (total === 0) {
            return `${perfil}${locTxt} sin gestiones registradas en el período seleccionado (${periodoTxt}).`;
        }
        oracion1 = `${perfil}${locTxt} con ${total} ${total === 1 ? 'gestión registrada' : 'gestiones registradas'}${primeraFecha ? ` desde ${formatMesAnioNarrativo(primeraFecha)}` : ''} (${periodoTxt}).`;
    }

    // Oración 2: Hitos concretados (aprobados / otorgados) por categoría
    const subAprob = grupos?.subsidios?.aprobadas || [];
    const subMonto = grupos?.subsidios?.montoOtorgado || 0;
    const visAprob = (grupos?.visitas?.aprobadas || []).length;
    const decAprob = (grupos?.declaraciones?.aprobadas || []).length;
    const otrAprob = (grupos?.otras?.aprobadas || []).length;

    const hitos = [];
    if (subAprob.length > 0) {
        const enEspecie = subAprob.filter((s) => normalizarBadgeSubsidio(s).toLowerCase().includes('especie')).length;
        const enDinero = subAprob.length - enEspecie;
        let modalidadTxt = '';
        if (enDinero > 0 && enEspecie > 0) {
            modalidadTxt = ` (${enDinero} en dinero y ${enEspecie} en especie)`;
        } else if (enEspecie > 0) {
            modalidadTxt = ' (en especie)';
        } else if (enDinero > 0) {
            modalidadTxt = ' (en dinero)';
        }
        hitos.push(
            `${subAprob.length} ${subAprob.length === 1 ? 'subsidio otorgado' : 'subsidios otorgados'}${subMonto > 0 ? ` por ${formatCurrencyARS(subMonto)}` : ''}${modalidadTxt}`
        );
    }
    if (visAprob > 0) {
        hitos.push(`${visAprob} ${visAprob === 1 ? 'visita/reunión realizada' : 'visitas/reuniones realizadas'}`);
    }
    if (decAprob > 0) {
        hitos.push(`${decAprob} ${decAprob === 1 ? 'declaración de interés entregada' : 'declaraciones de interés entregadas'}`);
    }
    if (otrAprob > 0) {
        hitos.push(`${otrAprob} ${otrAprob === 1 ? 'otra gestión resuelta' : 'otras gestiones resueltas'}`);
    }

    const oracion2 = hitos.length > 0 ? `Cuenta con ${unirListaNatural(hitos)}.` : '';

    // Oración 3: Situación actual (gestiones en curso / rechazadas) y última actividad
    const ultTxt = ultimaFecha ? `último movimiento: ${formatFechaCorta(ultimaFecha)}` : '';
    let oracion3 = '';
    if (enCursoUnicas > 0) {
        const rechTxt = rechazadasUnicas > 0
            ? ` y ${rechazadasUnicas} ${rechazadasUnicas === 1 ? 'rechazada' : 'rechazadas'}`
            : '';
        oracion3 = `Actualmente mantiene ${enCursoUnicas} ${enCursoUnicas === 1 ? 'gestión en curso' : 'gestiones en curso'}${rechTxt}${ultTxt ? ` (${ultTxt})` : ''}.`;
    } else if (rechazadasUnicas > 0 && hitos.length === 0) {
        oracion3 = `Registra ${rechazadasUnicas} ${rechazadasUnicas === 1 ? 'solicitud rechazada' : 'solicitudes rechazadas'} y sin gestiones en curso${ultTxt ? ` (${ultTxt})` : ''}.`;
    } else if (rechazadasUnicas > 0) {
        oracion3 = `No tiene gestiones pendientes en curso (${rechazadasUnicas} ${rechazadasUnicas === 1 ? 'rechazada' : 'rechazadas'}${ultTxt ? `; ${ultTxt}` : ''}).`;
    } else {
        oracion3 = `No tiene gestiones pendientes en curso${ultTxt ? ` (${ultTxt})` : ''}.`;
    }

    return [oracion1, oracion2, oracion3].filter(Boolean).join(' ');
};

/**
 * Modal de Resumen Global imprimible (Captura 7) para Beneficiario o Localidad.
 * Oculta automáticamente las categorías sin registros y prioriza Aprobados / Otorgados
 * con visualización clara de las gestiones En curso.
 */
export function ResumenGlobalModal({
    isOpen,
    grupos,
    entidadNombre,
    esLocalidad = false,
    entidadMeta = null,
    periodo,
    periodoOptions = [],
    onChangePeriodo,
    onClose,
    onVerSolicitud
}) {
    useEffect(() => {
        if (!isOpen) return;
        const cleanup = () => document.body.classList.remove('printing-auditor-resumen');
        window.addEventListener('afterprint', cleanup);
        return () => {
            window.removeEventListener('afterprint', cleanup);
            cleanup();
        };
    }, [isOpen]);

    if (!isOpen || !grupos) return null;

    const esMultiAnio = periodo === 'ALL' || periodo === 'LAST_5Y';
    const resumenNarrativo = construirResumenNarrativo({
        grupos,
        entidadNombre,
        esLocalidad,
        entidadMeta,
        periodo
    });

    // Arma filas combinando Aprobadas + En curso (sin mezclar rechazadas) ordenadas por fecha desc
    const prepararFilas = (catKey) => {
        const g = grupos[catKey] || { aprobadas: [], enCurso: [] };
        const combinadas = [
            ...g.aprobadas.map((s) => ({ ...s, _estadoResumen: 'Aprobado', _esAprobada: true })),
            ...g.enCurso.map((s) => ({ ...s, _estadoResumen: 'En curso', _esAprobada: false }))
        ];
        combinadas.sort((a, b) => {
            const fa = getFechaPrioritaria(a, catKey, a._esAprobada) || '';
            const fb = getFechaPrioritaria(b, catKey, b._esAprobada) || '';
            return fb.localeCompare(fa);
        });
        return {
            aprobadasCount: g.aprobadas.length,
            enCursoCount: g.enCurso.length,
            montoOtorgado: g.montoOtorgado || 0,
            filas: combinadas
        };
    };

    const secciones = [
        {
            key: 'subsidios',
            titulo: 'Subsidios otorgados',
            Icon: DollarSign,
            cardBorder: 'border-emerald-500/40 bg-emerald-950/20',
            titleColor: 'text-emerald-400',
            iconBox: 'bg-emerald-500/15 text-emerald-400',
            data: prepararFilas('subsidios')
        },
        {
            key: 'visitas',
            titulo: 'Visitas y reuniones',
            Icon: Users,
            cardBorder: 'border-indigo-500/40 bg-indigo-950/20',
            titleColor: 'text-indigo-300',
            iconBox: 'bg-indigo-500/15 text-indigo-400',
            data: prepararFilas('visitas')
        },
        {
            key: 'declaraciones',
            titulo: 'Declaraciones de interés entregadas',
            Icon: Award,
            cardBorder: 'border-purple-500/40 bg-purple-950/20',
            titleColor: 'text-purple-300',
            iconBox: 'bg-purple-500/15 text-purple-400',
            data: prepararFilas('declaraciones')
        },
        {
            key: 'otras',
            titulo: 'Otras gestiones realizadas',
            Icon: BarChart3,
            cardBorder: 'border-cyan-500/40 bg-cyan-950/20',
            titleColor: 'text-cyan-300',
            iconBox: 'bg-cyan-500/15 text-cyan-400',
            data: prepararFilas('otras')
        }
    ].filter((sec) => sec.data.filas.length > 0); // Punto 9B: ocultar categorías sin registros

    const handleImprimir = () => {
        document.body.classList.add('printing-auditor-resumen');
        setTimeout(() => {
            window.print();
            setTimeout(() => {
                document.body.classList.remove('printing-auditor-resumen');
            }, 300);
        }, 50);
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 auditor-resumen-backdrop"
            onClick={onClose}
            data-testid="modal-resumen-global"
        >
            <div
                className="auditor-resumen-printable bg-gray-900 border border-gray-700/80 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Encabezado */}
                <div className="px-5 py-4 border-b border-gray-800 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shrink-0">
                            <BarChart3 className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-lg sm:text-xl font-black text-white">
                                {esLocalidad ? 'Resumen de la Localidad' : 'Resumen del Beneficiario'}
                            </h3>
                            <p className="text-xs sm:text-sm text-gray-300 font-medium break-words">
                                {entidadNombre}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar resumen"
                        className="p-2 rounded-xl text-gray-400 hover:text-white hover:bg-gray-800 transition-colors cursor-pointer shrink-0 print:hidden"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Subbarra período */}
                <div className="px-5 py-2.5 bg-gray-950/60 border-b border-gray-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 text-gray-400">
                        <CalendarDays className="h-4 w-4 text-indigo-400 shrink-0" />
                        Resumen general de gestiones, listo para impresión
                    </span>
                    <div className="flex items-center gap-2">
                        <span className="hidden print:inline font-bold text-black">
                            Período: {etiquetaPeriodo(periodo)}
                        </span>
                        <div className="print:hidden inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/35 text-indigo-200 font-bold">
                            <span>Período:</span>
                            <select
                                data-testid="select-periodo-resumen-modal"
                                value={periodo}
                                onChange={(e) => onChangePeriodo && onChangePeriodo(e.target.value)}
                                className="bg-transparent text-indigo-200 font-bold outline-none cursor-pointer"
                            >
                                {periodoOptions.map((opt) => (
                                    <option key={opt.value} value={opt.value} className="bg-gray-900 text-white">
                                        {opt.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>

                {/* Secciones por categoría */}
                <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
                    {/* Síntesis ejecutiva ágil (3-4 renglones, sin IA, imprimible en A4) */}
                    {resumenNarrativo && (
                        <div
                            data-testid="resumen-narrativo-ejecutivo"
                            className="rounded-2xl border border-indigo-500/30 border-l-4 border-l-indigo-500 bg-indigo-950/20 px-4 py-3 break-inside-avoid"
                        >
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5 mb-1">
                                <FileText className="h-3.5 w-3.5 shrink-0" />
                                Síntesis ejecutiva
                            </div>
                            <p className="text-xs sm:text-sm text-gray-200 leading-relaxed">
                                {resumenNarrativo}
                            </p>
                        </div>
                    )}

                    {secciones.length === 0 ? (
                        <div className="p-10 text-center text-sm text-gray-400 bg-gray-950/40 rounded-2xl border border-gray-800">
                            No se registran gestiones activas ni aprobadas en el período seleccionado ({etiquetaPeriodo(periodo)}).
                        </div>
                    ) : (
                        secciones.map((sec) => {
                            const SecIcon = sec.Icon;
                            return (
                                <div
                                    key={sec.key}
                                    className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-3 items-stretch break-inside-avoid"
                                >
                                    {/* Tarjeta lateral de KPI */}
                                    <div className={`rounded-2xl border p-4 flex flex-col justify-center gap-2 ${sec.cardBorder}`}>
                                        <div className="flex items-center gap-2.5">
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${sec.iconBox}`}>
                                                <SecIcon className="h-4 w-4" />
                                            </div>
                                            <div className={`text-xs font-extrabold leading-tight ${sec.titleColor}`}>
                                                {sec.titulo}
                                            </div>
                                        </div>
                                        <div className="pl-0.5 space-y-0.5">
                                            <div className="text-2xl font-black text-white flex items-baseline gap-2 flex-wrap">
                                                <span>{sec.data.aprobadasCount}</span>
                                                {sec.key === 'subsidios' && sec.data.montoOtorgado > 0 && (
                                                    <span className="text-sm font-extrabold text-emerald-300">
                                                        {formatCurrencyARS(sec.data.montoOtorgado)}
                                                    </span>
                                                )}
                                            </div>
                                            {sec.data.enCursoCount > 0 && (
                                                <div className="text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1">
                                                    <Clock className="h-3 w-3" /> {sec.data.enCursoCount} en curso
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Tabla lateral */}
                                    <div className="bg-gray-950/60 border border-gray-800 rounded-2xl overflow-hidden">
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-gray-900/90 text-gray-400 uppercase text-[10px] tracking-wider border-b border-gray-800">
                                                    <tr>
                                                        <th className="px-3.5 py-2.5">MES</th>
                                                        {sec.key === 'subsidios' && <th className="px-3.5 py-2.5">TIPO</th>}
                                                        {sec.key === 'visitas' && <th className="px-3.5 py-2.5">DÍA</th>}
                                                        <th className="px-3.5 py-2.5">DETALLE</th>
                                                        {sec.key === 'subsidios' && <th className="px-3.5 py-2.5 text-right">MONTO</th>}
                                                        <th className="px-3.5 py-2.5 text-right">ESTADO</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-800/70">
                                                    {sec.data.filas.map((s) => {
                                                        const fechaRef = getFechaPrioritaria(s, sec.key, s._esAprobada);
                                                        return (
                                                            <tr
                                                                key={`${sec.key}-${s.id}`}
                                                                onClick={() => onVerSolicitud && onVerSolicitud(s.id)}
                                                                className="hover:bg-gray-800/50 transition-colors cursor-pointer"
                                                            >
                                                                <td className="px-3.5 py-2.5 text-gray-200 whitespace-nowrap font-medium">
                                                                    {formatMesSolo(fechaRef, esMultiAnio)}
                                                                </td>
                                                                {sec.key === 'subsidios' && (
                                                                    <td className="px-3.5 py-2.5 text-gray-300 whitespace-nowrap">
                                                                        {normalizarBadgeSubsidio(s)}
                                                                    </td>
                                                                )}
                                                                {sec.key === 'visitas' && (
                                                                    <td className="px-3.5 py-2.5 font-bold text-white whitespace-nowrap">
                                                                        {formatDia(fechaRef)}
                                                                    </td>
                                                                )}
                                                                <td className="px-3.5 py-2.5 text-gray-200 align-top">
                                                                    <DetalleTruncado
                                                                        enResumenImprimible
                                                                        prefijo={esLocalidad && s.beneficiarioNombre ? (
                                                                            <span className="font-bold text-indigo-300 mr-1.5">
                                                                                [{s.beneficiarioNombre}]
                                                                            </span>
                                                                        ) : null}
                                                                        texto={s.description || `Solicitud #${s.id}`}
                                                                    />
                                                                </td>
                                                                {sec.key === 'subsidios' && (
                                                                    <td className="px-3.5 py-2.5 text-right font-bold text-white whitespace-nowrap">
                                                                        {s.amount ? formatCurrencyARS(s.amount) : '-'}
                                                                    </td>
                                                                )}
                                                                <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                                                    <span
                                                                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                                                            s._esAprobada
                                                                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                                                                : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                                                        }`}
                                                                    >
                                                                        {s._esAprobada ? (
                                                                            <CheckCircle2 className="h-3 w-3" />
                                                                        ) : (
                                                                            <Clock className="h-3 w-3" />
                                                                        )}
                                                                        {s._estadoResumen}
                                                                    </span>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>

                {/* Pie con botón Imprimir resumen */}
                <div className="px-5 py-3.5 border-t border-gray-800 flex items-center justify-center print:hidden">
                    <button
                        type="button"
                        data-testid="btn-imprimir-resumen"
                        onClick={handleImprimir}
                        className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm inline-flex items-center gap-2 shadow-lg shadow-indigo-900/30 transition-all cursor-pointer"
                    >
                        <Printer className="h-4 w-4" />
                        Imprimir resumen
                    </button>
                </div>
            </div>
        </div>
    );
}
