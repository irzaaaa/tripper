import CompanionRequests from './CompanionMatches.jsx'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { api } from './utils.js'
import './account.css'

const emptyForm = { name: '', email: '', password: '', currentPassword: '' }

function nextPage(value) {
  if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/planner'
  const path = new URL(value, window.location.origin)
  if (path.origin !== window.location.origin || /^\/(login|register)\/?$/i.test(path.pathname)) return '/planner'
  return path.pathname + path.search + path.hash
}

function validate(form, { name, newPassword, currentPassword }) {
  const errors = {}
  const email = form.email.trim()
  const passwordSize = new TextEncoder().encode(form.password).length

  if (name && (form.name.trim().length < 2 || form.name.trim().length > 100)) {
    errors.name = 'Enter a name between 2 and 100 characters.'
  }
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    errors.email = 'Enter a valid email address.'
  }
  if (newPassword && Array.from(form.password).length < 8) {
    errors.password = 'Use at least 8 characters.'
  } else if (newPassword && passwordSize > 72) {
    errors.password = 'Use a shorter password. Passwords can be up to 72 bytes.'
  } else if (!name && (passwordSize === 0 || passwordSize > 72)) {
    errors.password = 'Enter your password.'
  }
  if (currentPassword && !form.currentPassword) {
    errors.currentPassword = 'Enter your current password to change it.'
  }
  return errors
}

function Field({ id, label, field = id, form, change, error, ...props }) {
  return (
    <div>
      <label className="form-label" htmlFor={id}>{label}</label>
      <input
        {...props}
        className={`form-control${error ? ' is-invalid' : ''}`}
        id={id}
        name={field}
        value={form[field]}
        onChange={change}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && <div className="invalid-feedback" id={`${id}-error`}>{error}</div>}
    </div>
  )
}

function PasswordField({ id, label, field = 'password', form, change, error, autoComplete, required, hint }) {
  const [visible, setVisible] = useState(false)
  const description = error ? `${id}-error` : hint ? `${id}-hint` : undefined

  return (
    <div>
      <label className="form-label" htmlFor={id}>{label}</label>
      <div className="password-input-wrap">
        <input
          className={`form-control${error ? ' is-invalid' : ''}`}
          id={id}
          name={field}
          type={visible ? 'text' : 'password'}
          value={form[field]}
          onChange={change}
          autoComplete={autoComplete}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={description}
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {error && <div className="invalid-feedback d-block" id={`${id}-error`}>{error}</div>}
      {!error && hint && <div className="form-text" id={`${id}-hint`}>{hint}</div>}
    </div>
  )
}

