'use client';

import type { RecoveryCodes, TwoFactorSetup } from '@hey/shared-types';
import { useMutation } from '@tanstack/react-query';
import { Download, KeyRound, ShieldCheck, ShieldOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';
import { mutationErrorMessage } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';
import { useCurrentUser } from '@/lib/current-user';

const post = async <T,>(path: string, body?: unknown) =>
  (await apiRequest<T>(path, { method: 'POST', body })).data;

type Mode = 'idle' | 'setup' | 'codes' | 'regenerate' | 'disable';

/** My profile: optional two-step sign-in with an authenticator app (P1-10). */
export function TwoFactorCard() {
  const router = useRouter();
  const user = useCurrentUser();
  const [mode, setMode] = useState<Mode>('idle');
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  const start = useMutation({
    mutationFn: () => post<TwoFactorSetup>('/auth/2fa/setup'),
    onSuccess: (data) => {
      setSetup(data);
      setMode('setup');
    },
  });

  const showCodes = (codes: string[]) => {
    setRecoveryCodes(codes);
    setMode('codes');
  };

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            Two-step sign-in
            {user.twoFactorEnabled ? (
              <Badge variant="success">On</Badge>
            ) : (
              <Badge variant="outline">Off</Badge>
            )}
          </CardTitle>
          <CardDescription>
            After your password, also enter a code from an authenticator app such as Google
            Authenticator or Microsoft Authenticator.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {mode === 'codes' && recoveryCodes ? (
          <RecoveryCodesPanel
            codes={recoveryCodes}
            onDone={() => {
              setRecoveryCodes(null);
              setMode('idle');
              router.refresh();
            }}
          />
        ) : mode === 'setup' && setup ? (
          <SetupPanel setup={setup} onEnabled={showCodes} onCancel={() => setMode('idle')} />
        ) : mode === 'regenerate' ? (
          <CodeForm
            label="Enter a current code to create new recovery codes"
            submitLabel="Create new codes"
            onCancel={() => setMode('idle')}
            onSubmit={(code) => post<RecoveryCodes>('/auth/2fa/recovery-codes', { code })}
            onDone={(res) => showCodes(res.recoveryCodes)}
          />
        ) : mode === 'disable' ? (
          <DisableForm
            onCancel={() => setMode('idle')}
            onDone={() => {
              setMode('idle');
              router.refresh();
            }}
          />
        ) : user.twoFactorEnabled ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setMode('regenerate')}>
              <KeyRound /> New recovery codes
            </Button>
            <Button variant="outline" onClick={() => setMode('disable')}>
              <ShieldOff /> Turn off
            </Button>
          </div>
        ) : (
          <>
            {start.error ? <Alert>{mutationErrorMessage(start.error)}</Alert> : null}
            <Button onClick={() => start.mutate()} disabled={start.isPending}>
              <ShieldCheck /> {start.isPending ? 'Starting…' : 'Set up two-step sign-in'}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function SetupPanel({
  setup,
  onEnabled,
  onCancel,
}: {
  setup: TwoFactorSetup;
  onEnabled: (codes: string[]) => void;
  onCancel: () => void;
}) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(setup.otpauthUrl, { margin: 1, width: 192 })
      .then((url) => active && setQr(url))
      .catch(() => active && setQr(null));
    return () => {
      active = false;
    };
  }, [setup.otpauthUrl]);

  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>Open your authenticator app and add an account.</li>
        <li>Scan this QR code, or type the key below.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-4">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element -- generated data URL
          <img
            src={qr}
            alt="QR code for your authenticator app"
            className="size-48 rounded-md border bg-white p-1"
          />
        ) : (
          <div className="flex size-48 items-center justify-center rounded-md border text-sm text-muted-foreground">
            Preparing QR code…
          </div>
        )}
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">Setup key</p>
          <code className="block break-all rounded bg-muted px-2 py-1 font-mono text-sm">
            {setup.secret.match(/.{1,4}/g)?.join(' ')}
          </code>
          <p className="text-xs text-muted-foreground">Time-based, 6 digits, 30 seconds.</p>
        </div>
      </div>
      <CodeForm
        label="Code from the app"
        submitLabel="Turn on"
        onCancel={onCancel}
        onSubmit={(code) => post<RecoveryCodes>('/auth/2fa/enable', { code })}
        onDone={(res) => onEnabled(res.recoveryCodes)}
      />
    </div>
  );
}

function CodeForm<T>({
  label,
  submitLabel,
  onSubmit,
  onDone,
  onCancel,
}: {
  label: string;
  submitLabel: string;
  onSubmit: (code: string) => Promise<T>;
  onDone: (result: T) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState('');
  const action = useMutation({ mutationFn: onSubmit, onSuccess: onDone });
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        action.mutate(code);
      }}
    >
      {action.error ? <Alert>{mutationErrorMessage(action.error)}</Alert> : null}
      <FormField id="two-factor-code" label={label}>
        {(field) => (
          <Input
            {...field}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            maxLength={20}
            className="max-w-48"
            autoFocus
          />
        )}
      </FormField>
      <div className="flex gap-2">
        <Button type="submit" disabled={code.trim().length < 6 || action.isPending}>
          {action.isPending ? 'Checking…' : submitLabel}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function DisableForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const action = useMutation({
    mutationFn: () => post('/auth/2fa/disable', { password, code }),
    onSuccess: onDone,
  });
  return (
    <form
      className="space-y-3"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        action.mutate();
      }}
    >
      <p className="text-sm text-muted-foreground">
        Turning this off makes your account easier to break into. Confirm with your password and a
        current code (or a recovery code).
      </p>
      {action.error ? <Alert>{mutationErrorMessage(action.error)}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id="disable-password" label="Password">
          {(field) => (
            <Input
              {...field}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </FormField>
        <FormField id="disable-code" label="Code">
          {(field) => (
            <Input
              {...field}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="one-time-code"
              placeholder="123456"
              maxLength={20}
            />
          )}
        </FormField>
      </div>
      <div className="flex gap-2">
        <Button
          type="submit"
          variant="destructive"
          disabled={!password || code.trim().length < 6 || action.isPending}
        >
          {action.isPending ? 'Turning off…' : 'Turn off two-step sign-in'}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function RecoveryCodesPanel({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const download = () => {
    const text = `Heyjinie PM recovery codes\nEach code works once. Keep them somewhere safe.\n\n${codes.join('\n')}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'heyjinie-pm-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-3">
      <Alert variant="success">
        Two-step sign-in is on. Save these recovery codes now; they will not be shown again. Use one
        if you lose your phone. Each code works once.
      </Alert>
      <ul
        className="grid grid-cols-2 gap-2 rounded-md border bg-muted/40 p-3 font-mono text-sm sm:grid-cols-5"
        aria-label="Recovery codes"
      >
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button variant="outline" onClick={download}>
          <Download /> Download as text
        </Button>
        <Button onClick={onDone}>I saved them</Button>
      </div>
    </div>
  );
}
