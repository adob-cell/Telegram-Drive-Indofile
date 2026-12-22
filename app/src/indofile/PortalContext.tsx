import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  getMachineHwid, portalPost, PortalApiError,
  type CatalogItem, type CategoryNode, type Credentials, type PortalUser, type ServerConfig,
} from './api';

export interface PortalSession {
  user: PortalUser;
  serverConfig: ServerConfig;
  catalog: CatalogItem[];
  categories: CategoryNode[];
}

export interface RegisterForm {
  nama: string;
  konter: string;
  whatsapp: string;
  kota: string;
  telegram_user: string;
  username: string;
  password: string;
  paket: string;
}

function normalizeConfig(config: ServerConfig): ServerConfig {
  const raw: Partial<Record<string, unknown>> = config?.channels ?? {};
  const channels: ServerConfig['channels'] = {
    VIVO: String(raw.VIVO ?? '').trim(),
    OPPO: String(raw.OPPO ?? '').trim(),
    XIAOMI: String(raw.XIAOMI ?? '').trim(),
    SAMSUNG: String(raw.SAMSUNG ?? '').trim(),
  };
  return {
    api_id: String(config?.api_id ?? '').trim(),
    api_hash: String(config?.api_hash ?? '').trim(),
    admin_wa: String(config?.admin_wa ?? '').trim(),
    channels,
  };
}

interface PortalContextValue {
  hwid: string | null;
  hwidError: string | null;
  session: PortalSession | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  register: (form: RegisterForm) => Promise<{ adminWa: string }>;
  /** Authenticated call: username, password and HWID are attached automatically. */
  call: <T extends object>(action: string, extra?: Record<string, unknown>) => Promise<T>;
  refreshCatalog: (catalog?: CatalogItem[]) => Promise<void>;
  setQuota: (used: number, limit?: number) => void;
  setCategories: (categories: CategoryNode[]) => void;
}

const PortalContext = createContext<PortalContextValue | null>(null);

export function PortalProvider({ children }: { children: ReactNode }) {
  const [hwid, setHwid] = useState<string | null>(null);
  const [hwidError, setHwidError] = useState<string | null>(null);
  const [session, setSession] = useState<PortalSession | null>(null);
  // The password lives only in memory for the lifetime of the login.
  const credentialsRef = useRef<Credentials | null>(null);

  useEffect(() => {
    let cancelled = false;
    getMachineHwid()
      .then(value => { if (!cancelled) setHwid(value); })
      .catch(error => { if (!cancelled) setHwidError(String(error)); });
    return () => { cancelled = true; };
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    if (!hwid) throw new PortalApiError('MISSING_HWID', 'HWID perangkat tidak terbaca.');
    const credentials: Credentials = { username: username.trim(), password, hwid };
    const reply = await portalPost<{ user: PortalUser; server_config: ServerConfig; catalog: CatalogItem[]; categories: CategoryNode[] }>({
      action: 'login',
      ...credentials,
    });
    credentialsRef.current = credentials;
    setSession({ user: reply.user, serverConfig: normalizeConfig(reply.server_config), catalog: reply.catalog ?? [], categories: reply.categories ?? [] });
  }, [hwid]);

  const logout = useCallback(() => {
    credentialsRef.current = null;
    setSession(null);
  }, []);

  const register = useCallback(async (form: RegisterForm) => {
    if (!hwid) throw new PortalApiError('MISSING_HWID', 'HWID perangkat tidak terbaca.');
    const reply = await portalPost<{ admin_wa?: string }>({ action: 'register', ...form, hwid });
    return { adminWa: reply.admin_wa ?? '' };
  }, [hwid]);

  const call = useCallback(async <T extends object>(action: string, extra: Record<string, unknown> = {}) => {
    const credentials = credentialsRef.current;
    if (!credentials) throw new PortalApiError('NOT_LOGGED_IN', 'Sesi berakhir, silakan masuk kembali.');
    return portalPost<T>({ action, ...extra, ...credentials }) as Promise<T>;
  }, []);

  const refreshCatalog = useCallback(async (catalog?: CatalogItem[]) => {
    if (catalog) {
      setSession(previous => previous ? { ...previous, catalog } : previous);
      return;
    }
    const reply = await call<{ user: PortalUser; server_config: ServerConfig; catalog: CatalogItem[]; categories: CategoryNode[] }>('login');
    setSession({ user: reply.user, serverConfig: normalizeConfig(reply.server_config), catalog: reply.catalog ?? [], categories: reply.categories ?? [] });
  }, [call]);

  const setQuota = useCallback((used: number, limit?: number) => {
    setSession(previous => previous
      ? { ...previous, user: { ...previous.user, quota_used_gb: used, quota_limit_gb: limit ?? previous.user.quota_limit_gb } }
      : previous);
  }, []);

  const setCategories = useCallback((categories: CategoryNode[]) => {
    setSession(previous => previous ? { ...previous, categories } : previous);
  }, []);

  const value = useMemo<PortalContextValue>(() => ({
    hwid, hwidError, session, login, logout, register, call, refreshCatalog, setQuota, setCategories,
  }), [hwid, hwidError, session, login, logout, register, call, refreshCatalog, setQuota, setCategories]);

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal(): PortalContextValue {
  const value = useContext(PortalContext);
  if (!value) throw new Error('usePortal must be used inside PortalProvider');
  return value;
}
