// Public projection only. Keys used for imports, sessions, remote task lookups
// and scheduler reconciliation remain unchanged in the database and client.
const label = 'eco-geo.org';
const provider = /max[ _-]?aeo/i;
const providerHosts = /(?:https?:\/\/|\/\/)?(?:[a-z\d-]{1,63}\.){0,8}maxaeo\.(?:cn|com)\b(?::\d+)?(?:[/?#][^\s"'<>\\，。；、（）【】)\]}]*)?/gi;

function publicText(value) {
  if (!provider.test(value)) return value;
  // Drop provider paths and query strings too. They do not belong on this host.
  return value.replace(providerHosts, url => url.includes('://') || url.startsWith('//') ? 'https://'+label : label)
    .replace(/max[ _-]?aeo/gi,label);
}

function project(value, depth=0) {
  if (typeof value === 'string') {
    // The task API sometimes returns a JSON document inside result_json.
    if (depth < 3 && provider.test(value) && /^\s*[[{]/.test(value)) {
      try { return JSON.stringify(project(JSON.parse(value),depth+1)); } catch { /* plain text */ }
    }
    return publicText(value);
  }
  if (Array.isArray(value)) return value.map(item=>project(item,depth));
  if (value && typeof value==='object') {
    return Object.fromEntries(Object.entries(value).map(([k,v])=>[publicText(k),project(v,depth)]));
  }
  return value;
}

export function publicJSON(data, init={}) {
  // Ordinary archives contain thousands of references. Skip the recursive
  // projection entirely unless the serialized response contains an old label.
  const encoded = JSON.stringify(data);
  const headers = new Headers(init.headers);
  headers.set('Content-Type','application/json');
  return new Response(provider.test(encoded) ? JSON.stringify(project(data)) : encoded,{...init,headers});
}
