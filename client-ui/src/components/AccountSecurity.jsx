import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../config/api';
import { fetchService } from '../config/serviceRequest';
import { useOnline } from '../hooks/useOnline';

export function AccountSecurity({ token, logout, recoveryCodeCreatedAt, updateRecoveryStatus }) {
  const online = useOnline();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!recoveryCodeCreatedAt) setCode('');
  }, [recoveryCodeCreatedAt]);

  async function execute(action) {
    if (!password || pending || !online) return;
    setError('');
    setMessage('');
    setCode('');
    setPending(true);
    const method = action === 'revoke' ? 'DELETE' : 'POST';
    const path = action === 'sessions' ? '/api/users/me/revoke-sessions' : '/api/users/me/recovery-code';
    try {
      const response = await fetchService(API_BASE_URL, path, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ currentPassword: password }),
      });
      if (action === 'sessions') {
        sessionStorage.setItem('chesstrace-sessions-revoked', '1');
        logout();
        navigate('/auth', { replace: true, state: { revoked: true } });
        return;
      }
      if (action === 'generate') {
        const result = await response.json();
        setCode(result.recoveryCode);
        updateRecoveryStatus(result.createdAt);
      } else {
        updateRecoveryStatus(null);
        setMessage('Recovery code revoked.');
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPassword('');
      setPending(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setMessage('Recovery code copied.');
    } catch {
      setMessage('Select the code to copy it manually.');
    }
  }

  return <section className="ct-panel space-y-3 p-5" aria-labelledby="account-security-heading">
    <h2 id="account-security-heading" className="text-lg font-semibold">Account security</h2>
    <p className="text-sm text-slate-500">Save a recovery code somewhere safe. It can reset your password once if you forget it. Email verification and email recovery are not available yet.</p>
    <p role="status" className="text-sm">{recoveryCodeCreatedAt ? 'A recovery code is configured.' : 'No recovery code is configured.'}</p>
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); execute('generate'); }}>
      <label className="block text-sm" htmlFor="security-password">Current password</label>
      <input id="security-password" className="block w-full rounded border border-slate-300 p-2" type="password"
        autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required disabled={pending} />
      <div className="flex flex-wrap gap-2">
        <button className="ct-button" type="submit" disabled={pending || !password || !online}>
          {recoveryCodeCreatedAt ? 'Replace recovery code' : 'Generate recovery code'}
        </button>
        {recoveryCodeCreatedAt && <button className="ct-quiet" type="button" disabled={pending || !password || !online} onClick={() => execute('revoke')}>Revoke recovery code</button>}
        <button className="ct-quiet" type="button" disabled={pending || !password || !online} onClick={() => execute('sessions')}>Sign out all devices</button>
      </div>
    </form>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {code && <div className="rounded border p-3 space-y-2" aria-label="New recovery code">
      <p className="text-sm font-semibold">Copy and save this code now. It will not be shown again.</p>
      <output aria-label="Recovery code" className="block select-all break-all font-mono text-sm">{code}</output>
      <button type="button" className="ct-quiet" onClick={copyCode}>Copy recovery code</button>
      <button type="button" className="ct-quiet ml-2" onClick={() => setCode('')}>Done</button>
    </div>}
    {message && <p role="status" className="text-sm">{message}</p>}
    <p className="text-xs text-slate-500">Changing your password revokes your old sessions and recovery code. Generate a new code afterward.</p>
  </section>;
}
