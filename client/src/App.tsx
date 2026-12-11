import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import './App.css'

declare global {
  interface Window {
    Razorpay?: new (options: { key: string; amount: number; currency: string; name: string; description: string; order_id: string; handler: (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void; theme: { color: string } }) => { open: () => void }
  }
}

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const FIREBASE_API_KEY = import.meta.env.VITE_FIREBASE_API_KEY
const LEGAL_BUSINESS_NAME = import.meta.env.VITE_LEGAL_BUSINESS_NAME || 'Business legal name not configured'
const LEGAL_BUSINESS_ADDRESS = import.meta.env.VITE_LEGAL_BUSINESS_ADDRESS || 'Registered business address not configured'
const GRIEVANCE_OFFICER_NAME = import.meta.env.VITE_GRIEVANCE_OFFICER_NAME || 'Grievance officer not configured'
const GRIEVANCE_EMAIL = import.meta.env.VITE_GRIEVANCE_EMAIL || 'grievance contact not configured'
const GRIEVANCE_PHONE = import.meta.env.VITE_GRIEVANCE_PHONE || ''
const PRIVACY_VERSION = '2026-12-11-v1'
const firebaseWebConfig = {
  apiKey: FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

type FirebaseModules = {
  initializeApp: (config: typeof firebaseWebConfig, name: string) => unknown
  getAuth: (app: unknown) => unknown
  GoogleAuthProvider: { new (): unknown; credentialFromError: (error: unknown) => unknown }
  signInWithPopup: (auth: unknown, provider: unknown) => Promise<{ user: { getIdToken: () => Promise<string> } }>
  signInWithEmailAndPassword: (auth: unknown, email: string, password: string) => Promise<{ user: { getIdToken: () => Promise<string> } }>
  linkWithCredential: (user: unknown, credential: unknown) => Promise<unknown>
}

let firebaseModulesPromise: Promise<FirebaseModules> | undefined
let firebaseApp: unknown
async function firebaseGoogleIdToken(email: string, password: string) {
  if (!firebaseWebConfig.apiKey || !firebaseWebConfig.authDomain || !firebaseWebConfig.projectId || !firebaseWebConfig.appId) {
    throw new Error('Google sign-in setup is incomplete. Add the Firebase Web App values to client/.env.local and restart the client.')
  }
  firebaseModulesPromise ??= Promise.all([
    (new Function('url', 'return import(url)') as (url: string) => Promise<Pick<FirebaseModules, 'initializeApp'>>)('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),
    (new Function('url', 'return import(url)') as (url: string) => Promise<Omit<FirebaseModules, 'initializeApp'>>)('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'),
  ]).then(([appSdk, authSdk]) => ({ ...appSdk, ...authSdk }) as FirebaseModules)
  const sdk = await firebaseModulesPromise
  firebaseApp ??= sdk.initializeApp(firebaseWebConfig, 'suryan-google-auth')
  const auth = sdk.getAuth(firebaseApp)
  const provider = new sdk.GoogleAuthProvider()
  try {
    const credential = await sdk.signInWithPopup(auth, provider)
    return credential.user.getIdToken()
  } catch (reason) {
    if (!(typeof reason === 'object' && reason !== null && 'code' in reason && reason.code === 'auth/account-exists-with-different-credential')) throw reason
    const googleCredential = sdk.GoogleAuthProvider.credentialFromError(reason)
    if (!googleCredential || !email || !password) throw new Error('This email already has password sign-in. Enter the same password, then choose Google to link it.')
    const existing = await sdk.signInWithEmailAndPassword(auth, email, password)
    await sdk.linkWithCredential(existing.user, googleCredential)
    return existing.user.getIdToken()
  }
}

async function firebaseAuthRequest(operation: 'signInWithPassword' | 'signUp', body: Record<string, unknown>) {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${operation}?key=${encodeURIComponent(FIREBASE_API_KEY)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, returnSecureToken: true }) })
  const result = await response.json()
  if (!response.ok) {
    const code = String(result?.error?.message || '')
    const message = code === 'EMAIL_EXISTS' ? 'An account already uses this email. Try signing in.' : code === 'INVALID_LOGIN_CREDENTIALS' || code === 'INVALID_PASSWORD' ? 'Email or password is incorrect.' : code === 'OPERATION_NOT_ALLOWED' || code === 'PASSWORD_LOGIN_DISABLED' ? 'Email/password sign-in is turned off. In Firebase Console, open Authentication → Sign-in method → Email/Password, turn it on, and save.' : result?.error?.message || 'Firebase sign-in failed'
    throw new Error(message)
  }
  return result as { idToken: string; email: string; localId: string }
}

type PublicPage = 'home' | 'testimonials' | 'privacy' | 'terms' | 'refunds'

type IconName =
  | 'grid' | 'users' | 'survey' | 'quote' | 'project' | 'cart'
  | 'stock' | 'install' | 'account' | 'service' | 'settings'
  | 'search' | 'bell' | 'plus' | 'calendar' | 'arrow'
  | 'download' | 'phone' | 'map' | 'sun' | 'moon' | 'bolt' | 'menu' | 'close'

const icons: Record<IconName, string> = {
  grid: 'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z',
  users: 'M16 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM7 13a5 5 0 0 0-5 5v2h10v-2a5 5 0 0 0-5-5zm9-1a5 5 0 0 1 5 5v3h-4v-3a7 7 0 0 0-2.1-5A5 5 0 0 1 16 12z',
  survey: 'M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 10a3 3 0 1 1 0-6 3 3 0 0 1 0 6z',
  quote: 'M5 3h14a2 2 0 0 1 2 2v14l-4-3H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm2 5h10v2H7zm0 4h7v2H7z',
  project: 'M3 6h18v13H3zm3-4h12v3H6zm3 7h6v2H9zm0 4h9v2H9z',
  cart: 'M3 3h2l2.4 11.2A2 2 0 0 0 9.3 16H18l3-9H6m3 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  stock: 'M4 7l8-4 8 4v10l-8 4-8-4zm8-1l5 2.5L12 11 7 8.5zm-5 5l4 2v5l-4-2zm10 5v-5l-4-2v5z',
  install: 'M13 2l-9 12h7l-1 8 10-12h-7z',
  account: 'M3 5h18v14H3zm3 3h12v2H6zm0 4h7v2H6zm9 0h3v2h-3z',
  service: 'M14.7 6.3a4 4 0 0 0-5-5l2 2-3 3-2-2a4 4 0 0 0 5 5l7.6 7.6a2.1 2.1 0 0 0 3-3z',
  settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm7-3.5l2-1-2-3.5-2 1a7 7 0 0 0-2-1V5h-4v2.5a7 7 0 0 0-2 1l-2-1L5 11l2 1a7 7 0 0 0 0 2l-2 1 2 3.5 2-1a7 7 0 0 0 2 1V21h4v-2.5a7 7 0 0 0 2-1l2 1 2-3.5-2-1a7 7 0 0 0 0-2z',
  search: 'M10.5 4a6.5 6.5 0 1 1-4.6 11.1A6.5 6.5 0 0 1 10.5 4zm0-2a8.5 8.5 0 0 0-5.3 15.2L2 20.4 4 22l3.2-3.2A8.5 8.5 0 1 0 10.5 2z',
  bell: 'M12 22a2.5 2.5 0 0 0 2.5-2h-5A2.5 2.5 0 0 0 12 22zm7-6l-2-2V9a5 5 0 0 0-4-4.9V2h-2v2.1A5 5 0 0 0 7 9v5l-2 2v1h14z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  calendar: 'M7 2h2v3h6V2h2v3h4v17H3V5h4zm11 8H6v9h12z',
  arrow: 'M5 12h14m-5-5l5 5-5 5',
  download: 'M11 3h2v10l4-4 1.5 1.5L12 17l-6.5-6.5L7 9l4 4zm-7 16h16v2H4z',
  phone: 'M6.6 2h3l1.4 5-2.2 2.2a16 16 0 0 0 6 6l2.2-2.2 5 1.4v3A3.6 3.6 0 0 1 18.4 21C10 20.4 3.6 14 3 5.6A3.6 3.6 0 0 1 6.6 2z',
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zm7 0v12l4 1V6zm-5 1v12l3-1V5zm12 12V6l2-1v12z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm-1-7h2v4h-2zm0 18h2v4h-2zM1 11h4v2H1zm18 0h4v2h-4zM4 5l2-2 3 3-2 2zm11 13l2-2 3 3-2 2zM17 6l3-3 2 2-3 3zM7 16l-3 3 2 2 3-3z',
  moon: 'M20.8 13.1A8.5 8.5 0 0 1 10.9 3.2 8.6 8.6 0 1 0 20.8 13z',
  bolt: 'M13 2L4 14h7l-1 8 9-13h-7z',
  menu: 'M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z',
  close: 'M6 5l13 13-1 1L5 6zm12 0l1 1L6 19l-1-1z',
}

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  )
}

function PrivacyAcknowledgement({ text = 'I confirm this information is needed for the service and I am authorised to enter it.' }: { text?: string }) {
  return <label className="privacy-acknowledgement"><input type="checkbox" name="privacyAcknowledgement" required /><span>{text}</span></label>
}

const navItems: { label: string; icon: IconName; badge?: string }[] = [
  { label: 'Dashboard', icon: 'grid' },
  { label: 'Leads & CRM', icon: 'users', badge: '12' },
  { label: 'Customers', icon: 'users' },
  { label: 'Customer Sites', icon: 'map' },
  { label: 'Site Surveys', icon: 'survey' },
  { label: 'Quotations', icon: 'quote' },
  { label: 'Sales Orders', icon: 'cart' },
  { label: 'Projects', icon: 'project' },
  { label: 'Procurement', icon: 'cart' },
  { label: 'Requests for Quote', icon: 'quote' },
  { label: 'Vendors', icon: 'users' },
  { label: 'Inventory', icon: 'stock' },
  { label: 'Serial Numbers', icon: 'stock' },
  { label: 'Warehouses', icon: 'stock' },
  { label: 'Installation', icon: 'install' },
  { label: 'Net Metering', icon: 'bolt' },
  { label: 'Accounts', icon: 'account' },
  { label: 'Expenses', icon: 'account' },
  { label: 'Refunds', icon: 'account' },
  { label: 'Documents', icon: 'quote' },
  { label: 'Service & AMC', icon: 'service' },
  { label: 'AMC Contracts', icon: 'service' },
  { label: 'Warranty Claims', icon: 'service' },
]

const revenue = [
  { month: 'Jul', value: 58 }, { month: 'Aug', value: 67 }, { month: 'Sep', value: 61 },
  { month: 'Oct', value: 78 }, { month: 'Nov', value: 72 }, { month: 'Dec', value: 92 },
]

const leadRows = [
  ['LD-1048', 'Amit Sharma', 'Sector 45, Gurgaon', 'Hot', '₹8.4L', 'Today', 'Rohit'],
  ['LD-1047', 'Pooja Mehta', 'Jaipur, Rajasthan', 'Warm', '₹12.2L', 'Tomorrow', 'Neha'],
  ['LD-1046', 'GreenTech Pvt Ltd', 'Noida, UP', 'Hot', '₹38.5L', '18 Dec', 'Rohit'],
  ['LD-1045', 'Vikram Singh', 'Faridabad, Haryana', 'Cold', '₹6.8L', '20 Dec', 'Aman'],
  ['LD-1044', 'Kavita Jain', 'Dwarka, Delhi', 'Warm', '₹9.6L', '21 Dec', 'Neha'],
]

function Login({ onLogin, darkMode, onToggleTheme, initialMode = 'login', onBack, onLegal }: { onLogin: (user: User, welcomeEmailSent?: boolean) => void; darkMode: boolean; onToggleTheme: () => void; initialMode?: 'login' | 'register'; onBack: () => void; onLegal: (page: 'privacy' | 'terms') => void }) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  async function signInWithGoogle() {
    setLoading(true)
    setError('')
    try {
      const form = new FormData(formRef.current!)
      if (mode === 'register' && (form.get('privacyAgreement') !== 'on' || form.get('termsAgreement') !== 'on')) throw new Error('Please accept the Privacy Policy and Terms to create an account.')
      if (mode === 'login' && form.get('privacyAgreement') !== 'on') throw new Error('Please acknowledge the Privacy Policy to continue.')
      const email = String(form.get('email') || '').trim().toLowerCase()
      const password = String(form.get('password') || '')
      const idToken = await firebaseGoogleIdToken(email, password)
      const endpoint = mode === 'register' ? '/api/auth/firebase-register' : '/api/auth/firebase-login'
      const body = mode === 'register'
        ? { idToken, name: form.get('name'), companyName: form.get('companyName'), slug: String(form.get('company') || '').trim().toLowerCase(), policyVersion: PRIVACY_VERSION, privacyAccepted: true, termsAccepted: true }
        : { idToken, tenantSlug: String(form.get('company') || '').trim().toLowerCase() }
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Unable to sign in with Google')
      onLogin(data.user, data.welcomeEmailSent)
    } catch (reason) {
      const code = typeof reason === 'object' && reason !== null && 'code' in reason ? String(reason.code) : ''
      setError(code === 'auth/unauthorized-domain'
        ? 'Add localhost to Firebase Authentication → Settings → Authorized domains.'
        : code === 'auth/popup-blocked' ? 'Allow popups for this site and try Google sign-in again.'
        : reason instanceof Error ? reason.message : 'Unable to sign in with Google')
      setLoading(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      const email = String(form.get('email') || '').trim().toLowerCase()
      const password = String(form.get('password') || '')
      if (mode === 'register' && (form.get('privacyAgreement') !== 'on' || form.get('termsAgreement') !== 'on')) throw new Error('Please accept the Privacy Policy and Terms to create an account.')
      const tenantSlug = String(form.get('company') || '').trim().toLowerCase()
      let endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register'
      let body: Record<string, unknown>
      if (FIREBASE_API_KEY && mode === 'login') {
        const firebaseUser = await firebaseAuthRequest('signInWithPassword', { email, password })
        endpoint = '/api/auth/firebase-login'
        body = { idToken: firebaseUser.idToken, tenantSlug }
      } else if (FIREBASE_API_KEY && mode === 'register') {
        try { await firebaseAuthRequest('signUp', { email, password }) }
        catch (reason) {
          if (!(reason instanceof Error) || !reason.message.startsWith('An account already uses this email')) throw reason
          await firebaseAuthRequest('signInWithPassword', { email, password })
        }
        body = { companyName: form.get('companyName'), name: form.get('name'), email, password, slug: tenantSlug, policyVersion: PRIVACY_VERSION, privacyAccepted: true, termsAccepted: true }
      } else {
        body = mode === 'login'
          ? { email, password, tenantSlug }
          : { companyName: form.get('companyName'), name: form.get('name'), email, password, slug: tenantSlug, policyVersion: PRIVACY_VERSION, privacyAccepted: true, termsAccepted: true }
      }
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Unable to continue')
      onLogin(data.user, mode === 'register' ? data.welcomeEmailSent : undefined)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect')
      setLoading(false)
    }
  }

  function demo() {
    onLogin({ name: 'Arjun Mehta', email: 'admin@suryaenergies.com', role: 'OWNER', tenantId: 'demo' })
  }

  return (
    <main className="auth-page">
      <button className="theme-toggle auth-theme-toggle" type="button" onClick={onToggleTheme} aria-label={`Switch to ${darkMode ? 'light' : 'dark'} mode`} title={`Switch to ${darkMode ? 'light' : 'dark'} mode`}><Icon name={darkMode ? 'sun' : 'moon'} size={18} /><span>{darkMode ? 'Light mode' : 'Dark mode'}</span></button>
      <section className="auth-brand">
        <SolarImage className="auth-solar-image" src={solarImages.hero} alt="Solar panels at a clean energy project" loading="eager" />
        <div className="brand-lockup light">
          <div className="brand-mark"><Icon name="sun" size={27} /></div>
          <div><strong>Suryan</strong><span>ERP & CRM</span></div>
        </div>
        <div className="brand-copy">
          <div className="eyebrow">SOLAR OPERATIONS, SIMPLIFIED</div>
          <h1>One system.<br />Every solar project.</h1>
          <p>From the first lead to lifetime service—manage sales, operations, inventory and finances with complete clarity.</p>
        </div>
        <div className="auth-benefits">
          <span><b>247</b> Active projects</span>
          <span><b>1.8 MW</b> Installed this year</span>
          <span><b>₹4.2 Cr</b> Revenue tracked</span>
        </div>
      </section>
      <section className="auth-panel">
        <button className="public-back-link" type="button" onClick={onBack}>← Back to Suryan</button>
        <div className="auth-card">
          <div className="auth-heading">
            <span className="form-kicker">{mode === 'login' ? 'Welcome back' : 'Start your workspace'}</span>
            <h2>{mode === 'login' ? 'Sign in to Suryan' : 'Create company account'}</h2>
          </div>
          <form ref={formRef} onSubmit={submit}>
            {mode === 'register' && (
              <>
                <label>Company name<input name="companyName" placeholder="Suryan Solar Pvt. Ltd." required /></label>
                <label>Full name<input name="name" placeholder="Arjun Mehta" required /></label>
              </>
            )}
            <label>Company URL
              <div className="url-field"><span>suryan.app/</span><input name="company" placeholder="your-company" defaultValue="suryan-solar" required /></div>
            </label>
            <label>Work email<input name="email" type="email" placeholder="name@company.com" required /></label>
            <label>Password<div className="password-row"><input name="password" type={showPassword ? 'text' : 'password'} placeholder={mode === 'login' ? 'Enter your password' : 'At least 6 characters'} minLength={mode === 'login' ? 1 : 6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? 'Hide' : 'Show'}</button></div></label>
            {mode === 'register' ? <div className="registration-consents"><label><input type="checkbox" name="privacyAgreement" required /> <span>I have read the <button type="button" className="inline-policy-link" onClick={() => onLegal('privacy')}>Privacy Policy</button> and agree to the necessary processing of my account information.</span></label><label><input type="checkbox" name="termsAgreement" required /> <span>I agree to the <button type="button" className="inline-policy-link" onClick={() => onLegal('terms')}>Terms and Conditions</button>.</span></label></div> : <label className="registration-consents"><input type="checkbox" name="privacyAgreement" required /> <span>I acknowledge the <button type="button" className="inline-policy-link" onClick={() => onLegal('privacy')}>Privacy Policy</button>.</span></label>}
            {mode === 'login' && <div className="form-options"><label className="check-label"><input type="checkbox" /> <span>Remember me</span></label><button type="button" className="text-button" onClick={() => { const email = String(new FormData(document.querySelector('.auth-card form') as HTMLFormElement).get('email') || '').trim(); if (!email) { setError('Enter your email first, then choose password reset.'); return } if (!FIREBASE_API_KEY) { setError('Ask your workspace administrator to reset your password.'); return } void fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(FIREBASE_API_KEY)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestType: 'PASSWORD_RESET', email }) }).then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error?.message || 'Could not send reset email'); setError('Password reset instructions have been emailed to you.') }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not send reset email')) }}>Forgot password?</button></div>}
            {error && <div className="form-error">{error}</div>}
            <button className="primary-auth" type="submit" disabled={loading}>{loading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}<Icon name="arrow" size={18} /></button>
          </form>
          <div className="auth-divider"><span>or</span></div>
          <button className="google-auth-button" type="button" onClick={signInWithGoogle} disabled={loading}><span className="google-mark" aria-hidden="true">G</span>Continue with Google</button>
          <button className="demo-button" type="button" onClick={demo}>Explore demo workspace</button>
          <p className="auth-switch">
            {mode === 'login' ? 'New to Suryan?' : 'Already have an account?'}{' '}
            <button type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create account' : 'Sign in'}</button>
          </p>
        </div>
      </section>
    </main>
  )
}

