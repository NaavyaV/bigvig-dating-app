import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { Profile } from '../lib/database.types'
import { supabase } from '../lib/supabase'

type AuthState = {
  session: Session | null
  user: User | null
  profile: Profile | null
  loading: boolean
  refreshProfile: () => Promise<Profile | null>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [profileReady, setProfileReady] = useState(false)
  const mountedRef = useRef(true)
  const profileUserIdRef = useRef<string | null>(null)
  const sessionUserIdRef = useRef<string | null>(null)

  const loadProfile = useCallback(async (uid: string) => {
    const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
    if (!mountedRef.current) return null
    if (error) {
      console.error(error)
      setProfile(null)
      profileUserIdRef.current = null
      setProfileReady(true)
      return null
    }
    const next = data as Profile | null
    setProfile(next)
    profileUserIdRef.current = uid
    setProfileReady(true)
    return next
  }, [])

  const refreshProfile = useCallback(async () => {
    const uid = sessionUserIdRef.current
    if (!uid) {
      setProfile(null)
      profileUserIdRef.current = null
      setProfileReady(true)
      return null
    }
    return loadProfile(uid)
  }, [loadProfile])

  useEffect(() => {
    mountedRef.current = true

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (!mountedRef.current) return

      if (event === 'INITIAL_SESSION') {
        if (!next?.user) {
          setSession(null)
          sessionUserIdRef.current = null
          setProfile(null)
          profileUserIdRef.current = null
          setProfileReady(true)
          setAuthReady(true)
          return
        }

        // Local JWT can outlive a dashboard / cascade delete. Confirm the user still exists.
        setTimeout(() => {
          void (async () => {
            const { data, error } = await supabase.auth.getUser()
            if (!mountedRef.current) return
            if (error || !data.user) {
              await supabase.auth.signOut({ scope: 'local' })
              setSession(null)
              sessionUserIdRef.current = null
              setProfile(null)
              profileUserIdRef.current = null
              setProfileReady(true)
              setAuthReady(true)
              return
            }
            setSession(next)
            sessionUserIdRef.current = next.user.id
            setAuthReady(true)
            if (profileUserIdRef.current !== next.user.id) {
              setProfileReady(false)
              void loadProfile(next.user.id)
            }
          })()
        }, 0)
        return
      }

      setSession(next)
      sessionUserIdRef.current = next?.user?.id ?? null
      setAuthReady(true)

      if (!next?.user) {
        setProfile(null)
        profileUserIdRef.current = null
        setProfileReady(true)
        return
      }

      // Tab focus / auto-refresh must not flip loading — that caused infinite spinners.
      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        return
      }

      const uid = next.user.id
      const alreadyLoaded = profileUserIdRef.current === uid

      if (alreadyLoaded) return

      setProfileReady(false)

      // Defer so we don't deadlock the Supabase auth lock inside this callback.
      setTimeout(() => {
        if (!mountedRef.current) return
        void loadProfile(uid)
      }, 0)
    })

    return () => {
      mountedRef.current = false
      sub.subscription.unsubscribe()
    }
  }, [loadProfile])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setProfile(null)
    profileUserIdRef.current = null
    sessionUserIdRef.current = null
    setProfileReady(true)
  }, [])

  const loading = !authReady || (!!session && !profileReady)

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading,
      refreshProfile,
      signOut,
    }),
    [session, profile, loading, refreshProfile, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
