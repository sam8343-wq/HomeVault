import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';

import { supabase } from '@/lib/supabase';

export type Household = {
  id: string;
  name: string;
  join_code: string;
};

type AuthContextValue = {
  session: Session | null;
  authLoading: boolean;
  authError: string | null;
  households: Household[];
  currentHousehold: Household | null;
  householdsLoading: boolean;
  householdError: string | null;
  refreshHouseholds: (preferredId?: string | null) => Promise<Household[]>;
  selectHousehold: (householdId: string) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [householdsLoadedForUserId, setHouseholdsLoadedForUserId] = useState<string | null>(null);
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string | null>(null);
  const [householdError, setHouseholdError] = useState<string | null>(null);
  const userIdRef = useRef<string | null>(null);
  const requestedUserIdRef = useRef<string | null>(null);
  const userId = session?.user.id ?? null;

  const loadHouseholdsForUser = useCallback(
    async (targetUserId: string, preferredId?: string | null) => {
      const { data, error } = await supabase
        .from('households')
        .select('id, name, join_code')
        .order('name');

      if (userIdRef.current !== targetUserId) return [];
      if (error) {
        setHouseholdError(error.message);
        setHouseholdsLoadedForUserId(targetUserId);
        return [];
      }

      const rows = (data ?? []) as Household[];
      setHouseholds(rows);
      setHouseholdError(null);
      setHouseholdsLoadedForUserId(targetUserId);
      setSelectedHouseholdId((currentId) => {
        const wantedId = preferredId ?? currentId;
        if (wantedId && rows.some((household) => household.id === wantedId)) {
          return wantedId;
        }
        return rows[0]?.id ?? null;
      });
      return rows;
    },
    []
  );

  const requestHouseholdsForUser = useCallback(
    (targetUserId: string) => {
      if (requestedUserIdRef.current === targetUserId) return;
      requestedUserIdRef.current = targetUserId;
      void loadHouseholdsForUser(targetUserId);
    },
    [loadHouseholdsForUser]
  );

  const refreshHouseholds = useCallback(
    async (preferredId?: string | null) => {
      if (!userId) return [];
      return loadHouseholdsForUser(userId, preferredId);
    },
    [loadHouseholdsForUser, userId]
  );

  useEffect(() => {
    let mounted = true;

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) setAuthError(error.message);
      const initialUserId = data.session?.user.id ?? null;
      userIdRef.current = initialUserId;
      setSession(data.session);
      setAuthLoading(false);
      if (initialUserId) requestHouseholdsForUser(initialUserId);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const nextUserId = nextSession?.user.id ?? null;
      if (userIdRef.current !== nextUserId) {
        setHouseholds([]);
        setHouseholdsLoadedForUserId(null);
        setSelectedHouseholdId(null);
        setHouseholdError(null);
        requestedUserIdRef.current = null;
      }
      userIdRef.current = nextUserId;
      setSession(nextSession);
      setAuthError(null);
      setAuthLoading(false);
      if (nextUserId) requestHouseholdsForUser(nextUserId);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [requestHouseholdsForUser]);

  const visibleHouseholds = useMemo(
    () => (householdsLoadedForUserId === userId ? households : []),
    [householdsLoadedForUserId, households, userId]
  );
  const householdsLoading = Boolean(userId) && householdsLoadedForUserId !== userId;
  const currentHousehold = useMemo(
    () => visibleHouseholds.find((household) => household.id === selectedHouseholdId) ?? null,
    [visibleHouseholds, selectedHouseholdId]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      authLoading,
      authError,
      households: visibleHouseholds,
      currentHousehold,
      householdsLoading,
      householdError,
      refreshHouseholds,
      selectHousehold: setSelectedHouseholdId,
    }),
    [
      session,
      authLoading,
      authError,
      visibleHouseholds,
      currentHousehold,
      householdsLoading,
      householdError,
      refreshHouseholds,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return value;
}
