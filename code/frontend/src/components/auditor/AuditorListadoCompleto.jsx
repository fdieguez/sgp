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
    FileText
} from 'lucide-react';

/**
 * Listado completo de solicitudes en modo solo lectura para el rol AUDITOR.
 * Permite búsqueda exacta por N° de Orden (uno o varios separados por coma),
 * búsqueda general y filtro por estado, con acceso al detalle e historial completo.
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
        <div className="bg-gray-800/60 border border-gray-700/80 rounded-3xl p-6 space-y-4" data-testid="auditor-listado-completo">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="text-base font-black text-white flex items-center gap-2">
                        <FileText className="h-4 w-4 text-indigo-400" />
                        Listado Completo de Solicitudes (Solo Lectura)
                    </h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                        {totalElements} registros encontrados · hacé clic en el ojo para ver el detalle e historial de movimientos.
                    </p>
                </div>

                <form onSubmit={handleBuscar} className="flex flex-wrap items-center gap-2">
                    <div className="bg-gray-900 border border-gray-700 rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 w-44">
                        <Hash className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                        <input
                            type="text"
                            value={orderIdsDraft}
                            onChange={(e) => setOrderIdsDraft(e.target.value)}
                            placeholder="N° Orden (ej: 512)"
                            className="w-full bg-transparent text-xs text-white placeholder-gray-500 outline-none"
                        />
                    </div>
                    <div className="bg-gray-900 border border-gray-700 rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 w-52">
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
                        className="bg-gray-900 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white outline-none"
                    >
                        <option value="">Todos los estados</option>
                        <option value="pendiente">Pendiente</option>
                        <option value="en proceso">Asignadas</option>
                        <option value="en resolucion">En Resolución</option>
                        <option value="consideracion">Consideración</option>
                        <option value="completadas">Resueltas</option>
                        <option value="rechazada">Rechazadas</option>
                    </select>
                    <button
                        type="submit"
                        className="bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                        Buscar
                    </button>
                    {(applied.orderIds || applied.search || applied.status) && (
                        <button
                            type="button"
                            onClick={handleLimpiar}
                            className="p-1.5 rounded-xl bg-gray-900 border border-gray-700 text-gray-400 hover:text-white cursor-pointer"
                            title="Limpiar filtros"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    )}
                </form>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-gray-800">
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
                <div className="flex items-center justify-between text-xs text-gray-400">
                    <span>Página {page + 1} de {totalPages}</span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={page === 0}
                            onClick={() => setPage(p => Math.max(0, p - 1))}
                            className="p-1.5 rounded-lg bg-gray-900 border border-gray-700 disabled:opacity-40 hover:text-white cursor-pointer"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                            type="button"
                            disabled={page + 1 >= totalPages}
                            onClick={() => setPage(p => p + 1)}
                            className="p-1.5 rounded-lg bg-gray-900 border border-gray-700 disabled:opacity-40 hover:text-white cursor-pointer"
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
