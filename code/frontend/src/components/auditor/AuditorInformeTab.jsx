import { useEffect, useState } from 'react';
import auditorService from '../../services/auditorService';
import { useTheme } from '../../context/ThemeContext';
import * as XLSX from 'xlsx';
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    PieChart,
    Pie,
    Cell,
    Legend
} from 'recharts';
import {
    FileSpreadsheet,
    Printer,
    TrendingUp,
    TrendingDown,
    DollarSign,
    Users,
    MapPin,
    Award,
    Package,
    Loader2,
    Calendar,
    BarChart3
} from 'lucide-react';

const DARK_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6', '#f43f5e'];
const LIGHT_OKABE_ITO_COLORS = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#D55E00', '#56B4E9', '#332288'];

const formatCurrency = (val) => {
    const num = Number(val || 0);
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(num);
};

/**
 * Pestaña de Auditoría: Informe Gerencial por período (7d, 15d, 30d, Mensual o Histórico)
 * e Informe Gerencial de Subsidios completo, optimizado para escritorio, celular e impresión A4.
 */
export default function AuditorInformeTab({ onVerBeneficiario }) {
    const { theme } = useTheme();
    const isLight = theme === 'light';
    const COLORS = isLight ? LIGHT_OKABE_ITO_COLORS : DARK_COLORS;
    const tooltipStyle = isLight
        ? { backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 12, color: '#0f172a' }
        : { backgroundColor: '#111827', border: '1px solid #374151', borderRadius: 12 };
    const currentMonth = new Date().toISOString().slice(0, 7);
    const [periodo, setPeriodo] = useState('30D');
    const [mesSeleccionado, setMesSeleccionado] = useState(currentMonth);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        setLoading(true);
        auditorService.getInformeGerencial(periodo, mesSeleccionado)
            .then(setData)
            .catch(err => console.error('Error cargando informe gerencial:', err))
            .finally(() => setLoading(false));
    }, [periodo, mesSeleccionado]);

    const handleExportarExcel = () => {
        if (!data) return;
        const pInfo = data.periodoInfo || {};
        const rg = data.resumenGeneral || {};
        const sub = data.informeSubsidios || {};
        const wb = XLSX.utils.book_new();

        const resumenRows = [
            ['Indicador', 'Valor'],
            ['Período', pInfo.etiqueta || periodo],
            ['Desde', pInfo.fechaDesde || 'Histórico'],
            ['Hasta', pInfo.fechaHasta || 'Hoy'],
            ['Solicitudes Ingresadas', rg.ingresadas || 0],
            ['Variación vs Período Anterior (%)', `${rg.variacionIngresadasPct || 0}%`],
            ['Solicitudes Resueltas', rg.resueltas || 0],
            ['Tasa de Resolución (%)', `${rg.tasaResolucionPct || 0}%`],
            ['Backlog Neto del Período', rg.backlogNeto || 0],
            ['Tiempo Promedio de Resolución (días)', rg.promedioDiasResolucion || 0],
            ['--- SUBSIDIOS ---', ''],
            ['Cantidad de Subsidios', sub.cantidadSubsidios || 0],
            ['Subsidios Aprobados', sub.aprobados || 0],
            ['Beneficiarios Únicos de Subsidios', sub.cantidadBeneficiariosUnicos || 0],
            ['Monto Total Otorgado ($)', sub.montoTotalOtorgado || 0],
            ['Monto Promedio por Subsidio ($)', sub.montoPromedio || 0]
        ];
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumenRows), 'Resumen Ejecutivo');

        const tipoRows = (sub.porTipoSubsidio || []).map(r => ({
            'Tipo de Subsidio': r.tipo,
            'Cantidad': r.cantidad,
            'Monto Otorgado ($)': r.monto
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tipoRows.length ? tipoRows : [{ 'Tipo de Subsidio': 'Sin datos', 'Cantidad': 0, 'Monto Otorgado ($)': 0 }]), 'Subsidios por Tipo');

        const provRows = (sub.porProveedor || []).map(r => ({
            'Proveedor / Canal': r.proveedor,
            'Cantidad': r.cantidad,
            'Monto Otorgado ($)': r.monto
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(provRows.length ? provRows : [{ 'Proveedor / Canal': 'Sin datos', 'Cantidad': 0, 'Monto Otorgado ($)': 0 }]), 'Proveedores');

        const locRows = (sub.porLocalidad || []).map(r => ({
            'Localidad': r.localidad,
            'Cantidad': r.cantidad,
            'Monto Otorgado ($)': r.monto
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(locRows.length ? locRows : [{ 'Localidad': 'Sin datos', 'Cantidad': 0, 'Monto Otorgado ($)': 0 }]), 'Subsidios Localidad');

        const barrioRows = (sub.porBarrio || []).map(r => ({
            'Barrio': r.barrio,
            'Cantidad': r.cantidad,
            'Monto Otorgado ($)': r.monto
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(barrioRows.length ? barrioRows : [{ 'Barrio': 'Sin datos', 'Cantidad': 0, 'Monto Otorgado ($)': 0 }]), 'Subsidios Barrios');

        const topRows = (sub.mayoresBeneficiarios || []).map((b, idx) => ({
            'Puesto': idx + 1,
            'Beneficiario': b.nombre,
            'Tipo': b.tipo,
            'DNI/CUIT': b.dni,
            'Localidad': b.localidad,
            'Cant. Subsidios': b.cantidadSubsidios,
            'Aprobados': b.aprobados,
            'Monto Total ($)': b.montoTotal
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(topRows.length ? topRows : [{ 'Puesto': '-', 'Beneficiario': 'Sin datos' }]), 'Mayores Beneficiarios');

        const solRows = (data.solicitudesPeriodo || []).map(s => ({
            'N° Orden': s.id,
            'Fecha Ingreso': s.entryDate || '-',
            'Beneficiario': s.beneficiarioNombre,
            'Tipo Beneficiario': s.beneficiarioTipo,
            'Localidad': s.locationName,
            'Barrio': s.barrio,
            'Categoría': s.categoria,
            'Tipo Subsidio': s.tipoSubsidio || '-',
            'Proveedor / Canal': s.proveedor || '-',
            'Monto ($)': s.amount || 0,
            'Estado': s.status,
            'Responsable': s.responsableNombre
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(solRows.length ? solRows : [{ 'N° Orden': '-' }]), 'Solicitudes Periodo');

        const suffix = periodo === 'MES' ? mesSeleccionado : periodo;
        XLSX.writeFile(wb, `Informe_Gerencial_SGP_${suffix}.xlsx`);
    };

    const renderVariacion = (pct) => {
        if (pct === undefined || pct === null || periodo === 'ALL') return null;
        const pos = pct >= 0;
        return (
            <span className={`inline-flex items-center gap-0.5 text-[10px] sm:text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                pos ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'
            }`}>
                {pos ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {pos ? '+' : ''}{pct}%
            </span>
        );
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center p-16 text-gray-400 gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-400" /> Generando informe gerencial...
            </div>
        );
    }

    const pInfo = data?.periodoInfo || {};
    const rg = data?.resumenGeneral || {};
    const sub = data?.informeSubsidios || {};

    return (
        <div className="space-y-5 sm:space-y-6" data-testid="auditor-tab-informe">
            {/* Barra de período y acciones (oculta al imprimir) */}
            <div className="bg-gray-800/70 border border-gray-700 rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
                    {[
                        { key: '7D', label: 'Últ. semana' },
                        { key: '15D', label: 'Últ. 15 días' },
                        { key: '30D', label: 'Últ. mes (30d)' },
                        { key: 'MES', label: 'Mensual' },
                        { key: 'ALL', label: 'Histórico' }
                    ].map(p => (
                        <button
                            key={p.key}
                            type="button"
                            data-testid={`periodo-${p.key}`}
                            onClick={() => setPeriodo(p.key)}
                            className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                periodo === p.key
                                    ? 'bg-indigo-600 text-white shadow'
                                    : 'bg-gray-900 text-gray-400 hover:text-white border border-gray-800'
                            }`}
                        >
                            {p.label}
                        </button>
                    ))}
                    {periodo === 'MES' && (
                        <input
                            type="month"
                            data-testid="input-mes-informe"
                            value={mesSeleccionado}
                            onChange={(e) => setMesSeleccionado(e.target.value)}
                            className="col-span-2 sm:col-span-1 bg-gray-900 border border-indigo-500 rounded-xl px-3 py-2 text-xs text-white font-semibold outline-none"
                        />
                    )}
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2">
                    <button
                        type="button"
                        data-testid="btn-exportar-informe-excel"
                        onClick={handleExportarExcel}
                        className="px-3.5 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow cursor-pointer transition-all"
                    >
                        <FileSpreadsheet className="h-4 w-4 shrink-0" /> Excel
                    </button>
                    <button
                        type="button"
                        data-testid="btn-imprimir-informe"
                        onClick={() => window.print()}
                        className="px-3.5 py-2.5 sm:py-2 rounded-xl bg-gray-700 hover:bg-gray-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow cursor-pointer transition-all"
                    >
                        <Printer className="h-4 w-4 shrink-0" /> PDF / Imprimir
                    </button>
                </div>
            </div>

            {/* Encabezado */}
            <div className="bg-gradient-to-r from-indigo-950/60 to-gray-900 border border-indigo-500/30 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                    <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-indigo-400 flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5" /> Informe Gerencial y de Subsidios — SGP
                    </div>
                    <h2 className="text-lg sm:text-xl font-black text-white mt-1" data-testid="informe-titulo-periodo">
                        {pInfo.etiqueta || 'Informe Gerencial'}
                    </h2>
                </div>
                {pInfo.fechaDesde && (
                    <div className="text-xs text-gray-300 bg-gray-900/70 px-3 py-1.5 rounded-xl border border-gray-800 w-fit">
                        <strong className="text-white">{pInfo.fechaDesde}</strong> al <strong className="text-white">{pInfo.fechaHasta}</strong>
                    </div>
                )}
            </div>

            {/* BLOQUE 1: Resumen Ejecutivo */}
            <div className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-indigo-400" /> 1. Resumen Ejecutivo de Solicitudes
                </h3>
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
                    <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-3.5 sm:p-4">
                        <div className="text-[10px] uppercase font-bold text-gray-400">Ingresadas</div>
                        <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
                            <span className="text-xl sm:text-2xl font-black text-white">{rg.ingresadas || 0}</span>
                            {renderVariacion(rg.variacionIngresadasPct)}
                        </div>
                    </div>
                    <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-3.5 sm:p-4">
                        <div className="text-[10px] uppercase font-bold text-emerald-400">Resueltas</div>
                        <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
                            <span className="text-xl sm:text-2xl font-black text-emerald-300">{rg.resueltas || 0}</span>
                            {renderVariacion(rg.variacionResueltasPct)}
                        </div>
                    </div>
                    <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-3.5 sm:p-4">
                        <div className="text-[10px] uppercase font-bold text-indigo-400">Tasa Resolución</div>
                        <div className="text-xl sm:text-2xl font-black text-white mt-1">{rg.tasaResolucionPct || 0}%</div>
                    </div>
                    <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-3.5 sm:p-4">
                        <div className="text-[10px] uppercase font-bold text-amber-400">Abiertas Período</div>
                        <div className="text-xl sm:text-2xl font-black text-amber-300 mt-1">{Math.max(0, rg.backlogNeto || 0)}</div>
                    </div>
                    <div className="col-span-2 lg:col-span-1 bg-gray-900/70 border border-gray-800 rounded-2xl p-3.5 sm:p-4">
                        <div className="text-[10px] uppercase font-bold text-gray-400">Tiempo Promedio</div>
                        <div className="text-xl sm:text-2xl font-black text-white mt-1">{rg.promedioDiasResolucion || 0} <span className="text-xs text-gray-400">días</span></div>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-4 sm:p-5">
                        <h4 className="text-xs font-bold uppercase text-gray-400 mb-3">Solicitudes por Categoría</h4>
                        <div className="h-52 sm:h-56">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={rg.porCategoria || []}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" vertical={false} />
                                    <XAxis dataKey="categoria" stroke="#9ca3af" fontSize={10} />
                                    <YAxis stroke="#9ca3af" fontSize={10} allowDecimals={false} width={32} />
                                    <Tooltip contentStyle={tooltipStyle} />
                                    <Bar dataKey="cantidad" fill={isLight ? '#1d4ed8' : '#6366f1'} radius={[8, 8, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </div>
                    <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-4 sm:p-5">
                        <h4 className="text-xs font-bold uppercase text-gray-400 mb-3">Solicitudes por Origen</h4>
                        <div className="h-52 sm:h-56">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={(rg.porOrigen || []).slice(0, 8)} layout="vertical">
                                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" horizontal={false} />
                                    <XAxis type="number" stroke="#9ca3af" fontSize={10} allowDecimals={false} />
                                    <YAxis type="category" dataKey="origen" stroke="#9ca3af" fontSize={10} width={88} />
                                    <Tooltip contentStyle={tooltipStyle} />
                                    <Bar dataKey="cantidad" fill={isLight ? '#0072B2' : '#10b981'} radius={[0, 8, 8, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </div>
                </div>
            </div>

            {/* BLOQUE 2: Informe Gerencial de Subsidios */}
            <div className="space-y-4 pt-2 border-t border-gray-800">
                <h3 className="text-xs font-black uppercase tracking-widest text-emerald-400 flex items-center gap-2">
                    <DollarSign className="h-4 w-4 text-emerald-400" /> 2. Informe Gerencial de Subsidios
                </h3>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <div className="col-span-2 sm:col-span-1 bg-gray-900/70 border border-emerald-500/30 rounded-2xl p-4 sm:p-5">
                        <div className="text-[10px] font-bold uppercase text-emerald-400">Monto Total Otorgado</div>
                        <div className="text-xl sm:text-2xl font-black text-white mt-1">{formatCurrency(sub.montoTotalOtorgado)}</div>
                        <div className="text-[11px] text-gray-400 mt-1">Prom: {formatCurrency(sub.montoPromedio)}</div>
                    </div>
                    <div className="col-span-2 sm:col-span-1 bg-gray-900/70 border border-gray-800 rounded-2xl p-4 sm:p-5">
                        <div className="text-[10px] font-bold uppercase text-indigo-400 flex items-center justify-between">
                            <span>Beneficiarios Únicos</span>
                            <Users className="h-4 w-4" />
                        </div>
                        <div className="text-xl sm:text-2xl font-black text-white mt-1">{sub.cantidadBeneficiariosUnicos || 0}</div>
                        <div className="text-[11px] text-gray-400 mt-1">
                            {sub.cantidadSubsidios || 0} sub. ({sub.aprobados || 0} aprob.)
                        </div>
                    </div>
                    {(sub.tiposBeneficiario || []).filter(t => t.tipo !== 'Otros' || t.cantidad > 0).slice(0, 2).map(tb => (
                        <div key={tb.tipo} className="bg-gray-900/70 border border-gray-800 rounded-2xl p-4 sm:p-5">
                            <div className="text-[10px] font-bold uppercase text-gray-400">{tb.tipo}</div>
                            <div className="text-xl sm:text-2xl font-black text-white mt-1">{tb.cantidad}</div>
                            <div className="text-[11px] text-emerald-300 font-semibold mt-1">{formatCurrency(tb.monto)}</div>
                        </div>
                    ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-4 sm:p-5">
                        <h4 className="text-xs font-bold uppercase text-gray-400 mb-3 flex items-center gap-2">
                            <Award className="h-4 w-4 text-purple-400" /> Por Tipo de Subsidio
                        </h4>
                        <div className="h-52 sm:h-56">
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={sub.porTipoSubsidio || []}
                                        dataKey="cantidad"
                                        nameKey="tipo"
                                        cx="50%"
                                        cy="50%"
                                        outerRadius={68}
                                    >
                                        {(sub.porTipoSubsidio || []).map((_, i) => (
                                            <Cell key={i} fill={COLORS[i % COLORS.length]} />
                                        ))}
                                    </Pie>
                                    <Tooltip contentStyle={tooltipStyle} />
                                    <Legend wrapperStyle={{ fontSize: 11 }} />
                                </PieChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-4 sm:p-5">
                        <h4 className="text-xs font-bold uppercase text-gray-400 mb-3 flex items-center gap-2">
                            <Package className="h-4 w-4 text-amber-400" /> Por Proveedor / Canal (¿Por dónde?)
                        </h4>
                        <div className="overflow-y-auto max-h-56">
                            <table className="w-full text-left text-xs">
                                <thead className="text-[10px] uppercase text-gray-500 border-b border-gray-800">
                                    <tr>
                                        <th className="py-2">Proveedor / Canal</th>
                                        <th className="py-2 text-center">Cant.</th>
                                        <th className="py-2 text-right">Monto</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-800/60">
                                    {(sub.porProveedor || []).map(p => (
                                        <tr key={p.proveedor}>
                                            <td className="py-2 font-semibold text-gray-200">{p.proveedor}</td>
                                            <td className="py-2 text-center text-gray-300">{p.cantidad}</td>
                                            <td className="py-2 text-right font-bold text-emerald-300 whitespace-nowrap">{formatCurrency(p.monto)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-4 sm:p-5">
                        <h4 className="text-xs font-bold uppercase text-gray-400 mb-3 flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-indigo-400" /> Subsidios por Localidad
                        </h4>
                        <div className="overflow-y-auto max-h-60">
                            <table className="w-full text-left text-xs">
                                <thead className="text-[10px] uppercase text-gray-500 border-b border-gray-800">
                                    <tr>
                                        <th className="py-2">Localidad</th>
                                        <th className="py-2 text-center">Cant.</th>
                                        <th className="py-2 text-right">Monto</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-800/60">
                                    {(sub.porLocalidad || []).map(l => (
                                        <tr key={l.localidad}>
                                            <td className="py-2 font-semibold text-gray-200">{l.localidad}</td>
                                            <td className="py-2 text-center text-gray-300">{l.cantidad}</td>
                                            <td className="py-2 text-right font-bold text-emerald-300 whitespace-nowrap">{formatCurrency(l.monto)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="bg-gray-900/70 border border-gray-800 rounded-2xl p-4 sm:p-5">
                        <h4 className="text-xs font-bold uppercase text-gray-400 mb-3 flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-pink-400" /> Subsidios por Barrio
                        </h4>
                        <div className="overflow-y-auto max-h-60">
                            {(sub.porBarrio || []).length === 0 ? (
                                <p className="text-xs text-gray-500 py-4">Sin barrios registrados en subsidios de este período.</p>
                            ) : (
                                <table className="w-full text-left text-xs">
                                    <thead className="text-[10px] uppercase text-gray-500 border-b border-gray-800">
                                        <tr>
                                            <th className="py-2">Barrio</th>
                                            <th className="py-2 text-center">Cant.</th>
                                            <th className="py-2 text-right">Monto</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-800/60">
                                        {(sub.porBarrio || []).map(b => (
                                            <tr key={b.barrio}>
                                                <td className="py-2 font-semibold text-gray-200">{b.barrio}</td>
                                                <td className="py-2 text-center text-gray-300">{b.cantidad}</td>
                                                <td className="py-2 text-right font-bold text-emerald-300 whitespace-nowrap">{formatCurrency(b.monto)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>

                {/* Top 15 Mayores Beneficiarios */}
                <div className="bg-gray-900/70 border border-gray-800 rounded-2xl overflow-hidden">
                    <div className="px-4 sm:px-5 py-3.5 border-b border-gray-800">
                        <h4 className="text-sm font-bold text-white flex items-center gap-2">
                            <Award className="h-4 w-4 text-amber-400 shrink-0" />
                            Mayores Beneficiarios de Subsidios (Top {(sub.mayoresBeneficiarios || []).length})
                        </h4>
                    </div>
                    {(sub.mayoresBeneficiarios || []).length === 0 ? (
                        <div className="p-8 text-center text-xs text-gray-500">
                            No hay subsidios registrados en el período seleccionado.
                        </div>
                    ) : (
                        <>
                            {/* Vista móvil: tarjetas táctiles */}
                            <div className="md:hidden divide-y divide-gray-800/70">
                                {(sub.mayoresBeneficiarios || []).map((b, idx) => (
                                    <button
                                        key={b.personId}
                                        type="button"
                                        onClick={() => onVerBeneficiario && onVerBeneficiario(b.personId)}
                                        className="w-full text-left p-4 space-y-1 active:bg-gray-800/60 cursor-pointer"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-bold text-sm text-white truncate">
                                                <span className="text-amber-400 font-black mr-1.5">#{idx + 1}</span>
                                                {b.nombre}
                                            </span>
                                            <span className="font-black text-xs text-emerald-300 shrink-0">
                                                {formatCurrency(b.montoTotal)}
                                            </span>
                                        </div>
                                        <div className="text-[11px] text-gray-400 flex flex-wrap gap-2">
                                            <span>{b.tipo}</span>
                                            <span>· {b.localidad}</span>
                                            <span>· {b.cantidadSubsidios} sub. ({b.aprobados} aprob.)</span>
                                        </div>
                                    </button>
                                ))}
                            </div>

                            {/* Vista escritorio: tabla */}
                            <div className="hidden md:block overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-gray-950/60 text-gray-400 uppercase text-[10px] tracking-wider">
                                        <tr>
                                            <th className="px-4 py-3">#</th>
                                            <th className="px-4 py-3">Beneficiario</th>
                                            <th className="px-4 py-3">Tipo</th>
                                            <th className="px-4 py-3">DNI / CUIT</th>
                                            <th className="px-4 py-3">Localidad</th>
                                            <th className="px-4 py-3 text-center">Cant. Subsidios</th>
                                            <th className="px-4 py-3 text-center">Aprobados</th>
                                            <th className="px-4 py-3 text-right">Monto Total Otorgado</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-800/70">
                                        {(sub.mayoresBeneficiarios || []).map((b, idx) => (
                                            <tr key={b.personId} className="hover:bg-gray-800/40 transition-colors">
                                                <td className="px-4 py-3 font-black text-amber-400">{idx + 1}</td>
                                                <td className="px-4 py-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => onVerBeneficiario && onVerBeneficiario(b.personId)}
                                                        className="font-bold text-white hover:text-indigo-400 text-left cursor-pointer"
                                                        title="Ver historial completo del beneficiario"
                                                    >
                                                        {b.nombre}
                                                    </button>
                                                </td>
                                                <td className="px-4 py-3 text-gray-300">{b.tipo}</td>
                                                <td className="px-4 py-3 text-gray-400">{b.dni}</td>
                                                <td className="px-4 py-3 text-gray-300">{b.localidad}</td>
                                                <td className="px-4 py-3 text-center font-bold text-white">{b.cantidadSubsidios}</td>
                                                <td className="px-4 py-3 text-center text-emerald-400 font-bold">{b.aprobados}</td>
                                                <td className="px-4 py-3 text-right font-black text-emerald-300">{formatCurrency(b.montoTotal)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
