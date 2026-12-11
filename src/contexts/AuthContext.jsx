import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase, authHelpers } from '../lib/supabase'
import { vaciarCache } from '../lib/cachePanel'

const AuthContext = createContext({})

// ¿Estamos volviendo de Google? (code de PKCE o token en el hash)
const volviendoDeOAuth = () =>
  typeof window !== 'undefined' &&
  (/[?&]code=/.test(window.location.search) || /access_token=/.test(window.location.hash))

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  // Si venimos de OAuth, arrancamos "cargando" hasta que Supabase procese el code
  // y dispare onAuthStateChange. Así ninguna ruta redirige antes de tiempo.
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let listo = false

    authHelpers.getSession().then(({ session }) => {
      setUser(session?.user ?? null)
      // Si hay una vuelta de OAuth en curso y todavía no hay sesión, esperamos
      // al evento SIGNED_IN en vez de mostrar el login.
      if (!(volviendoDeOAuth() && !session)) {
        listo = true
        setLoading(false)
      }
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null)
        listo = true
        setLoading(false)
      }
    )

    // Red de seguridad: si el OAuth nunca resuelve, no dejamos la pantalla colgada.
    const t = setTimeout(() => { if (!listo) setLoading(false) }, 4000)

    return () => { subscription.unsubscribe(); clearTimeout(t) }
  }, [])

  // ¿Es admin? Se lo pregunto a la base con es_admin(), la misma función que
  // decide las políticas RLS: así el panel y la base no pueden discrepar y el
  // email del admin no viaja en el JS público (una lista acá, o una VITE_,
  // termina igual en el bundle que baja cualquiera).
  // El resultado queda atado al id del usuario: mientras no hay respuesta para
  // ESTE usuario, el panel sigue "cargando" (no parpadea el "sin acceso" ni
  // entra nadie). Un error no da acceso: se muestra y se puede reintentar.
  // Esto es solo la puerta visual; lo que protege los datos sigue siendo RLS.
  const [permiso, setPermiso] = useState(null) // { id, admin } | { id, error }
  const [intento, setIntento] = useState(0)
  const userId = user?.id ?? null

  useEffect(() => {
    if (!userId) return undefined
    let vigente = true
    const preguntar = async () => {
      try {
        const { data, error } = await supabase.rpc('es_admin')
        if (error) throw error
        if (vigente) setPermiso({ id: userId, admin: data === true })
      } catch (error) {
        console.error('es_admin:', error)
        if (vigente) setPermiso({ id: userId, error: true })
      }
    }
    preguntar()
    return () => { vigente = false }
  }, [userId, intento])

  const permisoDeEste = userId && permiso?.id === userId ? permiso : null
  const verificando = !!userId && !permisoDeEste
  const isAdmin = permisoDeEste?.admin === true
  const errorPermiso = !!permisoDeEste?.error
  const reintentarPermiso = useCallback(() => {
    setPermiso(null)
    setIntento((n) => n + 1)
  }, [])

  const value = {
    user,
    loading: loading || verificando,
    isAdmin,
    errorPermiso,
    reintentarPermiso,
    signInWithGoogle: authHelpers.signInWithGoogle,
    signOut: async () => { vaciarCache(); return authHelpers.signOut() },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return context
}
