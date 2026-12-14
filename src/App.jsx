import { useEffect, useState } from 'react'
import {
  Activity,
  BarChart3,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Clock,
  Headphones,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Send,
  ShieldCheck,
  User,
  Users,
  XCircle,
} from 'lucide-react'
import { supabase } from './lib/supabase'

const ESTADOS_WFM = [
  'Conectado',
  'En Llamada',
  'ACW',
  'Break',
  'Almuerzo',
  'Capacitación',
  'Ausente',
]

const TIPOS_SOLICITUD = [
  'Ajuste de Break',
  'Cambio de Turno',
  'Permiso / Ausencia',
  'Horas Extra',
]

// Claves de prototipo para roles de gestión y asesores
const CLAVE_ASESOR_DEMO = 'atento2026'
const CREDENCIALES_GESTION = {
  supervisor: { clave: 'sup2026', rol: 'Supervisor', nombre: 'Coordinación Supervisión' },
  analista: { clave: 'wfm2026', rol: 'Analista WFM', nombre: 'Analista Intradía WFM' },
}

// Convierte "Andrés Giraldo" -> "andres.giraldo"
const generarUsuarioAsesor = (nombre = '') =>
  nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, '.')

const badgeEstado = (estado) => {
  switch (estado) {
    case 'Aprobada':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
    case 'Rechazada':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30'
    case 'Pendiente Analista WFM':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30'
    default:
      return 'bg-sky-500/15 text-sky-300 border-sky-500/30'
  }
}

const badgeAlerta = (nivel) => {
  switch (nivel) {
    case 'Crítico':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30'
    case 'Atención':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30'
    default:
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
  }
}

