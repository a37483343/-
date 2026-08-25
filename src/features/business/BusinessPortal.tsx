import { LoaderCircle, WalletCards } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AdminConsole } from './AdminConsole';
import { BusinessAuth } from './BusinessAuth';
import { useBusinessAuth } from './BusinessAuthContext';
import { businessRequest } from './businessApi';
import { CustomerBillingPage } from './CustomerBillingPage';
import type {
  BusinessProduct,
  PublicBusinessConfig,
} from './businessTypes';

interface BusinessPortalProps {
  initialView: 'account' | 'admin';
  onClose: () => void;
  onViewChange: (view: 'account' | 'admin') => void;
}

const defaultPublicConfig: PublicBusinessConfig = {
  customerServiceWechat: 'Anz3748',
  customerServiceQrUrl: '/assets/customer-service-wechat.png',
  checkoutMode: 'manual',
};

export function BusinessPortal({ initialView, onClose, onViewChange }: BusinessPortalProps) {
  const { user, ready: authReady, acceptAuthenticatedUser, logout } = useBusinessAuth();
  const [products, setProducts] = useState<BusinessProduct[]>([]);
  const [publicConfig, setPublicConfig] = useState(defaultPublicConfig);
  const [loading, setLoading] = useState(true);
  const [startupError, setStartupError] = useState('');
  const [view, setView] = useState<'account' | 'admin'>(initialView);

  useEffect(() => {
    let active = true;
    void Promise.all([
      businessRequest<{ products: BusinessProduct[] }>('/api/products'),
      businessRequest<PublicBusinessConfig>('/api/public/config'),
    ]).then(([productResponse, configResponse]) => {
      if (!active) return;
      setProducts(productResponse.products);
      setPublicConfig(configResponse);
    }).catch((error) => {
      if (active) setStartupError(error instanceof Error ? error.message : '账户服务连接失败。');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const changeView = (next: 'account' | 'admin') => {
    setView(next);
    onViewChange(next);
  };

  const logoutAccount = async () => {
    await logout();
    changeView('account');
  };

  if (loading || !authReady) {
    return <main className="business-loading"><LoaderCircle aria-hidden="true" /><span>正在加载账户服务…</span></main>;
  }

  if (startupError) {
    return (
      <main className="business-service-error">
        <WalletCards aria-hidden="true" />
        <h1>账户服务未启动</h1>
        <p>{startupError}</p>
        <code>npm run dev:business-server</code>
        <button type="button" onClick={onClose}>返回工作台</button>
      </main>
    );
  }

  if (!user) return <BusinessAuth onAuthenticated={acceptAuthenticatedUser} onClose={onClose} />;

  if (view === 'admin' && user.role === 'admin') {
    return (
      <AdminConsole
        user={user}
        products={products}
        onProductsChange={setProducts}
        onOpenAccount={() => changeView('account')}
        onLogout={() => void logoutAccount()}
      />
    );
  }

  return (
    <CustomerBillingPage
      user={user}
      products={products.filter((product) => product.active)}
      publicConfig={publicConfig}
      onLogout={() => void logoutAccount()}
      onOpenAdmin={() => changeView('admin')}
      onUserChange={acceptAuthenticatedUser}
    />
  );
}
