import { useEffect, useMemo, useState } from 'react';
import auditorService from '../../services/auditorService';
import {
    CategoriaDetalleModal,
    ResumenGlobalModal,
    agruparSolicitudesPorCategoria,
    etiquetaPeriodo,
    filtrarSolicitudesPorPeriodo,
    formatCurrencyARS
} from './AuditorHistorialModales';
import {
    Search,
    User,
    Building2,
    MapPin,
    DollarSign,
    CalendarDays,
    Award,
    FolderKanban,
    Eye,
    Loader2,
    Phone,
    CreditCard,
    Clock,
    FileText,
    BarChart3,
    Users
} from 'lucide-react';

const statusBadgeClass = (status) => {
    const s = (status || '').toLowerCase();
    if (s === 'completadas') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    if (s === 'rechazada' || s === 'cancelada') return 'bg-red-500/15 text-red-300 border-red-500/30';
    if (s === 'consideracion') return 'bg-orange-500/15 text-orange-300 border-orange-500/30';
    if (s === 'en resolucion') return 'bg-purple-500/15 text-purple-300 border-purple-500/30';
    if (s === 'en proceso') return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
    return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
};

/**
 * Pestaña de Auditoría: Historial interactivo por Beneficiario o Localidad.
 * Incluye filtro de período unificado, 4 tarjetas clicables con modales de detalle
 * y modal de Resumen global listo para impresión.
 */