export default function App() {
  // Sesión autenticada: null | { rol: 'Asesor' | 'Supervisor' | 'Analista WFM', asesorId?: string, nombre: string }
  const [sesion, setSesion] = useState(null)

  // Estados del formulario de Login
  const [usuarioInput, setUsuarioInput] = useState('')
  const [claveInput, setClaveInput] = useState('')
  const [errorLogin, setErrorLogin] = useState('')

  // Datos de Supabase
  const [asesores, setAsesores] = useState([])
  const [solicitudes, setSolicitudes] = useState([])
  const [metricas, setMetricas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [mensaje, setMensaje] = useState('')

  // Estado para vista Asesor
  const [nuevoEstado, setNuevoEstado] = useState('Conectado')
  const [tipoSolicitud, setTipoSolicitud] = useState('Ajuste de Break')
  const [franjaSolicitada, setFranjaSolicitada] = useState('11:15 - 11:30')
  const [detalleSolicitud, setDetalleSolicitud] = useState('')

  const cargarDatos = async () => {
    setCargando(true)
    const [resAsesores, resSolicitudes, resMetricas] = await Promise.all([
      supabase.from('asesores').select('*').order('nombre'),
      supabase.from('solicitudes_wfm').select('*').order('creada_en', { ascending: false }),
      supabase.from('metricas_intradia').select('*').order('intervalo'),
    ])

    if (!resAsesores.error && resAsesores.data) {
      setAsesores(resAsesores.data)
    }
    if (!resSolicitudes.error && resSolicitudes.data) {
      setSolicitudes(resSolicitudes.data)
    }
    if (!resMetricas.error && resMetricas.data) {
      setMetricas(resMetricas.data)
    }
    setCargando(false)
  }

  useEffect(() => {
    cargarDatos()

    const canal = supabase
      .channel('wfm-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'asesores' }, cargarDatos)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitudes_wfm' }, cargarDatos)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'metricas_intradia' }, cargarDatos)
      .subscribe()

    return () => {
      supabase.removeChannel(canal)
    }
  }, [])

  // Sincroniza el selector de estado cuando el asesor autenticado cambia en BD
  const asesorAutenticado =
    sesion?.rol === 'Asesor' ? asesores.find((a) => a.id === sesion.asesorId) : null

  useEffect(() => {
    if (asesorAutenticado) {
      setNuevoEstado(asesorAutenticado.estado_wfm)
    }
  }, [asesorAutenticado?.id, asesorAutenticado?.estado_wfm])

  const notificar = (texto) => {
    setMensaje(texto)
    setTimeout(() => setMensaje(''), 4000)
  }

  const manejarLogin = (e) => {
    e.preventDefault()
    setErrorLogin('')

    const userNorm = usuarioInput.trim().toLowerCase()
    const passNorm = claveInput.trim()

    if (!userNorm || !passNorm) {
      setErrorLogin('Ingresa tu usuario y contraseña para continuar.')
      return
    }

    // 1. Verificar si es Supervisor o Analista WFM
    if (CREDENCIALES_GESTION[userNorm]) {
      const cuenta = CREDENCIALES_GESTION[userNorm]
      if (passNorm === cuenta.clave) {
        setSesion({ rol: cuenta.rol, nombre: cuenta.nombre })
        setUsuarioInput('')
        setClaveInput('')
        return
      } else {
        setErrorLogin('Contraseña incorrecta para este perfil de gestión.')
        return
      }
    }

    // 2. Verificar si corresponde a un Asesor registrado en Supabase
    const asesorEncontrado = asesores.find(
      (a) =>
        generarUsuarioAsesor(a.nombre) === userNorm ||
        a.nombre.trim().toLowerCase() === userNorm
    )

    if (asesorEncontrado) {
      if (passNorm === CLAVE_ASESOR_DEMO) {
        setSesion({
          rol: 'Asesor',
          asesorId: asesorEncontrado.id,
          nombre: asesorEncontrado.nombre,
        })
        setNuevoEstado(asesorEncontrado.estado_wfm)
        setUsuarioInput('')
        setClaveInput('')
        return
      } else {
        setErrorLogin('Contraseña incorrecta para el asesor.')
        return
      }
    }

    setErrorLogin('Usuario no encontrado. Verifica tus credenciales asignadas.')
  }

  const cerrarSesion = () => {
    setSesion(null)
    setMensaje('')
    setErrorLogin('')
  }

  const actualizarEstadoAsesor = async (e) => {
    e.preventDefault()
    if (!asesorAutenticado) return

    const { error } = await supabase
      .from('asesores')
      .update({ estado_wfm: nuevoEstado, updated_at: new Date().toISOString() })
      .eq('id', asesorAutenticado.id)

    if (error) {
      notificar(`Error al actualizar estado: ${error.message}`)
    } else {
      notificar(`Tu estado WFM fue actualizado a "${nuevoEstado}".`)
    }
  }

  const crearSolicitud = async (e) => {
    e.preventDefault()
    if (!asesorAutenticado || !detalleSolicitud.trim()) return

    const { error } = await supabase.from('solicitudes_wfm').insert({
      asesor_id: asesorAutenticado.id,
      asesor_nombre: asesorAutenticado.nombre,
      tipo_solicitud: tipoSolicitud,
      franja_solicitada: franjaSolicitada.trim() || 'Por definir',
      detalle: detalleSolicitud.trim(),
      estado: 'Pendiente Supervisor',
    })

    if (error) {
      notificar(`Error al enviar solicitud: ${error.message}`)
    } else {
      setDetalleSolicitud('')
      notificar('Solicitud enviada a supervisión.')
    }
  }

  const resolverSolicitud = async (solicitud, nuevoEstadoSol, observacion) => {
    const payload = {
      estado: nuevoEstadoSol,
      observacion_resolucion: observacion,
      resuelta_en: ['Aprobada', 'Rechazada'].includes(nuevoEstadoSol)
        ? new Date().toISOString()
        : null,
    }

    const { error } = await supabase
      .from('solicitudes_wfm')
      .update(payload)
      .eq('id', solicitud.id)

    if (error) {
      notificar(`Error al actualizar solicitud: ${error.message}`)
    } else {
      notificar(`Solicitud marcada como "${nuevoEstadoSol}".`)
    }
  }

  const ajustarConectadosIntervalo = async (metrica, delta) => {
    const conectados = Math.max(0, metrica.asesores_conectados + delta)
    const ratio = metrica.asesores_programados > 0 ? conectados / metrica.asesores_programados : 1
    const nuevoSla = Number(Math.min(99, Math.max(55, metrica.sla_pct + delta * 2.5)).toFixed(2))
    const nuevoNivel =
      nuevoSla < 78 ? 'Crítico' : ratio < 0.9 || nuevoSla < 85 ? 'Atención' : 'Normal'

    const { error } = await supabase
      .from('metricas_intradia')
      .update({
        asesores_conectados: conectados,
        sla_pct: nuevoSla,
        nivel_alerta: nuevoNivel,
        actualizado_en: new Date().toISOString(),
      })
      .eq('id', metrica.id)

    if (!error) {
      notificar(`Intervalo ${metrica.intervalo} actualizado (${conectados} conectados).`)
    }
  }

  // PANTALLA DE LOGIN SI NO HAY SESIÓN ACTIVA
  if (!sesion) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-100">
        <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white">
              WFM
            </div>
            <div>
              <h1 className="text-lg font-semibold text-white">Atento WFM — Acceso Seguro</h1>
              <p className="text-xs text-slate-400">
                Ingresa con tu usuario asignado para acceder a tu perfil
              </p>
            </div>
          </div>

          <form onSubmit={manejarLogin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Usuario</label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={usuarioInput}
                  onChange={(e) => setUsuarioInput(e.target.value)}
                  placeholder="Ej: andres.giraldo, supervisor o analista"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Contraseña</label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="password"
                  value={claveInput}
                  onChange={(e) => setClaveInput(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {errorLogin && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs text-rose-200">
                {errorLogin}
              </div>
            )}

            <button
              type="submit"
              disabled={cargando}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {cargando ? 'Conectando...' : 'Iniciar Sesión'}
            </button>
          </form>

          {/* Ayuda rápida de credenciales para la demostración */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-400">
            <p className="mb-2 font-medium text-slate-300">Credenciales de demostración:</p>
            <ul className="space-y-1">
              {asesores.slice(0, 2).map((a) => (
                <li key={a.id} className="flex justify-between">
                  <span>Asesor ({a.nombre.split(' ')[0]}):</span>
                  <code className="text-indigo-300">
                    {generarUsuarioAsesor(a.nombre)} / {CLAVE_ASESOR_DEMO}
                  </code>
                </li>
              ))}
              <li className="flex justify-between">
                <span>Supervisor:</span>
                <code className="text-emerald-300">supervisor / sup2026</code>
              </li>
              <li className="flex justify-between">
                <span>Analista WFM:</span>
                <code className="text-amber-300">analista / wfm2026</code>
              </li>
            </ul>
          </div>
        </div>
      </div>
    )
  }

  const solicitudesDelAsesor = asesorAutenticado
    ? solicitudes.filter((s) => s.asesor_id === asesorAutenticado.id)
    : []

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Encabezado restringido al perfil autenticado */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white">
              WFM
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-white">
                Atento WFM — Coordinación Intradía
              </h1>
              <p className="text-xs text-slate-400">
                Sesión iniciada como{' '}
                <span className="font-medium text-indigo-300">{sesion.nombre}</span> ({sesion.rol})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-3.5 py-2 text-xs font-medium text-indigo-200">
              {sesion.rol === 'Asesor' && <Headphones className="h-3.5 w-3.5" />}
              {sesion.rol === 'Supervisor' && <ShieldCheck className="h-3.5 w-3.5" />}
              {sesion.rol === 'Analista WFM' && <BarChart3 className="h-3.5 w-3.5" />}
              Perfil: {sesion.rol}
            </span>

            <button
              onClick={cargarDatos}
              title="Actualizar datos"
              className="rounded-xl border border-slate-800 bg-slate-950 p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={cerrarSesion}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      {mensaje && (
        <div className="mx-auto mt-4 max-w-7xl px-6">
          <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-4 py-2.5 text-sm text-indigo-200">
            {mensaje}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        {/* Resumen superior */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                {sesion.rol === 'Asesor' ? 'Mi Turno Asignado' : 'Asesores en operación'}
              </span>
              {sesion.rol === 'Asesor' ? (
                <CalendarClock className="h-4 w-4 text-indigo-400" />
              ) : (
                <Users className="h-4 w-4 text-indigo-400" />
              )}
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {sesion.rol === 'Asesor'
                ? asesorAutenticado?.turno || 'Sin asignar'
                : asesores.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                {sesion.rol === 'Asesor'
                  ? 'Mis solicitudes activas'
                  : 'Solicitudes WFM activas'}
              </span>
              <Clock className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {sesion.rol === 'Asesor'
                ? solicitudesDelAsesor.filter((s) => s.estado.startsWith('Pendiente')).length
                : solicitudes.filter((s) => s.estado.startsWith('Pendiente')).length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                {sesion.rol === 'Asesor' ? 'Mi Adherencia Hoy' : 'Intervalos críticos'}
              </span>
              <Activity className="h-4 w-4 text-rose-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {sesion.rol === 'Asesor'
                ? `${asesorAutenticado?.adherencia_pct ?? '--'}%`
                : metricas.filter((m) => m.nivel_alerta === 'Crítico').length}
            </p>
          </div>
        </section>

        {/* VISTA ASESOR (Bloqueada únicamente al asesor autenticado) */}
        {sesion.rol === 'Asesor' && asesorAutenticado && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={actualizarEstadoAsesor}
                className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white">
                    Mi Ficha y Estado WFM en Tiempo Real
                  </h2>
                  <span className="flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-400">
                    <Lock className="h-3 w-3 text-indigo-400" />
                    Perfil verificado
                  </span>
                </div>

                {/* Tarjeta fija del asesor (sin selector para cambiar a otros) */}
                <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/90 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {asesorAutenticado.nombre}
                      </p>
                      <p className="flex items-center gap-1.5 text-xs text-slate-400">
                        <Briefcase className="h-3.5 w-3.5 text-indigo-400" />
                        {asesorAutenticado.campana}
                      </p>
                    </div>
                    <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-right">
                      <span className="block text-[10px] uppercase tracking-wider text-indigo-300">
                        Turno Programado
                      </span>
                      <span className="text-xs font-semibold text-white">
                        {asesorAutenticado.turno}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-1 text-xs">
                    <div>
                      <span className="text-slate-400">Estado actual</span>
                      <p className="mt-0.5 font-semibold text-indigo-300">
                        {asesorAutenticado.estado_wfm}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">TMO</span>
                      <p className="mt-0.5 font-semibold text-white">
                        {asesorAutenticado.tmo_segundos}s
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Adherencia</span>
                      <p className="mt-0.5 font-semibold text-emerald-300">
                        {asesorAutenticado.adherencia_pct}%
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Cambiar mi estado a</label>
                  <select
                    value={nuevoEstado}
                    onChange={(e) => setNuevoEstado(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                  >
                    {ESTADOS_WFM.map((est) => (
                      <option key={est} value={est}>
                        {est}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
                >
                  Actualizar Mi Estado WFM
                </button>
              </form>

              <form
                onSubmit={crearSolicitud}
                className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
              >
                <h2 className="text-base font-semibold text-white">Nueva Solicitud de Gestión</h2>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs text-slate-400">Tipo de solicitud</label>
                    <select
                      value={tipoSolicitud}
                      onChange={(e) => setTipoSolicitud(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                    >
                      {TIPOS_SOLICITUD.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs text-slate-400">Franja / Horario</label>
                    <input
                      type="text"
                      value={franjaSolicitada}
                      onChange={(e) => setFranjaSolicitada(e.target.value)}
                      placeholder="Ej: 14:00 - 14:15"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">Motivo o detalle</label>
                  <textarea
                    rows={3}
                    value={detalleSolicitud}
                    onChange={(e) => setDetalleSolicitud(e.target.value)}
                    placeholder="Describe brevemente el requerimiento para tu supervisor y WFM..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-500"
                >
                  <Send className="h-4 w-4" />
                  Enviar Solicitud
                </button>
              </form>
            </div>

            {/* Historial exclusivo de solicitudes del asesor autenticado */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
              <h2 className="mb-4 text-base font-semibold text-white">
                Mis Solicitudes Recientes
              </h2>
              {solicitudesDelAsesor.length === 0 ? (
                <p className="text-sm text-slate-400">
                  Aún no has enviado solicitudes de gestión en este turno.
                </p>
              ) : (
                <div className="space-y-3">
                  {solicitudesDelAsesor.map((sol) => (
                    <div
                      key={sol.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-white">{sol.tipo_solicitud}</span>
                          <span className="text-xs text-indigo-300">({sol.franja_solicitada})</span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs ${badgeEstado(sol.estado)}`}
                          >
                            {sol.estado}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-300">{sol.detalle}</p>
                        {sol.observacion_resolucion && (
                          <p className="mt-1 text-xs text-slate-400">
                            Respuesta: {sol.observacion_resolucion}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* VISTA SUPERVISOR */}
        {sesion.rol === 'Supervisor' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
              <h2 className="mb-4 text-base font-semibold text-white">
                Equipo en Operación (Estado WFM y Adherencia)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="py-2.5 pr-4">Asesor</th>
                      <th className="py-2.5 pr-4">Usuario Acceso</th>
                      <th className="py-2.5 pr-4">Campaña</th>
                      <th className="py-2.5 pr-4">Turno</th>
                      <th className="py-2.5 pr-4">Estado WFM</th>
                      <th className="py-2.5 pr-4">TMO</th>
                      <th className="py-2.5">Adherencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {asesores.map((a) => (
                      <tr key={a.id}>
                        <td className="py-3 pr-4 font-medium text-white">{a.nombre}</td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-400">
                          {generarUsuarioAsesor(a.nombre)}
                        </td>
                        <td className="py-3 pr-4 text-slate-300">{a.campana}</td>
                        <td className="py-3 pr-4 text-slate-400">{a.turno}</td>
                        <td className="py-3 pr-4">
                          <span className="rounded-full border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-1 text-xs font-medium text-indigo-300">
                            {a.estado_wfm}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-slate-300">{a.tmo_segundos}s</td>
                        <td className="py-3 font-medium text-emerald-300">{a.adherencia_pct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
              <h2 className="mb-4 text-base font-semibold text-white">
                Bandeja de Solicitudes de Supervisión
              </h2>
              <div className="space-y-3">
                {solicitudes.map((sol) => (
                  <div
                    key={sol.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/80 p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">{sol.asesor_nombre}</span>
                        <span className="text-xs text-slate-400">• {sol.tipo_solicitud}</span>
                        <span className="text-xs text-indigo-300">({sol.franja_solicitada})</span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs ${badgeEstado(sol.estado)}`}
                        >
                          {sol.estado}
                        </span>
                      </div>
                      <p className="text-sm text-slate-300">{sol.detalle}</p>
                      {sol.observacion_resolucion && (
                        <p className="text-xs text-slate-400">Nota: {sol.observacion_resolucion}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() =>
                          resolverSolicitud(
                            sol,
                            'Pendiente Analista WFM',
                            'Validado por Supervisor; escalado a WFM.'
                          )
                        }
                        className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
                      >
                        Escalar a WFM
                      </button>
                      <button
                        onClick={() =>
                          resolverSolicitud(sol, 'Aprobada', 'Aprobado en supervisión.')
                        }
                        className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Aprobar
                      </button>
                      <button
                        onClick={() =>
                          resolverSolicitud(sol, 'Rechazada', 'No viable por cobertura actual.')
                        }
                        className="flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Rechazar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* VISTA ANALISTA WFM */}
        {sesion.rol === 'Analista WFM' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
              <h2 className="mb-4 text-base font-semibold text-white">
                Control Intradía de Intervalos (Pronóstico vs. Real y SLA)
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {metricas.map((m) => (
                  <div
                    key={m.id}
                    className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/80 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{m.intervalo}</span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeAlerta(m.nivel_alerta)}`}
                      >
                        {m.nivel_alerta}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-slate-400">Llamadas (Real/Pron.)</span>
                        <p className="mt-0.5 font-semibold text-white">
                          {m.llamadas_reales} / {m.llamadas_pronosticadas}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">HC (Conect./Prog.)</span>
                        <p className="mt-0.5 font-semibold text-indigo-300">
                          {m.asesores_conectados} / {m.asesores_programados}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400">SLA</span>
                        <p className="mt-0.5 font-semibold text-emerald-300">{m.sla_pct}%</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() => ajustarConectadosIntervalo(m, 1)}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                      >
                        +1 Conectado
                      </button>
                      <button
                        onClick={() => ajustarConectadosIntervalo(m, -1)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                      >
                        -1 Conectado
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
              <h2 className="mb-4 text-base font-semibold text-white">
                Resolución Final WFM de Solicitudes
              </h2>
              <div className="space-y-3">
                {solicitudes.map((sol) => (
                  <div
                    key={sol.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/80 p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">{sol.asesor_nombre}</span>
                        <span className="text-xs text-slate-400">• {sol.tipo_solicitud}</span>
                        <span className="text-xs text-indigo-300">({sol.franja_solicitada})</span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs ${badgeEstado(sol.estado)}`}
                        >
                          {sol.estado}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-300">{sol.detalle}</p>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() =>
                          resolverSolicitud(
                            sol,
                            'Aprobada',
                            'Aprobado por Analista WFM tras validar cobertura.'
                          )
                        }
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                      >
                        Aprobar WFM
                      </button>
                      <button
                        onClick={() =>
                          resolverSolicitud(
                            sol,
                            'Rechazada',
                            'Denegado por impacto en SLA del intervalo.'
                          )
                        }
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
                      >
                        Denegar WFM
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}