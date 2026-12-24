// github.js — ¿este token es de NUESTRO workflow del bot, en main?
// Token OIDC de GitHub Actions: https://docs.github.com/actions/reference/security/oidc
const EMISOR = 'https://token.actions.githubusercontent.com';
export const AUDIENCIA = 'bot-catalogo';
const REPO_ID = '1215175132'; // el numero no cambia aunque alguien ocupe el nombre
const REPO = 'Seba-fernandez/baguesfraganciaswolf';
const WORKFLOW = `${REPO}/.github/workflows/bot-catalogo.yml@refs/heads/main`;

const bytes = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(t.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const objeto = (t) => JSON.parse(new TextDecoder().decode(bytes(t)));

async function llavesDeGitHub() {
  const r = await fetch(`${EMISOR}/.well-known/jwks`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('GitHub no dio sus llaves');
  return (await r.json()).keys;
}

/** `llaves` y `ahora` se pasan en las pruebas (scripts/qa/bot.test.mjs). Cualquier duda es un no. */
export async function esElBot(token, llaves = llavesDeGitHub, ahora = Date.now() / 1000) {
  try {
    const partes = String(token).split('.');
    if (partes.length !== 3) return false;
    const cabeza = objeto(partes[0]);
    const d = objeto(partes[1]);
    if (cabeza.alg !== 'RS256') return false;
    const jwk = (await llaves()).find((k) => k.kid === cabeza.kid && k.kty === 'RSA');
    if (!jwk) return false;
    const llave = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const firmado = new TextEncoder().encode(`${partes[0]}.${partes[1]}`);
    if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', llave, bytes(partes[2]), firmado))) return false;
    return d.iss === EMISOR && d.aud === AUDIENCIA
      && d.exp > ahora && d.nbf <= ahora + 60
      && String(d.repository_id) === REPO_ID && d.repository === REPO
      && d.ref === 'refs/heads/main' && d.job_workflow_ref === WORKFLOW
      && ['schedule', 'workflow_dispatch'].includes(d.event_name);
  } catch {
    return false;
  }
}
