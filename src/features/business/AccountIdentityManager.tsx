import { BadgeCheck, Link, LoaderCircle, Mail, Send, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { businessRequest, postBusiness } from './businessApi';
import type { BusinessUser, PublicBusinessConfig } from './businessTypes';

interface AccountIdentityManagerProps {
  user: BusinessUser;
  onUserChange: (user: BusinessUser) => void;
}

interface VerificationResponse {
  challengeId: string;
  retryAfterSeconds: number;
  developmentCode?: string;
}

export function AccountIdentityManager({ user, onUserChange }: AccountIdentityManagerProps) {
  const [channel, setChannel] = useState<'email' | 'phone'>(user.phone ? 'email' : 'phone');
  const [target, setTarget] = useState('');
  const [code, setCode] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [retryAfter, setRetryAfter] = useState(0);
  const [availability, setAvailability] = useState({ email: true, phone: true });
  const [pending, setPending] = useState<'request' | 'verify' | ''>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    void businessRequest<PublicBusinessConfig>('/api/public/config').then((config) => {
      setAvailability({
        email: config.emailCodeAvailable !== false,
        phone: config.phoneCodeAvailable !== false,
      });
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (retryAfter <= 0) return undefined;
    const timer = window.setInterval(() => setRetryAfter((value) => Math.max(0, value - 1)), 1_000);
    return () => window.clearInterval(timer);
  }, [retryAfter]);

  const resetDraft = (nextChannel: 'email' | 'phone') => {
    setChannel(nextChannel);
    setTarget('');
    setCode('');
    setChallengeId('');
    setDevelopmentCode('');
    setRetryAfter(0);
    setError('');
    setNotice('');
  };

  const requestCode = async () => {
    setPending('request');
    setError('');
    setNotice('');
    try {
      const response = await postBusiness<VerificationResponse>('/api/auth/code/request', {
        channel,
        purpose: 'bind',
        target,
      });
      setChallengeId(response.challengeId);
      setRetryAfter(response.retryAfterSeconds);
      setDevelopmentCode(response.developmentCode ?? '');
      setNotice('验证码已发送。');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '验证码发送失败。');
    } finally {
      setPending('');
    }
  };

  const verifyCode = async () => {
    setPending('verify');
    setError('');
    setNotice('');
    try {
      const response = await postBusiness<{ user: BusinessUser }>('/api/auth/code/verify', {
        challengeId,
        code,
      });
      onUserChange(response.user);
      setNotice(channel === 'email' ? '邮箱已绑定。' : '手机号已绑定。');
      setTarget('');
      setCode('');
      setChallengeId('');
      setDevelopmentCode('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '绑定失败。');
    } finally {
      setPending('');
    }
  };

  const canBindEmail = !user.email;
  const canBindPhone = !user.phone;

  return (
    <div className="business-identity-manager">
      <div className="business-identity-list" aria-label="已验证登录方式">
        <div>
          <span><Mail aria-hidden="true" />邮箱</span>
          <strong>{user.email ?? '未绑定'}</strong>
          {user.email ? <BadgeCheck aria-label="已验证" /> : null}
        </div>
        <div>
          <span><Smartphone aria-hidden="true" />手机号</span>
          <strong>{user.phone ?? '未绑定'}</strong>
          {user.phone ? <BadgeCheck aria-label="已验证" /> : null}
        </div>
      </div>

      {canBindEmail || canBindPhone ? (
        <div className="business-identity-bind">
          {canBindEmail && canBindPhone ? (
            <div className="business-auth-methods" role="tablist" aria-label="绑定方式">
              <button type="button" role="tab" aria-selected={channel === 'email'} className={channel === 'email' ? 'is-active' : ''} onClick={() => resetDraft('email')}><Mail aria-hidden="true" />邮箱</button>
              <button type="button" role="tab" aria-selected={channel === 'phone'} className={channel === 'phone' ? 'is-active' : ''} onClick={() => resetDraft('phone')}><Smartphone aria-hidden="true" />手机号</button>
            </div>
          ) : null}
          <label htmlFor="business-identity-target">{channel === 'email' ? '新邮箱' : '新手机号'}</label>
          <div className="business-identity-request-row">
            <input
              id="business-identity-target"
              type={channel === 'email' ? 'email' : 'tel'}
              inputMode={channel === 'email' ? 'email' : 'tel'}
              autoComplete={channel === 'email' ? 'email' : 'tel'}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              placeholder={channel === 'email' ? 'name@example.com' : '+86 138 0000 0000'}
            />
            <button type="button" disabled={!availability[channel] || !target.trim() || pending === 'request' || retryAfter > 0} onClick={() => void requestCode()}>
              {pending === 'request' ? <LoaderCircle className="is-spinning" aria-hidden="true" /> : <Send aria-hidden="true" />}
              {retryAfter > 0 ? `${retryAfter}s` : '发送验证码'}
            </button>
          </div>
          {challengeId ? (
            <div className="business-identity-request-row">
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6 位验证码" aria-label="验证码" />
              <button className="business-primary-button" type="button" disabled={pending === 'verify' || code.length !== 6} onClick={() => void verifyCode()}>
                {pending === 'verify' ? <LoaderCircle className="is-spinning" aria-hidden="true" /> : <Link aria-hidden="true" />}确认绑定
              </button>
            </div>
          ) : null}
          {!availability[channel] ? <p className="business-auth-helper">该验证通道尚未配置。</p> : null}
          {developmentCode ? <p className="business-auth-development-code">本地验证码：<strong>{developmentCode}</strong></p> : null}
          {error ? <p className="business-form-error" role="alert">{error}</p> : null}
          {notice ? <p className="business-alert business-alert--success" aria-live="polite"><BadgeCheck aria-hidden="true" />{notice}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
