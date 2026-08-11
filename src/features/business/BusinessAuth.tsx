import {
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LogIn,
  Mail,
  Send,
  Smartphone,
  UserPlus,
  X,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { businessRequest, postBusiness } from './businessApi';
import type { BusinessUser, PublicBusinessConfig } from './businessTypes';

interface BusinessAuthProps {
  onAuthenticated: (user: BusinessUser) => void;
  onClose: () => void;
  presentation?: 'page' | 'modal';
  reason?: string;
}

type AuthMode = 'login' | 'register';
type AuthMethod = 'email' | 'phone';

interface VerificationResponse {
  challengeId: string;
  expiresAt: string;
  retryAfterSeconds: number;
  developmentCode?: string;
}

function focusableElements(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>(
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
  ));
}

export function BusinessAuth({
  onAuthenticated,
  onClose,
  presentation = 'page',
  reason = '登录后即可继续当前操作',
}: BusinessAuthProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [method, setMethod] = useState<AuthMethod>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [retryAfter, setRetryAfter] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [emailCodeMode, setEmailCodeMode] = useState(false);
  const [emailCodeAvailable, setEmailCodeAvailable] = useState(true);
  const [phoneCodeAvailable, setPhoneCodeAvailable] = useState(true);
  const [passwordRegistrationAvailable, setPasswordRegistrationAvailable] = useState(true);
  const [pending, setPending] = useState(false);
  const [codePending, setCodePending] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLElement>(null);
  const emailId = useId();
  const passwordId = useId();
  const phoneId = useId();
  const codeId = useId();

  useEffect(() => {
    void businessRequest<PublicBusinessConfig>('/api/public/config')
      .then((config) => {
        if (typeof config.emailCodeAvailable === 'boolean') {
          setEmailCodeAvailable(config.emailCodeAvailable);
        }
        if (typeof config.phoneCodeAvailable === 'boolean') {
          setPhoneCodeAvailable(config.phoneCodeAvailable);
        }
        if (typeof config.passwordRegistrationAvailable === 'boolean') {
          setPasswordRegistrationAvailable(config.passwordRegistrationAvailable);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (mode === 'register' && method === 'email' && !passwordRegistrationAvailable) {
      setEmailCodeMode(true);
    }
  }, [method, mode, passwordRegistrationAvailable]);

  useEffect(() => {
    if (retryAfter <= 0) return undefined;
    const timer = window.setInterval(() => {
      setRetryAfter((value) => Math.max(0, value - 1));
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [retryAfter]);

  useEffect(() => {
    if (presentation !== 'modal') return undefined;
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => focusableElements(dialog ?? document.body)[0]?.focus(), 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = focusableElements(dialog);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, presentation]);

  const resetVerification = () => {
    setCode('');
    setChallengeId('');
    setDevelopmentCode('');
    setRetryAfter(0);
    setError('');
  };

  const changeMode = (next: AuthMode) => {
    setMode(next);
    if (next === 'register' && !passwordRegistrationAvailable) setEmailCodeMode(true);
    resetVerification();
  };

  const changeMethod = (next: AuthMethod) => {
    setMethod(next);
    setEmailCodeMode(next === 'email' && mode === 'register' && !passwordRegistrationAvailable);
    resetVerification();
  };

  const requestVerificationCode = async () => {
    const target = method === 'email' ? email : phone;
    if (!target.trim()) {
      setError(method === 'email' ? '请输入邮箱。' : '请输入手机号码。');
      return;
    }
    setCodePending(true);
    setError('');
    try {
      const response = await postBusiness<VerificationResponse>('/api/auth/code/request', {
        channel: method,
        purpose: mode,
        target,
      });
      setChallengeId(response.challengeId);
      setRetryAfter(response.retryAfterSeconds);
      setDevelopmentCode(response.developmentCode ?? '');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '验证码发送失败。');
    } finally {
      setCodePending(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const usesVerificationCode = method === 'phone' || emailCodeMode;
      const response = !usesVerificationCode
        ? await postBusiness<{ user: BusinessUser }>(`/api/auth/${mode}`, { email, password })
        : await postBusiness<{ user: BusinessUser }>('/api/auth/code/verify', { challengeId, code });
      onAuthenticated(response.user);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '登录失败，请稍后重试。');
    } finally {
      setPending(false);
    }
  };

  const content = (
    <section
      className={`business-auth-panel business-auth-panel--${presentation}`}
      aria-labelledby="business-auth-title"
      aria-describedby="business-auth-reason"
      aria-modal={presentation === 'modal' ? 'true' : undefined}
      role={presentation === 'modal' ? 'dialog' : undefined}
      ref={dialogRef}
    >
      {presentation === 'modal' ? (
        <button className="business-auth-close" type="button" onClick={onClose} aria-label="关闭登录窗口">
          <X aria-hidden="true" />
        </button>
      ) : null}
      <div className="business-auth-mark" aria-hidden="true"><KeyRound /></div>
      <p className="business-eyebrow">CANVAS 账户</p>
      <h1 id="business-auth-title">{mode === 'login' ? '登录账户' : '创建账户'}</h1>
      <p className="business-auth-copy" id="business-auth-reason">{reason}</p>

      <div className="business-segmented" role="tablist" aria-label="登录或注册">
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'is-active' : ''} onClick={() => changeMode('login')}>
          登录
        </button>
        <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'is-active' : ''} onClick={() => changeMode('register')}>
          注册
        </button>
      </div>

      <div className="business-auth-methods" role="tablist" aria-label="账户方式">
        <button type="button" role="tab" aria-selected={method === 'email'} className={method === 'email' ? 'is-active' : ''} onClick={() => changeMethod('email')}>
          <Mail aria-hidden="true" />邮箱
        </button>
        <button type="button" role="tab" aria-selected={method === 'phone'} className={method === 'phone' ? 'is-active' : ''} onClick={() => changeMethod('phone')}>
          <Smartphone aria-hidden="true" />手机号
        </button>
      </div>

      <form className="business-auth-form" onSubmit={(event) => void submit(event)} noValidate>
        {method === 'email' ? (
          <>
            <label htmlFor={emailId}><span>邮箱</span></label>
            <input
              id={emailId}
              autoComplete="email"
              inputMode="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
              required
            />
            {emailCodeMode ? (
              <>
                <label htmlFor={codeId}><span>验证码</span></label>
                <div className="business-auth-code-field">
                  <input id={codeId} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6 位验证码" required />
                  <button type="button" disabled={!emailCodeAvailable || codePending || retryAfter > 0} onClick={() => void requestVerificationCode()}>
                    {codePending ? <LoaderCircle className="is-spinning" aria-hidden="true" /> : <Send aria-hidden="true" />}
                    {retryAfter > 0 ? `${retryAfter}s` : '获取验证码'}
                  </button>
                </div>
                {!emailCodeAvailable ? <p className="business-auth-helper">邮件验证服务尚未配置。</p> : null}
                {developmentCode ? <p className="business-auth-development-code">本地验证码：<strong>{developmentCode}</strong></p> : null}
              </>
            ) : (
              <>
                <label htmlFor={passwordId}><span>密码</span></label>
                <div className="business-auth-password-field">
                  <input
                    id={passwordId}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    type={showPassword ? 'text' : 'password'}
                    minLength={8}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="至少 8 位"
                    required
                  />
                  <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? '隐藏密码' : '显示密码'}>
                    {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </button>
                </div>
              </>
            )}
            {mode === 'login' || passwordRegistrationAvailable ? (
              <button className="business-auth-alternate" type="button" onClick={() => { setEmailCodeMode((value) => !value); resetVerification(); }}>
                {emailCodeMode ? '使用密码' : '使用邮箱验证码'}
              </button>
            ) : (
              <p className="business-auth-helper">为保护账户安全，注册必须先验证邮箱所有权。</p>
            )}
          </>
        ) : (
          <>
            <label htmlFor={phoneId}><span>手机号码</span></label>
            <input
              id={phoneId}
              autoComplete="tel"
              inputMode="tel"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+86 138 0000 0000"
              required
            />
            <label htmlFor={codeId}><span>验证码</span></label>
            <div className="business-auth-code-field">
              <input
                id={codeId}
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6 位验证码"
                required
              />
              <button type="button" disabled={!phoneCodeAvailable || codePending || retryAfter > 0} onClick={() => void requestVerificationCode()}>
                {codePending ? <LoaderCircle className="is-spinning" aria-hidden="true" /> : <Send aria-hidden="true" />}
                {retryAfter > 0 ? `${retryAfter}s` : '获取验证码'}
              </button>
            </div>
            {!phoneCodeAvailable ? <p className="business-auth-helper">短信服务将在生产环境配置后开放。</p> : null}
            {developmentCode ? <p className="business-auth-development-code">本地验证码：<strong>{developmentCode}</strong></p> : null}
          </>
        )}

        {error ? <p className="business-form-error" role="alert">{error}</p> : null}
        <button
          className="business-primary-button business-auth-submit"
          type="submit"
          disabled={pending || (method === 'email' && !email) || (method === 'email' && !emailCodeMode && password.length < 8) || ((method === 'phone' || emailCodeMode) && (!challengeId || code.length !== 6))}
        >
          {pending ? <LoaderCircle className="is-spinning" aria-hidden="true" /> : mode === 'login' ? <LogIn aria-hidden="true" /> : <UserPlus aria-hidden="true" />}
          {pending ? '处理中...' : mode === 'login' ? '登录账户' : '创建账户'}
        </button>
      </form>
    </section>
  );

  if (presentation === 'modal') {
    return (
      <div className="business-auth-backdrop" data-auth-public="true" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}>
        {content}
      </div>
    );
  }

  return (
    <main className="business-auth-page" data-auth-public="true">
      <button className="business-back-button" type="button" onClick={onClose}>返回工作台</button>
      {content as ReactNode}
    </main>
  );
}
