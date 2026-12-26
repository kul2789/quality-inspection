import type { UserDto } from '@qi/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiFetch, setApiUser } from '../api/client';

const STORAGE_KEY = 'qi.userId';

interface CurrentUserState {
  users: UserDto[];
  user: UserDto | null;
  selectUser: (id: string) => void;
}

const CurrentUserContext = createContext<CurrentUserState | null>(null);

function readStoredId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Demo-only "login": pick one of the seeded users. The API enforces what each role may do. */
export function CurrentUserProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { data: users = [] } = useQuery({
    queryKey: ['users'],
    queryFn: () => apiFetch<UserDto[]>('/api/users'),
  });
  const [selectedId, setSelectedId] = useState<string | null>(readStoredId);

  const user = users.find((u) => u.id === selectedId) ?? users[0] ?? null;
  // Set synchronously so the very first data request already carries the header.
  setApiUser(user?.id ?? null);

  useEffect(() => {
    try {
      if (user) localStorage.setItem(STORAGE_KEY, user.id);
    } catch {
      // storage unavailable: selection just isn't remembered
    }
  }, [user]);

  const selectUser = (id: string) => {
    setSelectedId(id);
    setApiUser(id);
    // Everything except the user list may differ per user.
    void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'users' });
  };

  return (
    <CurrentUserContext.Provider value={{ users, user, selectUser }}>
      {children}
    </CurrentUserContext.Provider>
  );
}

export function useCurrentUser(): CurrentUserState {
  const ctx = useContext(CurrentUserContext);
  if (!ctx) throw new Error('useCurrentUser must be used inside CurrentUserProvider');
  return ctx;
}
