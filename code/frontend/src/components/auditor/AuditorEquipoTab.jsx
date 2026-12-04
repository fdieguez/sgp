import { useEffect, useState } from 'react';
import auditorService from '../../services/auditorService';
import {
    Users,
    AlertTriangle,
    Clock,
    CheckCircle2,
    Flame,
    Eye,
    Loader2
} from 'lucide-react';

/**
 * Pestaña de Auditoría: Estado del Equipo, Tiempos de Resolución y Alertas de Demora.
 * Permite detectar rápidamente quién aprobó más, quién está sobrecargado y qué solicitudes
 * llevan más de N días abiertas sin resolverse.
 */
export default function AuditorEquipoTab({ onVerSolicitud }) {
    const [umbralDias, setUmbralDias] = useState(14);
    const [rolFiltro, setRolFiltro] = useState('ALL');
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        setLoading(true);
        auditorService.getEquipoYTiempos(umbralDias)
            .then(setData)
            .catch(err => console.error('Error cargando métricas de equipo:', err))
            .finally(() => setLoading(false));
    }, [umbralDias]);

    const usuariosFiltrados = (data?.usuarios || []).filter(u => {
        if (rolFiltro === 'ALL') return true;
        return (u.rol || '').toUpperCase().includes(rolFiltro);
    });

    const saturacionBadge = (nivel) => {
        if (nivel === 'ALTA') return 'bg-red-500/20 text-red-300 border-red-500/40';
        if (nivel === 'MEDIA') return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center p-16 text-gray-400 gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-400" /> Calculando cargas y tiempos del equipo...
            </div>
        );
    }

    const res = data?.resumenEquipo || {};
    const alertas = data?.alertasDemora || [];

    return (
        <div className="space-y-6" data-testid="auditor-tab-equipo">
            {/* KPIs Superiores */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-gray-800/70 border border-gray-700 rounded-2xl p-5">
                    <div className="text-[11px] font-bold uppercase text-gray-400 flex items-center justify-between">
                        <span>Solicitudes Abiertas</span>
                        <Users className="h-4 w-4 text-indigo-400" />
                    </div>
                    <div className="text-3xl font-black text-white mt-2">{res.totalActivas || 0}</div>
                    <div className="text-xs text-gray-400 mt-1">En gestión activa actualmente</div>
                </div>

                <div className="bg-gray-800/70 border border-red-500/30 rounded-2xl p-5">
                    <div className="text-[11px] font-bold uppercase text-red-400 flex items-center justify-between">
                        <span>Demoradas (&ge; {umbralDias} días)</span>
                        <AlertTriangle className="h-4 w-4 text-red-400" />
                    </div>
                    <div className="text-3xl font-black text-red-300 mt-2">{res.totalDemoradas || 0}</div>
                    <div className="text-xs text-gray-400 mt-1">Abiertas superando el umbral</div>
                </div>

                <div className="bg-gray-800/70 border border-gray-700 rounded-2xl p-5">
                    <div className="text-[11px] font-bold uppercase text-gray-400 flex items-center justify-between">
                        <span>Tiempo Promedio Global</span>
                        <Clock className="h-4 w-4 text-amber-400" />
                    </div>
                    <div className="text-3xl font-black text-white mt-2">{res.promedioGeneralDias || 0} <span className="text-base font-bold text-gray-400">días</span></div>
                    <div className="text-xs text-gray-400 mt-1">Desde ingreso hasta resolución</div>
                </div>

                <div className="bg-gray-800/70 border border-amber-500/30 rounded-2xl p-5">
                    <div className="text-[11px] font-bold uppercase text-amber-400 flex items-center justify-between">
                        <span>Mayor Carga Activa</span>
                        <Flame className="h-4 w-4 text-amber-400" />
                    </div>
                    <div className="text-lg font-black text-white mt-2 truncate" title={res.usuarioMasCargado}>{res.usuarioMasCargado || '-'}</div>
                    <div className="text-xs text-amber-300 mt-1 font-semibold">{res.cantidadMasCargado || 0} solicitudes abiertas</div>
                </div>
            </div>

            {/* Controles de filtro de rol y umbral */}
            <div className="bg-gray-800/60 border border-gray-700 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-1.5">
                    {[
                        { key: 'ALL', label: 'Todos los roles' },
                        { key: 'RESOLUTOR', label: 'Resolutores' },
                        { key: 'RESPONSABLE', label: 'Responsables' },
                        { key: 'DISTRIBUIDOR', label: 'Distribuidores' },
                        { key: 'OPERADOR', label: 'Operadores' }
                    ].map(r => (
                        <button
                            key={r.key}
                            type="button"
                            onClick={() => setRolFiltro(r.key)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                rolFiltro === r.key
                                    ? 'bg-indigo-600 text-white shadow'
                                    : 'bg-gray-900 text-gray-400 hover:text-white border border-gray-800'
                            }`}
                        >
                            {r.label}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-2 text-xs">
                    <span className="text-gray-400 font-semibold">Umbral de demora:</span>
                    {[7, 14, 30].map(d => (
                        <button
                            key={d}
                            type="button"
                            data-testid={`umbral-dias-${d}`}
                            onClick={() => setUmbralDias(d)}
                            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all ${
                                umbralDias === d
                                    ? 'bg-red-600 text-white'
                                    : 'bg-gray-900 text-gray-400 hover:text-white border border-gray-800'
                            }`}
                        >
                            &ge; {d} días
                        </button>
                    ))}
                </div>
            </div>

            {/* Tabla Semáforo de Usuarios */}
            <div className="bg-gray-900/70 border border-gray-800 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-800 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        Estado y Rendimiento por Usuario ({usuariosFiltrados.length})
                    </h3>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-gray-950/60 text-gray-400 uppercase text-[10px] tracking-wider">
                            <tr>
                                <th className="px-4 py-3">Usuario</th>
                                <th className="px-4 py-3">Rol / Área</th>
                                <th className="px-4 py-3 text-center">Tomadas</th>
                                <th className="px-4 py-3 text-center">Aprobadas / Resueltas</th>
                                <th className="px-4 py-3 text-center">Carga Activa</th>
                                <th className="px-4 py-3 text-center">Demoradas (&ge;{umbralDias}d)</th>
                                <th className="px-4 py-3 text-center">Caso más viejo</th>
                                <th className="px-4 py-3 text-center">Prom. Resolución</th>
                                <th className="px-4 py-3 text-center">Estado</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-800/70">
                            {usuariosFiltrados.map(u => (
                                <tr key={u.id} className="hover:bg-gray-800/40 transition-colors">
                                    <td className="px-4 py-3">
                                        <div className="font-bold text-white">{u.nombre}</div>
                                        <div className="text-[11px] text-gray-500">{u.email}</div>
                                    </td>
                                    <td className="px-4 py-3">
                                        <span className="px-2 py-0.5 rounded bg-gray-800 border border-gray-700 text-gray-200 text-[10px] font-bold">
                                            {u.rol}
                                        </span>
                                        {u.tiposResolucion && (
                                            <div className="text-[10px] text-indigo-300 mt-1">{u.tiposResolucion}</div>
                                        )}
                                        {!u.tiposResolucion && u.zona && u.zona !== '-' && (
                                            <div className="text-[10px] text-gray-400 mt-1">{u.zona}</div>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-center font-bold text-gray-200">{u.tomadas}</td>
                                    <td className="px-4 py-3 text-center font-bold text-emerald-400">{u.aprobadas}</td>
                                    <td className="px-4 py-3 text-center font-bold text-white">{u.cargaActiva}</td>
                                    <td className="px-4 py-3 text-center">
                                        <span className={`font-black ${u.demoradas > 0 ? 'text-red-400' : 'text-gray-500'}`}>
                                            {u.demoradas}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-center text-gray-300">
                                        {u.maxDiasDemora > 0 ? `${u.maxDiasDemora} días` : '-'}
                                    </td>
                                    <td className="px-4 py-3 text-center text-gray-300">
                                        {u.promedioDiasResolucion > 0 ? `${u.promedioDiasResolucion} días` : '-'}
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${saturacionBadge(u.nivelSaturacion)}`}>
                                            {u.nivelSaturacion}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Alertas de casos abiertos hace más de N días */}
            <div className="bg-gray-900/70 border border-red-900/50 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-800 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-red-300 flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-red-400" />
                        Alertas de Demora — Casos Abiertos hace &ge; {umbralDias} días ({alertas.length})
                    </h3>
                </div>
                {alertas.length === 0 ? (
                    <div className="p-8 text-center text-sm text-emerald-400">
                        ¡Excelente! No hay solicitudes abiertas con más de {umbralDias} días de demora.
                    </div>
                ) : (
                    <div className="overflow-x-auto max-h-96">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-gray-950/60 text-gray-400 uppercase text-[10px] tracking-wider sticky top-0">
                                <tr>
                                    <th className="px-4 py-3">Orden</th>
                                    <th className="px-4 py-3">Demora</th>
                                    <th className="px-4 py-3">Ingreso</th>
                                    <th className="px-4 py-3">Beneficiario</th>
                                    <th className="px-4 py-3">Estado</th>
                                    <th className="px-4 py-3">Responsable</th>
                                    <th className="px-4 py-3">Resolutores Pendientes</th>
                                    <th className="px-4 py-3 text-right">Ver</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-800/70">
                                {alertas.slice(0, 100).map(a => (
                                    <tr key={a.id} className="hover:bg-gray-800/40 transition-colors">
                                        <td className="px-4 py-3 font-mono font-bold text-indigo-400">#{a.id}</td>
                                        <td className="px-4 py-3">
                                            <span className="px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-300 font-black">
                                                {a.diasAbierta} días
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-gray-300 whitespace-nowrap">{a.entryDate || '-'}</td>
                                        <td className="px-4 py-3 font-semibold text-white max-w-[200px] truncate">{a.beneficiario}</td>
                                        <td className="px-4 py-3 uppercase text-[10px] font-bold text-amber-300">{a.status}</td>
                                        <td className="px-4 py-3 text-gray-300">{a.responsableNombre}</td>
                                        <td className="px-4 py-3 text-gray-400">
                                            {(a.resolutoresPendientes || []).length > 0
                                                ? a.resolutoresPendientes.join(', ')
                                                : '-'}
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => onVerSolicitud && onVerSolicitud(a.id)}
                                                className="p-1.5 rounded-lg bg-gray-800 hover:bg-indigo-600 text-gray-300 hover:text-white transition-colors cursor-pointer"
                                                title="Ver detalle de la solicitud"
                                            >
                                                <Eye className="h-3.5 w-3.5" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
