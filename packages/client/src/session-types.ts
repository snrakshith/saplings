export interface StarterSession {
  profile: 'local' | 'durable';
  signedIn: boolean;
  consent: boolean;
  canReadActivity: boolean;
  canOperate: boolean;
}
export type StarterLogin = { login: string; password: string } | { token: string };
