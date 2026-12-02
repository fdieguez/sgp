import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { FileText, ShieldCheck, LogOut, Link2 } from 'lucide-react';

/**
 * Pantalla exclusiva para usuarios con rol LECTOR.
 * Estos usuarios solo están habilitados para visualizar y descargar documentos adjuntos
 * a través de enlaces directos (por ejemplo, desde planillas de seguimiento), sin acceso al panel de solicitudes.
 */
export default function LectorPortalPage() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const nombreCompleto = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email || 'Usuario Lector';

    const handleLogout = () => {
        logout();
        navigate('/login', { replace: true });
    };

    return (
        <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans text-white">
            {/* Fondos decorativos sutiles */}
            <div className="absolute top-[-15%] left-[-10%] w-[45vw] h-[45vw] bg-indigo-600/10 rounded-full blur-[140px] pointer-events-none"></div>
            <div className="absolute bottom-[-15%] right-[-10%] w-[45vw] h-[45vw] bg-emerald-600/10 rounded-full blur-[140px] pointer-events-none"></div>

            {/* Tarjeta principal del portal de documentos */}
            <div className="w-full max-w-lg bg-gray-900/85 border border-gray-800/90 backdrop-blur-2xl rounded-3xl p-8 sm:p-10 shadow-2xl relative z-10 space-y-6 text-center">
                <div className="flex flex-col items-center space-y-3">
                    <div className="relative bg-gray-950/80 border border-gray-800 p-3.5 rounded-3xl shadow-xl flex items-center justify-center">
                        <img
                            src="/logo-sgp.svg"
                            alt="SGP"
                            className="h-14 w-14 drop-shadow-md"
                        />
                    </div>

                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                        <FileText className="w-3.5 h-3.5" />
                        ACCESO SOLO DOCUMENTOS · LECTOR
                    </span>

                    <div className="space-y-1">
                        <h1 className="text-2xl font-black tracking-tight text-white">
                            Portal de Documentos SGP
                        </h1>
                        <p className="text-sm text-gray-300 font-medium">
                            {nombreCompleto}
                        </p>
                        {user?.email && (
                            <p className="text-xs text-gray-500">
                                {user.email}
                            </p>
                        )}
                    </div>
                </div>

                {/* Aviso claro sobre el alcance del rol */}
                <div className="bg-gray-950/70 border border-gray-800 rounded-2xl p-5 text-left space-y-3">
                    <div className="flex items-start gap-3">
                        <Link2 className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
                        <p className="text-sm text-gray-300 leading-relaxed">
                            Tu sesión está activa. Esta cuenta está habilitada <strong className="text-white">únicamente para visualizar y descargar documentos adjuntos</strong> mediante los enlaces directos compartidos (por ejemplo, desde las planillas de seguimiento).
                        </p>
                    </div>
                    <p className="text-xs text-gray-400 pl-8 leading-relaxed">
                        Podés mantener esta sesión abierta y hacer clic directamente en cualquier enlace de documento para abrirlo o descargarlo.
                    </p>
                </div>

                {/* Acción única: cerrar sesión */}
                <div className="pt-2 space-y-4">
                    <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full bg-gray-800 hover:bg-red-600/90 border border-gray-700 hover:border-red-500 text-gray-100 py-3 px-4 rounded-2xl font-bold transition-all shadow-lg text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                        <LogOut className="h-4 w-4" />
                        Cerrar Sesión
                    </button>

                    <div className="flex items-center justify-center gap-2 text-xs text-gray-500">
                        <ShieldCheck className="w-4 h-4 text-emerald-500" />
                        <span>Acceso restringido exclusivamente a visualización de adjuntos</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
