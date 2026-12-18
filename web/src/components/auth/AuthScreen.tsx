import React, { useState } from 'react';
import { Mail, Lock, ArrowRight } from 'lucide-react';
import { auth } from '../../services/auth';
import { Button, Field, Input } from '../common/ui';

type Mode = 'signin' | 'signup' | 'forgot';

export const AuthScreen: React.FC<{ recovery?: boolean; onRecovered?: () => void }> = ({ recovery, onRecovered }) => {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if ((mode === 'signup' || recovery) && password !== confirm) return setError('Passwords do not match.');
    if ((mode !== 'forgot' || recovery) && password.length < 8) return setError('Use at least 8 characters for your password.');
    setBusy(true);
    try {
      if (recovery) {
        await auth.updatePassword(password);
        setInfo('Password updated.');
        onRecovered?.();
      } else if (mode === 'signin') await auth.signIn(email.trim(), password);
      else if (mode === 'signup') {
        const needsConfirm = await auth.signUp(email.trim(), password);
        if (needsConfirm) setInfo('Check your inbox and click the confirmation link, then sign in.');
      } else {
        await auth.resetPassword(email.trim());
        setInfo('If an account exists for that address, a reset link is on its way.');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const title = recovery ? 'Choose a new password' : mode === 'signin' ? 'Welcome back' : mode === 'signup' ? 'Create your account' : 'Reset your password';

  return (
    <div className="flex-1 flex flex-col justify-center p-6">
      <div className="flex items-center gap-2 mb-8">
        <div className="w-10 h-10 rounded-xl bg-teal-800 flex items-center justify-center text-white font-bold text-lg shadow-sm">P</div>
        <div>
          <h1 className="text-lg font-bold tracking-tight">ProAct Finance</h1>
          <p className="text-xs text-teal-800 dark:text-teal-400 font-medium">Know what is safe to spend before you spend it</p>
        </div>
      </div>

      <h2 className="text-xl font-bold mb-4">{title}</h2>

      <form onSubmit={submit} className="space-y-3">
        {!recovery && (
          <Field label="Email">
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="pl-9" />
            </div>
          </Field>
        )}
        {(mode !== 'forgot' || recovery) && (
          <Field label={recovery ? 'New password' : 'Password'}>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <Input
                type="password"
                autoComplete={mode === 'signin' && !recovery ? 'current-password' : 'new-password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-9"
              />
            </div>
          </Field>
        )}
        {(mode === 'signup' || recovery) && (
          <Field label="Confirm password">
            <Input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
        )}

        {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}
        {info && <p className="text-xs text-teal-800 dark:text-teal-300 font-medium">{info}</p>}

        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Please wait…' : recovery ? 'Save password' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
          <ArrowRight className="w-4 h-4" />
        </Button>
      </form>

      {!recovery && (
        <div className="mt-5 space-y-2 text-xs text-center text-slate-600 dark:text-slate-400">
          {mode === 'signin' && (
            <>
              <p>
                New here?{' '}
                <button className="font-semibold text-teal-800 dark:text-teal-400" onClick={() => setMode('signup')}>
                  Create an account
                </button>
              </p>
              <button className="text-slate-500 underline" onClick={() => setMode('forgot')}>
                Forgot password?
              </button>
            </>
          )}
          {mode !== 'signin' && (
            <button className="font-semibold text-teal-800 dark:text-teal-400" onClick={() => setMode('signin')}>
              Back to sign in
            </button>
          )}
        </div>
      )}

      <p className="mt-10 text-[11px] text-center text-slate-500">
        Your data is private to your account. ProAct gives budgeting guidance, not licensed financial advice, and never moves real money.
      </p>
    </div>
  );
};
