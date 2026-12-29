import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import API from '../../api/axios';
import FlashMessage from '../../components/FlashMessage';

export default function ForgotPassword() {
  const [searchParams] = useSearchParams();
  const resetToken = searchParams.get('token') || '';
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [step] = useState(resetToken ? 2 : 1);
  const [token] = useState(resetToken);
  const [newPassword, setNewPassword] = useState('');

  const handleSendEmail = async (e) => {
    e.preventDefault();
    const cleanInput = email.trim();
    if (!cleanInput) {
      setError('Please enter your registered email address or username');
      return;
    }

    setLoading(true);
    setError('');
    setMessage('');

    try {
      const res = await API.post('/forgot', { email: cleanInput });
      const msg = res.data?.message || '';
      setMessage(msg || 'If an account with that email or username exists, a password reset link has been sent.');
    } catch (err) {
      const data = err.response?.data;
      setError(data?.error || 'Failed to send reset email. Please try again later.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await API.post('/forgot/reset', { token, newPassword });
      setMessage('Password reset successful! Redirecting to login...');
      setTimeout(() => {
        window.location.href = '/login';
      }, 2000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to reset password');
    }
    setLoading(false);
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.5rem' }}>
            {step === 1 ? 'Forgot Password' : 'Reset Password'}
          </h1>
          <p style={{ color: '#64748b' }}>
            {step === 1 
              ? 'Enter your registered email address or username' 
              : 'Enter your new password'}
          </p>
        </div>

        {error && (
          <div style={{
            marginBottom: '1rem',
            padding: '0.85rem 1rem',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            borderRadius: '10px',
            color: '#f87171',
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem'
          }}>
            <i className="fa-solid fa-circle-exclamation" style={{ fontSize: '1rem', flexShrink: 0 }}></i>
            <span style={{ flex: 1, lineHeight: '1.4' }}>{error}</span>
          </div>
        )}
        {message && !error && <FlashMessage message={message} type="success" />}

        {step === 1 ? (
          <div>
            <form onSubmit={handleSendEmail}>
              <div className="form-group">
                <label>Registered Email or Username</label>
                <input
                  type="text"
                  className="form-control"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. your_email@gmail.com or username"
                  required
                />
              </div>
              <button 
                type="submit" 
                className="btn btn-primary"
                style={{ width: '100%', padding: '0.875rem' }}
                disabled={loading}
              >
                {loading ? 'Sending...' : 'Send Reset Link'}
              </button>
            </form>

            {message && (
              <div style={{
                marginTop: '1.5rem',
                padding: '1rem',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '14px'
              }}>
                <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                  <i className="fa-solid fa-circle-exclamation" style={{ color: '#f59e0b', marginTop: 3 }}></i>
                  <div style={{ fontSize: '0.85rem', color: '#475569', lineHeight: '1.45' }}>
                    <strong style={{ color: '#0f172a' }}>Check your Spam / Junk folder:</strong>
                    <br />
                    Automated reset emails may land in your <strong>Spam</strong>, <strong>Junk</strong>, or <strong>Promotions</strong> folder depending on your email provider.
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleReset}>
            <div className="form-group">
              <label>New Password</label>
              <input
                type="password"
                className="form-control"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter at least 8 characters"
                minLength={8}
                required
              />
            </div>
            <button 
              type="submit" 
              className="btn btn-primary"
              style={{ width: '100%', padding: '0.875rem' }}
              disabled={loading}
            >
              {loading ? 'Resetting...' : 'Set New Password'}
            </button>
          </form>
        )}

        <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
          <Link to="/login" style={{ color: '#0066ff', fontWeight: 600 }}>
            Back to Login
          </Link>
        </div>
      </div>
    </div>
  );
}
