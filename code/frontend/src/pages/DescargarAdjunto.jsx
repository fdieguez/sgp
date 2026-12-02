import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../config/axios';
import {
    FileText,
    Image as ImageIcon,
    FileSpreadsheet,
    File,
    Download,
    Loader2,
    AlertTriangle,
    ArrowLeft,
    LogIn,
    ZoomIn,
    ZoomOut,
    RotateCw,
    Maximize2,
    RefreshCw
} from 'lucide-react';
import toast from 'react-hot-toast';

/**
 * Mapa auxiliar de tipos MIME a extensión para asegurar que el archivo
 * descargado siempre conserve una extensión válida.
 */
const MIME_TO_EXTENSION = {
    'application/pdf': 'pdf',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'text/plain': 'txt',
    'text/csv': 'csv',
    'application/vnd.ms-excel': 'xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    'application/msword': 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx'
};

/**
 * Extrae el nombre real del archivo desde la cabecera HTTP Content-Disposition,
 * priorizando el formato UTF-8 (RFC 5987: filename*=UTF-8''...) y cayendo
 * en el atributo filename="..." tradicional.
 */
function extraerNombreArchivo(contentDisposition, contentType, adjuntoId) {
    let nombre = '';

    if (contentDisposition) {
        const matchUtf8 = contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
        if (matchUtf8 && matchUtf8[1]) {
            try {
                nombre = decodeURIComponent(matchUtf8[1].trim().replace(/^["']|["']$/g, ''));
            } catch {
                nombre = matchUtf8[1].trim().replace(/^["']|["']$/g, '');
            }
        }

        if (!nombre) {
            const matchSimple = contentDisposition.match(/filename\s*=\s*"([^"]+)"/i)
                || contentDisposition.match(/filename\s*=\s*([^;]+)/i);
            if (matchSimple && matchSimple[1]) {
                nombre = matchSimple[1].trim().replace(/^["']|["']$/g, '');
            }
        }
    }

    const mimeBase = (contentType || '').split(';')[0].trim().toLowerCase();
    const extPorMime = MIME_TO_EXTENSION[mimeBase] || '';

    if (!nombre) {
        nombre = extPorMime ? `adjunto-${adjuntoId}.${extPorMime}` : `adjunto-${adjuntoId}`;
    } else if (!nombre.includes('.') && extPorMime) {
        nombre = `${nombre}.${extPorMime}`;
    }

    return nombre;
}

/**
 * Formatea un tamaño en bytes a una cadena legible (B, KB o MB).
 */
function formatearTamano(bytes) {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Clasifica el tipo de previsualización soportado por el visor embebido.
 */
function clasificarArchivo(contentType, fileName) {
    const mime = (contentType || '').split(';')[0].trim().toLowerCase();
    const ext = fileName && fileName.includes('.')
        ? fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase()
        : '';

    if (mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) {
        return 'image';
    }
    if (mime === 'application/pdf' || ext === 'pdf') {
        return 'pdf';
    }
    if (mime === 'text/plain' || mime === 'text/csv' || ['txt', 'csv'].includes(ext)) {
        return 'text';
    }
    return 'other';
}

/**
 * Visor y descargador seguro de archivos adjuntos embebido en SGP.
 * Mantiene la sesión y el contexto de la pestaña activos para permitir
 * previsualización (imágenes con zoom/rotación, PDF, texto/CSV) y descarga
 * confiable conservando el nombre y extensión originales del archivo.
 */
export default function DescargarAdjunto() {
    const { adjuntoId } = useParams();
    const { user, loading: authLoading } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const [cargando, setCargando] = useState(false);
    const [error, setError] = useState(null);
    const [esErrorSesion, setEsErrorSesion] = useState(false);

    // Estado del archivo cargado en memoria
    const [blobUrl, setBlobUrl] = useState(null);
    const [fileName, setFileName] = useState('');
    const [fileSize, setFileSize] = useState(0);
    const [fileKind, setFileKind] = useState('other');
    const [textPreview, setTextPreview] = useState('');

    // Controles del visor de imágenes
    const [zoom, setZoom] = useState(100);
    const [rotacion, setRotacion] = useState(0);

    const blobUrlRef = useRef(null);

    const limpiarBlobActual = () => {
        if (blobUrlRef.current) {
            window.URL.revokeObjectURL(blobUrlRef.current);
            blobUrlRef.current = null;
        }
    };

    useEffect(() => {
        return () => {
            limpiarBlobActual();
            document.title = 'SGP';
        };
    }, []);

    useEffect(() => {
        if (authLoading) return;

        if (!user) {
            const currentPath = location.pathname;
            toast.error('Debe iniciar sesión para acceder a este archivo.');
            navigate(`/login?redirectTo=${encodeURIComponent(currentPath)}`);
            return;
        }

        cargarArchivo();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, authLoading, adjuntoId]);

    const cargarArchivo = async () => {
        setCargando(true);
        setError(null);
        setEsErrorSesion(false);
        setZoom(100);
        setRotacion(0);
        setTextPreview('');
        limpiarBlobActual();
        setBlobUrl(null);

        try {
            const res = await api.get(`/api/solicitudes/adjuntos/${adjuntoId}/view`, {
                responseType: 'blob'
            });

            const contentType = res.headers['content-type'] || 'application/octet-stream';
            const contentDisposition = res.headers['content-disposition'] || '';
            const nombreReal = extraerNombreArchivo(contentDisposition, contentType, adjuntoId);
            const tipo = clasificarArchivo(contentType, nombreReal);

            const blob = new Blob([res.data], { type: contentType });
            const url = window.URL.createObjectURL(blob);

            blobUrlRef.current = url;
            setBlobUrl(url);
            setFileName(nombreReal);
            setFileSize(blob.size);
            setFileKind(tipo);
            document.title = `${nombreReal} — SGP`;

            if (tipo === 'text') {
                const contenidoTexto = await blob.text();
                setTextPreview(contenidoTexto);
            }
        } catch (err) {
            console.error('Error al cargar el archivo adjunto:', err);
            if (err.response && (err.response.status === 401 || err.response.status === 403)) {
                setError('Su sesión no es válida o ha expirado. Inicie sesión nuevamente para visualizar este archivo.');
                setEsErrorSesion(true);
            } else if (err.response && err.response.status === 404) {
                setError('El archivo adjunto solicitado no existe o fue eliminado.');
            } else {
                setError('No se pudo cargar el archivo. Es posible que el archivo físico no exista o no tenga permisos suficientes.');
            }
            toast.error('Error al cargar el archivo.');
        } finally {
            setCargando(false);
        }
    };

    /**
     * Dispara la descarga real del archivo desde el Blob en memoria
     * garantizando el nombre y extensión originales.
     */
    const handleDescargar = () => {
        if (!blobUrl || !fileName) return;
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        toast.success(`Descargando ${fileName}`);
    };

    const handleZoomIn = () => setZoom((z) => Math.min(z + 25, 300));
    const handleZoomOut = () => setZoom((z) => Math.max(z - 25, 50));
    const handleResetVista = () => {
        setZoom(100);
        setRotacion(0);
    };
    const handleRotar = () => setRotacion((r) => (r + 90) % 360);

    const esLector = user?.role?.trim().toUpperCase() === 'LECTOR';
    const rutaVolver = esLector ? '/lector' : '/dashboard';
    const textoVolver = esLector ? 'Portal de Documentos' : 'Panel Principal';

    const extensionActual = fileName && fileName.includes('.')
        ? fileName.substring(fileName.lastIndexOf('.') + 1).toUpperCase()
        : '';

    const renderIconoArchivo = (className = 'h-5 w-5') => {
        if (fileKind === 'image') return <ImageIcon className={className} />;
        if (['XLS', 'XLSX', 'CSV'].includes(extensionActual)) return <FileSpreadsheet className={className} />;
        if (fileKind === 'pdf' || ['DOC', 'DOCX', 'TXT'].includes(extensionActual)) return <FileText className={className} />;
        return <File className={className} />;
    };

    if (authLoading) {
        return (
            <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center space-y-4">
                <Loader2 className="h-12 w-12 text-indigo-500 animate-spin" />
                <p className="text-gray-400">Verificando autenticación...</p>
            </div>
        );
    }

    // Estado de carga o error (tarjeta centrada)
    if (cargando || error || !blobUrl) {
        return (
            <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-6">
                <div className="bg-gray-900 border border-gray-800 p-8 rounded-3xl max-w-md w-full shadow-2xl space-y-6 text-center">
                    <div className="mx-auto w-16 h-16 bg-indigo-500/10 rounded-2xl flex items-center justify-center text-indigo-400">
                        <FileText className="h-8 w-8" />
                    </div>

                    <h2 className="text-2xl font-black tracking-tight">Visualizador Seguro</h2>

                    {cargando && (
                        <div className="flex flex-col items-center space-y-3">
                            <Loader2 className="h-8 w-8 text-indigo-500 animate-spin" />
                            <p className="text-sm text-gray-400">Cargando archivo adjunto...</p>
                        </div>
                    )}

                    {error && (
                        <div className="space-y-4">
                            <div className="bg-red-900/20 border border-red-800 p-4 rounded-xl flex items-start gap-3 text-left">
                                <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
                                <p className="text-xs text-red-300 leading-relaxed">{error}</p>
                            </div>
                            {esErrorSesion ? (
                                <button
                                    type="button"
                                    onClick={() => navigate(`/login?redirectTo=${encodeURIComponent(location.pathname)}`)}
                                    className="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 px-4 rounded-xl font-bold transition-all shadow-lg text-sm flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <LogIn className="h-4 w-4" /> Iniciar Sesión
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={cargarArchivo}
                                    className="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 px-4 rounded-xl font-bold transition-all shadow-lg text-sm flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <RefreshCw className="h-4 w-4" /> Reintentar Visualización
                                </button>
                            )}
                        </div>
                    )}

                    <div className="pt-4 border-t border-gray-800">
                        <button
                            type="button"
                            onClick={() => navigate(rutaVolver)}
                            className="text-xs text-gray-400 hover:text-white flex items-center gap-2 mx-auto transition-colors cursor-pointer"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" /> Ir al {textoVolver}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // Visor embebido a pantalla completa con barra superior fija
    return (
        <div className="h-screen w-screen bg-gray-950 text-white flex flex-col overflow-hidden">
            {/* Barra superior de herramientas */}
            <header className="shrink-0 bg-gray-900/95 border-b border-gray-800 px-3 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 z-10 shadow-lg">
                {/* Izquierda: Volver + Información del archivo */}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                        type="button"
                        onClick={() => navigate(rutaVolver)}
                        title={`Volver a ${textoVolver}`}
                        className="p-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white transition-colors shrink-0 cursor-pointer"
                    >
                        <ArrowLeft className="h-4 w-4" />
                    </button>

                    <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-400 shrink-0">
                        {renderIconoArchivo('h-5 w-5')}
                    </div>

                    <div className="min-w-0">
                        <h1
                            data-testid="visor-nombre-archivo"
                            title={fileName}
                            className="text-sm sm:text-base font-bold text-white truncate"
                        >
                            {fileName}
                        </h1>
                        <div className="flex items-center gap-2 text-xs text-gray-400">
                            {extensionActual && (
                                <span className="px-1.5 py-0.5 rounded bg-gray-800 border border-gray-700 text-gray-300 font-semibold text-[10px]">
                                    {extensionActual}
                                </span>
                            )}
                            {fileSize > 0 && <span>{formatearTamano(fileSize)}</span>}
                        </div>
                    </div>
                </div>

                {/* Derecha: Controles de imagen (si aplica) + Botón Descargar */}
                <div className="flex items-center gap-2 shrink-0">
                    {fileKind === 'image' && (
                        <div className="flex items-center gap-1 bg-gray-800/90 border border-gray-700 rounded-xl p-1">
                            <button
                                type="button"
                                onClick={handleZoomOut}
                                disabled={zoom <= 50}
                                title="Alejar"
                                data-testid="btn-zoom-out"
                                className="p-1.5 rounded-lg hover:bg-gray-700 text-gray-300 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                            >
                                <ZoomOut className="h-4 w-4" />
                            </button>
                            <span className="text-xs font-semibold text-gray-300 min-w-[3rem] text-center select-none">
                                {zoom}%
                            </span>
                            <button
                                type="button"
                                onClick={handleZoomIn}
                                disabled={zoom >= 300}
                                title="Acercar"
                                data-testid="btn-zoom-in"
                                className="p-1.5 rounded-lg hover:bg-gray-700 text-gray-300 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                            >
                                <ZoomIn className="h-4 w-4" />
                            </button>
                            <div className="w-px h-4 bg-gray-700 mx-0.5" />
                            <button
                                type="button"
                                onClick={handleRotar}
                                title="Rotar 90°"
                                data-testid="btn-rotar-imagen"
                                className="p-1.5 rounded-lg hover:bg-gray-700 text-gray-300 hover:text-white transition-colors cursor-pointer"
                            >
                                <RotateCw className="h-4 w-4" />
                            </button>
                            <button
                                type="button"
                                onClick={handleResetVista}
                                title="Restablecer vista"
                                className="p-1.5 rounded-lg hover:bg-gray-700 text-gray-300 hover:text-white transition-colors cursor-pointer"
                            >
                                <Maximize2 className="h-4 w-4" />
                            </button>
                        </div>
                    )}

                    <button
                        type="button"
                        onClick={handleDescargar}
                        data-testid="btn-descargar-adjunto"
                        className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-xl font-bold text-sm flex items-center gap-2 shadow-lg transition-all cursor-pointer"
                    >
                        <Download className="h-4 w-4" />
                        <span>Descargar</span>
                    </button>
                </div>
            </header>

            {/* Área principal de previsualización */}
            <main className="flex-1 min-h-0 overflow-auto bg-gray-950 flex items-center justify-center relative">
                {fileKind === 'image' && (
                    <div className="w-full h-full overflow-auto flex items-center justify-center p-4 sm:p-8">
                        <img
                            src={blobUrl}
                            alt={fileName}
                            data-testid="visor-imagen"
                            style={{
                                transform: `scale(${zoom / 100}) rotate(${rotacion}deg)`,
                                transformOrigin: 'center center'
                            }}
                            className="max-w-full max-h-full object-contain rounded-lg shadow-2xl transition-transform duration-200 select-none"
                        />
                    </div>
                )}

                {fileKind === 'pdf' && (
                    <iframe
                        src={blobUrl}
                        title={fileName}
                        data-testid="visor-pdf"
                        className="w-full h-full border-0 bg-white"
                    />
                )}

                {fileKind === 'text' && (
                    <div className="w-full h-full overflow-auto p-4 sm:p-8 flex justify-center">
                        <div className="w-full max-w-4xl bg-gray-900 border border-gray-800 rounded-2xl p-6 shadow-2xl h-fit">
                            <pre
                                data-testid="visor-texto"
                                className="text-xs sm:text-sm text-gray-200 font-mono whitespace-pre-wrap break-words leading-relaxed"
                            >
                                {textPreview}
                            </pre>
                        </div>
                    </div>
                )}

                {fileKind === 'other' && (
                    <div
                        data-testid="visor-no-previsualizable"
                        className="bg-gray-900 border border-gray-800 rounded-3xl p-8 sm:p-10 max-w-md w-full mx-4 text-center space-y-6 shadow-2xl"
                    >
                        <div className="mx-auto w-16 h-16 bg-indigo-500/15 rounded-2xl flex items-center justify-center text-indigo-400">
                            {renderIconoArchivo('h-8 w-8')}
                        </div>
                        <div className="space-y-2">
                            <h2 className="text-lg font-bold text-white break-all">{fileName}</h2>
                            <p className="text-xs text-gray-400 leading-relaxed">
                                Este formato de archivo ({extensionActual || 'documento'}) no se puede previsualizar directamente en el navegador.
                                Hacé clic en el botón para descargarlo con su nombre y extensión originales.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={handleDescargar}
                            data-testid="btn-descargar-adjunto-card"
                            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-3 px-5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer"
                        >
                            <Download className="h-4 w-4" />
                            Descargar {fileName}
                        </button>
                    </div>
                )}
            </main>
        </div>
    );
}