type User = { name: string; email: string; role: string; tenantId: string }

type SolarProject = { id: string; number: string; name: string; status: string; progress: number; capacityKw?: number | null; customer?: { name?: string } | null; targetDate?: string | null }
const projectStages = ['PLANNED', 'SURVEY', 'PROCUREMENT', 'INSTALLATION', 'COMMISSIONING', 'COMPLETED']

function ProjectWorkflow() {
  const [projects, setProjects] = useState<SolarProject[]>([])
  const [notice, setNotice] = useState('')
  async function refresh() {
    const response = await fetch(`${API_URL}/api/v1/projects`, { credentials: 'include' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.message || 'Unable to load projects')
    setProjects(result.data || [])
  }
  useEffect(() => { void refresh().catch((error) => setNotice(error.message)) }, [])
  async function advance(project: SolarProject) {
    const index = projectStages.indexOf(project.status)
    const next = projectStages[Math.min(index + 1, projectStages.length - 1)]
    if (index < 0 || index >= projectStages.length - 1) return
    const response = await fetch(`${API_URL}/api/v1/projects/${project.id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: next, progress: Math.max(project.progress || 0, Math.round((index + 1) * 100 / (projectStages.length - 1))) }) })
    const result = await response.json()
    if (!response.ok) { setNotice(result.message || 'Could not move project'); return }
    setProjects((current) => current.map((item) => item.id === project.id ? { ...item, status: next, progress: Math.max(item.progress || 0, Math.round((index + 1) * 100 / (projectStages.length - 1))) } : item))
    setNotice(`${project.number} moved to ${next.toLowerCase().replaceAll('_', ' ')}.`)
  }
  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const raw = Object.fromEntries(new FormData(form).entries())
    const body = { ...raw, ...(raw.capacityKw ? { capacityKw: Number(raw.capacityKw) } : {}), ...(raw.budget ? { budget: Number(raw.budget) } : {}) }
    const response = await fetch(`${API_URL}/api/v1/projects`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const result = await response.json()
    if (!response.ok) { setNotice(result.message || 'Could not create project'); return }
    form.reset(); setNotice('Project created in Planned.'); await refresh()
  }
  const paused = projects.filter((project) => project.status === 'ON_HOLD')
  return <section className="page-section workflow-page"><div className="page-heading"><div><span className="section-kicker">SOLAR DELIVERY PIPELINE</span><h1>Project workflow</h1><p>Track each installation from planning through commissioning and service.</p></div><button className="secondary-button" onClick={() => void refresh()}>Refresh projects</button></div>
    <div className="workflow-steps">{['Lead & survey', 'Design & quote', 'Procurement', 'Installation', 'Net metering', 'Service'].map((step, index) => <div key={step}><b>0{index + 1}</b><span>{step}</span></div>)}</div>
    {notice && <p className="inline-notice" role="status">{notice}</p>}
    <details className="card project-create"><summary><Icon name="plus" size={17} /> Create a solar project</summary><form onSubmit={(event) => void createProject(event)}><label>Project number<input name="number" required placeholder="PR-1089" /></label><label>Project name<input name="name" required minLength={2} placeholder="Rooftop solar · Jaipur" /></label><label>Capacity (kW)<input name="capacityKw" type="number" min="0" step="0.1" /></label><label>Budget (₹)<input name="budget" type="number" min="0" step="1" /></label><PrivacyAcknowledgement /><button className="primary-button">Create project</button></form></details>
    <div className="project-board">{projectStages.map((stage) => { const items = projects.filter((project) => project.status === stage); return <section className="project-lane" key={stage}><header><h2>{stage.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase())}</h2><span>{items.length}</span></header>{items.length ? items.map((project) => <article className="project-board-card" key={project.id}><span className="card-kicker">{project.number}</span><h3>{project.name}</h3><p>{project.customer?.name || 'Customer not linked'}{project.capacityKw ? ` · ${project.capacityKw} kW` : ''}</p><div className="progress-track"><i style={{ width: `${Math.max(0, Math.min(100, project.progress || 0))}%` }}/></div><small>{project.progress || 0}% complete{project.targetDate ? ` · Due ${new Date(project.targetDate).toLocaleDateString('en-IN')}` : ''}</small>{stage !== 'COMPLETED' && <button className="link-button" onClick={() => void advance(project)}>Move to next stage →</button>}</article>) : <p className="lane-empty">No projects here yet</p>}</section> })}</div>
    {paused.length > 0 && <section className="card paused-projects"><h2>On hold · {paused.length}</h2><p>{paused.map((project) => `${project.number} ${project.name}`).join(' · ')}</p></section>}
  </section>
}

function CompanySetup({ onNavigate }: { onNavigate: (section: string) => void }) {
  const [profile, setProfile] = useState<Record<string, any>>({ name: '', legalName: '', gstin: '', phone: '', email: '', address: '', logoUrl: '' })
  const [setup, setSetup] = useState<Record<string, number>>({})
  const [notice, setNotice] = useState('Loading company setup…')
  const [saving, setSaving] = useState(false)
  async function load() {
    const response = await fetch(`${API_URL}/api/v1/company-profile`, { credentials: 'include' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.message || 'Could not load company details')
    setProfile(result.data || {}); setSetup(result.data?.setup || {}); setNotice('')
  }
  useEffect(() => { void load().catch((error) => setNotice(error.message)) }, [])
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setNotice('')
    const form = new FormData(event.currentTarget)
    const body = Object.fromEntries(form.entries())
    try {
      const response = await fetch(`${API_URL}/api/v1/company-profile`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const result = await response.json(); if (!response.ok) throw new Error(result.message || 'Could not save company details')
      setNotice('Company profile saved.'); await load()
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not save company details') }
    finally { setSaving(false) }
  }
  const steps = [{ label: 'Company details', done: Boolean(profile.name && profile.phone), action: 'Complete the company profile form' }, { label: 'Branches', done: Boolean(setup.branches), action: 'Settings' }, { label: 'Invite your team', done: (setup.users || 0) > 1, action: 'Settings' }, { label: 'Solar product catalog', done: Boolean(setup.products), action: 'Inventory' }, { label: 'Set up warehouses', done: Boolean(setup.warehouses), action: 'Warehouses' }]
  const completed = steps.filter((item) => item.done).length
  return <section className="page-section setup-page"><div className="page-heading"><div><span className="section-kicker">COMPANY ONBOARDING</span><h1>Set up your workspace</h1><p>Fill in your business details, then prepare the team and solar operations.</p></div><span className="setup-progress-label">{completed} of {steps.length} steps</span></div>
    <div className="setup-layout"><div className="card setup-checklist"><div className="card-head"><div><span className="card-kicker">GET READY</span><h2>Setup checklist</h2></div></div>{steps.map((item, index) => <div className="setup-step" key={item.label}><span className={item.done ? 'setup-check complete' : 'setup-check'}>{item.done ? '✓' : index + 1}</span><div><strong>{item.label}</strong><small>{item.done ? 'Complete' : item.action}</small></div>{!item.done && item.action !== 'Complete the company profile form' && <button className="link-button" type="button" onClick={() => onNavigate(item.action)}>Open →</button>}</div>)}<div className="setup-meter"><i style={{ width: `${completed / steps.length * 100}%` }}/></div></div>
      <form className="card setup-form" onSubmit={save}><div className="card-head"><div><span className="card-kicker">BUSINESS PROFILE</span><h2>Company details</h2></div></div><label>Company name<input name="name" required minLength={2} defaultValue={profile.name || ''} key={`name-${profile.name}`} /></label><label>Legal name<input name="legalName" defaultValue={profile.legalName || ''} key={`legal-${profile.legalName}`} /></label><label>GSTIN<input name="gstin" maxLength={20} defaultValue={profile.gstin || ''} key={`gst-${profile.gstin}`} /></label><div className="setup-fields"><label>Work phone<input name="phone" type="tel" defaultValue={profile.phone || ''} key={`phone-${profile.phone}`} /></label><label>Work email<input name="email" type="email" defaultValue={profile.email || ''} key={`email-${profile.email}`} /></label></div><label>Business address<textarea name="address" rows={3} defaultValue={profile.address || ''} key={`address-${profile.address}`} /></label><label>Logo URL (optional)<input name="logoUrl" type="url" placeholder="https://…" defaultValue={profile.logoUrl || ''} key={`logo-${profile.logoUrl}`} /></label><input type="hidden" name="onboardingCompleted" value={completed === steps.length ? 'true' : 'false'} /><PrivacyAcknowledgement text="I confirm I am authorised to manage this company contact information."/><div className="setup-form-footer">{notice && <span role="status">{notice}</span>}<button className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save company details'}</button></div></form></div>
    <div className="card handover-card"><div><span className="card-kicker">TEAM HANDOVER</span><h2>Bring the company online</h2><p>Import or export CSV data from each workspace table. Changes are recorded in the company audit trail. For a database backup, use the secure MySQL backup steps in HANDOVER.md.</p></div><button className="secondary-button" onClick={() => onNavigate('Settings')}>Open users, branches & audit log</button></div>
  </section>
}

const solarImages = {
  hero: 'https://images.unsplash.com/photo-1745187946672-2c1d8cf26a2b?auto=format&fit=crop&w=1800&q=85',
  rooftop: 'https://images.unsplash.com/photo-1711214622639-42bb82a167e8?auto=format&fit=crop&w=1000&q=82',
  field: 'https://images.unsplash.com/photo-1745187946672-2c1d8cf26a2b?auto=format&fit=crop&w=1000&q=82',
  installation: 'https://images.unsplash.com/photo-1668097613572-40b7c11c8727?auto=format&fit=crop&w=1000&q=82',
}

function SolarImage({ src, alt, className, loading = 'lazy' }: { src: string; alt: string; className?: string; loading?: 'eager' | 'lazy' }) {
  return <img className={className} src={src} alt={alt} loading={loading} onError={(event) => {
    if (event.currentTarget.dataset.fallback !== 'used') {
      event.currentTarget.dataset.fallback = 'used'
      event.currentTarget.src = '/solar-fallback.svg'
    }
  }} />
}

function PublicSite({ page, onPageChange, onOpenAuth, darkMode, onToggleTheme, onManageCookies }: { page: PublicPage; onPageChange: (page: PublicPage) => void; onOpenAuth: (mode: 'login' | 'register') => void; darkMode: boolean; onToggleTheme: () => void; onManageCookies: () => void }) {
  const testimonials = [
    { type: 'Residential rooftop', place: 'Jaipur, Rajasthan', image: solarImages.rooftop, quote: 'Add a customer approved story about their home solar installation here.', mark: 'R' },
    { type: 'Commercial solar', place: 'Gurugram, Haryana', image: solarImages.field, quote: 'Share how solar helped this business plan and manage its energy project.', mark: 'B' },
    { type: 'Installation journey', place: 'Pune, Maharashtra', image: solarImages.installation, quote: 'Replace this sample with a real customer quote after getting permission.', mark: 'S' },
  ]
  return <main className="public-site">
    <header className="public-nav">
      <button className="public-brand" onClick={() => onPageChange('home')} aria-label="Suryan home"><span className="brand-mark"><Icon name="sun" size={22} /></span><span><strong>Suryan</strong><small>SOLAR OPERATIONS</small></span></button>
      <nav aria-label="Main navigation"><button className={page === 'home' ? 'selected' : ''} onClick={() => onPageChange('home')}>Home</button><button className={page === 'testimonials' ? 'selected' : ''} onClick={() => onPageChange('testimonials')}>Testimonials</button></nav>
      <div className="public-actions"><button className="theme-toggle" type="button" onClick={onToggleTheme} aria-label={`Switch to ${darkMode ? 'light' : 'dark'} mode`}><Icon name={darkMode ? 'sun' : 'moon'} size={17} /><span>{darkMode ? 'Light' : 'Dark'}</span></button><button className="public-signin" onClick={() => onOpenAuth('login')}>Sign in</button><button className="primary-button" onClick={() => onOpenAuth('register')}>Get started <Icon name="arrow" size={16} /></button></div>
    </header>
    {page === 'home' ? <>
      <section className="solar-hero">
        <div className="solar-hero-copy"><span className="public-eyebrow">SOLAR PROJECTS, MADE SIMPLE</span><h1>Turn sunlight into your next great project.</h1><p>From the first customer conversation to installation and aftercare, keep every solar project moving in one clear workspace.</p><div className="solar-hero-actions"><button className="primary-button" onClick={() => onOpenAuth('register')}>Start your workspace <Icon name="arrow" size={17} /></button><button className="text-button" onClick={() => onPageChange('testimonials')}>Read customer stories <span aria-hidden="true">↗</span></button></div><div className="hero-trust"><span><i>✓</i> Leads and customers</span><span><i>✓</i> Projects and inventory</span><span><i>✓</i> Service and warranty</span></div></div>
        <div className="solar-hero-visual"><SolarImage src={solarImages.hero} alt="Solar panels generating clean energy under a bright sky" loading="eager" /><div className="hero-image-caption"><span className="sun-dot">☼</span><span><strong>Every step, in one place</strong><small>Designed for solar teams</small></span><span className="caption-arrow">↗</span></div><span className="image-tag">POWERING WHAT’S NEXT</span></div>
      </section>
      <section className="public-section solar-solutions"><div className="public-section-heading"><div><span className="public-eyebrow">BUILT FOR SOLAR TEAMS</span><h2>From rooftop survey to long-term service.</h2></div><p>Keep sales, field work and customer care connected as your projects grow.</p></div><div className="solar-feature-grid"><article className="solar-feature solar-feature-image"><SolarImage src={solarImages.rooftop} alt="Solar panels installed on a residential rooftop" /><div><span>01 · PLAN</span><h3>Design with confidence</h3><p>Capture site details, size systems and prepare a clear bill of materials.</p></div></article><article className="solar-feature"><div className="feature-icon"><Icon name="project" size={22} /></div><span>02 · DELIVER</span><h3>Keep every project moving</h3><p>Coordinate procurement, installation tasks, quality checks and customer sign-off.</p><button onClick={() => onOpenAuth('register')}>Explore the workspace <span>↗</span></button></article><article className="solar-feature solar-feature-image"><SolarImage src={solarImages.field} alt="A large solar farm in a sunlit landscape" /><div><span>03 · SUPPORT</span><h3>Stay connected after install</h3><p>Track service requests, warranties and maintenance from one place.</p></div></article></div></section>
      <section className="public-quote-band"><span>MADE FOR THE WHOLE SOLAR JOURNEY</span><h2>Better visibility for your team.<br />A smoother experience for every customer.</h2><button className="primary-button" onClick={() => onOpenAuth('register')}>Build your solar workspace <Icon name="arrow" size={17} /></button></section>
      <PublicFooter onPageChange={onPageChange} onOpenAuth={onOpenAuth} onManageCookies={onManageCookies} />
    </> : page === 'testimonials' ? <>
      <section className="testimonial-intro"><span className="public-eyebrow">CUSTOMER STORIES</span><h1>Good work shines<br /><em>through every story.</em></h1><p>A space for the people and teams behind every solar project.</p><button className="text-button" onClick={() => onPageChange('home')}>← Back to home</button></section>
      <section className="testimonial-gallery" aria-label="Solar customer testimonial examples">{testimonials.map((item, index) => <article className={`testimonial-card testimonial-card-${index + 1}`} key={item.type}><SolarImage src={item.image} alt={`${item.type} solar project in ${item.place}`} /><div className="testimonial-shade"/><div className="testimonial-content"><span className="sample-label">SAMPLE — REPLACE WITH APPROVED STORY</span><p>“{item.quote}”</p><div className="testimonial-attribution"><span className="testimonial-avatar">{item.mark}</span><span><strong>Customer story</strong><small>{item.type} · {item.place}</small></span></div></div></article>)}</section>
      <section className="testimonial-note"><span className="public-eyebrow">YOUR CUSTOMERS, YOUR STORIES</span><h2>Celebrate the people behind every installation.</h2><p>These cards are sample content. Add customer-approved quotes and photos before sharing this page publicly.</p><button className="primary-button" onClick={() => onOpenAuth('register')}>Manage projects with Suryan <Icon name="arrow" size={17} /></button></section>
      <PublicFooter onPageChange={onPageChange} onOpenAuth={onOpenAuth} onManageCookies={onManageCookies} />
    </> : <>
      <LegalDocument page={page} />
      <PublicFooter onPageChange={onPageChange} onOpenAuth={onOpenAuth} onManageCookies={onManageCookies} />
    </>}
  </main>
}

function LegalDocument({ page }: { page: 'privacy' | 'terms' | 'refunds' }) {
  const title = { privacy: 'Privacy Policy', terms: 'Terms and Conditions', refunds: 'Refund and Cancellation Policy' }[page]
  return <article className="legal-page"><span className="public-eyebrow">LAST REVIEWED · 11 DECEMBER 2026 · DRAFT FOR BUSINESS REVIEW</span><h1>{title}</h1><p className="legal-intro">This is a product starter policy, not legal advice. The operator must replace the marked business/contact details and have counsel review it before accepting real customers.</p>
    {page === 'privacy' ? <>
      <h2>Who operates this service</h2><p><strong>{LEGAL_BUSINESS_NAME}</strong> operates Suryan Solar ERP &amp; CRM at the registered address <strong>{LEGAL_BUSINESS_ADDRESS}</strong>. Privacy requests: <a href={`mailto:${import.meta.env.VITE_PRIVACY_EMAIL || GRIEVANCE_EMAIL}`}>{import.meta.env.VITE_PRIVACY_EMAIL || GRIEVANCE_EMAIL}</a>.</p>
      <h2>Information and purposes</h2><p>We collect account name, work email, company name and company URL to create and secure accounts; user-entered lead/customer contact and site information to run solar sales and service workflows; project, inventory, quotation, invoice and support records to provide the workspace; and security/audit events to operate and protect it. Do not enter Aadhaar, payment card details, health data, or unrelated personal information.</p>
      <h2>Minimum collection and sharing</h2><p>Enter only fields needed for the solar workflow. Customer contact data is tenant-scoped in the application. Data may be processed by the company's configured hosting/database, Firebase Authentication for sign-in, Razorpay only during payment, and optional Google, email or WhatsApp integrations when enabled. Photos currently load from Unsplash. The optional AI helper sends only a fixed task category and aggregate tenant-scoped counts (no customer names or contact details) to Google Gemini after the user checks its separate consent box; typed question text stays on this server and is not forwarded. It is disabled unless the operator configures a paid API key.</p>
      <h2>Retention, rights and security</h2><p>After a successful workspace record change, Suryan sends the signed-in user a brief confirmation email naming the company workspace, module and action; it does not include customer or project details. The company workspace owner controls records and must set retention periods, respond to access/correction/erasure requests, and delete information when no longer needed unless law requires retention. Contact the grievance officer below to request access, correction, deletion, or raise a privacy concern. Access controls, tenant scoping and audit logs are used; no online system can promise zero risk. Payment credentials are handled by Razorpay and should not be stored in CRM notes.</p>
      <h2>Cookies and external services</h2><p>Currently the site stores a local preference for cookie consent and theme selection; analytics/ad tracking is not installed. Google authentication, Razorpay checkout, and remote solar images make requests to their providers only when their feature/content is used. A survey map is embedded from Google Maps only after the user explicitly chooses to share the selected site coordinates. See Cookie settings to choose optional cookies; enabling that choice does not activate analytics until the operator adds a disclosed tracker.</p>
      <h2>Grievance contact</h2><p>{GRIEVANCE_OFFICER_NAME}{GRIEVANCE_PHONE ? ` · ${GRIEVANCE_PHONE}` : ''} · <a href={`mailto:${GRIEVANCE_EMAIL}`}>{GRIEVANCE_EMAIL}</a>. Configure real details before launch.</p>
    </> : page === 'terms' ? <>
      <h2>Using Suryan</h2><p>The service provides software tools for solar companies. You are responsible for your account credentials, the authority to enter customer information, role assignments, and reviewing data before relying on quotations, system sizing, tax calculations, or project records.</p>
      <h2>Customer and company data</h2><p>Your company remains responsible for customer-facing promises, consent, notices, warranty terms, subsidies, net-metering applications, and statutory records. Do not upload information you are not authorized to use. The operator may restrict access for security or legal reasons.</p>
      <h2>Integrations and availability</h2><p>Google, Firebase, Gemini, WhatsApp, email and payment services are third-party services with their own terms. Integrations may be unavailable or changed. AI output is informational and must be checked by a human; it is not legal, financial, engineering, or safety advice.</p>
      <h2>Commercial terms</h2><p>Pricing, service levels, subscription periods and any liability limits must be specified in a signed order or contract. No subscription price or uptime promise is created by this draft policy. Applicable mandatory consumer rights are not waived.</p>
    </> : <>
      <h2>Software workspace</h2><p>This workspace currently has no in-app SaaS subscription checkout or subscription cancellation flow. If paid subscriptions are introduced, the operator must publish the price, billing cycle, cancellation effective date, renewal handling, refund eligibility, processing timeline and grievance process before taking payment.</p>
      <h2>Solar products and services</h2><p>Invoices and payments in the customer portal relate to the solar company's own invoice. The installing company must provide its project-specific cancellation, return, warranty and refund terms before the customer accepts a quotation or pays. Nothing here overrides rights under applicable Indian law. For a payment already made, contact the company named on the invoice first.</p>
      <h2>Payment support</h2><p>Payment processing is handled by Razorpay when enabled. Include the invoice number and payment reference in a request; never email card credentials, passwords, or OTPs. Grievance contact: <a href={`mailto:${GRIEVANCE_EMAIL}`}>{GRIEVANCE_EMAIL}</a>.</p>
    </>}
  </article>
}

function PublicFooter({ onPageChange, onOpenAuth, onManageCookies }: { onPageChange: (page: PublicPage) => void; onOpenAuth: (mode: 'login' | 'register') => void; onManageCookies: () => void }) {
  return <footer className="public-footer"><button className="public-brand" onClick={() => onPageChange('home')}><span className="brand-mark"><Icon name="sun" size={19} /></span><span><strong>Suryan</strong><small>SOLAR OPERATIONS</small></span></button><span>One workspace for every solar project.</span><div className="legal-footer-links"><button onClick={() => onPageChange('privacy')}>Privacy</button><button onClick={() => onPageChange('terms')}>Terms</button><button onClick={() => onPageChange('refunds')}>Refunds &amp; cancellation</button><button onClick={onManageCookies}>Cookie settings</button><button onClick={() => onPageChange('testimonials')}>Testimonials</button><button onClick={() => onOpenAuth('login')}>Sign in</button></div><div className="legal-operator"><strong>{LEGAL_BUSINESS_NAME}</strong><span>{LEGAL_BUSINESS_ADDRESS}</span><span>Grievance officer: {GRIEVANCE_OFFICER_NAME} · {GRIEVANCE_EMAIL}{GRIEVANCE_PHONE ? ` · ${GRIEVANCE_PHONE}` : ''}</span></div></footer>
}

function CookieConsent({ visible, onSave }: { visible: boolean; onSave: (choice: 'essential' | 'optional') => void }) {
  if (!visible) return null
  return <aside className="cookie-banner" aria-label="Cookie preferences"><div><strong>Cookie preferences</strong><p>Essential storage keeps your sign-in session, theme and this choice working. Analytics and advertising trackers are currently off. Optional cookies are not active.</p></div><div><button className="secondary-button" onClick={() => onSave('essential')}>Essential only</button><button className="primary-button" onClick={() => onSave('optional')}>Allow optional cookies</button></div></aside>
}

function AIAssistant({ onAuthenticationRequired }: { onAuthenticationRequired: () => void }) {
  const [open, setOpen] = useState(false)
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionMissing, setSessionMissing] = useState(false)
  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form)
    if (values.get('aiDataConsent') !== 'on') { setError('Please agree before sending this question to the AI provider.'); return }
    setLoading(true); setError(''); setAnswer('')
    try {
      const response = await fetch(`${API_URL}/api/v1/assistant`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: values.get('question'), shareAggregatedData: true }) })
      const result = await response.json()
      if (response.status === 401) {
        setSessionMissing(true)
        setError('Your sign-in session is missing or expired. Sign in again to use the AI helper.')
        return
      }
      if (!response.ok) throw new Error(result.message || 'AI assistant is unavailable')
      setAnswer(result.data.answer); form.reset()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'AI assistant is unavailable') }
    finally { setLoading(false) }
  }
  return <div className="ai-assistant"><button className="ai-launch" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label="Open solar workspace AI assistant">✦ <span>AI helper</span></button>{open && <section className="ai-panel"><header><div><strong>Solar workspace helper</strong><small>Answers from your company’s aggregate counts</small></div><button onClick={() => setOpen(false)} aria-label="Close AI helper">×</button></header><p>Ask about project stages, lead counts or stock alerts. The helper does not receive names, phone numbers, email addresses, invoices or free-text CRM notes. Your typed text stays on this server; only a fixed task category and aggregate counts go to Google Gemini after you consent. Do not type personal details.</p>{!sessionMissing && <form onSubmit={(event) => void ask(event)}><label htmlFor="assistant-question">Your question</label><textarea id="assistant-question" name="question" rows={3} maxLength={800} required placeholder="Which project stage has the most projects?"/><label className="ai-consent"><input type="checkbox" name="aiDataConsent" required/><span>I agree to share limited company-level counts and a fixed task category with Google Gemini for this answer.</span></label><button className="primary-button" disabled={loading}>{loading ? 'Thinking…' : 'Ask helper'}</button></form>}{error && <p className="form-error" role="alert">{error}</p>}{sessionMissing && <button className="primary-button" type="button" onClick={onAuthenticationRequired}>Return to sign in</button>}{answer && <div className="ai-answer"><strong>Answer</strong><p>{answer}</p></div>}</section>}</div>
}

function Dashboard({ onNewLead, live = false, role = 'OWNER', name = 'Arjun' }: { onNewLead: () => void; live?: boolean; role?: string; name?: string }) {
  const [stats, setStats] = useState<{ leads?: number; projects?: number; revenue?: number; outstanding?: number; lowStock?: number; stockValuation?: number; projectMargin?: number; overdueInvoices?: number; receivableAgeing?: { days1to30: number; days31to60: number; days61to90: number; daysOver90: number }; monthlyRevenue?: { month: string; value: number }[]; pipeline?: { status: string; count: number }[]; upcomingFollowUps?: { id: string; name: string; nextFollowUp: string; temperature: string }[]; recentActivities?: { id: string; type: string; summary: string; leadName: string; createdAt: string }[]; team?: { name: string | null; leads: number; pipelineValue: number }[] } | null>(null)
  useEffect(() => {
    if (!live) return
    fetch(`${API_URL}/api/v1/dashboard`, { credentials: 'include' }).then(async (response) => { if (response.ok) { const result = await response.json(); setStats(result.data) } }).catch(() => {})
  }, [live])
  const money = (value = 0) => `₹${(value / 100000).toFixed(2)}L`
  const chartSeries = stats?.monthlyRevenue?.length ? stats.monthlyRevenue.map((item) => ({ month: item.month, value: item.value / 100000 })) : revenue
  const maxRevenue = Math.max(...chartSeries.map((item) => item.value), 1)
  const pipelineCount = (status: string, fallback: number) => stats?.pipeline?.find((item) => item.status === status)?.count ?? fallback
  const pipelineItems = stats?.pipeline?.length ? stats.pipeline.map((item) => ({ label: item.status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()), value: item.count })) : [{ label: 'New', value: 124 }, { label: 'Qualified', value: 86 }, { label: 'Proposal', value: 52 }, { label: 'Won', value: 31 }]
  const pipelineTotal = pipelineItems.reduce((sum, item) => sum + item.value, 0)
  const chartTotal = chartSeries.reduce((sum, item) => sum + item.value, 0)
  const followUps = stats?.upcomingFollowUps
  const roleCanSeeFinance = ['OWNER', 'ADMIN', 'ACCOUNTS'].includes(role)
  const roleCanSeeSalesValues = ['OWNER', 'ADMIN', 'SALES'].includes(role)
  const roleMetrics = roleCanSeeFinance
    ? [{ label: 'Collections', value: stats ? money(stats.revenue) : '₹18.42L', change: 'Paid invoices', tone: 'green' }, { label: 'Active projects', value: stats ? String(stats.projects || 0) : '38', change: 'Live portfolio', tone: 'blue' }, { label: 'Leads', value: stats ? String(stats.leads || 0) : '124', change: 'In your pipeline', tone: 'amber' }, { label: 'Outstanding', value: stats ? money(stats.outstanding) : '₹27.86L', change: `${stats?.overdueInvoices || 0} overdue invoices`, tone: 'red' }]
    : role === 'SALES' ? [{ label: 'Leads', value: String(stats?.leads || 0), change: 'In your pipeline', tone: 'amber' }, { label: 'Hot leads', value: String(pipelineCount('NEW', 0) + pipelineCount('QUALIFIED', 0)), change: 'Ready for follow-up', tone: 'red' }, { label: 'Active projects', value: String(stats?.projects || 0), change: 'Won work in progress', tone: 'blue' }, { label: 'Follow-ups', value: String(followUps?.length || 0), change: 'Coming up soon', tone: 'green' }]
    : ['SURVEYOR', 'DESIGNER'].includes(role) ? [{ label: 'Active projects', value: String(stats?.projects || 0), change: 'Work in delivery', tone: 'blue' }, { label: 'Leads', value: String(stats?.leads || 0), change: 'Potential sites', tone: 'amber' }, { label: 'Low stock alerts', value: String(stats?.lowStock || 0), change: 'Check availability', tone: 'red' }, { label: 'Upcoming follow-ups', value: String(followUps?.length || 0), change: 'Scheduled activities', tone: 'green' }]
    : ['PURCHASE', 'STORE', 'INSTALLER', 'PROJECT_MANAGER'].includes(role) ? [{ label: 'Active projects', value: String(stats?.projects || 0), change: 'Live delivery work', tone: 'blue' }, { label: 'Low stock alerts', value: String(stats?.lowStock || 0), change: 'Replenishment needed', tone: 'red' }, { label: 'Leads', value: String(stats?.leads || 0), change: 'Company pipeline', tone: 'amber' }, { label: 'Upcoming follow-ups', value: String(followUps?.length || 0), change: 'Scheduled activities', tone: 'green' }]
    : [{ label: 'Active projects', value: String(stats?.projects || 0), change: 'Company delivery', tone: 'blue' }, { label: 'Open leads', value: String(stats?.leads || 0), change: 'Company pipeline', tone: 'amber' }, { label: 'Low stock alerts', value: String(stats?.lowStock || 0), change: 'Needs attention', tone: 'red' }, { label: 'Upcoming tasks', value: String(followUps?.length || 0), change: 'Scheduled activities', tone: 'green' }]
  const roleFocus: Record<string, { title: string; description: string }> = { OWNER: { title: 'Company overview', description: 'Review sales, cash flow, project delivery and team activity.' }, ADMIN: { title: 'Workspace health', description: 'Keep your team, records and daily operations moving.' }, SALES: { title: 'Sales today', description: 'Follow up with leads and keep quotes moving toward approval.' }, SURVEYOR: { title: 'Surveys to complete', description: 'Plan site visits and capture measurements for solar designs.' }, DESIGNER: { title: 'Design queue', description: 'Turn survey details into reliable system sizing and BOMs.' }, PURCHASE: { title: 'Procurement queue', description: 'Track supplier quotes, purchase orders and incoming materials.' }, STORE: { title: 'Stock readiness', description: 'Keep warehouse stock, material issues and serial records current.' }, INSTALLER: { title: 'Field work', description: 'Review assigned installs, checklists and quality checks.' }, PROJECT_MANAGER: { title: 'Project delivery', description: 'Watch milestones, blockers and installation progress.' }, ACCOUNTS: { title: 'Finance overview', description: 'Review collections, overdue invoices and project costs.' }, SERVICE: { title: 'Service queue', description: 'Resolve customer tickets and keep AMC visits on schedule.' }, STAFF: { title: 'My workspace', description: 'See your team’s key updates and upcoming work.' } }
  return (
    <>
      <div className="page-heading">
        <div><span className="section-kicker">{(roleFocus[role] || roleFocus.OWNER).title.toUpperCase()}</span><h1>Good morning, {name.split(' ')[0]}</h1><p>{(roleFocus[role] || roleFocus.OWNER).description}</p></div>
        <div className="heading-actions"><button className="secondary-button" onClick={() => window.print()}><Icon name="download" size={17} /> Export</button><button className="primary-button" onClick={onNewLead}><Icon name="plus" size={18} /> New lead</button></div>
      </div>
      <section className="metrics-grid">{roleMetrics.map((metric) => <Metric key={metric.label} label={metric.label} value={metric.value} change={metric.change} tone={metric.tone} />)}</section>
      <section className="dashboard-grid">
        {roleCanSeeFinance ? <div className="card revenue-card">
          <div className="card-head"><div><span className="card-kicker">COLLECTIONS · LAST 6 MONTHS</span><h2>Revenue overview</h2><p className="chart-subtitle">Total collected <strong>{money(chartTotal * 100000)}</strong></p></div><span className="chart-unit">₹ in lakhs</span></div>
          <div className="chart-wrap">
            <div className="chart-y"><span>{maxRevenue.toFixed(0)}</span><span>{(maxRevenue * .75).toFixed(0)}</span><span>{(maxRevenue * .5).toFixed(0)}</span><span>{(maxRevenue * .25).toFixed(0)}</span><span>0</span></div>
            <div className="chart">
              <div className="grid-lines"><i/><i/><i/><i/></div>
              {chartSeries.map((item) => <div className="bar-column" key={item.month}><div className="bar" title={`${item.month}: ${stats ? money(item.value * 100000) : `₹${item.value}L`}`} style={{ height: `${item.value ? Math.max(3, item.value / maxRevenue * 92) : 1}%` }}><span>{stats ? money(item.value * 100000) : `₹${item.value}L`}</span></div><b>{item.month}</b></div>)}
            </div>
          </div>
        </div> : <div className="card revenue-card role-focus-card"><div className="card-head"><div><span className="card-kicker">WORK BY LEAD STAGE</span><h2>Your team’s pipeline</h2><p className="chart-subtitle">Open work across the current CRM stages.</p></div></div><div className="role-pipeline-list">{pipelineItems.map((item) => <div key={item.label}><span>{item.label}</span><strong>{item.value}</strong><i><b style={{ width: `${pipelineTotal ? item.value / pipelineTotal * 100 : 0}%` }}/></i></div>)}</div></div>}
        <div className="card funnel-card">
          <div className="card-head"><div><span className="card-kicker">LEAD STATUS</span><h2>Sales pipeline</h2></div><span className="chart-total">{pipelineTotal} leads</span></div>
          <PipelineDonut items={pipelineItems} total={pipelineTotal} />
          <div className="conversion"><span>Won conversion</span><strong>{stats ? `${pipelineCount('WON', 0) / Math.max(1, stats.leads || 0) * 100 | 0}%` : '25.0%'}</strong></div>
        </div>
      </section>
      <section className="bottom-grid">
        <div className="card tasks-card">
          <div className="card-head"><div><span className="card-kicker">TODAY</span><h2>Upcoming & overdue</h2></div><button className="link-button">View all</button></div>
          {followUps?.length ? followUps.slice(0, 3).map((lead) => <Task key={lead.id} icon="phone" tone={lead.temperature === 'HOT' ? 'red' : 'amber'} title={`Follow up — ${lead.name}`} detail={`${lead.temperature} lead`} time={new Date(lead.nextFollowUp).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} />) : <><Task icon="phone" tone="red" title="Follow up — Amit Sharma" detail="Hot lead • 5 kW on-grid" time="10:30 AM" /><Task icon="survey" tone="amber" title="Site survey — Pooja Mehta" detail="Jaipur • 8 kW hybrid" time="12:00 PM" /><Task icon="quote" tone="blue" title="Quote approval — GreenTech" detail="Commercial • ₹38.5L" time="2:30 PM" /></>}
        </div>
        <div className="card activity-card">
          <div className="card-head"><div><span className="card-kicker">LIVE</span><h2>Recent activity</h2></div></div>
          {stats?.recentActivities?.length ? stats.recentActivities.slice(0, 3).map((item) => <Activity key={item.id} initials={item.leadName.slice(0, 2).toUpperCase()} name={item.leadName} text={`${item.type.toLowerCase()}: ${item.summary}`} time={new Date(item.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} />) : <><Activity initials="RS" name="Rohit Singh" text="converted LD-1048 to a customer" time="8 min" /><Activity initials="NJ" name="Neha Jain" text="created quotation QT-2026-089" time="24 min" /><Activity initials="AK" name="Amit Kumar" text="completed installation QC" time="1 hr" /></>}
        </div>
      </section>
      <section className="insights-grid">
        <div className="card insight-card"><div className="card-head"><div><span className="card-kicker">{roleCanSeeFinance ? 'FINANCE & OPERATIONS' : 'OPERATIONS'}</span><h2>{roleCanSeeFinance ? 'Portfolio health' : 'Work readiness'}</h2></div><span className="status good">{(stats?.lowStock || 0) > 0 ? 'Needs review' : 'On track'}</span></div>{roleCanSeeFinance ? <><div className="health-row"><span>Project profitability</span><strong>{stats ? `${(stats.projectMargin || 0).toFixed(1)}%` : '24.8%'} <small>avg. margin</small></strong></div><div className="health-row"><span>Stock valuation</span><strong>{stats ? money(stats.stockValuation) : '₹86.4L'}</strong></div><div className="health-row"><span>Outstanding</span><strong>{stats ? money(stats.outstanding) : '₹27.86L'}</strong></div>{stats?.receivableAgeing && <ReceivableChart ageing={stats.receivableAgeing} money={money} />}</> : <><div className="health-row"><span>Projects in progress</span><strong>{stats?.projects || 0}</strong></div><div className="health-row"><span>Stock alerts</span><strong>{stats?.lowStock || 0}</strong></div><div className="health-row"><span>Follow-ups to review</span><strong>{followUps?.length || 0}</strong></div></>}</div>
        <div className="card insight-card"><div className="card-head"><div><span className="card-kicker">TEAM</span><h2>Lead pipeline by owner</h2></div><button className="link-button">View team</button></div>{stats?.team?.length ? stats.team.slice(0, 3).map((member, index) => <div className="team-row" key={member.name}><span className={`avatar small ${index === 1 ? 'teal-avatar' : index > 1 ? 'amber-avatar' : ''}`}>{(member.name || 'NA').slice(0, 2).toUpperCase()}</span><div><strong>{member.name}</strong><span>{member.leads} leads assigned</span></div>{roleCanSeeSalesValues && <b>{money(member.pipelineValue)}</b>}</div>) : <><div className="team-row"><span className="avatar small">RS</span><div><strong>Rohit Singh</strong><span>Sales · 12 deals won</span></div>{roleCanSeeSalesValues && <b>₹42.8L</b>}</div><div className="team-row"><span className="avatar small teal-avatar">NJ</span><div><strong>Neha Jain</strong><span>Sales · 9 deals won</span></div>{roleCanSeeSalesValues && <b>₹36.2L</b>}</div><div className="team-row"><span className="avatar small amber-avatar">AK</span><div><strong>Amit Kumar</strong><span>Field · 18 installs</span></div><b>96%</b></div></>}</div>
        <div className="card insight-card alerts-card"><div className="card-head"><div><span className="card-kicker">NEEDS ATTENTION</span><h2>Automated alerts</h2></div><span className="alert-count">{(roleCanSeeFinance ? stats?.overdueInvoices || 0 : 0) + (stats?.lowStock || 0) + (followUps?.length || 0)}</span></div>{roleCanSeeFinance && <div className="alert-row"><i className="alert-dot red-dot"/><span><strong>{stats ? `${stats.overdueInvoices || 0} invoices overdue` : '4 invoices overdue'}</strong><small>{stats ? `${money(stats.outstanding)} receivables need attention` : '₹6.82L outstanding · Accounts'}</small></span><b>›</b></div>}<div className="alert-row"><i className="alert-dot amber-dot"/><span><strong>{stats ? `${stats.lowStock || 0} items below reorder level` : 'Inverter stock is low'}</strong><small>Review inventory replenishment</small></span><b>›</b></div><div className="alert-row"><i className="alert-dot blue-dot"/><span><strong>{stats ? `${followUps?.length || 0} follow-ups due soon` : '3 follow-ups due today'}</strong><small>Leads waiting for a follow-up</small></span><b>›</b></div></div>
      </section>
    </>
  )
}

function Metric({ label, value, change, tone }: { label: string; value: string; change: string; tone: string }) {
  return <article className="metric"><div className={`metric-icon ${tone}`}><Icon name={tone === 'red' ? 'account' : tone === 'blue' ? 'project' : tone === 'amber' ? 'users' : 'bolt'} size={19} /></div><div className="metric-main"><span>{label}</span><strong>{value}</strong></div><span className={`metric-change ${tone}`}>{change}</span></article>
}

const chartColors = ['#4388F5', '#765FEA', '#28B5B1', '#46A7E8', '#8B78F7', '#48B997', '#F0A95C']
function PipelineDonut({ items, total }: { items: { label: string; value: number }[]; total: number }) {
  const circumference = 2 * Math.PI * 43
  let offset = 0
  return <div className="pipeline-visual">
    <div className="donut-wrap" role="img" aria-label={`${total} leads across ${items.length} statuses`}>
      <svg viewBox="0 0 112 112" aria-hidden="true"><circle className="donut-track" cx="56" cy="56" r="43" />{items.map((item, index) => {
        const length = total ? circumference * item.value / total : 0
        const circle = <circle key={item.label} cx="56" cy="56" r="43" fill="none" stroke={chartColors[index % chartColors.length]} strokeWidth="12" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} transform="rotate(-90 56 56)" />
        offset += length
        return circle
      })}</svg><div className="donut-center"><strong>{total}</strong><span>Total leads</span></div>
    </div>
    <div className="pipeline-legend">{items.map((item, index) => <div key={item.label}><i style={{ background: chartColors[index % chartColors.length] }} /><span>{item.label}</span><b>{item.value}<small>{total ? ` · ${Math.round(item.value / total * 100)}%` : ''}</small></b></div>)}</div>
  </div>
}

function ReceivableChart({ ageing, money }: { ageing: { days1to30: number; days31to60: number; days61to90: number; daysOver90: number }; money: (value?: number) => string }) {
  const buckets = [{ label: '1–30 days', value: ageing.days1to30 }, { label: '31–60 days', value: ageing.days31to60 }, { label: '61–90 days', value: ageing.days61to90 }, { label: '90+ days', value: ageing.daysOver90 }]
  const maximum = Math.max(...buckets.map((bucket) => bucket.value), 1)
  return <div className="ageing-chart"><strong>Overdue receivables by age</strong>{buckets.map((bucket) => <div className="ageing-bar-row" key={bucket.label}><span>{bucket.label}</span><div><i style={{ width: `${bucket.value ? Math.max(3, bucket.value / maximum * 100) : 0}%` }} /></div><b>{money(bucket.value)}</b></div>)}</div>
}

function Task({ icon, tone, title, detail, time }: { icon: IconName; tone: string; title: string; detail: string; time: string }) {
  return <div className="task-row"><div className={`task-icon ${tone}`}><Icon name={icon} size={18} /></div><div className="task-copy"><strong>{title}</strong><span>{detail}</span></div><time>{time}</time><button aria-label={`More options for ${title}`}>•••</button></div>
}

function Activity({ initials, name, text, time }: { initials: string; name: string; text: string; time: string }) {
  return <div className="activity-row"><div className="avatar small">{initials}</div><div><p><strong>{name}</strong> {text}</p><span>{time} ago</span></div></div>
}

function LeadActivityPanel({ lead, onClose }: { lead: { id: string; name: string }; onClose: () => void }) {
  const [activities, setActivities] = useState<{ id: string; type: string; summary: string; createdAt: string }[]>([])
  const [error, setError] = useState('')
  async function load() {
    const response = await fetch(`${API_URL}/api/v1/leads/${lead.id}/activities`, { credentials: 'include' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.message || 'Could not load activity')
    setActivities(result.data)
  }
  useEffect(() => { load().catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load activity')) }, [lead.id])
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      const response = await fetch(`${API_URL}/api/v1/leads/${lead.id}/activities`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: form.get('type'), summary: form.get('summary') }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Could not save activity')
      await load(); formElement.reset()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save activity') }
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="modal-card timeline-card"><div className="modal-head"><div><span className="card-kicker">CUSTOMER 360°</span><h2>{lead.name}</h2></div><button type="button" onClick={onClose}><Icon name="close" size={18} /></button></div><form className="timeline-form" onSubmit={add}><select name="type"><option value="CALL">Call</option><option value="WHATSAPP">WhatsApp</option><option value="EMAIL">Email</option><option value="MEETING">Meeting</option><option value="FOLLOW_UP">Follow-up</option><option value="NOTE">Note</option></select><input name="summary" required placeholder="Add a call summary or next step…" /><PrivacyAcknowledgement/><button className="primary-button" type="submit">Add activity</button></form>{error && <div className="form-error modal-error">{error}</div>}<div className="timeline-list">{activities.length ? activities.map((item) => <article key={item.id}><span className="timeline-dot"/><div><strong>{item.type.replace('_', ' ')}</strong><p>{item.summary}</p><time>{new Date(item.createdAt).toLocaleString('en-IN')}</time></div></article>) : <p className="empty-state">No activity yet. Log the first call or follow-up.</p>}</div></section></div>
}

function Customer360Panel({ customer, onClose }: { customer: Record<string, unknown>; onClose: () => void }) {
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    fetch(`${API_URL}/api/v1/customers/${String(customer.id)}/360`, { credentials: 'include' }).then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.message || 'Could not load customer'); setProfile(result.data) }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load customer'))
  }, [customer.id])
  const list = (key: string) => Array.isArray(profile?.[key]) ? profile[key] as Record<string, unknown>[] : []
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="modal-card timeline-card"><div className="modal-head"><div><span className="card-kicker">CUSTOMER 360°</span><h2>{String(profile?.name || customer.name)}</h2></div><button type="button" onClick={onClose}><Icon name="close" size={18} /></button></div>{error && <p className="form-feedback">{error}</p>}{profile && <><div className="customer-summary"><span>{String(profile.phone || 'Phone not set')}</span><span>{String(profile.email || 'Email not set')}</span><span>{[profile.city, profile.state].filter(Boolean).join(', ') || String(profile.address || 'Address not set')}</span><span>{String(profile.gstin || 'GSTIN not set')}</span></div><div className="customer-sections">{([['Sites & surveys', 'sites'], ['Projects', 'projects'], ['Quotations', 'quotations'], ['Invoices & payments', 'invoices'], ['Service tickets', 'tickets']] as const).map(([label, key]) => <section key={key}><h3>{label} <span>{list(key).length}</span></h3>{list(key).length ? list(key).map((item) => <p key={String(item.id)}><strong>{String(item.number || item.name || item.subject || item.address || 'Record')}</strong><span>{String(item.status || item.systemType || item.total || '')}</span></p>) : <p className="profile-empty">No records linked yet.</p>}</section>)}</div></>}</section></div>
}

function CustomerPortal() {
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState('')
  const [ticketOpen, setTicketOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  async function load() {
    const response = await fetch(`${API_URL}/api/v1/portal`, { credentials: 'include' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.message || 'Could not load your solar workspace')
    setProfile(result.data)
  }
  useEffect(() => { void load().catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load your workspace')) }, [])
  const list = (key: string) => Array.isArray(profile?.[key]) ? profile[key] as Record<string, unknown>[] : []
  async function decide(quote: Record<string, unknown>, decision: 'APPROVED' | 'REJECTED') {
    try {
      const response = await fetch(`${API_URL}/api/v1/portal/quotations/${String(quote.id)}/decision`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Could not update quotation')
      await load(); setError(`Quotation ${decision.toLowerCase()}.`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update quotation') }
  }
  async function createTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError('')
    const form = new FormData(event.currentTarget)
    try {
      const response = await fetch(`${API_URL}/api/v1/portal/tickets`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject: form.get('subject'), description: form.get('description'), priority: form.get('priority'), privacyAcknowledged: form.get('privacyAcknowledgement') === 'on' }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Could not submit service request')
      setTicketOpen(false); await load(); setError('Your service request has been submitted.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not submit service request') }
    finally { setSaving(false) }
  }
  async function payInvoice(invoice: Record<string, unknown>) {
    try {
      const response = await fetch(`${API_URL}/api/payments/razorpay/order`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoiceId: invoice.id }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Could not start checkout')
      if (!window.Razorpay) await new Promise<void>((resolve, reject) => { const script = document.createElement('script'); script.src = 'https://checkout.razorpay.com/v1/checkout.js'; script.onload = () => resolve(); script.onerror = () => reject(new Error('Payment checkout could not be loaded')); document.body.appendChild(script) })
      if (!window.Razorpay) throw new Error('Payment checkout is unavailable')
      const order = result.data as { keyId: string; orderId: string; amount: number; currency: string; invoiceId: string; invoiceNumber: string }
      new window.Razorpay({ key: order.keyId, amount: order.amount, currency: order.currency, name: 'Suryan Solar', description: `Invoice ${order.invoiceNumber}`, order_id: order.orderId, theme: { color: '#24745b' }, handler: (payment) => {
        void fetch(`${API_URL}/api/payments/razorpay/verify`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoiceId: order.invoiceId, ...payment }) }).then(async (verified) => { const data = await verified.json(); if (!verified.ok) throw new Error(data.message || 'Payment verification failed'); await load(); setError('Payment received. Your invoice has been updated.') }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Payment verification failed'))
      } }).open()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not start checkout') }
  }
  const money = (value: unknown) => `₹${Number(value || 0).toLocaleString('en-IN')}`
  return <><div className="page-heading"><div><span className="section-kicker">CUSTOMER WORKSPACE</span><h1>Welcome, {String(profile?.name || 'customer')}</h1><p>Track your solar installation, quotations and service in one place.</p></div><button className="primary-button" onClick={() => setTicketOpen(true)}><Icon name="plus" size={18} /> Request service</button></div>{error && <p className="form-feedback">{error}</p>}{!profile ? <section className="card empty-state">Loading your projects…</section> : <div className="portal-grid">{([['Your projects', 'projects'], ['Quotations', 'quotations'], ['Invoices & payments', 'invoices'], ['Service requests', 'tickets'], ['AMC coverage', 'amcContracts']] as const).map(([label, key]) => <section className="card portal-card" key={key}><div className="card-head"><div><span className="card-kicker">CUSTOMER PORTAL</span><h2>{label}</h2></div><span className="status">{list(key).length}</span></div>{list(key).length ? list(key).map((item) => <article className="portal-record" key={String(item.id)}><div><strong>{String(item.name || item.number || item.subject || 'Solar record')}</strong><span>{String(item.status || 'Active')}{item.capacityKw ? ` · ${String(item.capacityKw)} kW` : ''}</span></div>{key === 'quotations' && ['DRAFT', 'SENT'].includes(String(item.status)) ? <div className="portal-actions"><button className="link-button" onClick={() => void decide(item, 'APPROVED')}>Approve · {money(item.total)}</button><button className="link-button" onClick={() => void decide(item, 'REJECTED')}>Decline</button></div> : key === 'invoices' ? <div className="portal-actions"><span>{money(item.total)} · Paid {money(item.paidAmount)}</span>{Number(item.paidAmount || 0) < Number(item.total || 0) && <button className="primary-button" onClick={() => void payInvoice(item)}>Pay balance</button>}</div> : key === 'projects' ? <div className="portal-progress"><i style={{ width: `${Math.min(100, Math.max(0, Number(item.progress || 0)))}%` }}/><span>{Number(item.progress || 0)}% complete</span></div> : null}</article>) : <p className="profile-empty">No records to show yet.</p>}</section>)}</div>}{ticketOpen && <div className="modal-backdrop"><form className="modal-card" onSubmit={(event) => void createTicket(event)}><div className="modal-head"><div><span className="card-kicker">AFTER-SALES SUPPORT</span><h2>Request service</h2></div><button type="button" onClick={() => setTicketOpen(false)}><Icon name="close" size={18}/></button></div><div className="modal-fields"><label>Issue summary<input name="subject" required minLength={3}/></label><label>Priority<select name="priority"><option>MEDIUM</option><option>LOW</option><option>HIGH</option></select></label><label className="full-field">Details<textarea name="description" rows={4}/></label></div><PrivacyAcknowledgement text="I agree to use my contact and service details to respond to this support request."/><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setTicketOpen(false)}>Cancel</button><button className="primary-button" disabled={saving}>{saving ? 'Sending…' : 'Submit request'}</button></div></form></div>}</>
}

function NotificationCenter({ live }: { live: boolean }) {
  const [items, setItems] = useState<Record<string, unknown>[]>([])
  const [open, setOpen] = useState(false)
  async function load() {
    if (!live) return
    const response = await fetch(`${API_URL}/api/v1/notifications`, { credentials: 'include' })
    const result = await response.json()
    if (response.ok && Array.isArray(result.data)) setItems(result.data)
  }
  useEffect(() => {
    void load().catch(() => {})
    const timer = window.setInterval(() => void load().catch(() => {}), 60_000)
    return () => window.clearInterval(timer)
  }, [live])
  async function markRead(item: Record<string, unknown>) {
    if (live && !item.readAt) {
      const response = await fetch(`${API_URL}/api/v1/notifications/${String(item.id)}/read`, { method: 'PATCH', credentials: 'include' })
      if (!response.ok) return
    }
    setItems((current) => current.map((row) => row.id === item.id ? { ...row, readAt: new Date().toISOString() } : row))
  }
  const unread = items.filter((item) => !item.readAt).length
  return <div className="notification-wrap"><button className="icon-button notification" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => { setOpen((value) => !value); if (!open) void load().catch(() => {}) }}><Icon name="bell" size={20} />{unread > 0 && <i />}</button>{open && <section className="notification-menu"><div className="notification-head"><strong>Notifications</strong><span>{unread} unread</span></div>{items.length ? items.slice(0, 12).map((item) => <button className={`notification-item ${item.readAt ? 'read' : ''}`} key={String(item.id)} onClick={() => void markRead(item)}><strong>{String(item.title)}</strong><span>{String(item.body)}</span><time>{new Date(String(item.createdAt)).toLocaleString('en-IN')}</time></button>) : <p className="empty-state">{live ? 'You are all caught up.' : 'Sign in to receive workspace reminders.'}</p>}</section>}</div>
}

function Leads({ authenticated = true }: { authenticated?: boolean }) {
  const [filter, setFilter] = useState('All leads')
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<string[][]>(() => {
    if (authenticated) return leadRows
    try {
      const saved = localStorage.getItem('suryan-demo:leads')
      return saved ? JSON.parse(saved) as string[][] : leadRows
    } catch { return leadRows }
  })
  const [recordIds, setRecordIds] = useState<Record<string, string>>({})
  const [showModal, setShowModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [historyLead, setHistoryLead] = useState<{ id: string; name: string } | null>(null)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (!authenticated) return
    fetch(`${API_URL}/api/v1/leads`, { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) return
        const result = await response.json()
        if (Array.isArray(result.data)) {
          setRecordIds(Object.fromEntries(result.data.map((lead: { id: string }) => [lead.id.slice(-6).toUpperCase(), lead.id])))
          setRows(result.data.map((lead: { id: string; name: string; location?: string; temperature: string; estimatedValue?: number; nextFollowUp?: string; ownerName?: string }) => [
            lead.id.slice(-6).toUpperCase(),
            lead.name,
            lead.location || 'Location not set',
            lead.temperature === 'HOT' ? 'Hot' : lead.temperature === 'COLD' ? 'Cold' : 'Warm',
            lead.estimatedValue ? `₹${(lead.estimatedValue / 100000).toFixed(1)}L` : '₹0',
            lead.nextFollowUp ? new Date(lead.nextFollowUp).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : 'Not set',
            lead.ownerName || 'Unassigned',
          ]))
        }
      })
      .catch(() => {})
  }, [authenticated])

  async function addLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    const form = new FormData(event.currentTarget)
    try {
      if (!authenticated) {
        const id = `DEMO${Date.now().toString().slice(-6)}`
        const added = [id, String(form.get('name')), String(form.get('location') || 'Location not set'), String(form.get('temperature')) === 'HOT' ? 'Hot' : String(form.get('temperature')) === 'COLD' ? 'Cold' : 'Warm', `₹${(Number(form.get('estimatedValue') || 0) / 100000).toFixed(1)}L`, form.get('nextFollowUp') ? new Date(String(form.get('nextFollowUp'))).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : 'Not set', 'Arjun']
        setRows((current) => {
          const updated = [added, ...current]
          localStorage.setItem('suryan-demo:leads', JSON.stringify(updated))
          return updated
        })
        setShowModal(false)
        return
      }
      const response = await fetch(`${API_URL}/api/v1/leads`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.get('name'),
          phone: form.get('phone'),
          email: form.get('email') || undefined,
          location: form.get('location'),
          temperature: form.get('temperature'),
          estimatedValue: Number(form.get('estimatedValue') || 0),
          source: form.get('source'),
          whatsappOptIn: form.get('whatsappOptIn') === 'on',
          nextFollowUp: form.get('nextFollowUp') || undefined,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Unable to save lead')
      const lead = result.data
      setRecordIds((current) => ({ ...current, [lead.id.slice(-6).toUpperCase()]: lead.id }))
      setRows((current) => [[
        lead.id.slice(-6).toUpperCase(),
        lead.name,
        lead.location || 'Location not set',
        lead.temperature === 'HOT' ? 'Hot' : lead.temperature === 'COLD' ? 'Cold' : 'Warm',
        `₹${(Number(lead.estimatedValue || 0) / 100000).toFixed(1)}L`,
        'Not set',
        'Unassigned',
      ], ...current])
      setShowModal(false)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to save lead')
    } finally {
      setSaving(false)
    }
  }

  async function sendWhatsApp(displayId: string) {
    const id = recordIds[displayId]
    if (!id) { setFormError('WhatsApp sending is only available for saved company leads.'); return }
    const raw = window.prompt('Enter the approved WhatsApp template body values, separated by commas. Leave blank for a template with no variables.')
    if (raw === null) return
    try {
      const response = await fetch(`${API_URL}/api/v1/messages/whatsapp`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipientType: 'LEAD', recipientId: id, parameters: raw.trim() ? raw.split(',').map((value) => value.trim()) : [] }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'WhatsApp message could not be sent')
      setFormError(`WhatsApp template sent to ${result.data.recipient}.`)
    } catch (reason) { setFormError(reason instanceof Error ? reason.message : 'WhatsApp message could not be sent') }
  }

  async function syncCalendar(displayId: string) {
    const id = recordIds[displayId]
    if (!id) return
    try {
      const response = await fetch(`${API_URL}/api/v1/calendar/lead-follow-up`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leadId: id }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Calendar sync failed')
      setFormError(result.message)
    } catch (reason) { setFormError(reason instanceof Error ? reason.message : 'Calendar sync failed') }
  }

  async function convertLead(displayId: string) {
    const id = recordIds[displayId]
    if (!id || !window.confirm('Create a customer profile from this lead?')) return
    try {
      const response = await fetch(`${API_URL}/api/v1/leads/${id}/convert-to-customer`, { method: 'POST', credentials: 'include' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Could not convert lead')
      setRows((current) => current.filter((row) => row[0] !== displayId))
      setFormError(`${result.data.name} is now in Customers.`)
    } catch (reason) { setFormError(reason instanceof Error ? reason.message : 'Could not convert lead') }
  }

  const filteredRows = rows.filter((row) => (filter === 'All leads' || row[3] === filter) && row.join(' ').toLowerCase().includes(query.toLowerCase()))

  return (
    <>
      <div className="page-heading"><div><span className="section-kicker">CRM</span><h1>Leads & customers</h1></div><button className="primary-button" onClick={() => setShowModal(true)}><Icon name="plus" size={18} /> Add lead</button></div>
      {formError && <p className="form-feedback">{formError}</p>}
      <section className="card table-card">
        <div className="table-toolbar"><div className="tabs">{['All leads', 'Hot', 'Warm', 'Cold'].map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div><div className="table-actions"><div className="search-box"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search leads..." /></div></div></div>
        <div className="table-scroll"><table><thead><tr><th>Lead ID</th><th>Customer</th><th>Location</th><th>Score</th><th>Estimated</th><th>Next follow-up</th><th>Owner</th><th></th></tr></thead><tbody>{filteredRows.length ? filteredRows.map((row) => <tr key={row[0]}>{row.map((cell, index) => <td key={cell}>{index === 3 ? <span className={`score ${cell.toLowerCase()}`}>{cell}</span> : index === 6 ? <span className="owner"><span className="avatar tiny">{cell[0]}</span>{cell}</span> : cell}</td>)}<td>{authenticated && <><button className="link-button" onClick={() => setHistoryLead({ id: recordIds[row[0]] || row[0], name: row[1] })} title="Open activity timeline">Timeline</button><button className="link-button" onClick={() => void sendWhatsApp(row[0])}>WhatsApp</button><button className="link-button" onClick={() => void syncCalendar(row[0])}>Sync calendar</button><button className="link-button" onClick={() => void convertLead(row[0])}>Convert</button></>}</td></tr>) : <tr><td colSpan={8} className="empty-state">No matching leads found.</td></tr>}</tbody></table></div>
        <div className="table-footer"><span>Showing {filteredRows.length} lead{filteredRows.length === 1 ? '' : 's'}</span></div>
      </section>
      {showModal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowModal(false) }}><form className="modal-card" onSubmit={addLead}><div className="modal-head"><div><span className="card-kicker">NEW RECORD</span><h2>Add lead</h2></div><button type="button" onClick={() => setShowModal(false)}><Icon name="close" size={18} /></button></div><div className="modal-fields"><label>Customer name<input name="name" required placeholder="Amit Sharma" /></label><label>Phone number<input name="phone" required placeholder="+91 98765 43210" /></label><label>Email<input name="email" type="email" placeholder="customer@email.com" /></label><label>Location<input name="location" placeholder="Gurugram, Haryana" /></label><label>Lead score<select name="temperature"><option value="HOT">Hot</option><option value="WARM">Warm</option><option value="COLD">Cold</option></select></label><label>Estimated value (₹)<input name="estimatedValue" type="number" min="0" placeholder="840000" /></label><label>Next follow-up<input name="nextFollowUp" type="date" /></label><label>Lead source<select name="source"><option>Website</option><option>Referral</option><option>Walk-in</option><option>WhatsApp</option><option>Campaign</option></select></label><label className="consent-field"><input type="checkbox" name="whatsappOptIn"/>Customer has opted in to WhatsApp contact</label></div><PrivacyAcknowledgement text="I confirm I am authorised to record this contact for the requested solar service."/>{formError && <div className="form-error modal-error">{formError}</div>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowModal(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving ? 'Saving...' : 'Save lead'}</button></div></form></div>}
      {historyLead && <LeadActivityPanel lead={historyLead} onClose={() => setHistoryLead(null)} />}
    </>
  )
}

function GenericModule({ title, subtitle, rows }: { title: string; subtitle: string; rows: string[][] }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All records')
  const [showForm, setShowForm] = useState(false)
  const [records, setRecords] = useState<string[][]>(() => {
    try {
      const saved = localStorage.getItem(`suryan-demo:${title}`)
      return saved ? JSON.parse(saved) as string[][] : rows.slice(1)
    } catch { return rows.slice(1) }
  })
  function addRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const record = rows[0].map((_, index) => String(values.get(`field-${index}`) || '—').trim())
    const updated = [record, ...records]
    setRecords(updated)
    localStorage.setItem(`suryan-demo:${title}`, JSON.stringify(updated))
    setShowForm(false)
  }
  const doneStates = /complete|resolved|paid|approved|qc complete/i
  const filteredRows = records.filter((row) => row.some((cell) => cell.toLowerCase().includes(query.toLowerCase())) && (filter === 'All records' || (filter === 'Completed' ? doneStates.test(row[row.length - 1]) : filter === 'In progress' ? !doneStates.test(row[row.length - 1]) : true)))
  return (
    <>
      <div className="page-heading"><div><span className="section-kicker">{subtitle}</span><h1>{title}</h1></div><button className="primary-button" onClick={() => setShowForm(true)}><Icon name="plus" size={18} /> Create new</button></div>
      <section className="card table-card"><div className="table-toolbar"><div className="tabs">{['All records', 'In progress', 'Completed'].map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div><div className="table-actions"><div className="search-box"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${title.toLowerCase()}...`} /></div></div></div><div className="table-scroll"><table><thead><tr>{rows[0].map((head) => <th key={head}>{head}</th>)}</tr></thead><tbody>{filteredRows.length ? filteredRows.map((row) => <tr key={row[0]}>{row.map((cell) => <td key={cell}>{cell}</td>)}</tr>) : <tr><td colSpan={rows[0].length} className="empty-state">No matching records found.</td></tr>}</tbody></table></div><div className="table-footer"><span>{filteredRows.length} records shown</span></div></section>
      {showForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false) }}><form className="modal-card" onSubmit={addRecord}><div className="modal-head"><div><span className="card-kicker">DEMO WORKSPACE</span><h2>Create {title.toLowerCase()} record</h2></div><button type="button" onClick={() => setShowForm(false)}><Icon name="close" size={18} /></button></div><div className="modal-fields">{rows[0].map((heading, index) => <label key={heading}>{heading}<input name={`field-${index}`} required placeholder={`Enter ${heading.toLowerCase()}`} /></label>)}</div><PrivacyAcknowledgement text="I confirm this sample entry is appropriate for the workspace."/><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="primary-button">Save record</button></div></form></div>}
    </>
  )
}

