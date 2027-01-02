// Le portier : qui peut entrer. Le reste des Coulisses ne connaît que cette interface ; Cognito est derrière, et pourrait être
// remplacé sans toucher à un seul écran.
import {
  AdminCreateUserCommand, AdminDeleteUserCommand, AdminDisableUserCommand, AdminEnableUserCommand, CompleteWebAuthnRegistrationCommand, InitiateAuthCommand,
  RespondToAuthChallengeCommand, StartWebAuthnRegistrationCommand, type CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';

export type Defi = { session: string; cle?: unknown };
export interface Portier {
  /** Crée le compte, sans mot de passe et sans e-mail automatique. Sans effet s'il existe déjà. */
  inviter(email: string): Promise<void>;
  suspendre(email: string): Promise<void>;
  rouvrir(email: string): Promise<void>;
  /** Le compte et ses clés d'accès disparaissent. Faux s'il n'existait déjà plus : c'est aussi la preuve qu'il est parti. */
  supprimer(email: string): Promise<boolean>;
  /** Envoie un code, ou demande une clé d'accès. Une adresse inconnue donne la même réponse qu'une adresse connue. */
  commencer(email: string, avec: 'code' | 'cle'): Promise<Defi | undefined>;
  /** Rend le jeton d'accès, `undefined` si le code ou la clé est refusé. */
  verifier(email: string, session: string, preuve: { code: string } | { cle: unknown }): Promise<{ acces: string } | { session: string } | undefined>;
  preparerCle(acces: string): Promise<unknown>;
  enregistrerCle(acces: string, cle: unknown): Promise<void>;
}

const REFUS = new Set(['NotAuthorizedException', 'CodeMismatchException', 'ExpiredCodeException', 'UserNotFoundException', 'UserNotConfirmedException', 'InvalidParameterException', 'WebAuthnCredentialNotSupportedException', 'PasswordResetRequiredException']);
const refus = (e: unknown) => REFUS.has((e as Error)?.name ?? '');

export function portierCognito(client: Pick<CognitoIdentityProviderClient, 'send'>, config: { pool: string; client: string }): Portier {
  const compte = (email: string) => ({ UserPoolId: config.pool, Username: email.trim().toLowerCase() });
  return {
    async inviter(email) {
      const u = compte(email);
      try {
        await client.send(new AdminCreateUserCommand({ ...u, MessageAction: 'SUPPRESS', UserAttributes: [{ Name: 'email', Value: u.Username }, { Name: 'email_verified', Value: 'true' }] }));
      } catch (e) { if ((e as Error)?.name !== 'UsernameExistsException') throw e; }
    },
    async suspendre(email) { await client.send(new AdminDisableUserCommand(compte(email))); },
    async rouvrir(email) { await client.send(new AdminEnableUserCommand(compte(email))); },
    async supprimer(email) { try { await client.send(new AdminDeleteUserCommand(compte(email))); return true; } catch (e) { if ((e as Error)?.name === 'UserNotFoundException') return false; throw e; } },
    async commencer(email, avec) {
      const defi = avec === 'code' ? 'EMAIL_OTP' : 'WEB_AUTHN';
      try {
        const r = await client.send(new InitiateAuthCommand({ AuthFlow: 'USER_AUTH', ClientId: config.client, AuthParameters: { USERNAME: compte(email).Username, PREFERRED_CHALLENGE: defi } }));
        if (r.ChallengeName !== defi || !r.Session) return undefined;
        const options = r.ChallengeParameters?.CREDENTIAL_REQUEST_OPTIONS;
        return { session: r.Session, ...(options ? { cle: JSON.parse(options) as unknown } : {}) };
      } catch (e) { if (refus(e)) return undefined; throw e; }
    },
    async verifier(email, session, preuve) {
      const parCode = 'code' in preuve;
      try {
        const r = await client.send(new RespondToAuthChallengeCommand({
          ClientId: config.client, Session: session, ChallengeName: parCode ? 'EMAIL_OTP' : 'WEB_AUTHN',
          ChallengeResponses: { USERNAME: compte(email).Username, ...(parCode ? { EMAIL_OTP_CODE: preuve.code } : { CREDENTIAL: JSON.stringify(preuve.cle) }) },
        }));
        if (r.AuthenticationResult?.AccessToken) return { acces: r.AuthenticationResult.AccessToken };
        return r.Session ? { session: r.Session } : undefined;
      } catch (e) { if (refus(e)) return undefined; throw e; }
    },
    async preparerCle(acces) { return (await client.send(new StartWebAuthnRegistrationCommand({ AccessToken: acces }))).CredentialCreationOptions; },
    async enregistrerCle(acces, cle) { await client.send(new CompleteWebAuthnRegistrationCommand({ AccessToken: acces, Credential: cle as never })); },
  };
}
