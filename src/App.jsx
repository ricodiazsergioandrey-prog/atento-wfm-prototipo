import { useEffect, useState } from 'react'
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  Headphones,
  RefreshCw,
  Send,
  ShieldCheck,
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
  const [rol, setRol] = useState('Asesor')
  const [asesores, setAsesores] = useState([])
  const [solicitudes, setSolicitudes] = useState([])
  const [metricas, setMetricas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [mensaje, setMensaje] = useState('')

  // Estado para vista Asesor
  const [asesorActivoId, setAsesorActivoId] = useState('')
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
      if (!asesorActivoId && resAsesores.data.length > 0) {
        setAsesorActivoId(resAsesores.data[0].id)
        setNuevoEstado(resAsesores.data[0].estado_wfm)
      }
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

  const notificar = (texto) => {
    setMensaje(texto)
    setTimeout(() => setMensaje(''), 4000)
  }

  const actualizarEstadoAsesor = async (e) => {
    e.preventDefault()
    if (!asesorActivoId) return

    const { error } = await supabase
      .from('asesores')
      .update({ estado_wfm: nuevoEstado, updated_at: new Date().toISOString() })
      .eq('id', asesorActivoId)

    if (error) {
      notificar(`Error al actualizar estado: ${error.message}`)
    } else {
      notificar(`Estado WFM actualizado a "${nuevoEstado}".`)
    }
  }

  const crearSolicitud = async (e) => {
    e.preventDefault()
    const asesor = asesores.find((a) => a.id === asesorActivoId)
    if (!asesor || !detalleSolicitud.trim()) return

    const { error } = await supabase.from('solicitudes_wfm').insert({
      asesor_id: asesor.id,
      asesor_nombre: asesor.nombre,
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

  const asesorSeleccionado = asesores.find((a) => a.id === asesorActivoId)

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Encabezado */}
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
                Sincronización en tiempo real entre Asesor, Supervisor y Analista WFM
              </p>
            </div>
          </div>

          {/* Selector de Rol */}
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
            {[
              { id: 'Asesor', icon: Headphones },
              { id: 'Supervisor', icon: ShieldCheck },
              { id: 'Analista WFM', icon: BarChart3 },
            ].map(({ id, icon: Icon }) => {
              const activo = rol === id
              return (
                <button
                  key={id}
                  onClick={() => setRol(id)}
                  className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                    activo
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {id}
                </button>
              )
            })}
            <button
              onClick={cargarDatos}
              title="Actualizar datos"
              className="ml-1 rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin' : ''}`} />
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
              <span>Asesores en operación</span>
              <Users className="h-4 w-4 text-indigo-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{asesores.length}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Solicitudes WFM activas</span>
              <Clock className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {solicitudes.filter((s) => s.estado.startsWith('Pendiente')).length}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Intervalos críticos</span>
              <Activity className="h-4 w-4 text-rose-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {metricas.filter((m) => m.nivel_alerta === 'Crítico').length}
            </p>
          </div>
        </section>

        {/* VISTA ASESOR */}
        {rol === 'Asesor' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={actualizarEstadoAsesor}
              className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
            >
              <h2 className="text-base font-semibold text-white">Mi Estado WFM en Tiempo Real</h2>

              <div>
                <label className="mb-1.5 block text-xs text-slate-400">Seleccionar Asesor</label>
                <select
                  value={asesorActivoId}
                  onChange={(e) => {
                    const id = e.target.value
                    setAsesorActivoId(id)
                    const found = asesores.find((a) => a.id === id)
                    if (found) setNuevoEstado(found.estado_wfm)
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                >
                  {asesores.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre} — {a.campana} ({a.turno})
                    </option>
                  ))}
                </select>
              </div>

              {asesorSeleccionado && (
                <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs">
                  <div>
                    <span className="text-slate-400">Estado actual</span>
                    <p className="mt-0.5 font-semibold text-indigo-300">
                      {asesorSeleccionado.estado_wfm}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">TMO</span>
                    <p className="mt-0.5 font-semibold text-white">
                      {asesorSeleccionado.tmo_segundos}s
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Adherencia</span>
                    <p className="mt-0.5 font-semibold text-emerald-300">
                      {asesorSeleccionado.adherencia_pct}%
                    </p>
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs text-slate-400">Cambiar estado a</label>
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
                Actualizar Estado WFM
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
        )}

        {/* VISTA SUPERVISOR */}
        {rol === 'Supervisor' && (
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
        {rol === 'Analista WFM' && (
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