type DataField = { key: string; label: string; type?: 'text' | 'number' | 'date' | 'email' | 'textarea' | 'checkbox'; required?: boolean; optionsFrom?: string }
type DataModuleConfig = { endpoint: string; createEndpoint?: string; columns: { label: string; key: string }[]; fields: DataField[] }

const dataModuleConfigs: Record<string, DataModuleConfig> = {
  Customers: { endpoint: 'customers', columns: [{ label: 'Customer', key: 'name' }, { label: 'Phone', key: 'phone' }, { label: 'Email', key: 'email' }, { label: 'City', key: 'city' }, { label: 'State', key: 'state' }, { label: 'GSTIN', key: 'gstin' }], fields: [{ key: 'name', label: 'Customer name', required: true }, { key: 'phone', label: 'Phone number', required: true }, { key: 'email', label: 'Email', type: 'email' }, { key: 'gstin', label: 'GSTIN' }, { key: 'address', label: 'Address' }, { key: 'city', label: 'City' }, { key: 'state', label: 'State' }, { key: 'whatsappOptIn', label: 'Customer opted in to WhatsApp', type: 'checkbox' }, { key: 'notes', label: 'Notes', type: 'textarea' }] },
  'Customer Sites': { endpoint: 'sites', columns: [{ label: 'Site', key: 'name' }, { label: 'Customer', key: 'customer.name' }, { label: 'Address', key: 'address' }, { label: 'Latitude', key: 'latitude' }, { label: 'Longitude', key: 'longitude' }, { label: 'Surveys', key: 'surveys.length' }], fields: [{ key: 'customerId', label: 'Customer', optionsFrom: 'customers', required: true }, { key: 'name', label: 'Site name', required: true }, { key: 'address', label: 'Address', required: true }, { key: 'latitude', label: 'Latitude', type: 'number' }, { key: 'longitude', label: 'Longitude', type: 'number' }] },
  Vendors: { endpoint: 'vendors', columns: [{ label: 'Vendor', key: 'name' }, { label: 'Contact', key: 'contactName' }, { label: 'Phone', key: 'phone' }, { label: 'Email', key: 'email' }, { label: 'GSTIN', key: 'gstin' }], fields: [{ key: 'name', label: 'Vendor name', required: true }, { key: 'contactName', label: 'Contact name' }, { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email', type: 'email' }, { key: 'gstin', label: 'GSTIN' }, { key: 'address', label: 'Address', type: 'textarea' }] },
  Warehouses: { endpoint: 'warehouses', columns: [{ label: 'Warehouse', key: 'name' }, { label: 'Code', key: 'code' }, { label: 'Address', key: 'address' }], fields: [{ key: 'name', label: 'Warehouse name', required: true }, { key: 'code', label: 'Warehouse code', required: true }, { key: 'address', label: 'Address' }] },
  Expenses: { endpoint: 'expenses', columns: [{ label: 'Category', key: 'category' }, { label: 'Project', key: 'project.name' }, { label: 'Description', key: 'description' }, { label: 'Amount', key: 'amount' }, { label: 'Date', key: 'expenseDate' }], fields: [{ key: 'projectId', label: 'Project', optionsFrom: 'projects' }, { key: 'category', label: 'Category', required: true }, { key: 'description', label: 'Description' }, { key: 'amount', label: 'Amount (₹)', type: 'number', required: true }, { key: 'expenseDate', label: 'Expense date', type: 'date' }] },
  'Requests for Quote': { endpoint: 'rfqs', columns: [{ label: 'RFQ', key: 'number' }, { label: 'Vendor', key: 'vendor.name' }, { label: 'Product', key: 'product.name' }, { label: 'Quantity', key: 'quantity' }, { label: 'Quote price', key: 'quotedPrice' }, { label: 'Required by', key: 'requiredBy' }, { label: 'Status', key: 'status' }], fields: [{ key: 'number', label: 'RFQ number', required: true }, { key: 'vendorId', label: 'Vendor', optionsFrom: 'vendors', required: true }, { key: 'productId', label: 'Product', optionsFrom: 'products', required: true }, { key: 'quantity', label: 'Quantity', type: 'number', required: true }, { key: 'requiredBy', label: 'Required by', type: 'date' }, { key: 'notes', label: 'Notes', type: 'textarea' }] },
  Refunds: { endpoint: 'refunds', columns: [{ label: 'Invoice', key: 'invoice.number' }, { label: 'Customer', key: 'invoice.customer.name' }, { label: 'Amount', key: 'amount' }, { label: 'Reason', key: 'reason' }, { label: 'Method', key: 'method' }, { label: 'Date', key: 'createdAt' }], fields: [{ key: 'invoiceId', label: 'Invoice', optionsFrom: 'invoices', required: true }, { key: 'amount', label: 'Refund amount (₹)', type: 'number', required: true }, { key: 'reason', label: 'Reason', type: 'textarea', required: true }, { key: 'method', label: 'Refund method' }, { key: 'reference', label: 'Reference' }] },
  'AMC Contracts': { endpoint: 'amc-contracts', columns: [{ label: 'Contract', key: 'number' }, { label: 'Customer', key: 'customer.name' }, { label: 'Start', key: 'startDate' }, { label: 'Expires', key: 'endDate' }, { label: 'Amount', key: 'amount' }, { label: 'Status', key: 'status' }], fields: [{ key: 'number', label: 'Contract number', required: true }, { key: 'customerId', label: 'Customer', optionsFrom: 'customers', required: true }, { key: 'startDate', label: 'Start date', type: 'date', required: true }, { key: 'endDate', label: 'End date', type: 'date', required: true }, { key: 'amount', label: 'Contract value (₹)', type: 'number', required: true }, { key: 'renewalNoticeDays', label: 'Renewal reminder (days)', type: 'number' }, { key: 'notes', label: 'Notes', type: 'textarea' }] },
  'Warranty Claims': { endpoint: 'warranty-claims', columns: [{ label: 'Claim', key: 'number' }, { label: 'Customer', key: 'customer.name' }, { label: 'Serial', key: 'serialNumber.serial' }, { label: 'Issue', key: 'issue' }, { label: 'Filed', key: 'filedAt' }, { label: 'Status', key: 'status' }], fields: [{ key: 'number', label: 'Claim number', required: true }, { key: 'customerId', label: 'Customer', optionsFrom: 'customers', required: true }, { key: 'serialNumberId', label: 'Product serial', optionsFrom: 'serial-numbers' }, { key: 'issue', label: 'Issue description', type: 'textarea', required: true }] },
  'Net Metering': { endpoint: 'net-metering', columns: [{ label: 'Project', key: 'project.name' }, { label: 'Customer', key: 'project.customer.name' }, { label: 'DISCOM', key: 'discom' }, { label: 'Application', key: 'applicationNumber' }, { label: 'Subsidy', key: 'subsidyAmount' }, { label: 'Status', key: 'status' }], fields: [{ key: 'projectId', label: 'Project', optionsFrom: 'projects', required: true }, { key: 'discom', label: 'DISCOM', required: true }, { key: 'applicationNumber', label: 'Application number' }, { key: 'submittedAt', label: 'Submitted on', type: 'date' }, { key: 'subsidyAmount', label: 'Subsidy amount (₹)', type: 'number' }, { key: 'notes', label: 'Notes', type: 'textarea' }] },
  'Serial Numbers': { endpoint: 'serial-numbers', columns: [{ label: 'Serial', key: 'serial' }, { label: 'Product', key: 'stock.product.name' }, { label: 'Warehouse', key: 'stock.warehouse.name' }, { label: 'Warranty until', key: 'warrantyUntil' }, { label: 'Status', key: 'status' }], fields: [{ key: 'stockId', label: 'Product stock & warehouse', optionsFrom: 'inventory', required: true }, { key: 'serial', label: 'Serial number', required: true }, { key: 'warrantyUntil', label: 'Warranty expiration', type: 'date' }] },
  'Sales Orders': { endpoint: 'sales-orders', columns: [{ label: 'Order', key: 'number' }, { label: 'Quotation', key: 'quotation.number' }, { label: 'Customer', key: 'quotation.customer.name' }, { label: 'Total', key: 'total' }, { label: 'Status', key: 'status' }], fields: [{ key: 'number', label: 'Sales order number', required: true }, { key: 'quotationId', label: 'Approved quotation', optionsFrom: 'approved-quotations', required: true }] },
  Quotations: { endpoint: 'quotations', columns: [{ label: 'Quote', key: 'number' }, { label: 'Customer', key: 'customer.name' }, { label: 'Subtotal', key: 'subtotal' }, { label: 'GST', key: 'gstAmount' }, { label: 'Total', key: 'total' }, { label: 'Status', key: 'status' }], fields: [{ key: 'number', label: 'Quotation number', required: true }, { key: 'customerId', label: 'Customer', optionsFrom: 'customers' }, { key: 'subtotal', label: 'Subtotal (₹)', type: 'number', required: true }, { key: 'discount', label: 'Discount (₹)', type: 'number' }, { key: 'gstAmount', label: 'GST amount (₹)', type: 'number', required: true }, { key: 'total', label: 'Total (₹)', type: 'number', required: true }, { key: 'validUntil', label: 'Valid until', type: 'date' }, { key: 'notes', label: 'Notes', type: 'textarea' }] },
  Projects: { endpoint: 'projects', columns: [{ label: 'Project', key: 'number' }, { label: 'Name', key: 'name' }, { label: 'Customer', key: 'customer.name' }, { label: 'Capacity', key: 'capacityKw' }, { label: 'Progress', key: 'progress' }, { label: 'Status', key: 'status' }], fields: [{ key: 'number', label: 'Project number', required: true }, { key: 'name', label: 'Project name', required: true }, { key: 'customerId', label: 'Customer', optionsFrom: 'customers' }, { key: 'capacityKw', label: 'Capacity (kW)', type: 'number' }, { key: 'budget', label: 'Budget (₹)', type: 'number' }] },
  Procurement: { endpoint: 'purchase-orders', columns: [{ label: 'PO number', key: 'number' }, { label: 'Vendor', key: 'vendor.name' }, { label: 'Items', key: 'items.length' }, { label: 'Subtotal', key: 'subtotal' }, { label: 'GST', key: 'gstAmount' }, { label: 'Total', key: 'total' }, { label: 'Status', key: 'status' }], fields: [{ key: 'number', label: 'Purchase order number', required: true }, { key: 'vendorId', label: 'Vendor', optionsFrom: 'vendors', required: true }, { key: 'productId', label: 'Product', optionsFrom: 'products', required: true }, { key: 'quantity', label: 'Quantity', type: 'number', required: true }, { key: 'unitPrice', label: 'Unit price (₹)', type: 'number', required: true }, { key: 'gstPercent', label: 'GST (%)', type: 'number' }] },
  Inventory: { endpoint: 'inventory', createEndpoint: 'products', columns: [{ label: 'SKU', key: 'product.sku' }, { label: 'Product', key: 'product.name' }, { label: 'Warehouse', key: 'warehouse.name' }, { label: 'Available', key: 'quantity' }, { label: 'Reorder level', key: 'reorderLevel' }, { label: 'Serials', key: 'serialNumbers.length' }], fields: [{ key: 'sku', label: 'SKU', required: true }, { key: 'name', label: 'Product name', required: true }, { key: 'category', label: 'Category', required: true }, { key: 'brand', label: 'Brand' }, { key: 'salePrice', label: 'Sale price (₹)', type: 'number', required: true }, { key: 'costPrice', label: 'Cost price (₹)', type: 'number', required: true }, { key: 'gstPercent', label: 'GST (%)', type: 'number' }, { key: 'warrantyMonths', label: 'Warranty months', type: 'number' }] },
  Installation: { endpoint: 'installations', columns: [{ label: 'Job', key: 'number' }, { label: 'Project', key: 'project.name' }, { label: 'Technician', key: 'technician' }, { label: 'Scheduled', key: 'scheduledAt' }, { label: 'QC checklist', key: 'checklist' }, { label: 'QC', key: 'qcStatus' }, { label: 'Status', key: 'status' }], fields: [{ key: 'projectId', label: 'Project', optionsFrom: 'projects', required: true }, { key: 'number', label: 'Installation job number', required: true }, { key: 'scheduledAt', label: 'Schedule date', type: 'date' }, { key: 'technician', label: 'Technician' }] },
  Accounts: { endpoint: 'invoices', columns: [{ label: 'Invoice', key: 'number' }, { label: 'Customer', key: 'customer.name' }, { label: 'Subtotal', key: 'subtotal' }, { label: 'GST', key: 'gstAmount' }, { label: 'Total', key: 'total' }, { label: 'Paid', key: 'paidAmount' }, { label: 'Status', key: 'status' }], fields: [{ key: 'number', label: 'Invoice number', required: true }, { key: 'customerId', label: 'Customer', optionsFrom: 'customers' }, { key: 'subtotal', label: 'Subtotal (₹)', type: 'number', required: true }, { key: 'gstAmount', label: 'GST amount (₹)', type: 'number', required: true }, { key: 'total', label: 'Total (₹)', type: 'number', required: true }, { key: 'dueDate', label: 'Due date', type: 'date' }] },
  'Service & AMC': { endpoint: 'tickets', columns: [{ label: 'Ticket', key: 'number' }, { label: 'Customer', key: 'customer.name' }, { label: 'Issue', key: 'subject' }, { label: 'Priority', key: 'priority' }, { label: 'Assignee', key: 'assignee' }, { label: 'Status', key: 'status' }], fields: [{ key: 'number', label: 'Ticket number', required: true }, { key: 'customerId', label: 'Customer', optionsFrom: 'customers' }, { key: 'subject', label: 'Issue', required: true }, { key: 'description', label: 'Description', type: 'textarea' }, { key: 'priority', label: 'Priority' }, { key: 'assignee', label: 'Assigned to' }] },
}

function DocumentsModule() {
  const [records, setRecords] = useState<Record<string, unknown>[]>([])
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([])
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  async function load() {
    const [docs, customersResponse, projectsResponse] = await Promise.all(['documents', 'customers', 'projects'].map((path) => fetch(`${API_URL}/api/v1/${path}`, { credentials: 'include' })))
    const [d, c, p] = await Promise.all([docs.json(), customersResponse.json(), projectsResponse.json()])
    if (!docs.ok) throw new Error(d.message || 'Could not load documents')
    setRecords(d.data || []); setCustomers(c.data || []); setProjects(p.data || [])
  }
  useEffect(() => { void load().catch((e) => setNotice(e instanceof Error ? e.message : 'Could not load documents')) }, [])
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice('')
    const form = event.currentTarget
    const data = new FormData(form)
    const file = data.get('file')
    if (!(file instanceof File) || !file.size) { setNotice('Choose a document to upload.'); setBusy(false); return }
    if (file.size > 8 * 1024 * 1024) { setNotice('Documents must be smaller than 8 MB.'); setBusy(false); return }
    try {
      const encoded = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = () => reject(new Error('Could not read this file')); reader.readAsDataURL(file) })
      const response = await fetch(`${API_URL}/api/v1/documents`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ originalName: file.name, mimeType: file.type || 'application/octet-stream', dataBase64: encoded, customerId: data.get('customerId') || undefined, projectId: data.get('projectId') || undefined }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Upload failed')
      form.reset(); await load(); setNotice(result.warning || 'Document uploaded securely.')
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Upload failed') }
    finally { setBusy(false) }
  }
  async function download(item: Record<string, unknown>) {
    try {
      const response = await fetch(`${API_URL}/api/v1/documents/${String(item.id)}/download`, { credentials: 'include' })
      if (!response.ok) throw new Error('Could not download document')
      const url = URL.createObjectURL(await response.blob()); const anchor = document.createElement('a'); anchor.href = url; anchor.download = String(item.originalName); anchor.click(); URL.revokeObjectURL(url)
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Download failed') }
  }
  async function remove(item: Record<string, unknown>) {
    if (!window.confirm(`Delete ${String(item.originalName)}?`)) return
    const response = await fetch(`${API_URL}/api/v1/documents/${String(item.id)}`, { method: 'DELETE', credentials: 'include' })
    if (!response.ok) { setNotice('Could not delete this document.'); return }
    await load()
  }
  return <><div className="page-heading"><div><span className="section-kicker">PRIVATE FILE STORAGE</span><h1>Documents</h1></div><button className="secondary-button" onClick={() => void load()}>Refresh</button></div>{notice && <p className="form-feedback">{notice}</p>}<section className="card settings-card"><div className="card-head"><div><span className="card-kicker">FILES & CUSTOMER RECORDS</span><h2>Upload a document</h2></div><span className="status good">Private · 8 MB max</span></div><form className="settings-form document-form" onSubmit={(e) => void upload(e)}><input type="file" name="file" required accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv"/><select name="customerId"><option value="">No customer link</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><select name="projectId"><option value="">No project link</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><PrivacyAcknowledgement text="I confirm the uploaded file is necessary for this solar service and is authorised for this workspace."/><button className="primary-button" disabled={busy}>{busy ? 'Uploading…' : 'Upload document'}</button></form></section><section className="card table-card"><div className="table-scroll"><table><thead><tr><th>File</th><th>Type</th><th>Size</th><th>Customer</th><th>Project</th><th>Added</th><th>Actions</th></tr></thead><tbody>{records.length ? records.map((item) => <tr key={String(item.id)}><td>{String(item.originalName)}</td><td>{String(item.mimeType)}</td><td>{(Number(item.sizeBytes || 0) / 1024).toFixed(0)} KB</td><td>{String((item.customer as { name?: string } | null)?.name || '—')}</td><td>{String((item.project as { name?: string } | null)?.name || '—')}</td><td>{new Date(String(item.createdAt)).toLocaleDateString('en-IN')}</td><td><button className="link-button" onClick={() => void download(item)}>Download</button><button className="link-button" onClick={() => void remove(item)}>Delete</button></td></tr>) : <tr><td colSpan={7} className="empty-state">No documents uploaded yet.</td></tr>}</tbody></table></div></section></>
}

function getPath(data: Record<string, unknown>, path: string) {
  const value = path.split('.').reduce<unknown>((current, part) => current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, data)
  if (value == null || value === '') return '—'
  if (path === 'checklist' && Array.isArray(value)) return `${value.filter((item) => typeof item === 'object' && item !== null && (item as { completed?: unknown }).completed === true).length}/${value.length} checks`
  if (value instanceof Date) return value.toLocaleDateString('en-IN')
  if (typeof value === 'string' && path.endsWith('At')) return new Date(value).toLocaleDateString('en-IN')
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function encodeCsv(value: unknown) {
  const text = value == null ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function parseCsv(source: string) {
  const rows: string[][] = []
  let row: string[] = []; let cell = ''; let quoted = false
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]
    if (quoted && char === '"' && source[i + 1] === '"') { cell += '"'; i += 1 }
    else if (char === '"') quoted = !quoted
    else if (!quoted && char === ',') { row.push(cell.trim()); cell = '' }
    else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && source[i + 1] === '\n') i += 1
      row.push(cell.trim()); cell = ''
      if (row.some(Boolean)) rows.push(row)
      row = []
    } else cell += char
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row)
  return rows
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const content = [headers, ...rows].map((row) => row.map(encodeCsv).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url)
}