export default function AuditorHistorialTab({
    onVerSolicitud,
    initialPersonId = null,
    availableYears = []
}) {
    const currentYear = new Date().getFullYear();
    const [modo, setModo] = useState('beneficiario'); // 'beneficiario' | 'localidad'
    const [periodo, setPeriodo] = useState(String(currentYear));

    // Estados modo Beneficiario
    const [query, setQuery] = useState('');
    const [buscando, setBuscando] = useState(false);
    const [candidatos, setCandidatos] = useState([]);
    const [busquedaEjecutada, setBusquedaEjecutada] = useState(false);
    const [detalleBeneficiario, setDetalleBeneficiario] = useState(null);
    const [cargandoDetalle, setCargandoDetalle] = useState(false);

    // Estados modo Localidad
    const [locations, setLocations] = useState([]);
    const [selectedLocationId, setSelectedLocationId] = useState('');
    const [selectedBarrio, setSelectedBarrio] = useState('');
    const [detalleLocalidad, setDetalleLocalidad] = useState(null);
    const [cargandoLocalidad, setCargandoLocalidad] = useState(false);

    // Modales de detalle por categoría y resumen global
    const [modalCategoria, setModalCategoria] = useState(null); // 'subsidios' | 'visitas' | 'declaraciones' | 'otras' | null
    const [resumenModalOpen, setResumenModalOpen] = useState(false);

    useEffect(() => {
        auditorService.getLocations()
            .then((list) => setLocations(list.sort((a, b) => a.name.localeCompare(b.name))))
            .catch((err) => console.error('Error al cargar localidades:', err));
    }, []);

    useEffect(() => {
        if (initialPersonId) {
            setModo('beneficiario');
            cargarBeneficiario(initialPersonId);
        }
    }, [initialPersonId]);

    const periodoOptions = useMemo(() => {
        const years = availableYears.length > 0 ? availableYears : [currentYear];
        const uniqueYears = Array.from(new Set([currentYear, ...years])).sort((a, b) => b - a);
        return [
            ...uniqueYears.map((y) => ({ value: String(y), label: `Año ${y}` })),
            { value: 'LAST_5Y', label: 'Últimos 5 años' },
            { value: 'ALL', label: 'Todo el histórico' }
        ];
    }, [availableYears, currentYear]);

    const handleBuscarBeneficiario = async (e) => {
        if (e) e.preventDefault();
        if (!query.trim()) return;
        setBuscando(true);
        setBusquedaEjecutada(true);
        try {
            const lista = await auditorService.buscarBeneficiarios(query.trim());
            setCandidatos(lista || []);
            if (lista && (lista.length === 1 || (lista.length > 0 && lista[0].encontradoPorOrden))) {
                await cargarBeneficiario(lista[0].id);
            }
        } catch (err) {
            console.error('Error buscando beneficiarios:', err);
        } finally {
            setBuscando(false);
        }
    };

    const cargarBeneficiario = async (personId) => {
        setCargandoDetalle(true);
        try {
            const data = await auditorService.getResumenBeneficiario(personId);
            setDetalleBeneficiario(data);
        } catch (err) {
            console.error('Error cargando resumen del beneficiario:', err);
        } finally {
            setCargandoDetalle(false);
        }
    };

    const cargarLocalidad = async (locId, barrio = '') => {
        if (!locId) {
            setDetalleLocalidad(null);
            return;
        }
        setCargandoLocalidad(true);
        try {
            const data = await auditorService.getResumenLocalidad(locId, barrio);
            setDetalleLocalidad(data);
        } catch (err) {
            console.error('Error cargando resumen de localidad:', err);
        } finally {
            setCargandoLocalidad(false);
        }
    };

    // Solicitudes y grupos filtrados dinámicamente según el modo y período activo
    const solicitudesBeneficiarioFiltradas = useMemo(
        () => filtrarSolicitudesPorPeriodo(detalleBeneficiario?.solicitudes || [], periodo, currentYear),
        [detalleBeneficiario, periodo, currentYear]
    );
    const gruposBeneficiario = useMemo(
        () => agruparSolicitudesPorCategoria(solicitudesBeneficiarioFiltradas),
        [solicitudesBeneficiarioFiltradas]
    );

    const solicitudesLocalidadFiltradas = useMemo(
        () => filtrarSolicitudesPorPeriodo(detalleLocalidad?.solicitudes || [], periodo, currentYear),
        [detalleLocalidad, periodo, currentYear]
    );
    const gruposLocalidad = useMemo(
        () => agruparSolicitudesPorCategoria(solicitudesLocalidadFiltradas),
        [solicitudesLocalidadFiltradas]
    );
    const beneficiariosUnicosLocalidad = useMemo(() => {
        const ids = new Set(
            solicitudesLocalidadFiltradas
                .map((s) => s.beneficiarioId)
                .filter((id) => id !== null && id !== undefined)
        );
        return ids.size;
    }, [solicitudesLocalidadFiltradas]);

    const gruposActivos = modo === 'localidad' ? gruposLocalidad : gruposBeneficiario;
    const nombreEntidadActiva = modo === 'localidad'
        ? `${detalleLocalidad?.localidad?.name || ''}${detalleLocalidad?.localidad?.barrioFiltro ? ` — ${detalleLocalidad.localidad.barrioFiltro}` : ''}`
        : (detalleBeneficiario?.beneficiario?.name || '');

    const renderTarjetasInteractivas = (grupos) => {
        if (!grupos) return null;
        const cards = [
            {
                key: 'subsidios',
                titulo: 'SUBSIDIOS OTORGADOS',
                Icon: DollarSign,
                titleColor: 'text-emerald-400',
                borderClass: 'border-emerald-500/25 hover:border-emerald-400/70',
                valorPrincipal: (
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                        <span className="text-2xl sm:text-3xl font-black text-white">{grupos.subsidios.aprobadas.length}</span>
                        <span className="text-gray-600 font-light">|</span>
                        <span className="text-xl sm:text-2xl font-black text-white">
                            {formatCurrencyARS(grupos.subsidios.montoOtorgado)}
                        </span>
                    </div>
                ),
                enCurso: grupos.subsidios.enCurso.length,
                rechazadas: grupos.subsidios.rechazadas.length
            },
            {
                key: 'visitas',
                titulo: 'VISITAS Y REUNIONES',
                Icon: CalendarDays,
                titleColor: 'text-indigo-400',
                borderClass: 'border-indigo-500/25 hover:border-indigo-400/70',
                valorPrincipal: (
                    <div className="text-2xl sm:text-3xl font-black text-white">{grupos.visitas.aprobadas.length}</div>
                ),
                enCurso: grupos.visitas.enCurso.length,
                rechazadas: grupos.visitas.rechazadas.length
            },
            {
                key: 'declaraciones',
                titulo: 'DECLARACIONES DE INTERÉS ENTREGADAS',
                Icon: Award,
                titleColor: 'text-purple-400',
                borderClass: 'border-purple-500/25 hover:border-purple-400/70',
                valorPrincipal: (
                    <div className="text-2xl sm:text-3xl font-black text-white">{grupos.declaraciones.aprobadas.length}</div>
                ),
                enCurso: grupos.declaraciones.enCurso.length,
                rechazadas: grupos.declaraciones.rechazadas.length
            },
            {
                key: 'otras',
                titulo: 'OTRAS GESTIONES REALIZADAS',
                Icon: FolderKanban,
                titleColor: 'text-gray-300',
                borderClass: 'border-gray-700 hover:border-cyan-400/70',
                valorPrincipal: (
                    <div className="text-2xl sm:text-3xl font-black text-white">{grupos.otras.aprobadas.length}</div>
                ),
                enCurso: grupos.otras.enCurso.length,
                rechazadas: grupos.otras.rechazadas.length
            }
        ];

        return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {cards.map(({ key, titulo, Icon, titleColor, borderClass, valorPrincipal, enCurso, rechazadas }) => (
                    <button
                        key={key}
                        type="button"
                        data-testid={`card-auditor-${key}`}
                        onClick={() => setModalCategoria(key)}
                        className={`text-left bg-gray-900/70 border rounded-2xl p-4 sm:p-5 space-y-2.5 transition-all cursor-pointer hover:shadow-lg hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${borderClass}`}
                    >
                        <div className="flex items-start justify-between gap-2">
                            <span className={`text-[11px] font-extrabold uppercase tracking-wider leading-tight ${titleColor}`}>
                                {titulo}
                            </span>
                            <Icon className={`h-4 w-4 shrink-0 ${titleColor}`} />
                        </div>
                        <div>{valorPrincipal}</div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
                                <Clock className="h-3.5 w-3.5 shrink-0" />
                                {enCurso} en curso
                            </span>
                            {rechazadas > 0 && (
                                <span className="text-[11px] text-red-400 font-semibold">
                                    {rechazadas} rech.
                                </span>
                            )}
                        </div>
                    </button>
                ))}
            </div>
        );
    };

    const renderTablaSolicitudes = (solicitudes) => {
        return (
            <div className="bg-gray-900/70 border border-gray-800 rounded-2xl overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-gray-800 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <FileText className="h-4 w-4 text-indigo-400" />
                        Historial ({solicitudes.length})
                    </h4>
                    <span className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-gray-800 border border-gray-700 text-gray-300">
                        Período: {etiquetaPeriodo(periodo)}
                    </span>
                </div>
                {solicitudes.length === 0 ? (
                    <div className="p-8 text-center text-sm text-gray-500">
                        No se registran solicitudes para este criterio en el período seleccionado.
                    </div>
                ) : (
                    <>
                        {/* Vista móvil: tarjetas táctiles */}
                        <div className="md:hidden divide-y divide-gray-800/70">
                            {solicitudes.map((s) => (
                                <div
                                    key={s.id}
                                    onClick={() => onVerSolicitud && onVerSolicitud(s.id)}
                                    className="p-4 space-y-2 active:bg-gray-800/60 cursor-pointer"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <span className="font-mono font-black text-xs text-indigo-400">#{s.id}</span>
                                            <span className="px-2 py-0.5 rounded bg-gray-800 text-gray-200 text-[10px] font-bold">
                                                {s.categoria}
                                            </span>
                                        </div>
                                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusBadgeClass(s.status)}`}>
                                            {s.status || '-'}
                                        </span>
                                    </div>
                                    {modo === 'localidad' && (
                                        <div className="font-bold text-sm text-white">{s.beneficiarioNombre}</div>
                                    )}
                                    {s.description && (
                                        <p className="text-xs text-gray-300 line-clamp-2">{s.description}</p>
                                    )}
                                    <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1">
                                        <span>{s.entryDate || '-'} · {s.responsableNombre}</span>
                                        {s.amount ? (
                                            <span className="font-bold text-emerald-300">{formatCurrencyARS(s.amount)}</span>
                                        ) : (
                                            <span className="text-indigo-400 font-bold flex items-center gap-1">
                                                <Eye className="h-3 w-3" /> Detalle
                                            </span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Vista escritorio: tabla */}
                        <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="bg-gray-950/60 text-gray-400 uppercase text-[10px] tracking-wider">
                                    <tr>
                                        <th className="px-4 py-3">Orden</th>
                                        <th className="px-4 py-3">Fecha</th>
                                        {modo === 'localidad' && <th className="px-4 py-3">Beneficiario</th>}
                                        <th className="px-4 py-3">Categoría</th>
                                        <th className="px-4 py-3">Descripción</th>
                                        <th className="px-4 py-3">Monto</th>
                                        <th className="px-4 py-3">Estado</th>
                                        <th className="px-4 py-3">Responsable</th>
                                        <th className="px-4 py-3 text-right">Detalle</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-800/70">
                                    {solicitudes.map((s) => (
                                        <tr key={s.id} className="hover:bg-gray-800/40 transition-colors">
                                            <td className="px-4 py-3 font-mono font-bold text-indigo-400">#{s.id}</td>
                                            <td className="px-4 py-3 text-gray-300 whitespace-nowrap">{s.entryDate || '-'}</td>
                                            {modo === 'localidad' && (
                                                <td className="px-4 py-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (s.beneficiarioId) {
                                                                setModo('beneficiario');
                                                                cargarBeneficiario(s.beneficiarioId);
                                                            }
                                                        }}
                                                        className="font-semibold text-white hover:text-indigo-400 text-left cursor-pointer"
                                                    >
                                                        {s.beneficiarioNombre}
                                                    </button>
                                                </td>
                                            )}
                                            <td className="px-4 py-3">
                                                <span className="px-2 py-0.5 rounded-md bg-gray-800 border border-gray-700 text-gray-200 font-semibold">
                                                    {s.categoria}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-gray-300 max-w-xs truncate" title={s.description || ''}>
                                                {s.description || '-'}
                                            </td>
                                            <td className="px-4 py-3 font-semibold text-emerald-300 whitespace-nowrap">
                                                {s.amount ? formatCurrencyARS(s.amount) : '-'}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusBadgeClass(s.status)}`}>
                                                    {s.status || '-'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-gray-300">{s.responsableNombre}</td>
                                            <td className="px-4 py-3 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => onVerSolicitud && onVerSolicitud(s.id)}
                                                    className="p-1.5 rounded-lg bg-gray-800 hover:bg-indigo-600 text-gray-300 hover:text-white transition-colors cursor-pointer"
                                                    title="Ver detalle completo e historial"
                                                >
                                                    <Eye className="h-3.5 w-3.5" />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>
        );
    };

    return (
        <div className="space-y-5 sm:space-y-6" data-testid="auditor-tab-historial">
            <div className="bg-gray-800/60 border border-gray-700/80 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="grid grid-cols-2 sm:inline-flex bg-gray-900 p-1 rounded-xl border border-gray-800 w-full sm:w-auto">
                        <button
                            type="button"
                            data-testid="modo-beneficiario"
                            onClick={() => setModo('beneficiario')}
                            className={`px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                modo === 'beneficiario' ? 'bg-indigo-600 text-white shadow' : 'text-gray-400 hover:text-white'
                            }`}
                        >
                            <User className="h-3.5 w-3.5 shrink-0" /> Beneficiario
                        </button>
                        <button
                            type="button"
                            data-testid="modo-localidad"
                            onClick={() => setModo('localidad')}
                            className={`px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                modo === 'localidad' ? 'bg-indigo-600 text-white shadow' : 'text-gray-400 hover:text-white'
                            }`}
                        >
                            <MapPin className="h-3.5 w-3.5 shrink-0" /> Localidad
                        </button>
                    </div>

                    {/* Selector compacto de período (Año actual por defecto, últimos 5 años, histórico) */}
                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
                        <span className="text-xs text-gray-400 font-semibold">Período:</span>
                        <select
                            data-testid="select-periodo-historial"
                            value={periodo}
                            onChange={(e) => setPeriodo(e.target.value)}
                            className="bg-gray-900 border border-gray-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                            {periodoOptions.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {modo === 'beneficiario' ? (
                    <form onSubmit={handleBuscarBeneficiario} className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                            <input
                                type="text"
                                data-testid="input-buscar-beneficiario"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Nombre, institución, DNI o N° orden..."
                                className="w-full bg-gray-900 border border-gray-700 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-gray-500 focus:ring-2 focus:ring-indigo-500 outline-none"
                            />
                        </div>
                        <button
                            type="submit"
                            data-testid="btn-buscar-beneficiario"
                            disabled={buscando}
                            className="bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all min-h-[42px]"
                        >
                            {buscando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                            Buscar
                        </button>
                    </form>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[11px] font-bold uppercase text-gray-400 mb-1.5">Localidad</label>
                            <select
                                data-testid="select-auditor-localidad"
                                value={selectedLocationId}
                                onChange={(e) => {
                                    const nextLoc = e.target.value;
                                    setSelectedLocationId(nextLoc);
                                    setSelectedBarrio('');
                                    cargarLocalidad(nextLoc, '');
                                }}
                                className="w-full bg-gray-900 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:ring-2 focus:ring-indigo-500"
                            >
                                <option value="">Seleccionar localidad...</option>
                                {locations.map((l) => (
                                    <option key={l.id} value={l.id}>{l.name}</option>
                                ))}
                            </select>
                        </div>
                        {detalleLocalidad?.localidad?.barriosDisponibles?.length > 0 && (
                            <div>
                                <label className="block text-[11px] font-bold uppercase text-gray-400 mb-1.5">Barrio (Opcional)</label>
                                <select
                                    data-testid="select-auditor-barrio"
                                    value={selectedBarrio}
                                    onChange={(e) => {
                                        const nextB = e.target.value;
                                        setSelectedBarrio(nextB);
                                        cargarLocalidad(selectedLocationId, nextB);
                                    }}
                                    className="w-full bg-gray-900 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:ring-2 focus:ring-indigo-500"
                                >
                                    <option value="">Todos los barrios</option>
                                    {detalleLocalidad.localidad.barriosDisponibles.map((b) => (
                                        <option key={b} value={b}>{b}</option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>
                )}

                {modo === 'beneficiario' && busquedaEjecutada && candidatos.length > 0 && (
                    <div className="pt-2 space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                            Coincidencias ({candidatos.length}) — tocá para ver historial:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                            {candidatos.map((c) => (
                                <button
                                    key={c.id}
                                    type="button"
                                    data-testid={`candidato-beneficiario-${c.id}`}
                                    onClick={() => cargarBeneficiario(c.id)}
                                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                                        detalleBeneficiario?.beneficiario?.id === c.id
                                            ? 'bg-indigo-600/20 border-indigo-500'
                                            : 'bg-gray-900/80 border-gray-800 hover:border-gray-600'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-xs text-white truncate">{c.name}</span>
                                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px] font-bold shrink-0">
                                            {c.totalSolicitudes} sol.
                                        </span>
                                    </div>
                                    <div className="text-[11px] text-gray-400 mt-1 flex flex-wrap items-center gap-1.5">
                                        <span>{c.type}</span>
                                        {c.dni && <span>· DNI {c.dni}</span>}
                                        {c.encontradoPorOrden && (
                                            <span className="text-emerald-400 font-semibold">· Orden #{c.encontradoPorOrden}</span>
                                        )}
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                )}
                {modo === 'beneficiario' && busquedaEjecutada && !buscando && candidatos.length === 0 && (
                    <p className="text-xs text-amber-400">No se encontraron personas o instituciones con ese criterio.</p>
                )}
            </div>

            {modo === 'beneficiario' && cargandoDetalle && (
                <div className="flex items-center justify-center p-12 text-gray-400 gap-2">
                    <Loader2 className="h-5 w-5 animate-spin text-indigo-400" /> Cargando historial...
                </div>
            )}

            {modo === 'beneficiario' && !cargandoDetalle && detalleBeneficiario && (
                <div className="space-y-4 sm:space-y-5" data-testid="detalle-beneficiario-auditor">
                    {/* Cabecera Beneficiario con botón Resumen y Solicitudes Totales (Captura 2) */}
                    <div className="bg-gray-800/70 border border-gray-700 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                            <div className="p-2.5 sm:p-3 rounded-2xl bg-indigo-500/15 text-indigo-400 shrink-0">
                                {detalleBeneficiario.beneficiario.type === 'Institucional'
                                    ? <Building2 className="h-5 w-5 sm:h-6 sm:w-6" />
                                    : <User className="h-5 w-5 sm:h-6 sm:w-6" />}
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="text-base sm:text-lg font-black text-white break-words">
                                        {detalleBeneficiario.beneficiario.name}
                                    </h3>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                        {detalleBeneficiario.beneficiario.type}
                                    </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-3 text-xs text-gray-400 mt-1">
                                    {detalleBeneficiario.beneficiario.dni && (
                                        <span className="flex items-center gap-1"><CreditCard className="h-3.5 w-3.5" /> {detalleBeneficiario.beneficiario.dni}</span>
                                    )}
                                    {detalleBeneficiario.beneficiario.phone && (
                                        <span className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" /> {detalleBeneficiario.beneficiario.phone}</span>
                                    )}
                                    <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {detalleBeneficiario.beneficiario.locationName}</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center justify-between md:justify-end gap-4 border-t md:border-t-0 border-gray-700/60 pt-3 md:pt-0 shrink-0">
                            <button
                                type="button"
                                data-testid="btn-resumen-historial"
                                onClick={() => setResumenModalOpen(true)}
                                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-md shadow-indigo-900/30 transition-all cursor-pointer"
                            >
                                <BarChart3 className="h-4 w-4" />
                                Resumen
                            </button>
                            <div className="h-9 w-px bg-gray-700/80 hidden sm:block" />
                            <div className="text-right">
                                <div className="text-xl sm:text-2xl font-black text-white leading-none">
                                    {solicitudesBeneficiarioFiltradas.length}
                                </div>
                                <div className="text-[10px] text-gray-400 uppercase font-bold tracking-wider mt-1">
                                    Solicitudes totales
                                </div>
                            </div>
                        </div>
                    </div>

                    {renderTarjetasInteractivas(gruposBeneficiario)}
                    {renderTablaSolicitudes(solicitudesBeneficiarioFiltradas)}
                </div>
            )}

            {modo === 'localidad' && cargandoLocalidad && (
                <div className="flex items-center justify-center p-12 text-gray-400 gap-2">
                    <Loader2 className="h-5 w-5 animate-spin text-indigo-400" /> Cargando localidad...
                </div>
            )}

            {modo === 'localidad' && !cargandoLocalidad && detalleLocalidad && (
                <div className="space-y-4 sm:space-y-5" data-testid="detalle-localidad-auditor">
                    {/* Cabecera Localidad homogénea con botón Resumen y Solicitudes Totales */}
                    <div className="bg-gray-800/70 border border-gray-700 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                            <div className="p-2.5 sm:p-3 rounded-2xl bg-indigo-500/15 text-indigo-400 shrink-0">
                                <MapPin className="h-5 w-5 sm:h-6 sm:w-6" />
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="text-base sm:text-lg font-black text-white break-words">
                                        {detalleLocalidad.localidad.name}
                                        {detalleLocalidad.localidad.barrioFiltro ? ` — ${detalleLocalidad.localidad.barrioFiltro}` : ''}
                                    </h3>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                        Localidad
                                    </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-3 text-xs text-gray-400 mt-1">
                                    <span className="flex items-center gap-1">
                                        <Users className="h-3.5 w-3.5" />
                                        <strong className="text-white">{beneficiariosUnicosLocalidad}</strong> beneficiarios únicos
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center justify-between md:justify-end gap-4 border-t md:border-t-0 border-gray-700/60 pt-3 md:pt-0 shrink-0">
                            <button
                                type="button"
                                data-testid="btn-resumen-historial"
                                onClick={() => setResumenModalOpen(true)}
                                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-md shadow-indigo-900/30 transition-all cursor-pointer"
                            >
                                <BarChart3 className="h-4 w-4" />
                                Resumen
                            </button>
                            <div className="h-9 w-px bg-gray-700/80 hidden sm:block" />
                            <div className="text-right">
                                <div className="text-xl sm:text-2xl font-black text-white leading-none">
                                    {solicitudesLocalidadFiltradas.length}
                                </div>
                                <div className="text-[10px] text-gray-400 uppercase font-bold tracking-wider mt-1">
                                    Solicitudes totales
                                </div>
                            </div>
                        </div>
                    </div>

                    {renderTarjetasInteractivas(gruposLocalidad)}
                    {renderTablaSolicitudes(solicitudesLocalidadFiltradas)}
                </div>
            )}

            {/* Modal de detalle por categoría (Capturas 3, 4, 5 y 6) */}
            <CategoriaDetalleModal
                isOpen={Boolean(modalCategoria)}
                categoriaKey={modalCategoria}
                grupos={gruposActivos}
                entidadNombre={nombreEntidadActiva}
                esLocalidad={modo === 'localidad'}
                periodoLabel={etiquetaPeriodo(periodo)}
                onClose={() => setModalCategoria(null)}
                onVerSolicitud={onVerSolicitud}
            />

            {/* Modal de Resumen Global imprimible (Captura 7) */}
            <ResumenGlobalModal
                isOpen={resumenModalOpen}
                grupos={gruposActivos}
                entidadNombre={nombreEntidadActiva}
                esLocalidad={modo === 'localidad'}
                entidadMeta={modo === 'localidad'
                    ? {
                        beneficiariosUnicos: beneficiariosUnicosLocalidad,
                        barrioFiltro: detalleLocalidad?.localidad?.barrioFiltro || '',
                        solicitudes: solicitudesLocalidadFiltradas
                    }
                    : {
                        type: detalleBeneficiario?.beneficiario?.type || '',
                        subType: detalleBeneficiario?.beneficiario?.subType || '',
                        locationName: detalleBeneficiario?.beneficiario?.locationName || '',
                        solicitudes: solicitudesBeneficiarioFiltradas
                    }}
                periodo={periodo}
                periodoOptions={periodoOptions}
                onChangePeriodo={setPeriodo}
                onClose={() => setResumenModalOpen(false)}
                onVerSolicitud={onVerSolicitud}
            />
        </div>
    );
}
