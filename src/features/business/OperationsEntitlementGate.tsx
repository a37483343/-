import {
  ArrowLeft,
  Check,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  WalletCards,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { BusinessApiError, businessRequest } from './businessApi';
import type { BusinessAccountSummary } from './businessTypes';

interface OperationsEntitlementGateProps {
  children: ReactNode;
  onBack: () => void;
  onOpenBilling: () => void;
}

export function OperationsEntitlementGate({
  children,
  onBack,
  onOpenBilling,
}: OperationsEntitlementGateProps) {
  const [summary, setSummary] = useState<BusinessAccountSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [serviceError, setServiceError] = useState('');

  useEffect(() => {
    let active = true;
    void businessRequest<BusinessAccountSummary>('/api/account/summary')
      .then((result) => {
        if (active) setSummary(result);
      })
      .catch((error) => {
        if (!active) return;
        if (!(error instanceof BusinessApiError) || error.status !== 401) {
          setServiceError(error instanceof Error ? error.message : '账户服务连接失败。');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  if (loading) {
    return (
      <main className="business-entitlement-loading" aria-busy="true">
        <LoaderCircle aria-hidden="true" />
        <span>正在验证运营工作台权益…</span>
      </main>
    );
  }

  if (summary?.user.role === 'admin' || summary?.membership?.active) return children;

  return (
    <main className="business-entitlement-page">
      <header>
        <button type="button" onClick={onBack}><ArrowLeft aria-hidden="true" />返回项目</button>
        <span><ShieldCheck aria-hidden="true" />运营 Skill Pro</span>
      </header>
      <section>
        <span className="business-entitlement-icon"><LockKeyhole aria-hidden="true" /></span>
        <p className="business-eyebrow">PRO 永久权益</p>
        <h1>永久开通运营生图工作台</h1>
        <p>无限画布和本地项目仍然免费使用。支付 199 元后永久解锁商品识别、运营 Skill、Prompt 方案和多模型生成工作流。</p>
        <div className="business-entitlement-benefits">
          <span><Check aria-hidden="true" />全部运营 Skill 永久使用</span>
          <span><Check aria-hidden="true" />到账 500 AI 积分，永久有效</span>
          <span><Check aria-hidden="true" />积分可用于语言、图片、视频和音频模型</span>
        </div>
        {serviceError ? <p className="business-form-error" role="alert">{serviceError}</p> : null}
        <button className="business-primary-button" type="button" onClick={onOpenBilling}>
          <WalletCards aria-hidden="true" />
          {summary ? '查看永久版与充值' : '登录或永久开通'}
        </button>
      </section>
    </main>
  );
}