function DataModule({ title, subtitle, config }: { title: string; subtitle: string; config: DataModuleConfig }) {
  const [records, setRecords] = useState<Record<string, unknown>[]>([])
  const [options, setOptions] = useState<Record<string, { id: string; name: string }[]>>({})
  const [query, setQuery] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [customerProfile, setCustomerProfile] = useState<Record<string, unknown> | null>(null)
  const importRef = useRef<HTMLInputElement>(null)
  async function refresh() {
    setLoading(true)
    try {
      const response = await fetch(`${API_URL}/api/v1/${config.endpoint}`, { credentials: 'include' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Could not load records')
      setRecords(Array.isArray(result.data) ? result.data : [])
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load records') }
    finally { setLoading(false) }
  }
  useEffect(() => { void refresh() }, [config.endpoint])
  useEffect(() => {
    const sources = [...new Set(config.fields.flatMap((field) => field.optionsFrom ? [field.optionsFrom] : []))]
    if (!sources.length) return
    Promise.all(sources.map(async (source) => {
      const response = await fetch(`${API_URL}/api/v1/${source}`, { credentials: 'include' })
      const result = await response.json()
      return [source, Array.isArray(result.data) ? result.data.map((item: { id: string; name?: string; number?: string; code?: string; serial?: string; product?: { name?: string }; warehouse?: { name?: string }; stock?: { product?: { name?: string }; warehouse?: { name?: string } } }) => ({ id: item.id, name: item.name || item.number || item.code || item.serial || `${item.product?.name || item.stock?.product?.name || ''} · ${item.warehouse?.name || item.stock?.warehouse?.name || ''}`.trim() || item.id })) : []] as const
    })).then((pairs) => setOptions(Object.fromEntries(pairs))).catch(() => {})
  }, [config])
  const visibleRecords = records.filter((record) => JSON.stringify(record).toLowerCase().includes(query.toLowerCase()))
  function exportCsv() {
    downloadCsv(`${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, config.columns.map((column) => column.label), visibleRecords.map((record) => config.columns.map((column) => getPath(record, column.key))))
  }
  async function importCsv(file: File) {
    setError(''); setSaving(true)
    try {
      const parsed = parseCsv(await file.text())
      if (parsed.length < 2) throw new Error('CSV needs a header row and at least one record')
      const headers = parsed[0].map((header) => header.replace(/^\uFEFF/, '').toLowerCase())
      let created = 0; const failures: string[] = []
      for (const [rowIndex, cells] of parsed.slice(1).entries()) {
        const body: Record<string, string | number | boolean> = {}
        for (const field of config.fields) {
          const aliases = [field.label, field.key, ...config.columns.filter((column) => column.key === field.key).map((column) => column.label)].map((alias) => alias.toLowerCase())
          const index = headers.findIndex((header) => aliases.includes(header))
          if (index < 0 || !cells[index]) continue
          const value = cells[index]
          if (field.type === 'number') body[field.key] = Number(value)
          else if (field.type === 'checkbox') body[field.key] = /^(1|true|yes|y)$/i.test(value)
          else if (field.optionsFrom) {
            const option = options[field.optionsFrom]?.find((item) => item.name.toLowerCase() === value.toLowerCase() || item.id === value)
            if (option) body[field.key] = option.id
            else if (field.required) failures.push(`Row ${rowIndex + 2}: unknown ${field.label}`)
          } else body[field.key] = value
        }
        if (failures.some((message) => message.startsWith(`Row ${rowIndex + 2}:`))) continue
        const response = await fetch(`${API_URL}/api/v1/${config.createEndpoint || config.endpoint}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        const result = await response.json()
        if (response.ok) created += 1
        else failures.push(`Row ${rowIndex + 2}: ${result.message || 'could not import'}`)
      }
      await refresh()
      setError(failures.length ? `Imported ${created}. ${failures.slice(0, 3).join(' · ')}${failures.length > 3 ? ` · and ${failures.length - 3} more` : ''}` : `Imported ${created} records.`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not import CSV') }
    finally { setSaving(false); if (importRef.current) importRef.current.value = '' }
  }
  async function createRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError('')
    const formData = new FormData(event.currentTarget)
    const body: Record<string, string | number | boolean> = {}
    for (const field of config.fields) {
      if (field.type === 'checkbox') { body[field.key] = formData.get(field.key) === 'on'; continue }
      const value = String(formData.get(field.key) || '').trim()
      if (!value) continue
      body[field.key] = field.type === 'number' ? Number(value) : value
    }
    try {
      const response = await fetch(`${API_URL}/api/v1/${config.createEndpoint || config.endpoint}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Could not save record')
      setShowForm(false); await refresh()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save record') }
    finally { setSaving(false) }
  }
  async function recordAction(record: Record<string, unknown>) {
    const id = String(record.id || '')
    let path = ''
    let body: Record<string, unknown> = {}
    if (title === 'Customers') { setCustomerProfile(record); return }
    if (title === 'Requests for Quote') {
      const quotedPrice = Number(window.prompt('Enter vendor quoted unit price (₹)'))
      if (!quotedPrice || quotedPrice < 0) return
      path = `rfqs/${id}`; body = { quotedPrice, status: 'RECEIVED' }
    } else if (title === 'Accounts' || title === 'Accounts & GST') {
      const amount = Number(window.prompt('Payment amount in ₹'))
      if (!amount || amount <= 0) return
      path = `invoices/${id}/payments`; body = { amount, method: 'UPI' }
    } else if (title === 'Quotations') {
      if (!window.confirm('Mark this quotation as approved?')) return
      path = `quotations/${id}`; body = { status: 'APPROVED' }
    } else if (title === 'Procurement') {
      const number = window.prompt('Goods receipt number')
      if (!number) return
      const warehouseResponse = await fetch(`${API_URL}/api/v1/warehouses`, { credentials: 'include' })
      const warehouseData = await warehouseResponse.json()
      const warehouses = Array.isArray(warehouseData.data) ? warehouseData.data as { id: string; name: string }[] : []
      if (!warehouses.length) { setError('Create a warehouse before receiving stock.'); return }
      const choice = Number(window.prompt(`Choose receiving warehouse number:\n${warehouses.map((warehouse, index) => `${index + 1}. ${warehouse.name}`).join('\n')}`, '1'))
      if (!choice || !warehouses[choice - 1]) return
      const items = Array.isArray(record.items) ? record.items as { id: string; quantity: number | string; receivedQuantity: number | string }[] : []
      const receiving = items.map((item) => ({ purchaseOrderItemId: item.id, quantity: Number(item.quantity) - Number(item.receivedQuantity) })).filter((item) => item.quantity > 0)
      if (!receiving.length) { setError('This purchase order has no remaining quantity to receive.'); return }
      path = `purchase-orders/${id}/receipts`; body = { number, warehouseId: warehouses[choice - 1].id, items: receiving }
    } else if (title === 'Inventory') {
      const quantity = Number(window.prompt('Quantity to adjust'))
      if (!quantity || quantity <= 0) return
      const action = window.confirm('Choose OK to receive stock, or Cancel to issue stock.') ? 'RECEIPT' : 'ISSUE'
      path = 'inventory/adjustments'; body = { warehouseId: record.warehouseId, productId: record.productId, quantity, action }
    } else if (title === 'Projects') {
      const task = window.prompt('New project task')
      if (!task) return
      path = `projects/${id}/tasks`; body = { title: task }
    } else if (title === 'Installation') {
      const existing = Array.isArray(record.checklist) ? record.checklist as { label: string; completed: boolean }[] : []
      const checklist = existing.length ? existing : ['Mounting structure secure', 'DC wiring and polarity verified', 'Earthing and surge protection verified', 'Inverter commissioning complete', 'Safety labels installed', 'Customer walkthrough and sign-off'].map((label) => ({ label, completed: false }))
      const completed = [] as { label: string; completed: boolean }[]
      for (const item of checklist) {
        if (item.completed || window.confirm(`QC check: ${item.label}\n\nOK marks this check complete. Cancel leaves the installation unchanged.`)) completed.push({ ...item, completed: true })
        else return
      }
      if (!window.confirm('Has the customer reviewed and accepted the completed installation?')) return
      path = `installations/${id}`; body = { checklist: completed, qcStatus: 'PASSED', status: 'COMPLETED', customerSignOff: true }
    } else if (title === 'Service & AMC') {
      const nextStatus = window.prompt('Set status: ASSIGNED, IN_PROGRESS, RESOLVED or CLOSED', 'IN_PROGRESS')
      if (!nextStatus) return
      path = `tickets/${id}`; body = { status: nextStatus.toUpperCase() }
    } else if (title === 'AMC Contracts') {
      const nextDate = window.prompt('New contract end date (YYYY-MM-DD)', String(record.endDate || '').slice(0, 10))
      if (!nextDate) return
      path = `amc-contracts/${id}`; body = { endDate: nextDate, status: 'RENEWED' }
    } else if (title === 'Warranty Claims') {
      const nextStatus = window.prompt('Set claim status: SUBMITTED, APPROVED, REJECTED or RESOLVED', 'SUBMITTED')
      if (!nextStatus) return
      path = `warranty-claims/${id}`; body = { status: nextStatus.toUpperCase() }
    } else if (title === 'Net Metering') {
      const nextStatus = window.prompt('Set application status: SUBMITTED, UNDER_REVIEW, APPROVED or REJECTED', 'SUBMITTED')
      if (!nextStatus) return
      path = `net-metering/${id}`; body = { status: nextStatus.toUpperCase() }
    } else return
    try {
      const response = await fetch(`${API_URL}/api/v1/${path}`, { method: ['Quotations', 'Requests for Quote', 'Installation', 'Service & AMC', 'AMC Contracts', 'Warranty Claims', 'Net Metering'].includes(title) ? 'PATCH' : 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Action could not be completed')
      await refresh()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Action could not be completed') }
  }
  const actionLabel: Record<string, string> = { Customers: '360 profile', Accounts: 'Record payment', 'Accounts & GST': 'Record payment', Quotations: 'Approve', 'Requests for Quote': 'Record vendor quote', Procurement: 'Receive', Inventory: 'Adjust stock', Projects: 'Add task', Installation: 'Complete QC', 'Service & AMC': 'Update status', 'AMC Contracts': 'Renew', 'Warranty Claims': 'Update claim', 'Net Metering': 'Update status' }
  return <>
    <div className="page-heading"><div><span className="section-kicker">{subtitle}</span><h1>{title}</h1></div><button className="primary-button" onClick={() => setShowForm(true)}><Icon name="plus" size={18} /> Create new</button></div>
    <section className="card table-card"><div className="table-toolbar"><div><strong>{records.length} records</strong></div><div className="table-actions"><div className="search-box"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${title.toLowerCase()}...`} /></div><button className="filter-button" onClick={() => importRef.current?.click()} disabled={saving}>Import CSV</button><input ref={importRef} type="file" accept=".csv,text/csv" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void importCsv(file) }}/><button className="filter-button" onClick={exportCsv}>Export CSV</button><button className="filter-button" onClick={() => void refresh()}>Refresh</button></div></div><div className="table-scroll"><table><thead><tr>{config.columns.map((column) => <th key={column.key}>{column.label}</th>)}{actionLabel[title] && <th>Action</th>}</tr></thead><tbody>{loading ? <tr><td colSpan={config.columns.length + (actionLabel[title] ? 1 : 0)} className="empty-state">Loading {title.toLowerCase()}…</td></tr> : visibleRecords.length ? visibleRecords.map((record, index) => <tr key={String(record.id || index)}>{config.columns.map((column) => <td key={column.key}>{getPath(record, column.key)}</td>)}{actionLabel[title] && <td><button className="link-button" onClick={() => void recordAction(record)}>{actionLabel[title]}</button></td>}</tr>) : <tr><td colSpan={config.columns.length + (actionLabel[title] ? 1 : 0)} className="empty-state">{error || 'No records yet. Create the first one to get started.'}</td></tr>}</tbody></table></div><div className="table-footer"><span>{visibleRecords.length} records shown</span></div></section>
    {showForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false) }}><form className="modal-card" onSubmit={createRecord}><div className="modal-head"><div><span className="card-kicker">NEW RECORD</span><h2>Create {title.toLowerCase()} record</h2></div><button type="button" onClick={() => setShowForm(false)}><Icon name="close" size={18} /></button></div><div className="modal-fields">{config.fields.map((field) => <label key={field.key} className={`${field.type === 'textarea' ? 'full-field' : ''} ${field.type === 'checkbox' ? 'consent-field' : ''}`}>{field.label}{field.optionsFrom ? <select name={field.key} required={field.required}><option value="">Choose…</option>{(options[field.optionsFrom] || []).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select> : field.type === 'textarea' ? <textarea name={field.key} rows={3} required={field.required} /> : <input name={field.key} type={field.type || 'text'} required={field.required} step={field.type === 'number' ? 'any' : undefined} />}</label>)}</div><PrivacyAcknowledgement text="I confirm these details are needed for this workspace record and I am authorised to add them."/>{error && <div className="form-error modal-error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save record'}</button></div></form></div>}
    {customerProfile && <Customer360Panel customer={customerProfile} onClose={() => setCustomerProfile(null)} />}
  </>
}

type QuoteProduct = { id: string; sku: string; name: string; brand?: string; salePrice: number | string; gstPercent: number | string }
type QuoteLine = { productId: string; quantity: number; unitPrice: number; gstPercent: number }
function QuotationModule() {
  const [quotes, setQuotes] = useState<Record<string, unknown>[]>([])
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([])
  const [products, setProducts] = useState<QuoteProduct[]>([])
  const [lines, setLines] = useState<QuoteLine[]>([{ productId: '', quantity: 1, unitPrice: 0, gstPercent: 18 }])
  const [customerId, setCustomerId] = useState('')
  const [discount, setDiscount] = useState(0)
  const [validUntil, setValidUntil] = useState('')
  const [showBuilder, setShowBuilder] = useState(false)
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  async function load() {
    const [quoteResponse, customerResponse, productResponse] = await Promise.all(['quotations', 'customers', 'products'].map((path) => fetch(`${API_URL}/api/v1/${path}`, { credentials: 'include' })))
    const [quoteData, customerData, productData] = await Promise.all([quoteResponse, customerResponse, productResponse].map((response) => response.json()))
    const badResponse = [quoteResponse, customerResponse, productResponse].find((response) => !response.ok)
    if (badResponse) throw new Error('Could not load quotation data')
    setQuotes(quoteData.data || []); setCustomers(customerData.data || []); setProducts(productData.data || [])
  }
  useEffect(() => { load().catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load quotation data')) }, [])
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
  const safeDiscount = Math.min(Math.max(0, discount), subtotal)
  const gstAmount = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice * line.gstPercent / 100, 0) * (subtotal ? (subtotal - safeDiscount) / subtotal : 0)
  const total = subtotal - safeDiscount + gstAmount
  function updateLine(index: number, field: keyof QuoteLine, value: string) {
    setLines((current) => current.map((line, lineIndex) => {
      if (lineIndex !== index) return line
      if (field === 'productId') {
        const product = products.find((item) => item.id === value)
        return { ...line, productId: value, unitPrice: Number(product?.salePrice || 0), gstPercent: Number(product?.gstPercent || 0) }
      }
      return { ...line, [field]: Number(value) }
    }))
  }
  async function createQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError('')
    const number = `QT-${new Date().toISOString().slice(0, 7).replace('-', '')}-${Math.floor(1000 + Math.random() * 9000)}`
    try {
      const response = await fetch(`${API_URL}/api/v1/quotations`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number, customerId: customerId || undefined, subtotal, discount: safeDiscount, gstAmount, total, validUntil: validUntil || undefined, items: lines.filter((line) => line.productId).map((line) => ({ description: products.find((product) => product.id === line.productId)?.name || 'Solar component', quantity: line.quantity, unitPrice: line.unitPrice, gstPercent: line.gstPercent, lineTotal: line.quantity * line.unitPrice })) }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Could not save quotation')
      setShowBuilder(false); setLines([{ productId: '', quantity: 1, unitPrice: 0, gstPercent: 18 }]); setDiscount(0); setValidUntil(''); await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save quotation') }
    finally { setSaving(false) }
  }
  async function approve(quote: Record<string, unknown>) {
    try { const response = await fetch(`${API_URL}/api/v1/quotations/${String(quote.id)}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'APPROVED' }) }); const result = await response.json(); if (!response.ok) throw new Error(result.message || 'Could not approve quotation'); await load() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not approve quotation') }
  }
  async function convert(quote: Record<string, unknown>) {
    try { const response = await fetch(`${API_URL}/api/v1/sales-orders`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quotationId: quote.id, number: `SO-${String(quote.number).replace(/^QT-/, '')}` }) }); const result = await response.json(); if (!response.ok) throw new Error(result.message || 'Could not create sales order'); setError(`Sales order ${result.data.number} created.`) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create sales order') }
  }
  const visible = quotes.filter((quote) => JSON.stringify(quote).toLowerCase().includes(query.toLowerCase()))
  return <><div className="page-heading"><div><span className="section-kicker">SOLAR SALES</span><h1>Quotations</h1></div><button className="primary-button" onClick={() => setShowBuilder(true)}><Icon name="plus" size={18} /> Build quotation</button></div>{error && <p className="form-feedback">{error}</p>}<section className="card table-card"><div className="table-toolbar"><strong>{quotes.length} quotations</strong><div className="table-actions"><div className="search-box"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search quotations..." /></div><button className="filter-button" onClick={() => void load().catch((reason) => setError(String(reason)))}>Refresh</button></div></div><div className="table-scroll"><table><thead><tr><th>Quote</th><th>Customer</th><th>Subtotal</th><th>GST</th><th>Total</th><th>Valid until</th><th>Status</th><th>Actions</th></tr></thead><tbody>{visible.length ? visible.map((quote) => <tr key={String(quote.id)}><td>{String(quote.number)}</td><td>{String((quote.customer as { name?: string } | null)?.name || '—')}</td><td>₹{Number(quote.subtotal).toLocaleString('en-IN')}</td><td>₹{Number(quote.gstAmount).toLocaleString('en-IN')}</td><td>₹{Number(quote.total).toLocaleString('en-IN')}</td><td>{quote.validUntil ? new Date(String(quote.validUntil)).toLocaleDateString('en-IN') : '—'}</td><td>{String(quote.status)}</td><td><button className="link-button" onClick={() => setPreview(quote)}>PDF</button>{quote.status !== 'APPROVED' && <button className="link-button" onClick={() => void approve(quote)}>Approve</button>}{quote.status === 'APPROVED' && <button className="link-button" onClick={() => void convert(quote)}>Create order</button>}</td></tr>) : <tr><td colSpan={8} className="empty-state">No quotations yet. Add a customer and products to build one.</td></tr>}</tbody></table></div></section>
    {showBuilder && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowBuilder(false) }}><form className="modal-card quote-builder" onSubmit={createQuote}><div className="modal-head"><div><span className="card-kicker">PRICING & TAX</span><h2>Build a quotation</h2></div><button type="button" onClick={() => setShowBuilder(false)}><Icon name="close" size={18} /></button></div><div className="modal-fields"><label>Customer<select value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">Choose a customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label><label>Valid until<input type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} /></label></div><div className="quote-lines"><div className="quote-line-head"><span>Product</span><span>Qty</span><span>Unit price</span><span>GST %</span><span>Line total</span><span/></div>{lines.map((line, index) => <div className="quote-line" key={index}><select value={line.productId} onChange={(event) => updateLine(index, 'productId', event.target.value)} required><option value="">Select product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}</select><input type="number" min="0.01" step="any" value={line.quantity} onChange={(event) => updateLine(index, 'quantity', event.target.value)} /><input type="number" min="0" step="any" value={line.unitPrice} onChange={(event) => updateLine(index, 'unitPrice', event.target.value)} /><input type="number" min="0" max="100" step="any" value={line.gstPercent} onChange={(event) => updateLine(index, 'gstPercent', event.target.value)} /><strong>₹{(line.quantity * line.unitPrice).toLocaleString('en-IN')}</strong><button type="button" className="row-menu" onClick={() => setLines((current) => current.length > 1 ? current.filter((_, i) => i !== index) : current)}>×</button></div>)}<button type="button" className="link-button" onClick={() => setLines((current) => [...current, { productId: '', quantity: 1, unitPrice: 0, gstPercent: 18 }])}>+ Add product line</button></div><div className="quote-totals"><label>Discount (₹)<input type="number" min="0" max={subtotal} value={discount} onChange={(event) => setDiscount(Number(event.target.value))} /></label><div><span>Subtotal</span><strong>₹{subtotal.toLocaleString('en-IN')}</strong><span>GST after discount</span><strong>₹{gstAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong><span>Grand total</span><strong>₹{total.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong></div></div><PrivacyAcknowledgement text="I confirm this quotation uses the customer and product details for the requested solar proposal."/>{error && <div className="form-error modal-error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowBuilder(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving || !products.length}>{saving ? 'Saving…' : 'Save draft'}</button></div></form></div>}
    {preview && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreview(null) }}><section className="modal-card quote-preview"><div className="modal-actions preview-actions"><button className="secondary-button" onClick={() => setPreview(null)}>Close</button><button className="primary-button" onClick={() => window.print()}>Print / Save PDF</button></div><article className="quote-print"><div className="quote-print-brand"><span className="brand-mark"><Icon name="sun"/></span><div><strong>Suryan Solar</strong><span>Solar energy solutions</span></div></div><h1>Quotation</h1><p>Quotation no. {String(preview.number)} · Issued {new Date(String(preview.createdAt)).toLocaleDateString('en-IN')}</p><p>Prepared for <strong>{String((preview.customer as { name?: string } | null)?.name || 'Valued customer')}</strong></p><table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>GST</th><th>Amount</th></tr></thead><tbody>{(Array.isArray(preview.items) ? preview.items as Record<string, unknown>[] : []).map((item) => <tr key={String(item.id)}><td>{String(item.description)}</td><td>{String(item.quantity)}</td><td>₹{Number(item.unitPrice).toLocaleString('en-IN')}</td><td>{String(item.gstPercent)}%</td><td>₹{Number(item.lineTotal).toLocaleString('en-IN')}</td></tr>)}</tbody></table><div className="quote-print-total"><p>Subtotal <strong>₹{Number(preview.subtotal).toLocaleString('en-IN')}</strong></p><p>Discount <strong>₹{Number(preview.discount).toLocaleString('en-IN')}</strong></p><p>GST <strong>₹{Number(preview.gstAmount).toLocaleString('en-IN')}</strong></p><p>Total <strong>₹{Number(preview.total).toLocaleString('en-IN')}</strong></p></div></article></section></div>}
  </>
}

function Survey({ authenticated = false }: { authenticated?: boolean }) {
  const [surveys, setSurveys] = useState<Record<string, unknown>[]>([])
  const [monthlyBill, setMonthlyBill] = useState(8500)
  const [roofArea, setRoofArea] = useState(600)
  const [shadeLossPercent, setShadeLossPercent] = useState(5)
  const [systemType, setSystemType] = useState('ON_GRID')
  const [leadId, setLeadId] = useState('')
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(null)
  const [mapConsent, setMapConsent] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!authenticated) return
    fetch(`${API_URL}/api/v1/surveys`, { credentials: 'include' }).then(async (response) => {
      const result = await response.json()
      if (response.ok && Array.isArray(result.data)) setSurveys(result.data)
    }).catch(() => {})
  }, [authenticated])
  const dailyUnits = monthlyBill / 7.5
  const capacity = Math.min(roofArea / 55, dailyUnits / 4)
  const panels = Math.ceil((capacity * 1000) / 550)
  const investment = capacity * 78000
  const annualGeneration = capacity * 1500 * (1 - shadeLossPercent / 100)
  async function saveSurvey() {
    setSaving(true); setMessage('')
    try {
      const surveyResponse = await fetch(`${API_URL}/api/v1/surveys`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leadId: leadId || undefined, latitude: coordinates?.latitude, longitude: coordinates?.longitude, roofAreaSqFt: roofArea, shadeLossPercent, monthlyBill, monthlyUnits: monthlyBill / 8, systemType, recommendedKw: capacity, status: 'SURVEYED', notes: 'Created from solar sizing calculator' }) })
      const surveyResult = await surveyResponse.json()
      if (!surveyResponse.ok) throw new Error(surveyResult.message || 'Could not save site survey')
      const designResponse = await fetch(`${API_URL}/api/v1/surveys/${surveyResult.data.id}/design`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ capacityKw: capacity, panelCount: panels, panelWatt: 550, inverterKw: Math.max(3, Math.ceil(capacity / 3) * 3), batteryKwh: systemType === 'ON_GRID' ? 0 : capacity * 2, annualGenerationKwh: annualGeneration, estimatedCost: investment }) })
      const designResult = await designResponse.json()
      if (!designResponse.ok) throw new Error(designResult.message || 'Survey saved but solar design could not be saved')
      setMessage(`Survey and ${designResult.data.capacityKw} kW design saved successfully.`)
      const listResponse = await fetch(`${API_URL}/api/v1/surveys`, { credentials: 'include' })
      const listResult = await listResponse.json()
      if (listResponse.ok && Array.isArray(listResult.data)) setSurveys(listResult.data)
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Unable to save survey') }
    finally { setSaving(false) }
  }
  return (
    <>
      <div className="page-heading"><div><span className="section-kicker">SOLAR DESIGN</span><h1>Site survey & calculator</h1></div><button className="primary-button"><Icon name="plus" size={18} /> New survey</button></div>
      <section className="survey-grid">
        <div className="card calculator-card"><div className="card-head"><div><span className="card-kicker">SYSTEM CALCULATOR</span><h2>Project requirements</h2></div></div>
          <div className="form-grid"><label>System type<select value={systemType} onChange={(event) => setSystemType(event.target.value)}><option value="ON_GRID">On-grid</option><option value="HYBRID">Hybrid</option><option value="OFF_GRID">Off-grid</option></select></label><label>State<select><option>Delhi NCR</option><option>Rajasthan</option><option>Uttar Pradesh</option></select></label></div>
          {authenticated && <div className="form-grid"><label>Related lead ID (optional)<input value={leadId} onChange={(event) => setLeadId(event.target.value)} placeholder="Paste lead ID" /></label><label>Site coordinates<button type="button" className="secondary-button" onClick={() => navigator.geolocation.getCurrentPosition((position) => { setCoordinates({ latitude: position.coords.latitude, longitude: position.coords.longitude }); setMapConsent(false) }, () => setMessage('Location permission was not available.'))}>{coordinates ? `${coordinates.latitude.toFixed(5)}, ${coordinates.longitude.toFixed(5)}` : 'Capture GPS location'}</button></label></div>}
          {authenticated && coordinates && import.meta.env.VITE_GOOGLE_MAPS_API_KEY && (mapConsent ? <iframe className="survey-map" title="Google map showing the selected solar survey site" loading="lazy" referrerPolicy="no-referrer" src={`https://www.google.com/maps/embed/v1/view?key=${import.meta.env.VITE_GOOGLE_MAPS_API_KEY}&center=${coordinates.latitude},${coordinates.longitude}&zoom=18`} /> : <label className="privacy-acknowledgement map-consent"><input type="checkbox" checked={mapConsent} onChange={(event) => setMapConsent(event.target.checked)} /><span>Load Google Map. This shares the selected site coordinates with Google Maps. You can keep using the survey without loading the map.</span></label>)}
          <RangeField label="Monthly electricity bill" value={monthlyBill} min={1000} max={30000} step={500} suffix="₹" onChange={setMonthlyBill} />
          <RangeField label="Available roof area" value={roofArea} min={100} max={3000} step={50} suffix="sq ft" onChange={setRoofArea} />
          <RangeField label="Estimated annual shade loss" value={shadeLossPercent} min={0} max={40} step={5} suffix="%" onChange={setShadeLossPercent} />
        </div>
        <div className="card system-card"><div className="card-head"><div><span className="card-kicker">RECOMMENDED SYSTEM</span><h2>Design summary</h2></div><span className="status good">Estimated</span></div><div className="system-size"><Icon name="sun" size={42} /><div><strong>{capacity.toFixed(1)} kW</strong><span>Estimated capacity</span></div></div><div className="system-stats"><div><span>Solar panels</span><strong>{panels} × 550 W</strong></div><div><span>Inverter</span><strong>{Math.max(3, Math.ceil(capacity / 3) * 3)} kW</strong></div><div><span>Annual generation</span><strong>{Math.round(annualGeneration).toLocaleString()} kWh</strong></div><div><span>Shade loss allowance</span><strong>{shadeLossPercent}%</strong></div><div><span>Battery</span><strong>{systemType === 'ON_GRID' ? 'Not required' : `${(capacity * 2).toFixed(1)} kWh`}</strong></div><div><span>Estimated investment</span><strong>₹{(investment / 100000).toFixed(2)}L</strong></div></div>{authenticated && message && <p className="form-feedback">{message}</p>}<button className="primary-button full" onClick={saveSurvey} disabled={!authenticated || saving}>{saving ? 'Saving survey…' : authenticated ? 'Save survey & design' : 'Generate BOM & quotation'}</button>{!authenticated && <p className="form-feedback">Sign in to save your survey and sizing results.</p>}</div>
      </section>
      {authenticated && <section className="card table-card survey-history"><div className="card-head"><div><span className="card-kicker">FIELD RECORDS</span><h2>Recent site surveys</h2></div><span className="status">{surveys.length} surveys</span></div><div className="table-scroll"><table><thead><tr><th>Site / lead</th><th>System</th><th>Roof</th><th>Recommended</th><th>Design</th><th>Captured</th></tr></thead><tbody>{surveys.length ? surveys.map((survey) => { const design = Array.isArray(survey.solarDesign) ? (survey.solarDesign as Record<string, unknown>[])[0] : null; return <tr key={String(survey.id)}><td>{String((survey.site as Record<string, unknown> | null)?.name || survey.leadId || 'Unlinked site')}</td><td>{String(survey.systemType || '—')}</td><td>{String(survey.roofAreaSqFt || '—')} sq ft</td><td>{String(survey.recommendedKw || design?.capacityKw || '—')} kW</td><td>{design ? `${String(design.panelCount)} × ${String(design.panelWatt)} W` : 'Pending'}</td><td>{new Date(String(survey.createdAt)).toLocaleDateString('en-IN')}</td></tr> }) : <tr><td colSpan={6} className="empty-state">No site surveys saved yet. Use the sizing calculator above to start one.</td></tr>}</tbody></table></div></section>}
    </>
  )
}

function RangeField({ label, value, min, max, step, suffix, onChange }: { label: string; value: number; min: number; max: number; step: number; suffix: string; onChange: (value: number) => void }) {
  const percent = ((value - min) / (max - min)) * 100
  return <div className="range-field"><div className="range-label"><label>{label}</label><strong>{suffix === '₹' ? '₹' : ''}{value.toLocaleString()} {suffix !== '₹' ? suffix : ''}</strong></div><input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} style={{ '--range': `${percent}%` } as CSSProperties} /></div>
}

function SettingsModule() {
  const [users, setUsers] = useState<Record<string, unknown>[]>([])
  const [branches, setBranches] = useState<Record<string, unknown>[]>([])
  const [permissions, setPermissions] = useState<Record<string, unknown>[]>([])
  const [auditLogs, setAuditLogs] = useState<Record<string, unknown>[]>([])
  const [notice, setNotice] = useState('')
  async function load() {
    try {
      const [userResponse, branchResponse, permissionResponse, auditResponse] = await Promise.all(['users', 'branches', 'permissions', 'audit-logs'].map((path) => fetch(`${API_URL}/api/v1/${path}`, { credentials: 'include' })))
      const [userData, branchData, permissionData, auditData] = await Promise.all([userResponse, branchResponse, permissionResponse, auditResponse].map((response) => response.json()))
      setUsers(userData.data || []); setBranches(branchData.data || []); setPermissions(permissionData.data || []); setAuditLogs(auditData.data || [])
      if ([userResponse, branchResponse, permissionResponse, auditResponse].some((response) => !response.ok)) setNotice('Some settings are limited by your role.')
    } catch { setNotice('Could not load company settings.') }
  }
  useEffect(() => { void load() }, [])
  async function create(event: FormEvent<HTMLFormElement>, endpoint: string) {
    event.preventDefault(); setNotice('')
    const formElement = event.currentTarget
    const form = new FormData(formElement)
      const body: Record<string, FormDataEntryValue | boolean> = Object.fromEntries(form.entries())
      body.onboardingCompleted = body.onboardingCompleted === 'true'
    try {
      const response = await fetch(`${API_URL}/api/v1/${endpoint}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Could not save settings')
      formElement.reset(); setNotice('Saved successfully.'); await load()
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : 'Could not save settings') }
  }
  async function savePermission(form: HTMLFormElement) {
    const data = new FormData(form)
    const role = String(data.get('role')); const module = String(data.get('module')); const action = String(data.get('action')); const granted = data.get('granted') === 'true'
    try {
      const response = await fetch(`${API_URL}/api/v1/permissions/${role}/${module}/${action}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ granted }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Could not update permission')
      setNotice('Permission updated.'); await load()
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : 'Could not update permission') }
  }
  return <><div className="page-heading"><div><span className="section-kicker">COMPANY ADMINISTRATION</span><h1>Settings & access</h1></div><button className="secondary-button" onClick={() => void load()}>Refresh</button></div>{notice && <p className="form-feedback">{notice}</p>}<div className="settings-grid"><section className="card settings-card"><div className="card-head"><div><span className="card-kicker">TEAM</span><h2>Invite team member</h2></div></div><form className="settings-form" onSubmit={(event) => void create(event, 'users')}><input name="name" placeholder="Full name" required /><input name="email" type="email" placeholder="Work email" required /><input name="password" type="password" placeholder="Temporary password (6+ characters)" minLength={6} required /><select name="role"><option value="SALES">Sales executive</option><option value="SURVEYOR">Surveyor</option><option value="DESIGNER">Designer</option><option value="PURCHASE">Purchase</option><option value="STORE">Store</option><option value="INSTALLER">Installer</option><option value="PROJECT_MANAGER">Project manager</option><option value="ACCOUNTS">Accounts</option><option value="SERVICE">Service</option><option value="ADMIN">Company admin</option></select><PrivacyAcknowledgement text="I confirm I am authorised to add this team member work account."/><button className="primary-button">Add member</button></form><div className="settings-list">{users.map((user) => <div key={String(user.id)}><strong>{String(user.name)}</strong><span>{String(user.email)} · {String(user.role)}</span></div>)}</div></section><section className="card settings-card"><div className="card-head"><div><span className="card-kicker">LOCATIONS</span><h2>Branches</h2></div></div><form className="settings-form two-col" onSubmit={(event) => void create(event, 'branches')}><input name="name" placeholder="Branch name" required /><input name="code" placeholder="Code" required /><input name="address" placeholder="Address" /><input name="phone" placeholder="Phone" /><PrivacyAcknowledgement text="I confirm I am authorised to add this branch contact information."/><button className="primary-button">Add branch</button></form><div className="settings-list">{branches.map((branch) => <div key={String(branch.id)}><strong>{String(branch.name)}</strong><span>{String(branch.code)} · {String(branch.address || 'No address')}</span></div>)}</div></section></div><section className="card settings-card permissions-card"><div className="card-head"><div><span className="card-kicker">ROLE-BASED ACCESS</span><h2>Module permissions</h2></div><span className="status good">Tenant scoped</span></div><p className="settings-hint">Overrides apply to this company. Roles without an override use the secure default access for their job.</p><form className="settings-form permission-form" onSubmit={(event) => { event.preventDefault(); void savePermission(event.currentTarget) }}><select name="role">{['SALES', 'SURVEYOR', 'DESIGNER', 'PURCHASE', 'STORE', 'INSTALLER', 'PROJECT_MANAGER', 'ACCOUNTS', 'SERVICE', 'CUSTOMER', 'STAFF'].map((role) => <option key={role}>{role}</option>)}</select><select name="module">{['leads', 'customers', 'surveys', 'quotations', 'sales-orders', 'projects', 'procurement', 'inventory', 'installations', 'accounts', 'service'].map((module) => <option key={module}>{module}</option>)}</select><select name="action">{['view', 'create', 'edit', 'delete', 'approve', 'export'].map((action) => <option key={action}>{action}</option>)}</select><select name="granted"><option value="true">Allow</option><option value="false">Deny</option></select><PrivacyAcknowledgement text="I confirm I am authorised to change workspace access permissions."/><button className="primary-button">Save permission</button></form><div className="settings-list permission-list">{permissions.map((permission) => <div key={String(permission.id)}><strong>{String(permission.role)} · {String(permission.module)} / {String(permission.action)}</strong><span>{permission.granted ? 'Allowed' : 'Denied'}</span></div>)}</div></section><section className="card settings-card"><div className="card-head"><div><span className="card-kicker">AUDIT TRAIL</span><h2>Recent changes</h2></div></div><div className="settings-list">{auditLogs.slice(0, 12).map((entry) => <div key={String(entry.id)}><strong>{String(entry.action).toUpperCase()} · {String(entry.module)}</strong><span>{String(entry.details)} · {new Date(String(entry.createdAt)).toLocaleString('en-IN')}</span></div>)}</div></section></>
}

function App() {
  const [darkMode, setDarkMode] = useState(() => window.localStorage.getItem('suryan-theme') === 'dark')
  const [user, setUser] = useState<User | null>(null)
  const [publicPage, setPublicPage] = useState<PublicPage | 'auth'>('home')
  const [cookieChoice, setCookieChoice] = useState<'essential' | 'optional' | null>(() => {
    const stored = window.localStorage.getItem('suryan-cookie-choice')
    return stored === 'essential' || stored === 'optional' ? stored : null
  })
  const [manageCookies, setManageCookies] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [welcomeMessage, setWelcomeMessage] = useState('')
  const [welcomeEmailStatus, setWelcomeEmailStatus] = useState('')
  const [active, setActive] = useState('Dashboard')
  const [policyTab, setPolicyTab] = useState<'privacy' | 'terms' | 'refunds'>('privacy')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [checking, setChecking] = useState(true)
  const [sessionRestoreError, setSessionRestoreError] = useState('')

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light'
    window.localStorage.setItem('suryan-theme', darkMode ? 'dark' : 'light')
  }, [darkMode])

  function toggleTheme() { setDarkMode((current) => !current) }
  function saveCookieChoice(choice: 'essential' | 'optional') { window.localStorage.setItem('suryan-cookie-choice', choice); setCookieChoice(choice); setManageCookies(false) }

  function handleLogin(nextUser: User, welcomeEmailSent?: boolean) {
    setUser(nextUser)
    setSessionRestoreError('')
    setWelcomeMessage(`Welcome to Suryan, ${nextUser.name}!`)
    setWelcomeEmailStatus(welcomeEmailSent === undefined ? '' : welcomeEmailSent ? 'A welcome email was sent to your inbox.' : 'Email delivery is not set up yet. Ask your workspace owner to configure it.')
    window.setTimeout(() => setWelcomeMessage(''), 6000)
  }

  async function restoreSession() {
    setChecking(true)
    setSessionRestoreError('')
    try {
      const response = await fetch(`${API_URL}/api/auth/me`, { credentials: 'include' })
      if (response.ok) {
        const data = await response.json()
        setUser(data.user)
      } else if (response.status === 401) {
        setUser(null)
      } else {
        setSessionRestoreError('Suryan could not verify your saved session. Your account has not been signed out. Check that the API server and database are running, then try again.')
      }
    } catch {
      setSessionRestoreError('Suryan could not reach the API server. Your account has not been signed out. Start the server, then try again.')
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => { void restoreSession() }, [])

  async function logout() {
    await fetch(`${API_URL}/api/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {})
    setUser(null)
    setPublicPage('home')
  }

  if (checking) return <main className="loading-screen"><div className="brand-mark"><Icon name="sun" size={28} /></div><span>Loading Suryan...</span></main>
  if (sessionRestoreError) return <main className="loading-screen session-recovery"><div className="brand-mark"><Icon name="sun" size={28} /></div><h1>We couldn’t restore your session</h1><p>{sessionRestoreError}</p><button className="primary-button" type="button" onClick={() => void restoreSession()}>Try again</button><button className="link-button" type="button" onClick={() => { setSessionRestoreError(''); setUser(null); setAuthMode('login'); setPublicPage('auth') }}>Go to sign in</button></main>
  if (!user && publicPage === 'auth') return <><Login key={authMode} onLogin={handleLogin} darkMode={darkMode} onToggleTheme={toggleTheme} initialMode={authMode} onBack={() => setPublicPage('home')} onLegal={(page) => setPublicPage(page)} /><CookieConsent visible={cookieChoice === null || manageCookies} onSave={saveCookieChoice} /></>
  if (!user) return <><PublicSite page={publicPage === 'auth' ? 'home' : publicPage} onPageChange={setPublicPage} onOpenAuth={(mode) => { setAuthMode(mode); setPublicPage('auth') }} darkMode={darkMode} onToggleTheme={toggleTheme} onManageCookies={() => setManageCookies(true)} /><CookieConsent visible={cookieChoice === null || manageCookies} onSave={saveCookieChoice} /></>
  const authenticatedTenantId = user.tenantId
  const isCustomerPortal = user.role === 'CUSTOMER'

  function renderContent() {
    if (isCustomerPortal) return <CustomerPortal />
    if (active === 'Privacy & terms') return <section className="page-section"><div className="policy-tabs"><button onClick={() => setPolicyTab('privacy')}>Privacy Policy</button><button onClick={() => setPolicyTab('terms')}>Terms</button><button onClick={() => setPolicyTab('refunds')}>Refunds & cancellation</button></div><LegalDocument page={policyTab}/></section>
    if (active === 'Quotations' && authenticatedTenantId !== 'demo') return <QuotationModule />
    if (active === 'Company Setup' && authenticatedTenantId !== 'demo') return <CompanySetup onNavigate={setActive} />
    if (active === 'Projects' && authenticatedTenantId !== 'demo') return <ProjectWorkflow />
    if (authenticatedTenantId !== 'demo' && dataModuleConfigs[active]) {
      const config = dataModuleConfigs[active]
      const subtitles: Record<string, string> = { Customers: 'CUSTOMER 360°', 'Customer Sites': 'LOCATIONS & SURVEYS', Vendors: 'SUPPLIER DIRECTORY', Warehouses: 'STOCK LOCATIONS', Expenses: 'FINANCE', Refunds: 'ACCOUNTS · REFUNDS', 'Requests for Quote': 'PROCUREMENT · RFQ', 'Sales Orders': 'SALES', Quotations: 'SALES', Projects: 'OPERATIONS', Procurement: 'PURCHASE', Inventory: 'STOCK & WAREHOUSE', 'Serial Numbers': 'WARRANTY TRACKING', Installation: 'FIELD OPERATIONS', 'Net Metering': 'DISCOM & SUBSIDY', Accounts: 'FINANCE · GST', 'Service & AMC': 'AFTER-SALES', 'AMC Contracts': 'RENEWALS', 'Warranty Claims': 'WARRANTY' }
      return <DataModule title={active === 'Accounts' ? 'Accounts & GST' : active} subtitle={subtitles[active]} config={config} />
    }
    if (active === 'Settings') return authenticatedTenantId === 'demo' ? <GenericModule title="Settings" subtitle="COMPANY ADMINISTRATION" rows={[["Setup", "Description"], ["Sign in", "Sign in to manage team members, permissions, branches and audit events"]]} /> : <SettingsModule />
    if (active === 'Documents' && authenticatedTenantId !== 'demo') return <DocumentsModule />
    if (active === 'Dashboard') return <Dashboard onNewLead={() => setActive('Leads & CRM')} live={authenticatedTenantId !== 'demo'} role={user?.role || 'OWNER'} name={user?.name || 'there'} />
    if (active === 'Leads & CRM') return <Leads authenticated={authenticatedTenantId !== 'demo'} />
    if (active === 'Site Surveys') return <Survey authenticated={authenticatedTenantId !== 'demo'} />
    if (active === 'Customers') return <GenericModule title="Customers" subtitle="CUSTOMER 360°" rows={[["Customer", "Phone", "City", "Projects", "Status"], ["Amit Sharma", "+91 98765 43210", "Gurugram", "1 project", "Active"], ["Pooja Mehta", "+91 98111 22334", "Jaipur", "1 project", "Active"]]} />
    if (['Vendors', 'Warehouses', 'Expenses', 'Sales Orders'].includes(active)) return <GenericModule title={active} subtitle="WORKSPACE" rows={[["Record", "Owner", "Details", "Status"], ["No records", "—", "Sign in to your company workspace to manage this data", "Ready"]]} />
    if (active === 'Quotations') return <GenericModule title="Quotations" subtitle="SALES" rows={[['Quotation', 'Customer', 'Value', 'Validity', 'Status'], ['QT-2026-089', 'GreenTech Pvt Ltd', '₹38.5L', '18 Dec 2026', 'Sent'], ['QT-2026-088', 'Pooja Mehta', '₹12.2L', '16 Dec 2026', 'Draft'], ['QT-2026-087', 'Amit Sharma', '₹8.4L', '14 Dec 2026', 'Approved']]} />
    if (active === 'Projects') return <GenericModule title="Projects" subtitle="OPERATIONS" rows={[['Project', 'Customer', 'Capacity', 'Progress', 'Status'], ['PR-1042', 'GreenTech Pvt Ltd', '125 kW', '72%', 'Installation'], ['PR-1041', 'Pooja Mehta', '8 kW', '45%', 'Procurement'], ['PR-1040', 'Amit Sharma', '5 kW', '100%', 'Completed']]} />
    if (active === 'Procurement') return <GenericModule title="Procurement" subtitle="PURCHASE" rows={[['PO number', 'Vendor', 'Items', 'Value', 'Status'], ['PO-1088', 'Waaree Energies', 'Panels × 120', '₹18.2L', 'In transit'], ['PO-1087', 'Solis India', 'Inverters × 8', '₹4.8L', 'Received'], ['PO-1086', 'Luminous', 'Battery × 12', '₹6.1L', 'Draft']]} />
    if (active === 'Inventory') return <GenericModule title="Inventory" subtitle="STOCK & WAREHOUSE" rows={[['SKU', 'Product', 'Warehouse', 'Available', 'Status'], ['PNL-550M', '550W Mono Panel', 'Gurugram', '284', 'In stock'], ['INV-8KW', '8kW Hybrid Inverter', 'Gurugram', '12', 'Low stock'], ['BAT-10K', '10kWh LiFePO4', 'Jaipur', '0', 'Out of stock']]} />
    if (active === 'Installation') return <GenericModule title="Installation" subtitle="FIELD OPERATIONS" rows={[['Job', 'Project', 'Team', 'Date', 'Status'], ['IN-884', 'GreenTech 125kW', 'Team A', '11 Dec', 'Scheduled'], ['IN-883', 'Pooja 8kW Hybrid', 'Team B', '12 Dec', 'Material issued'], ['IN-882', 'Amit 5kW', 'Team C', '10 Dec', 'QC complete']]} />
    if (active === 'Accounts') return <GenericModule title="Accounts & GST" subtitle="FINANCE" rows={[['Invoice', 'Customer', 'Amount', 'Due date', 'Status'], ['INV-2618', 'GreenTech Pvt Ltd', '₹38.5L', '18 Dec', 'Part paid'], ['INV-2617', 'Pooja Mehta', '₹4.2L', '15 Dec', 'Overdue'], ['INV-2616', 'Amit Sharma', '₹8.4L', '21 Dec', 'Paid']]} />
    return <GenericModule title="Service & AMC" subtitle="AFTER-SALES" rows={[['Ticket', 'Customer', 'Issue', 'Priority', 'Status'], ['SR-558', 'Vikram Singh', 'Inverter fault', 'High', 'Assigned'], ['SR-557', 'Kavita Jain', 'Annual maintenance', 'Medium', 'Scheduled'], ['SR-556', 'GreenTech Pvt Ltd', 'Generation low', 'Low', 'Resolved']]} />
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand-lockup"><div className="brand-mark"><Icon name="sun" size={25} /></div><div><strong>Suryan</strong><span>ERP & CRM</span></div><button className="mobile-close" onClick={() => setSidebarOpen(false)}><Icon name="close" /></button></div>
        <nav><button className={active === 'Privacy & terms' ? 'active' : ''} onClick={() => { setActive('Privacy & terms'); setSidebarOpen(false) }}><Icon name="settings" size={19} /><span>Privacy & terms</span></button>{['OWNER', 'ADMIN'].includes(user.role) && <button className={active === 'Company Setup' ? 'active' : ''} onClick={() => { setActive('Company Setup'); setSidebarOpen(false) }}><Icon name="settings" size={19} /><span>Company Setup</span></button>}{navItems.map((item) => <button key={item.label} className={active === item.label ? 'active' : ''} onClick={() => { setActive(item.label); setSidebarOpen(false) }}><Icon name={item.icon} size={19} /><span>{item.label}</span>{item.badge && <b>{item.badge}</b>}</button>)}</nav>
        <div className="sidebar-footer">{['OWNER', 'ADMIN'].includes(user.role) && <button onClick={() => setActive('Settings')}><Icon name="settings" size={19} /><span>Settings</span></button>}<div className="company-switch"><div className="avatar">AM</div><div><strong>Suryan Solar</strong><span>{user.role.toLowerCase().replace('_', ' ')}</span></div><button aria-label="Account menu">•••</button></div></div>
      </aside>
      {sidebarOpen && <button className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Close menu" />}
      <section className="workspace">
        <header className="topbar"><button className="menu-button" onClick={() => setSidebarOpen(true)}><Icon name="menu" /></button><div className="global-search"><Icon name="search" size={18} /><input placeholder="Search customers, leads, projects..." /><kbd>⌘ K</kbd></div><div className="topbar-actions"><button className="theme-toggle" type="button" onClick={() => setManageCookies(true)}>Privacy</button><button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={`Switch to ${darkMode ? 'light' : 'dark'} mode`} title={`Switch to ${darkMode ? 'light' : 'dark'} mode`}><Icon name={darkMode ? 'sun' : 'moon'} size={18} /><span>{darkMode ? 'Light' : 'Dark'}</span></button><NotificationCenter live={authenticatedTenantId !== 'demo'} /><div className="topbar-profile"><div className="avatar">AM</div><div><strong>{user.name}</strong><span>{user.role === 'OWNER' ? 'Company Owner' : user.role}</span></div></div><button className="logout-button" type="button" onClick={() => void logout()}>Log out</button></div></header>
        {welcomeMessage && <div className="welcome-toast" role="status"><span className="welcome-toast-icon">☀</span><span><strong>{welcomeMessage}</strong><small>{welcomeEmailStatus || 'Your workspace is ready.'}</small></span><button type="button" aria-label="Dismiss welcome message" onClick={() => setWelcomeMessage('')}>×</button></div>}
        <main className="content">{renderContent()}</main>{user.role !== 'CUSTOMER' && authenticatedTenantId !== 'demo' && <AIAssistant onAuthenticationRequired={() => { setUser(null); setAuthMode('login'); setPublicPage('auth') }} />}
      </section>
      <CookieConsent visible={cookieChoice === null || manageCookies} onSave={saveCookieChoice} />
    </div>
  )
}

export default App
