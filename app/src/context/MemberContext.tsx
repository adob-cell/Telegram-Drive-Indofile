import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
    apiCall, fetchTelegramConfig, getHwid, getSession, setSession, subscribeSession,
    type MemberSession, type QuotaInfo, type TelegramServerConfig,
} from '../config/serverApi';

interface MemberContextValue {
    session: MemberSession | null;
    hwid: string;
    hwidError: string | null;
    telegram: TelegramServerConfig | null;
    login: (username: string, password: string) => Promise<void>;
    logout: () => void;
    refreshQuota: () => Promise<void>;
}

const MemberContext = createContext<MemberContextValue | null>(null);

export function MemberProvider({ children }: { children: ReactNode }) {
    const session = useSyncExternalStore(subscribeSession, getSession, getSession);
    const [hwid, setHwid] = useState('');
    const [hwidError, setHwidError] = useState<string | null>(null);
    const [telegram, setTelegram] = useState<TelegramServerConfig | null>(null);

    useEffect(() => {
        let cancelled = false;
        getHwid()
            .then(value => { if (!cancelled) setHwid(value); })
            .catch(error => { if (!cancelled) setHwidError(String(error).replace(/^\[[A-Z_]+\]\s*/, '')); });
        return () => { cancelled = true; };
    }, []);

    const login = useCallback(async (username: string, password: string) => {
        if (!hwid) throw new Error('HWID PC belum terbaca.');
        const reply = await apiCall<{
            token: string; role: 'ADMIN' | 'MEMBER'; nama: string; paket: string; expired: string; quota: QuotaInfo;
        }>('login', { username, password, hwid }, false);
        setSession({
            token: reply.token, username: username.trim().toLowerCase(), hwid, role: reply.role,
            nama: reply.nama, paket: reply.paket, expired: reply.expired, quota: reply.quota,
        });
        // Telegram app credentials and channel ids come from the server, never typed by members.
        setTelegram(await fetchTelegramConfig().catch(() => null));
    }, [hwid]);

    const logout = useCallback(() => { setSession(null); setTelegram(null); }, []);

    const refreshQuota = useCallback(async () => {
        const current = getSession();
        if (!current) return;
        const status = await apiCall<{ quota: QuotaInfo }>('status');
        const latest = getSession();
        if (latest) setSession({ ...latest, quota: status.quota });
    }, []);

    const value = useMemo(
        () => ({ session, hwid, hwidError, telegram, login, logout, refreshQuota }),
        [session, hwid, hwidError, telegram, login, logout, refreshQuota],
    );
    return <MemberContext.Provider value={value}>{children}</MemberContext.Provider>;
}

export function useMember(): MemberContextValue {
    const value = useContext(MemberContext);
    if (!value) throw new Error('useMember must be used inside MemberProvider');
    return value;
}
