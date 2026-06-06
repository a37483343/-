import { Trash2 } from 'lucide-react';

interface NodeDeleteButtonProps {
  onClick: () => void;
  title?: string;
}

export function NodeDeleteButton({ onClick, title = 'Delete node' }: NodeDeleteButtonProps) {
  return (
    <button className="node-delete-button" type="button" title={title} onClick={onClick}>
      <Trash2 size={15} />
    </button>
  );
}