function AuthForm({ mode, onUser }) {
  const isRegistration = mode === 'register'
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [query] = useSearchParams()
  const navigate = useNavigate()
  const next = nextPage(query.get('next'))
  const alternatePath = isRegistration ? '/login' : '/register'
  const alternateLink = query.has('next') ? `${alternatePath}?${new URLSearchParams({ next })}` : alternatePath

  function change(event) {
    const { name, value } = event.target
    setForm(current => ({ ...current, [name]: value }))
    setErrors(current => ({ ...current, [name]: '' }))
    setMessage('')
  }

  async function submit(event) {
    event.preventDefault()
    setMessage('')

    const problems = validate(form, { name: isRegistration, newPassword: isRegistration })
    setErrors(problems)
    if (Object.keys(problems).length) {
      event.currentTarget.elements[Object.keys(problems)[0]]?.focus()
      return
    }

    const body = { email: form.email.trim(), password: form.password }
    if (isRegistration) body.name = form.name.trim()

    setBusy(true)
    try {
      const { user } = await api(`/auth/${mode}`, { method: 'POST', body })
      onUser(user)
      navigate(next, { replace: true })
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="site-container page-section auth-section" aria-labelledby="auth-heading">
      <div className="auth-layout surface">
        <div className="auth-content">
          <h1 id="auth-heading">{isRegistration ? 'Create your account' : 'Welcome back'}</h1>
          <p className="auth-intro">
            {isRegistration ? 'Save your travel plans and come back to them anytime.' : 'Sign in to open your saved trips.'}
          </p>
          <form className="auth-form" onSubmit={submit} noValidate>
            {message && <div className="alert alert-danger mb-0" role="alert">{message}</div>}
            {isRegistration && (
              <Field id="name" label="Full name" type="text" autoComplete="name" maxLength={100} required form={form} change={change} error={errors.name} />
            )}
            <Field id="email" label="Email address" type="email" autoComplete="email" maxLength={254} required form={form} change={change} error={errors.email} />
            <PasswordField id="password" label="Password" autoComplete={isRegistration ? 'new-password' : 'current-password'} required form={form} change={change} error={errors.password} hint={isRegistration ? 'Use at least 8 characters.' : undefined} />
            <button className="btn btn-primary auth-submit" type="submit" disabled={busy}>
              {busy ? (isRegistration ? 'Creating account…' : 'Signing in…') : (isRegistration ? 'Create account' : 'Sign in')}
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </form>
          <p className="auth-alternate">
            {isRegistration ? 'Already have an account?' : 'New to Tripper?'}{' '}
            <Link to={alternateLink}>{isRegistration ? 'Sign in' : 'Create an account'}</Link>
          </p>
        </div>
        <div className="auth-photo" aria-hidden="true" />
      </div>
    </section>
  )
}

export function Auth({ mode, onUser }) {
  return <AuthForm key={mode} mode={mode} onUser={onUser} />
}

function AccountForm({ user, onUser }) {
  const [form, setForm] = useState({ ...emptyForm, name: user.name, email: user.email })
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  function change(event) {
    const { name, value } = event.target
    setForm(current => ({ ...current, [name]: value }))
    setErrors(current => ({ ...current, [name]: '' }))
    setSaved(false)
    setMessage('')
  }

  async function submit(event) {
    event.preventDefault()
    setMessage('')
    setSaved(false)

    const needsPassword = Boolean(form.password)
    const problems = validate(form, { name: true, newPassword: needsPassword, currentPassword: needsPassword })
    setErrors(problems)
    if (Object.keys(problems).length) {
      event.currentTarget.elements[Object.keys(problems)[0]]?.focus()
      return
    }

    const body = { name: form.name.trim(), email: form.email.trim() }
    if (needsPassword) {
      body.password = form.password
      body.currentPassword = form.currentPassword
    }

    setBusy(true)
    try {
      const { user: updated } = await api('/auth/me', { method: 'PUT', body })
      setForm({ ...emptyForm, name: updated.name, email: updated.email })
      onUser(updated)
      setSaved(true)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="site-container page-section account-page" aria-labelledby="account-heading">
      <h1 id="account-heading">My account</h1>
      <form className="surface account-card" onSubmit={submit} noValidate>
        <div className="account-fields row g-4">
          <fieldset className="col-md-6">
            <legend>Profile details</legend>
            <div className="auth-form">
              <Field id="name" label="Full name" type="text" autoComplete="name" maxLength={100} required form={form} change={change} error={errors.name} />
              <Field id="email" label="Email address" type="email" autoComplete="email" maxLength={254} required form={form} change={change} error={errors.email} />
            </div>
          </fieldset>
          <fieldset className="col-md-6">
            <legend>Change password</legend>
            <div className="auth-form">
              <PasswordField id="currentPassword" label="Current password" field="currentPassword" autoComplete="current-password" form={form} change={change} error={errors.currentPassword} />
              <PasswordField id="password" label="New password" autoComplete="new-password" form={form} change={change} error={errors.password} hint="Leave blank to keep your current password." />
            </div>
          </fieldset>
        </div>
        {message && <div className="alert alert-danger mt-4 mb-0" role="alert">{message}</div>}
        {saved && <div className="alert alert-success mt-4 mb-0" role="status">Your account details were saved.</div>}
        <div className="account-actions">
          <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
      <CompanionRequests />
    </section>
  )
}

export function Account({ user, onUser }) {
  if (!user) return null
  return <AccountForm key={user._id} user={user} onUser={onUser} />
}
