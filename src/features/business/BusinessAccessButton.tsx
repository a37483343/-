import { WalletCards } from 'lucide-react';

export function BusinessAccessButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button className="business-access-button" type="button" onClick={onOpen}>
      <WalletCards aria-hidden="true" />
      <span>账户·充值</span>
    </button>
  );
}
