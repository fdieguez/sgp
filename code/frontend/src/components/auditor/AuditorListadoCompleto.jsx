import { useEffect, useState } from 'react';
import api from '../../config/axios';
import {
    Search,
    Hash,
    Eye,
    ChevronLeft,
    ChevronRight,
    Loader2,
    X,
    FileText,
    MapPin,
    Calendar
} from 'lucide-react';

/**
 * Listado completo de solicitudes en modo solo lectura para el rol AUDITOR.
 * Optimizado para escritorio (tabla) y dispositivos móviles (tarjetas táctiles sin scroll horizontal).
 */
export default function AuditorListadoCompleto({ onVerSolicitud }) {
    const [solicitudes, setSolicitudes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [totalElements, setTotalElements] = useState(0);

    const [orderIdsDraft, setOrderIdsDraft] = useState('');
    const [searchDraft, setSearchDraft] = useState('');
    const [statusDraft, setStatusDraft] = useState('');

    const [applied, setApplied] = useState({ orderIds: '', search: '', status: '' });

    useEffect(() => {
        setLoading(true);
        api.get('/api/solicitudes', {
            params: {
                page,
                size: 15,
                sort: 'id,desc',
                orderIds: applied.orderIds || null,
                search: applied.search || null,
                status: applied.status || null
            }
        })
            .then(res => {
                setSolicitudes(res.data?.content || []);
                setTotalPages(res.data?.totalPages || 1);
                setTotalElements(res.data?.totalElements || 0);
            })
            .catch(err => console.error('Error cargando listado completo auditor:', err))
            .finally(() => setLoading(false));
    }, [page, applied]);

    const handleBuscar = (e) => {
        if (e) e.preventDefault();
        setPage(0);
        setApplied({
            orderIds: orderIdsDraft.trim(),
            search: searchDraft.trim(),
            status: statusDraft
        });
    };

    const handleLimpiar = () => {
        setOrderIdsDraft('');
        setSearchDraft('');
        setStatusDraft('');
        setPage(0);
        setApplied({ orderIds: '', search: '', status: '' });
    };

    return (
        <div className="bg-gray-800/60 border border-gray-700/80 rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4" data-testid="auditor-listado-completo">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                    <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                        <FileText className="h-4 w-4 text-indigo-400 shrink-0" />
                        Listado Completo de Solicitudes (Solo Lectura)
                    </h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                        {totalElements} registros · tocá una solicitud para ver su detalle e historial.
                    </p>
                </div>

                <form onSubmit={handleBuscar} className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2 w-full lg:w-auto">
                    <div className="bg-gray-900 border border-gray-700 rounded-xl px-3 py-2 flex items-center gap-2 w-full lg:w-44">
                        <Hash className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                        <input
                            type="text"
                            value={orderIdsDraft}
                            onChange={(e) => setOrderIdsDraft(e.target.value)}
                            placeholder="N° Orden (ej: 512)"
                            className="w-full bg-transparent text-xs text-white placeholder-gray-500 outline-none"
                        />
                    </div>
                    <div className="bg-gray-900 border border-gray-700 rounded-xl px-3 py-2 flex items-center gap-2 w-full lg:w-52">
                        <Search className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                        <input
                            type="text"
                            value={searchDraft}
                            onChange={(e) => setSearchDraft(e.target.value)}
                            placeholder="Nombre, DNI, localidad..."
                            className="w-full bg-transparent text-xs text-white placeholder-gray-500 outline-none"
                        />
                    </div>
                    <select
                        value={statusDraft}
                        onChange={(e) => setStatusDraft(e.target.value)}
                        className="bg-gray-900 border border-gray-700 rounded-xl px-3 py-2 text-xs text-white outline-none w-full lg:w-auto"
                    >
                        <option value="">Todos los estados</option>
                        <option value="pendiente">Pendiente</option>
                        <option value="en proceso">Asignadas</option>
                        <option value="en resolucion">En Resolución</option>
                        <option value="consideracion">Consideración</option>
                        <option value="completadas">Resueltas</option>
                        <option value="rechazada">Rechazadas</option>
                    </select>
                    <div className="flex items-center gap-2">
                        <button
                            type="submit"
                            className="flex-1 lg:flex-none bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer min-h-[36px]"
                        >
                            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                            Buscar
                        </button>
                        {(applied.orderIds || applied.search || applied.status) && (
                            <button
                                type="button"
                                onClick={handleLimpiar}
                                className="p-2 rounded-xl bg-gray-900 border border-gray-700 text-gray-400 hover:text-white cursor-pointer"
                                title="Limpiar filtros"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                </form>
            </div>

            {/* Vista Móvil: Tarjetas táctiles sin scroll horizontal */}
            <div className="md:hidden space-y-2.5" data-testid="auditor-listado-mobile-cards">
                {solicitudes.map(s => (
                    <div
                        key={s.id}
                        onClick={() => onVerSolicitud && onVerSolicitud(s.id)}
                        className="bg-gray-900/90 border border-gray-800 active:border-indigo-500 rounded-2xl p-3.5 space-y-2 cursor-pointer"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <span className="font-mono font-black text-xs text-indigo-400">#{s.id}</span>
                                <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-[10px] font-bold uppercase text-indigo-300">
                                    {s.status || '-'}
                                </span>
                            </div>
                            <span className="text-[11px] text-gray-400 flex items-center gap-1">
                                <Calendar className="h-3 w-3" /> {s.entryDate || '-'}
                            </span>
                        </div>
                        <div className="font-bold text-sm text-white leading-snug">
                            {s.person?.name || 'Sin beneficiario'}
                        </div>
                        <div className="text-xs text-gray-400 flex items-center gap-1">
                            <MapPin className="h-3 w-3 shrink-0 text-gray-500" />
                            <span className="truncate">{s.locationName || s.location?.name || '-'}</span>
                        </div>
                        {s.description && (
                            <p className="text-xs text-gray-400 line-clamp-2">{s.description}</p>
                        )}
                        <div className="pt-1 flex justify-end">
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-400">
                                <Eye className="h-3.5 w-3.5" /> Ver detalle
                            </span>
                        </div>
                    </div>
                ))}
                {!loading && solicitudes.length === 0 && (
                    <div className="py-8 text-center text-xs text-gray-500">
                        No se encontraron solicitudes con esos criterios.
                    </div>
                )}
            </div>

            {/* Vista Escritorio: Tabla compacta */}
            <div className="hidden md:block overflow-x-auto rounded-2xl border border-gray-800">
                <table className="w-full text-left text-xs">
                    <thead className="bg-gray-900/90 text-gray-400 uppercase text-[10px] tracking-wider">
                        <tr>
                            <th className="px-4 py-3">Orden</th>
                            <th className="px-4 py-3">Ingreso</th>
                            <th className="px-4 py-3">Beneficiario</th>
                            <th className="px-4 py-3">Localidad</th>
                            <th className="px-4 py-3">Descripción</th>
                            <th className="px-4 py-3">Estado</th>
                            <th className="px-4 py-3 text-right">Ver</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800/70 bg-gray-950/30">
                        {solicitudes.map(s => (
                            <tr key={s.id} className="hover:bg-gray-800/40 transition-colors">
                                <td className="px-4 py-2.5 font-mono font-bold text-indigo-400">#{s.id}</td>
                                <td className="px-4 py-2.5 text-gray-300 whitespace-nowrap">{s.entryDate || '-'}</td>
                                <td className="px-4 py-2.5 font-semibold text-white max-w-[200px] truncate">{s.person?.name || '-'}</td>
                                <td className="px-4 py-2.5 text-gray-300">{s.locationName || s.location?.name || '-'}</td>
                                <td className="px-4 py-2.5 text-gray-400 max-w-xs truncate" title={s.description || ''}>{s.description || '-'}</td>
                                <td className="px-4 py-2.5 uppercase text-[10px] font-bold text-indigo-300">{s.status || '-'}</td>
                                <td className="px-4 py-2.5 text-right">
                                    <button
                                        type="button"
                                        onClick={() => onVerSolicitud && onVerSolicitud(s.id)}
                                        className="p-1.5 rounded-lg bg-gray-800 hover:bg-indigo-600 text-gray-300 hover:text-white transition-colors cursor-pointer"
                                        title="Ver detalle e historial"
                                    >
                                        <Eye className="h-3.5 w-3.5" />
                                    </button>
                                </td>
                            </tr>
                        ))}
                        {!loading && solicitudes.length === 0 && (
                            <tr>
                                <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                                    No se encontraron solicitudes con esos criterios.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {totalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-gray-400 pt-1">
                    <span>Página {page + 1} de {totalPages}</span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={page === 0}
                            onClick={() => setPage(p => Math.max(0, p - 1))}
                            className="p-2 rounded-xl bg-gray-900 border border-gray-700 disabled:opacity-40 hover:text-white cursor-pointer"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                            type="button"
                            disabled={page + 1 >= totalPages}
                            onClick={() => setPage(p => p + 1)}
                            className="p-2 rounded-xl bg-gray-900 border border-gray-700 disabled:opacity-40 hover:text-white cursor-pointer"
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
