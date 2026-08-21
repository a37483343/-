import type { BusinessUser } from './businessTypes';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export function isLocalBusinessRuntime() {
  if (import.meta.env.VITE_ENFORCE_BUSINESS_AUTH === 'true') return false;
  if (import.meta.env.DEV) return true;
  if (typeof window === 'undefined') return false;
  return window.location.protocol === 'file:' || LOCAL_HOSTS.has(window.location.hostname);
}

export function createLocalBusinessUser(): BusinessUser {
  return {
    id: 'local-canvas-admin',
    email: 'admin@canvas.local',
    phone: null,
    displayName: '本地管理员',
    loginMethods: ['email'],
    hasPassword: false,
    passwordResetAllowed: false,
    role: 'admin',
    status: 'active',
    lastLoginAt: null,
    createdAt: '1970-01-01T00:00:00.000Z',
  };
}
