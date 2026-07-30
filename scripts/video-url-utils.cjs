function cleanVideoBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function joinVideoUrl(baseUrl, suffix) {
  const base = cleanVideoBaseUrl(baseUrl);
  let tail = String(suffix || '').trim().replace(/^\/+/, '');
  if (!base) return tail;
  if (!tail) return base;
  const versionMatch = base.match(/\/(v\d+(?:beta\d*)?)$/i);
  if (versionMatch) {
    const duplicatePrefix = `${versionMatch[1]}/`;
    if (tail.toLowerCase().startsWith(duplicatePrefix.toLowerCase())) {
      tail = tail.slice(duplicatePrefix.length);
    }
  }
  return `${base}/${tail}`;
}

module.exports = {
  cleanVideoBaseUrl,
  joinVideoUrl,
};
