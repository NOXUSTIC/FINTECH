/**
 * Authentication. Uses Supabase Auth (email + password) when VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY are set; otherwise runs in single-user local mode.
 */
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { LocalStore, Store, SupabaseStore } from './store';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};
const URL = env.VITE_SUPABASE_URL;
const ANON = env.VITE_SUPABASE_ANON_KEY;

export const isCloud = Boolean(URL && ANON);
export const supabase: SupabaseClient | null = isCloud ? createClient(URL!, ANON!) : null;

export interface AppUser {
  id: string;
  email: string;
}

const LOCAL_USER: AppUser = { id: 'local-user', email: 'this device' };

export type AuthEvent = 'signed_in' | 'signed_out' | 'password_recovery';

export const auth = {
  async getUser(): Promise<AppUser | null> {
    if (!supabase) return LOCAL_USER;
    const { data } = await supabase.auth.getSession();
    const u = data.session?.user;
    return u ? { id: u.id, email: u.email || '' } : null;
  },

  onChange(cb: (event: AuthEvent, user: AppUser | null) => void): () => void {
    if (!supabase) return () => {};
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const u = session?.user ? { id: session.user.id, email: session.user.email || '' } : null;
      if (event === 'PASSWORD_RECOVERY') cb('password_recovery', u);
      else if (event === 'SIGNED_OUT') cb('signed_out', null);
      else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED') cb(u ? 'signed_in' : 'signed_out', u);
    });
    return () => data.subscription.unsubscribe();
  },

  async signIn(email: string, password: string) {
    if (!supabase) return;
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  },

  /** Returns true when the project requires e-mail confirmation before the first sign-in. */
  async signUp(email: string, password: string): Promise<boolean> {
    if (!supabase) return false;
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
    return !data.session;
  },

  async resetPassword(email: string) {
    if (!supabase) return;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    if (error) throw error;
  },

  async updatePassword(password: string) {
    if (!supabase) return;
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
  },

  async signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
  },

  /** Bearer token for /api/chat (the server checks it with Supabase). */
  async accessToken(): Promise<string | null> {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || null;
  },

  storeFor(user: AppUser): Store {
    return supabase ? new SupabaseStore(supabase, user.id, user.email) : new LocalStore(user.id);
  },
};
