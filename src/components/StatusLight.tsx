import type { ConnectionStatus } from '../services/llm';

interface StatusLightProps {
  status: ConnectionStatus;
  label?: string;
}

const labels: Record<ConnectionStatus, string> = {
  idle: '未测试',
  loading: '测试中',
  success: '连接成功',
  error: '连接失败',
};

export function StatusLight({ status, label }: StatusLightProps) {
  return (
    <span className={`status-light status-light--${status}`} title={label ?? labels[status]}>
      <span className="status-light__dot" />
      <span>{label ?? labels[status]}</span>
    </span>
  );
}
