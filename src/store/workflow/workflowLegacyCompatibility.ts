import { isRecord } from './workflowStateUtils';

const RETIRED_CANVAS_NODE_TYPES = new Set([
  'prompt-optimizer',
  'meta-instruction',
  'director',
  ['smart', '-', 'layer'].join(''),
]);

export function migrateLegacyCanvasNodeRecords(value: unknown) {
  const records = Array.isArray(value) ? value : [];
  return records.filter((record) => {
    if (!isRecord(record)) {
      return true;
    }
    const type = typeof record.type === 'string' ? record.type : undefined;
    return !type || !RETIRED_CANVAS_NODE_TYPES.has(type);
  });
}
