import React, { useState } from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { Button, Modal, PinPad } from './ui';

/** T4 confirmation: recording a bill payment requires the user's 6-digit PIN. */
export const PinPadModal: React.FC = () => {
  const { pinTarget, setPinTarget, confirmBillPayment, money, data, setActiveTab } = useFinance();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setPinTarget(null);
    setPin('');
    setError(null);
  };

  const submit = async (value: string) => {
    if (!pinTarget) return;
    setBusy(true);
    const r = await confirmBillPayment(pinTarget.id, value);
    setBusy(false);
    setPin('');
    if (r === 'ok') return close();
    setError(r === 'locked' ? 'Too many wrong attempts. Try again in 5 minutes.' : r === 'no_pin' ? 'Set a PIN first.' : 'Wrong PIN. The attempt was logged.');
  };

  const a = pinTarget?.action;
  return (
    <Modal open={!!pinTarget} onClose={close} title="Confirm with your PIN" subtitle="Tier 4 · bill payment record" icon={<Lock className="w-4 h-4" />}>
      {!data.profile.pin_hash ? (
        <div className="space-y-3 text-sm">
          <p>You have not set a payment PIN yet.</p>
          <Button
            onClick={() => {
              close();
              setActiveTab('settings');
            }}
          >
            Set PIN in Settings
          </Button>
        </div>
      ) : (
        <>
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-500">Bill</span>
              <span className="font-semibold">{a?.bill_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Amount</span>
              <span className="font-bold font-mono text-teal-800 dark:text-teal-400">{money(a?.amount || 0, 2)}</span>
            </div>
            <p className="text-[10px] text-slate-500 pt-1 border-t border-slate-200 dark:border-slate-700">
              Records the payment and moves the due date forward. Pay the provider in your banking app.
            </p>
          </div>
          {error && (
            <p className="text-xs text-rose-600 text-center mt-3 font-medium flex items-center justify-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              {error}
            </p>
          )}
          <PinPad value={pin} onChange={setPin} onComplete={submit} disabled={busy} />
        </>
      )}
    </Modal>
  );
};
