import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { BusinessApiError, businessRequest, postBusiness } from './businessApi';
import { createLocalBusinessUser, isLocalBusinessRuntime } from './localBusinessRuntime';
import type { BusinessUser } from './businessTypes';

const LazyBusinessAuth = lazy(async () => {
  const module = await import('./BusinessAuth');
  return { default: module.BusinessAuth };
});

interface OpenAuthOptions {
  reason?: string;
  afterAuthenticated?: () => void;
}

interface BusinessAuthContextValue {
  user: BusinessUser | null;
  ready: boolean;
  authOpen: boolean;
  openAuth: (options?: OpenAuthOptions) => void;
  closeAuth: () => void;
  acceptAuthenticatedUser: (user: BusinessUser) => void;
  refreshUser: () => Promise<BusinessUser | null>;
  logout: () => Promise<void>;
}

const BusinessAuthContext = createContext<BusinessAuthContextValue | null>(null);
const IS_CANVAS_PERFORMANCE_HARNESS = import.meta.env.VITE_CANVAS_PERF === '1';
const IS_LOCAL_BUSINESS_BYPASS = isLocalBusinessRuntime();

function isPrimaryInteraction(event: PointerEvent | MouseEvent) {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.altKey;
}

export function BusinessAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<BusinessUser | null>(null);
  const [ready, setReady] = useState(IS_CANVAS_PERFORMANCE_HARNESS);
  const [authOpen, setAuthOpen] = useState(false);
  const [authReason, setAuthReason] = useState('登录后即可继续使用画布与生成能力');
  const userRef = useRef<BusinessUser | null>(null);
  const authOpenRef = useRef(false);
  const pendingActionRef = useRef<(() => void) | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const applyUser = useCallback((nextUser: BusinessUser | null) => {
    userRef.current = nextUser;
    setUser(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    if (IS_CANVAS_PERFORMANCE_HARNESS) {
      applyUser(null);
      setReady(true);
      return null;
    }
    if (IS_LOCAL_BUSINESS_BYPASS) {
      try {
        const response = await postBusiness<{ user: BusinessUser }>('/api/auth/local-session');
        applyUser(response.user);
        return response.user;
      } catch {
        const localUser = createLocalBusinessUser();
        applyUser(localUser);
        return localUser;
      } finally {
        setReady(true);
      }
    }
    try {
      const response = await businessRequest<{ user: BusinessUser }>('/api/auth/me');
      applyUser(response.user);
      return response.user;
    } catch (error) {
      if (error instanceof BusinessApiError && error.status === 401) {
        applyUser(null);
        return null;
      }
      applyUser(null);
      return null;
    } finally {
      setReady(true);
    }
  }, [applyUser]);

  useEffect(() => {
    if (IS_CANVAS_PERFORMANCE_HARNESS) return;
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    document.documentElement.dataset.businessAuthState = ready
      ? user ? 'authenticated' : 'anonymous'
      : 'loading';
    return () => {
      delete document.documentElement.dataset.businessAuthState;
    };
  }, [ready, user]);

  const openAuth = useCallback((options: OpenAuthOptions = {}) => {
    if (IS_LOCAL_BUSINESS_BYPASS) {
      options.afterAuthenticated?.();
      return;
    }
    if (userRef.current) {
      options.afterAuthenticated?.();
      return;
    }
    pendingActionRef.current = options.afterAuthenticated ?? null;
    returnFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setAuthReason(options.reason ?? '登录后即可继续使用画布与生成能力');
    authOpenRef.current = true;
    setAuthOpen(true);
  }, []);

  const closeAuth = useCallback(() => {
    authOpenRef.current = false;
    pendingActionRef.current = null;
    setAuthOpen(false);
    window.setTimeout(() => returnFocusRef.current?.focus(), 0);
  }, []);

  const acceptAuthenticatedUser = useCallback((nextUser: BusinessUser) => {
    applyUser(nextUser);
    authOpenRef.current = false;
    setAuthOpen(false);
    const pendingAction = pendingActionRef.current;
    pendingActionRef.current = null;
    window.setTimeout(() => pendingAction?.(), 0);
  }, [applyUser]);

  const logout = useCallback(async () => {
    if (IS_LOCAL_BUSINESS_BYPASS) {
      await refreshUser();
      return;
    }
    await postBusiness('/api/auth/logout');
    applyUser(null);
  }, [applyUser, refreshUser]);

  useEffect(() => {
    if (IS_CANVAS_PERFORMANCE_HARNESS || IS_LOCAL_BUSINESS_BYPASS) return;
    const intercept = (event: PointerEvent | MouseEvent) => {
      if (!ready || userRef.current || !isPrimaryInteraction(event)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-auth-public="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      if (authOpenRef.current) return;

      const clickable = target?.closest<HTMLElement>(
        'button, a[href], input, select, textarea, [role="button"], [role="tab"], [tabindex]',
      );
      openAuth({
        reason: '请先登录，再继续当前操作',
        afterAuthenticated: clickable && clickable.isConnected
          ? () => clickable.click()
          : undefined,
      });
    };
    document.addEventListener('pointerdown', intercept, true);
    document.addEventListener('click', intercept, true);
    return () => {
      document.removeEventListener('pointerdown', intercept, true);
      document.removeEventListener('click', intercept, true);
    };
  }, [openAuth, ready]);

  const value = useMemo<BusinessAuthContextValue>(() => ({
    user,
    ready,
    authOpen,
    openAuth,
    closeAuth,
    acceptAuthenticatedUser,
    refreshUser,
    logout,
  }), [
    acceptAuthenticatedUser,
    authOpen,
    closeAuth,
    logout,
    openAuth,
    ready,
    refreshUser,
    user,
  ]);

  return (
    <BusinessAuthContext.Provider value={value}>
      {children}
      {authOpen ? (
        <Suspense fallback={<div className="business-auth-backdrop business-auth-backdrop--loading" data-auth-public="true" aria-busy="true"><span>正在打开登录...</span></div>}>
          <LazyBusinessAuth
            presentation="modal"
            reason={authReason}
            onAuthenticated={acceptAuthenticatedUser}
            onClose={closeAuth}
          />
        </Suspense>
      ) : null}
    </BusinessAuthContext.Provider>
  );
}

export function useBusinessAuth() {
  const context = useContext(BusinessAuthContext);
  if (!context) throw new Error('useBusinessAuth must be used inside BusinessAuthProvider.');
  return context;
}
