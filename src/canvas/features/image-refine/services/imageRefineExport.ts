export function downloadDataUrl(dataUrl: string, filename: string) {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function downloadJson(value: unknown, filename: string) {
  const dataUrl = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(value, null, 2))}`;
  downloadDataUrl(dataUrl, filename);
}

export function safeDownloadName(value: string) {
  return value.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'image-edit-workflow';
}
