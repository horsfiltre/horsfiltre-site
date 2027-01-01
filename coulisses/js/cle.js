// Face ID, empreinte, code du téléphone : la clé d'accès. Le visage ne quitte jamais l'appareil ; on ne reçoit qu'une signature.
const lire = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const ecrire = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ids = (l) => l?.map((c) => ({ ...c, id: lire(c.id) }));

export const clePossible = async () => { try { return Boolean(await globalThis.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.()); } catch { return false; } };

export async function creerCle(o) {
  const c = await navigator.credentials.create({ publicKey: { ...o, challenge: lire(o.challenge), user: { ...o.user, id: lire(o.user.id) }, excludeCredentials: ids(o.excludeCredentials) } });
  const r = c.response;
  return { id: c.id, rawId: ecrire(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment, clientExtensionResults: c.getClientExtensionResults(), response: { clientDataJSON: ecrire(r.clientDataJSON), attestationObject: ecrire(r.attestationObject), transports: r.getTransports?.() ?? [] } };
}
export async function presenterCle(o) {
  const q = o.publicKey ?? o, c = await navigator.credentials.get({ publicKey: { ...q, challenge: lire(q.challenge), allowCredentials: ids(q.allowCredentials) } });
  const r = c.response;
  return { id: c.id, rawId: ecrire(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment, clientExtensionResults: c.getClientExtensionResults(), response: { clientDataJSON: ecrire(r.clientDataJSON), authenticatorData: ecrire(r.authenticatorData), signature: ecrire(r.signature), ...(r.userHandle ? { userHandle: ecrire(r.userHandle) } : {}) } };
}
