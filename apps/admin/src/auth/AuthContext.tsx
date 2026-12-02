import { createContext, useContext } from 'react';
import type { AdminRole } from '@platform/shared';

export interface AdminSession {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  twoFactorEnabled: boolean;
  sessionToken: string;
}

interface AdminContextValue {
  admin: AdminSession;
  signOut: () => Promise<void>;
}

export const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used inside <AuthGate>');
  return ctx;
}
