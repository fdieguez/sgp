import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Briefcase, Settings, HelpCircle, LogOut, Users, Sun, Moon } from 'lucide-react';
import { APP_VERSION_LABEL } from '../config/version';
import NotificationBell from './NotificationBell';

export default function Navbar() {
    const { user, logout, allRoles, activeTipoResolucion } = useAuth();
    const { theme, toggleTheme } = useTheme();
    const navigate = useNavigate();

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const getSettingsPath = () => {
        if (user?.role === 'ADMINISTRADOR') return '/settings';
        if (user?.role === 'RESOLUTOR') return '/resolutor-settings';
        return null;
    };

    const settingsPath = getSettingsPath();

    return (
        <nav className="bg-gray-800 border-b border-gray-700">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
                <div className="flex items-center justify-between h-14 sm:h-16 gap-2">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                        <Briefcase className="h-6 w-6 sm:h-8 sm:w-8 text-indigo-500 shrink-0" />
                        <Link to="/dashboard" className="text-base sm:text-xl font-bold text-white hover:text-indigo-400 transition-colors tracking-tight whitespace-nowrap">
                            Panel SGP
                        </Link>
                        <span className="text-[10px] bg-indigo-950/80 text-indigo-300 font-mono font-bold px-1.5 sm:px-2 py-0.5 rounded border border-indigo-500/40 tracking-wider shrink-0">
                            {APP_VERSION_LABEL}
                        </span>
                    </div>
                    <div className="flex items-center gap-1 sm:gap-3 shrink-0">
                        {user && (
                            <div className="hidden md:flex flex-col items-end mr-2 text-right">
                                <span className="text-sm font-bold text-white uppercase">{user.firstName} {user.lastName}</span>
                                <span className="text-[10px] tracking-widest uppercase text-indigo-400 font-black">
                                    {user.role === 'RESPONSABLE'
                                        ? `RESPONSABLE - ZONA ${user.zone ? user.zone.toUpperCase() : 'SIN ZONA'}`
                                        : user.role === 'RESOLUTOR'
                                            ? `RESOLUTOR - ${activeTipoResolucion
                                                ? activeTipoResolucion.toUpperCase()
                                                : (user.tiposResolucion && user.tiposResolucion.length > 0
                                                    ? user.tiposResolucion.map(t => t.tipo.toUpperCase()).join(', ')
                                                    : 'SIN ESPECIFICIDAD')}`
                                            : user.role === 'VEEDOR'
                                                ? `VEEDOR (SOLO LECTURA) - ${user.tiposResolucion && user.tiposResolucion.length > 0
                                                    ? user.tiposResolucion.map(t => t.tipo.toUpperCase()).join(', ')
                                                    : 'SIN ÁREA'}`
                                                : user.role === 'AUDITOR'
                                                    ? 'AUDITORÍA Y SEGUIMIENTO'
                                                    : user.role}
                                </span>
                            </div>
                        )}
                        {user && <NotificationBell />}
                        {((allRoles && allRoles.length > 1) || (user?.role === 'RESOLUTOR' && (user?.tiposResolucion?.length || 0) > 1)) && (
                            <button
                                onClick={() => navigate('/select-rol')}
                                className="flex items-center gap-2 p-2 sm:px-3 sm:py-2 rounded-md hover:bg-gray-700 text-gray-300 hover:text-white transition-colors"
                                title="Cambiar perfil o especialidad activa"
                            >
                                <Users className="h-5 w-5 text-indigo-400" />
                                <span className="hidden sm:inline">Cambiar Rol</span>
                            </button>
                        )}
                        {user && (
                            <button
                                type="button"
                                data-testid="navbar-theme-toggle"
                                onClick={toggleTheme}
                                className="flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-2 rounded-md hover:bg-gray-700 text-gray-300 hover:text-white transition-colors cursor-pointer"
                                title={theme === 'light' ? 'Cambiar a Modo Oscuro' : 'Cambiar a Modo Claro (accesible)'}
                                aria-label={theme === 'light' ? 'Cambiar a Modo Oscuro' : 'Cambiar a Modo Claro'}
                            >
                                {theme === 'light' ? (
                                    <Moon className="h-5 w-5 text-indigo-400" />
                                ) : (
                                    <Sun className="h-5 w-5 text-amber-400" />
                                )}
                            </button>
                        )}
                        {user && settingsPath && (
                            <button
                                data-testid="navbar-settings-btn"
                                onClick={() => navigate(settingsPath)}
                                className="flex items-center gap-2 p-2 sm:px-3 sm:py-2 rounded-md hover:bg-gray-700 text-gray-300 hover:text-white transition-colors"
                                title="Configuración"
                            >
                                <Settings className="h-5 w-5" />
                                <span className="hidden sm:inline">Configuración</span>
                            </button>
                        )}
                        <button
                            onClick={() => navigate('/help')}
                            className="flex items-center gap-2 p-2 sm:px-3 sm:py-2 rounded-md hover:bg-gray-700 text-gray-300 hover:text-white transition-colors"
                            title="Ayuda"
                        >
                            <HelpCircle className="h-5 w-5" />
                            <span className="hidden sm:inline">Ayuda</span>
                        </button>
                        <button
                            onClick={handleLogout}
                            className="flex items-center gap-2 p-2 sm:px-3 sm:py-2 rounded-md hover:bg-gray-700 text-gray-300 hover:text-white transition-colors"
                            title="Salir"
                        >
                            <LogOut className="h-5 w-5" />
                            <span className="hidden sm:inline">Salir</span>
                        </button>
                    </div>
                </div>
            </div>
        </nav>
    );
}
