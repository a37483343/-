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
  const [phoneCodeAvailable, setPhoneCodeAvailable] = useState(false);
  const [phoneLoginAvailable, setPhoneLoginAvailable] = useState(false);
  const [phoneRegistrationAvailable, setPhoneRegistrationAvailable] = useState(false);
  const [passwordRegistrationAvailable, setPasswordRegistrationAvailable] = useState(true);
  const [pending, setPending] = useState(false);
  const [codePending, setCodePending] = useState(false);
  const [error, setError] = useState('');
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [pendingMode, setPendingMode] = useState<AuthMode | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const emailId = useId();
  const passwordId = useId();
  const phoneId = useId();
  const codeId = useId();

  const hasRegistrationProgress = mode === 'register'
    && Boolean(email.trim() || password || phone.trim() || code || challengeId);
  const phoneMethodAvailable = mode === 'register' ? phoneRegistrationAvailable : phoneLoginAvailable;
  const selectedMethod: AuthMethod = method === 'phone' && !phoneMethodAvailable ? 'email' : method;

  const requestClose = () => {
    if (hasRegistrationProgress) {
      setPendingMode(null);
      setShowExitConfirm(true);
      return;
    }
    onClose();
  };

  useEffect(() => {
    void businessRequest<PublicBusinessConfig>('/api/public/config')
      .then((config) => {
        if (typeof config.emailCodeAvailable === 'boolean') {
          setEmailCodeAvailable(config.emailCodeAvailable);
        }
        if (typeof config.phoneCodeAvailable === 'boolean') {
          setPhoneCodeAvailable(config.phoneCodeAvailable);
        }
        setPhoneLoginAvailable(config.phoneLoginAvailable ?? config.phoneCodeAvailable ?? false);
        setPhoneRegistrationAvailable(config.phoneRegistrationAvailable ?? false);
        if (typeof config.passwordRegistrationAvailable === 'boolean') {
          setPasswordRegistrationAvailable(config.passwordRegistrationAvailable);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (mode === 'register' && selectedMethod === 'email' && !passwordRegistrationAvailable) {
      setEmailCodeMode(true);
    }
  }, [mode, passwordRegistrationAvailable, selectedMethod]);

  useEffect(() => {
    if (method !== 'phone' || phoneMethodAvailable) return;
    setMethod('email');
    setEmailCodeMode(mode === 'register' && !passwordRegistrationAvailable);
    setCode('');
    setChallengeId('');
    setDevelopmentCode('');
    setRetryAfter(0);
    setError('');
  }, [method, mode, passwordRegistrationAvailable, phoneMethodAvailable]);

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
    const activeContainer = showExitConfirm ? confirmRef.current : dialog;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => focusableElements(activeContainer ?? document.body)[0]?.focus(), 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (showExitConfirm) {
          setPendingMode(null);
          setShowExitConfirm(false);
          return;
        }
        if (mode === 'register' && hasRegistrationProgress) {
          setPendingMode(null);
          setShowExitConfirm(true);
        } else {
          onClose();
        }
        return;
      }
      if (event.key !== 'Tab' || !activeContainer) return;
      const focusable = focusableElements(activeContainer);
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
  }, [hasRegistrationProgress, mode, onClose, presentation, showExitConfirm]);

  const resetVerification = () => {
    setCode('');
    setChallengeId('');
    setDevelopmentCode('');
    setRetryAfter(0);
    setError('');
  };

  const changeMode = (next: AuthMode) => {
    setMode(next);
    const nextPhoneMethodAvailable = next === 'register'
      ? phoneRegistrationAvailable
      : phoneLoginAvailable;
    if (method === 'phone' && !nextPhoneMethodAvailable) {
      setMethod('email');
    }
    if (next === 'register' && !passwordRegistrationAvailable) setEmailCodeMode(true);
    resetVerification();
  };

  const selectMode = (next: AuthMode) => {
    if (next === mode) return;
    if (mode === 'register' && hasRegistrationProgress) {
      setPendingMode(next);
      setShowExitConfirm(true);
      return;
    }
    changeMode(next);
  };

  const discardAndContinue = () => {
    const nextMode = pendingMode;
    setPendingMode(null);
    setShowExitConfirm(false);
    if (nextMode) {
      changeMode(nextMode);
    } else {
      onClose();
    }
  };

  const changeMethod = (next: AuthMethod) => {
    if (next === 'phone' && !phoneMethodAvailable) {
      setError(mode === 'register' ? '当前仅支持使用邮箱注册。' : '手机号登录暂未开放。');
      return;
    }
    setMethod(next);
    setEmailCodeMode(next === 'email' && mode === 'register' && !passwordRegistrationAvailable);
    resetVerification();
  };

  const requestVerificationCode = async () => {
    if (selectedMethod === 'phone' && !phoneMethodAvailable) {
      setError(mode === 'register' ? '当前仅支持使用邮箱注册。' : '手机号登录暂未开放。');
      return;
    }
    const target = selectedMethod === 'email' ? email : phone;
    if (!target.trim()) {
      setError(selectedMethod === 'email' ? '请输入邮箱。' : '请输入手机号码。');
      return;
    }
    setCodePending(true);
    setError('');
    try {
      const response = await postBusiness<VerificationResponse>('/api/auth/code/request', {
        channel: selectedMethod,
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
    if (selectedMethod === 'phone' && !phoneMethodAvailable) {
      setError(mode === 'register' ? '当前仅支持使用邮箱注册。' : '手机号登录暂未开放。');
      return;
    }
    setPending(true);
    setError('');
    try {
      const usesVerificationCode = selectedMethod === 'phone' || emailCodeMode;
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
        <button className="business-auth-close" type="button" onClick={requestClose} aria-label="关闭登录窗口">
          <X aria-hidden="true" />
        </button>
      ) : null}
      <div className="business-auth-mark" aria-hidden="true"><KeyRound /></div>
      <p className="business-eyebrow">CANVAS 账户</p>
      <h1 id="business-auth-title">{mode === 'login' ? '登录账户' : '创建账户'}</h1>
      <p className="business-auth-copy" id="business-auth-reason">{reason}</p>

      <div className="business-segmented" role="tablist" aria-label="登录或注册">
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'is-active' : ''} onClick={() => selectMode('login')}>
          登录
        </button>
        <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'is-active' : ''} onClick={() => selectMode('register')}>
          注册
        </button>
      </div>

      <div
        className="business-auth-methods"
        role="tablist"
        aria-label="账户方式"
        data-single-method={phoneMethodAvailable ? 'false' : 'true'}
      >
        <button type="button" role="tab" aria-selected={selectedMethod === 'email'} className={selectedMethod === 'email' ? 'is-active' : ''} onClick={() => changeMethod('email')}>
          <Mail aria-hidden="true" />邮箱
        </button>
        {phoneMethodAvailable ? (
          <button type="button" role="tab" aria-selected={selectedMethod === 'phone'} className={selectedMethod === 'phone' ? 'is-active' : ''} onClick={() => changeMethod('phone')}>
            <Smartphone aria-hidden="true" />手机号
          </button>
        ) : null}
      </div>

      <form className="business-auth-form" onSubmit={(event) => void submit(event)} noValidate>
        {selectedMethod === 'email' ? (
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
          disabled={pending || (selectedMethod === 'email' && !email) || (selectedMethod === 'email' && !emailCodeMode && password.length < 8) || ((selectedMethod === 'phone' || emailCodeMode) && (!challengeId || code.length !== 6))}
        >
          {pending ? <LoaderCircle className="is-spinning" aria-hidden="true" /> : mode === 'login' ? <LogIn aria-hidden="true" /> : <UserPlus aria-hidden="true" />}
          {pending ? '处理中...' : mode === 'login' ? '登录账户' : '创建账户'}
        </button>
      </form>
      {showExitConfirm ? (
        <div className="business-auth-confirm" role="alertdialog" aria-modal="true" aria-labelledby="business-auth-confirm-title" aria-describedby="business-auth-confirm-copy">
          <div className="business-auth-confirm-card" ref={confirmRef}>
            <p className="business-eyebrow">未完成的注册</p>
            <h2 id="business-auth-confirm-title">确定要离开吗？</h2>
            <p id="business-auth-confirm-copy">已填写的注册信息将被清空，验证码也需要重新获取。</p>
            <div className="business-auth-confirm-actions">
              <button type="button" className="business-secondary-button" onClick={() => { setShowExitConfirm(false); setPendingMode(null); }}>
                继续填写
              </button>
              <button type="button" className="business-primary-button business-auth-confirm-danger" onClick={discardAndContinue}>
                {pendingMode ? '切换并清空' : '退出注册'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );

  if (presentation === 'modal') {
    return (
      <div className="business-auth-backdrop" data-auth-public="true" role="presentation">
        {content}
      </div>
    );
  }

  return (
    <main className="business-auth-page" data-auth-public="true">
      <button className="business-back-button" type="button" onClick={requestClose}>返回工作台</button>
      {content as ReactNode}
    </main>
  );
}
