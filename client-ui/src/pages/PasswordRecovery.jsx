import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import ChessTraceLogo from '../components/ChessTraceLogo';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL } from '../config/api';
import { fetchService } from '../config/serviceRequest';
import { useOnline } from '../hooks/useOnline';
import { validatePassword } from '../utils/validation';
import '../auth.css';

export default function PasswordRecovery() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const online = useOnline();
  const navigate = useNavigate();
  const { logout } = useAuth();

  async function submit(event) {
    event.preventDefault();
    if (pending || !online) return;
    setError('');
    const validation = validatePassword(newPassword);
    if (!validation.valid) return setError(validation.message);
    if (newPassword !== confirmation) return setError('New passwords do not match.');
    setPending(true);
    try {
      await fetchService(API_BASE_URL, '/api/auth/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), recoveryCode: code.trim(), newPassword }),
      });
      logout();
      navigate('/auth', { replace: true, state: { recovered: true } });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return <main className="auth-page">
    <div className="auth-shell">
      <header className="auth-header">
        <Link to="/" aria-label="ChessTrace home"><ChessTraceLogo /></Link>
        <Link to="/auth" className="auth-home"><ArrowLeft size={15} aria-hidden="true" /> Sign in</Link>
      </header>
      <div className="auth-grid">
        <aside className="auth-aside">
          <div className="auth-illustration" aria-hidden="true"><span>♞</span></div>
          <div><h2 className="ct-display">Return to your study room.</h2><p>Use the recovery code you saved in Settings.</p></div>
        </aside>
        <section className="auth-panel" aria-labelledby="recover-title">
          <h1 id="recover-title" className="ct-display">Recover your account.</h1>
          <p className="auth-description">You need your account email and a saved recovery code. Email-based recovery is currently unavailable.</p>
          {error && <p role="alert" className="auth-status auth-status-error">{error}</p>}
          {!online && <p role="status" className="auth-status">Reconnect to recover your account.</p>}
          <form className="auth-form" onSubmit={submit}>
            <label htmlFor="recovery-email">Account email
              <input id="recovery-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            <label htmlFor="recovery-code">Recovery code
              <input id="recovery-code" type="text" value={code} onChange={e => setCode(e.target.value)} autoComplete="off" spellCheck={false} maxLength={64} required />
            </label>
            <label htmlFor="recovery-password">New password
              <input id="recovery-password" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" aria-describedby="password-hint" required />
            </label>
            <p id="password-hint">Use at least 15 characters.</p>
            <label htmlFor="recovery-confirmation">Confirm new password
              <input id="recovery-confirmation" type="password" value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="new-password" required />
            </label>
            <button type="submit" className="ct-button auth-submit" disabled={pending || !online}>
              {pending ? 'Resetting…' : 'Reset password'} {pending ? <Loader2 className="animate-spin" size={17} /> : <ArrowRight size={17} />}
            </button>
          </form>
          <Link to="/auth" className="auth-sample">Back to sign in</Link>
        </section>
      </div>
    </div>
  </main>;
}
