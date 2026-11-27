import React, { useState, useEffect } from 'react';
import StudentPortal from './components/StudentPortal';
import FacultyPortal from './components/FacultyPortal';
import AdminPortal from './components/AdminPortal';
import { 
  GraduationCap, Briefcase, ShieldCheck, LogOut,
  MapPin, Lock, Mail, ChevronRight, School, AlertCircle,
  KeyRound, CheckCircle2, ShieldAlert, ArrowLeft, RefreshCw
} from 'lucide-react';

function detectPortalMode() {
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/faculty')) return 'FACULTY';
  if (path.startsWith('/tpo') || path.startsWith('/admin')) return 'ADMIN';
  return 'STUDENT';
}

export default function App() {
  const portalMode = detectPortalMode(); // 'STUDENT' | 'FACULTY' | 'ADMIN'
  const tokenStorageKey = `cf_token_${portalMode}`;
  const userStorageKey = `cf_user_${portalMode}`;

  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'

  // Sign In state (always starts empty — NO auto-load / test credential buttons)
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loadingLogin, setLoadingLogin] = useState(false);
  const [loginError, setLoginError] = useState(null);
  const [loginSuccess, setLoginSuccess] = useState(null);
  const [lockedSessionInfo, setLockedSessionInfo] = useState(null);

  // Student Sign Up state (First-time GEHU OTP Registration)
  const [signupStep, setSignupStep] = useState(1);
  const [signupName, setSignupName] = useState('');
  const [signupRoll, setSignupRoll] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupDept, setSignupDept] = useState('CSE');
  const [signupBatch, setSignupBatch] = useState('2028');
  const [signupOtp, setSignupOtp] = useState('');
  const [loadingSignup, setLoadingSignup] = useState(false);
  const [signupError, setSignupError] = useState(null);
  const [signupSuccess, setSignupSuccess] = useState(null);

  // Optional Faculty Registration state (visible ONLY on /faculty)
  const [facRegName, setFacRegName] = useState('');
  const [facRegEmail, setFacRegEmail] = useState('');
  const [facRegPassword, setFacRegPassword] = useState('');
  const [facRegEmpCode, setFacRegEmpCode] = useState('');
  const [facRegDept, setFacRegDept] = useState('CSE');
  const [facRegDesignation, setFacRegDesignation] = useState('Assistant Professor');
  const [facRegSecret, setFacRegSecret] = useState('');

  // Restore isolated portal session from localStorage if valid for this portal
  useEffect(() => {
    const savedToken = localStorage.getItem(tokenStorageKey);
    const savedUser = localStorage.getItem(userStorageKey);
    if (savedToken && savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        if (parsed.user_type === portalMode) {
          setToken(savedToken);
          setUser(parsed);
        } else {
          localStorage.removeItem(tokenStorageKey);
          localStorage.removeItem(userStorageKey);
        }
      } catch (e) {
        localStorage.removeItem(tokenStorageKey);
        localStorage.removeItem(userStorageKey);
      }
    }
  }, [portalMode, tokenStorageKey, userStorageKey]);

  // Handle Login strictly scoped to this portal's role
  const handleLogin = async (identifier, password, forceLogout = false) => {
    if (!identifier || !password) {
      setLoginError('Please enter both your Email / ID and Password.');
      return;
    }

    setLoadingLogin(true);
    setLoginError(null);
    setLoginSuccess(null);
    setLockedSessionInfo(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: identifier.trim(),
          password,
          force_logout: forceLogout,
          expected_role: portalMode
        })
      });
      const data = await res.json();

      if (res.status === 409 && data.is_locked) {
        setLockedSessionInfo(data);
        return;
      }

      if (data.success && data.token) {
        setToken(data.token);
        setUser(data.user);
        localStorage.setItem(tokenStorageKey, data.token);
        localStorage.setItem(userStorageKey, JSON.stringify(data.user));
        setLoginSuccess(data.message || 'Login successful!');
        setEmailInput('');
        setPasswordInput('');
        setLoginError(null);
      } else {
        setLoginError(data.message || 'Invalid credentials.');
      }
    } catch (err) {
      setLoginError('Could not reach university server: ' + err.message);
    } finally {
      setLoadingLogin(false);
    }
  };

  // Student Registration Step 1: Request 6-digit OTP
  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setSignupError(null);

    if (!signupName.trim() || !signupRoll.trim() || !signupEmail.trim() || !signupPassword) {
      setSignupError('Please complete all required fields.');
      return;
    }

    if (!signupEmail.toLowerCase().endsWith('@gehu.ac.in')) {
      setSignupError('Access Restricted: You must use your official Graphic Era email address (@gehu.ac.in).');
      return;
    }

    setLoadingSignup(true);
    try {
      const res = await fetch('/api/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: signupEmail.trim(),
          roll_number: signupRoll.trim()
        })
      });

      const data = await res.json();
      if (data.success) {
        setSignupStep(2);
        setSignupSuccess(data.message);
      } else {
        setSignupError(data.message);
      }
    } catch (err) {
      setSignupError('Network error requesting OTP: ' + err.message);
    } finally {
      setLoadingSignup(false);
    }
  };

  // Student Registration Step 2: Verify OTP & Activate Account
  const handleVerifyOtpAndRegister = async (e) => {
    e.preventDefault();
    setSignupError(null);

    if (!signupOtp || signupOtp.trim().length !== 6) {
      setSignupError('Please enter the 6-digit verification code.');
      return;
    }

    setLoadingSignup(true);
    try {
      const res = await fetch('/api/auth/verify-otp-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: signupEmail.trim(),
          roll_number: signupRoll.trim(),
          full_name: signupName.trim(),
          password: signupPassword,
          department: signupDept,
          batch_year: signupBatch,
          otp_code: signupOtp.trim()
        })
      });

      const data = await res.json();
      if (data.success && data.token) {
        setToken(data.token);
        setUser(data.user);
        localStorage.setItem(tokenStorageKey, data.token);
        localStorage.setItem(userStorageKey, JSON.stringify(data.user));
        setSignupName('');
        setSignupRoll('');
        setSignupEmail('');
        setSignupPassword('');
        setSignupOtp('');
      } else {
        setSignupError(data.message);
      }
    } catch (err) {
      setSignupError('Error activating account: ' + err.message);
    } finally {
      setLoadingSignup(false);
    }
  };

  // Faculty Registration (Only accessible on /faculty)
  const handleRegisterFaculty = async (e) => {
    e.preventDefault();
    setSignupError(null);
    setLoadingSignup(true);
    try {
      const res = await fetch('/api/auth/register-faculty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: facRegName.trim(),
          email: facRegEmail.trim(),
          password: facRegPassword,
          employee_code: facRegEmpCode.trim(),
          department: facRegDept,
          designation: facRegDesignation,
          faculty_secret_code: facRegSecret.trim()
        })
      });
      const data = await res.json();
      if (data.success && data.token) {
        setToken(data.token);
        setUser(data.user);
        localStorage.setItem(tokenStorageKey, data.token);
        localStorage.setItem(userStorageKey, JSON.stringify(data.user));
      } else {
        setSignupError(data.message || 'Registration failed.');
      }
    } catch (err) {
      setSignupError('Error registering faculty: ' + err.message);
    } finally {
      setLoadingSignup(false);
    }
  };

  // Handle Logout
  const handleLogout = async () => {
    try {
      if (token) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          }
        });
      }
    } catch (err) {
      console.warn('Logout release warning:', err.message);
    } finally {
      setUser(null);
      setToken(null);
      localStorage.removeItem(tokenStorageKey);
      localStorage.removeItem(userStorageKey);
      setLockedSessionInfo(null);
      setAuthMode('signin');
      setEmailInput('');
      setPasswordInput('');
      setLoginError(null);
      setLoginSuccess(null);
    }
  };

  // Portal Metadata (Role-specific styling & labels)
  const portalMeta = portalMode === 'FACULTY'
    ? {
        badge: 'Departmental Faculty Coordinator Portal',
        title: 'Faculty Placement & Circular Desk',
        subtitle: 'Submit department placement notices and WhatsApp internship circulars to TPO.',
        headerTag: 'Faculty Portal',
        emailLabel: 'Faculty Official Email',
        emailPlaceholder: 'e.g. faculty@gehu.ac.in'
      }
    : portalMode === 'ADMIN'
    ? {
        badge: 'Training & Placement Cell (TPO) Desk',
        title: 'TPO Administration & Live Ingestion Portal',
        subtitle: 'Moderate campus drives, run live Playwright opportunity extraction, and monitor OS MLFQ queues.',
        headerTag: 'TPO Central Desk',
        emailLabel: 'TPO Official Email',
        emailPlaceholder: 'e.g. tpo@gehu.ac.in'
      }
    : {
        badge: 'Graphic Era Hill University, Bhimtal',
        title: 'Student Placement & Internship ERP',
        subtitle: 'Official student placement portal for Graphic Era Hill University. Upload your resume and track verified internships tailored to your passout batch.',
        headerTag: 'Student ERP',
        emailLabel: 'College Email or Roll Number',
        emailPlaceholder: 'e.g. 240111116 or name.rollno@gehu.ac.in'
      };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* 1. UNIVERSITY TOP HEADER */}
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-50 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-700 to-indigo-500 flex items-center justify-center font-black text-xl text-white shadow-md">
                GE
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-base tracking-tight text-white">CampusForge</span>
                  <span className="text-3xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-300 border border-blue-500/20 font-medium">
                    {portalMeta.headerTag}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                  <span>Graphic Era Hill University • Bhimtal Campus</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {user ? (
                <div className="flex items-center gap-3">
                  <div className="text-right hidden sm:block">
                    <div className="text-xs font-bold text-white">{user.full_name}</div>
                    <div className="text-3xs text-slate-400 font-mono">{user.email}</div>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-rose-950/60 hover:text-rose-400 text-slate-300 rounded-lg text-xs font-medium transition border border-slate-700"
                    title="Sign Out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : (
                <div className="text-xs text-slate-400 hidden sm:block">
                  {portalMode === 'STUDENT' ? 'University Student ERP' : 'Training & Placement Cell'}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* SUB-HEADER USER ROLE BAR */}
        {user && (
          <div className="bg-slate-950/90 border-t border-slate-800/80 px-4 sm:px-6 lg:px-8 py-2">
            <div className="max-w-7xl mx-auto flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                {user.user_type === 'STUDENT' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-semibold text-3xs border border-blue-500/30">
                    <GraduationCap className="w-3.5 h-3.5" /> Student Dashboard
                  </span>
                )}
                {user.user_type === 'FACULTY' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-semibold text-3xs border border-indigo-500/30">
                    <Briefcase className="w-3.5 h-3.5" /> Faculty Coordinator Portal
                  </span>
                )}
                {user.user_type === 'ADMIN' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold text-3xs border border-emerald-500/30">
                    <ShieldCheck className="w-3.5 h-3.5" /> TPO Central Desk
                  </span>
                )}
                <span className="text-slate-400 text-3xs hidden sm:inline">• Academic Session 2026–2027</span>
              </div>

              <div className="text-3xs text-slate-400">
                Logged in as: <strong className="text-slate-200">{user.full_name}</strong>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* 2. MAIN WORKSPACE */}
      <main className="flex-1 w-full flex flex-col">
        {!token ? (
          <div className="relative flex-1 flex items-center justify-center min-h-[calc(100vh-4rem)] p-4 sm:p-6 overflow-hidden">
            <div
              className="absolute inset-0 bg-cover bg-center bg-no-repeat scale-105 transform filter blur-2xs brightness-90"
              style={{ backgroundImage: "url('/campus.png'), url('/campus.webp')" }}
            ></div>
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/80 to-slate-900/60 backdrop-blur-xs"></div>

            <div className="relative z-10 w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center my-6">
              {/* Left Column: Portal Context */}
              <div className="lg:col-span-6 text-white space-y-4 text-center lg:text-left">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-200 text-xs font-medium">
                  <School className="w-3.5 h-3.5" />
                  {portalMeta.badge}
                </div>
                <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white leading-tight">
                  {portalMeta.title}
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed max-w-md mx-auto lg:mx-0">
                  {portalMeta.subtitle}
                </p>

                {portalMode === 'STUDENT' && (
                  <div className="pt-2 flex flex-wrap items-center justify-center lg:justify-start gap-4 text-xs text-slate-300">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                      <span>Official @gehu.ac.in OTP</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-400"></span>
                      <span>Single Active Device Lock</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                      <span>Batch-Filtered Verified Drives</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Clean Role-Isolated Auth Card (ZERO Test/Auto-Load Buttons!) */}
              <div className="lg:col-span-6">
                <div className="bg-white/95 backdrop-blur-md border border-white/20 rounded-2xl p-6 sm:p-7 shadow-2xl space-y-5">
                  
                  {/* AUTH TABS: Students get Sign In / Sign Up; Faculty gets Sign In / Register; TPO gets Sign In only */}
                  {portalMode !== 'ADMIN' ? (
                    <div className="flex bg-slate-100 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('signin');
                          setEmailInput('');
                          setPasswordInput('');
                          setLoginError(null);
                          setLoginSuccess(null);
                          setLockedSessionInfo(null);
                        }}
                        className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${
                          authMode === 'signin'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('signup');
                          setEmailInput('');
                          setPasswordInput('');
                          setSignupError(null);
                          setSignupStep(1);
                        }}
                        className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${
                          authMode === 'signup'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {portalMode === 'FACULTY' ? 'Register Faculty' : 'Create Student Account'}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                      <ShieldCheck className="w-5 h-5 text-emerald-700" />
                      <span className="text-sm font-bold text-slate-900">TPO Officer Authentication</span>
                    </div>
                  )}

                  {/* SIGN IN FORM (Common for all 3 portals, strictly role-isolated) */}
                  {authMode === 'signin' && (
                    <div className="space-y-4">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">
                          {portalMode === 'ADMIN'
                            ? 'Sign in to TPO Admin Desk'
                            : portalMode === 'FACULTY'
                            ? 'Sign in to Faculty Portal'
                            : 'Student ERP Sign In'}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {portalMode === 'STUDENT'
                            ? 'Enter your College Email ID or Roll Number along with your password.'
                            : 'Enter your official institutional email and password.'}
                        </p>
                      </div>

                      {lockedSessionInfo && (
                        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-xs space-y-3">
                          <div className="flex items-start gap-2.5 text-amber-900 font-bold">
                            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                              <div className="text-sm font-extrabold text-amber-950">Active Session on Another Device!</div>
                              <p className="text-xs text-amber-800 font-normal mt-1 leading-relaxed">
                                This account is currently active on: <strong className="font-semibold text-slate-900">{lockedSessionInfo.active_device}</strong>. Concurrent logins are blocked.
                              </p>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-amber-200/80 flex flex-col gap-2">
                            <button
                              type="button"
                              onClick={() => handleLogin(emailInput, passwordInput, true)}
                              disabled={loadingLogin}
                              className="w-full py-2 bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs rounded-lg transition shadow-xs flex items-center justify-center gap-1.5"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Force Logout Other Device & Sign In Here
                            </button>
                          </div>
                        </div>
                      )}

                      <form onSubmit={(e) => { e.preventDefault(); handleLogin(emailInput, passwordInput); }} className="space-y-3.5">
                        <div>
                          <label className="text-xs font-semibold text-slate-700 block mb-1">
                            {portalMeta.emailLabel}
                          </label>
                          <div className="relative">
                            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                              type="text"
                              autoComplete="off"
                              value={emailInput}
                              onChange={e => setEmailInput(e.target.value)}
                              placeholder={portalMeta.emailPlaceholder}
                              className="w-full text-xs pl-9 pr-3 py-2.5 border border-slate-300 rounded-lg outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white"
                              required
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-slate-700 block mb-1">
                            Password
                          </label>
                          <div className="relative">
                            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                              type="password"
                              autoComplete="new-password"
                              value={passwordInput}
                              onChange={e => setPasswordInput(e.target.value)}
                              placeholder="Enter your password..."
                              className="w-full text-xs pl-9 pr-3 py-2.5 border border-slate-300 rounded-lg outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white font-mono"
                              required
                            />
                          </div>
                        </div>

                        {loginError && (
                          <div className="text-xs text-rose-700 bg-rose-50 p-3 rounded-lg border border-rose-200 flex items-start gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{loginError}</span>
                          </div>
                        )}

                        {loginSuccess && (
                          <div className="text-xs text-emerald-700 bg-emerald-50 p-3 rounded-lg border border-emerald-200 flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>{loginSuccess}</span>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={loadingLogin}
                          className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-semibold text-xs rounded-lg transition shadow-md flex items-center justify-center gap-2"
                        >
                          {loadingLogin ? 'Authenticating...' : 'Sign In'}
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </form>
                    </div>
                  )}

                  {/* STUDENT OTP SIGN UP (ONLY ON STUDENT PORTAL /) */}
                  {authMode === 'signup' && portalMode === 'STUDENT' && (
                    <div className="space-y-4">
                      {signupStep === 1 ? (
                        <>
                          <div>
                            <span className="text-3xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                              Step 1 of 2: College Identity Verification
                            </span>
                            <h2 className="text-lg font-bold text-slate-900 mt-1">First-Time Student Registration</h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Enter your details to receive a 1-time verification code on your official college email.
                            </p>
                          </div>

                          <form onSubmit={handleRequestOtp} className="space-y-3">
                            <div>
                              <label className="text-xs font-semibold text-slate-700 block mb-1">Full Name</label>
                              <input
                                type="text"
                                value={signupName}
                                onChange={e => setSignupName(e.target.value)}
                                placeholder="e.g. Nirbhay Tripathi"
                                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg outline-none focus:border-blue-600 bg-white"
                                required
                              />
                            </div>

                            <div className="grid grid-cols-3 gap-2.5">
                              <div>
                                <label className="text-xs font-semibold text-slate-700 block mb-1">Roll No</label>
                                <input
                                  type="text"
                                  value={signupRoll}
                                  onChange={e => setSignupRoll(e.target.value)}
                                  placeholder="240111116"
                                  className="w-full text-xs px-2.5 py-2 border border-slate-300 rounded-lg outline-none focus:border-blue-600 bg-white font-mono"
                                  required
                                />
                              </div>
                              <div>
                                <label className="text-xs font-semibold text-slate-700 block mb-1">Branch</label>
                                <select
                                  value={signupDept}
                                  onChange={e => setSignupDept(e.target.value)}
                                  className="w-full text-xs px-2 py-2 border border-slate-300 rounded-lg outline-none focus:border-blue-600 bg-white"
                                >
                                  <option value="CSE">CSE</option>
                                  <option value="IT">IT</option>
                                  <option value="ECE">ECE</option>
                                  <option value="MECH">MECH</option>
                                </select>
                              </div>
                              <div>
                                <label className="text-xs font-semibold text-slate-700 block mb-1">Passout Year</label>
                                <select
                                  value={signupBatch}
                                  onChange={e => setSignupBatch(e.target.value)}
                                  className="w-full text-xs px-2 py-2 border border-slate-300 rounded-lg outline-none focus:border-blue-600 bg-white"
                                >
                                  <option value="2026">2026</option>
                                  <option value="2027">2027</option>
                                  <option value="2028">2028</option>
                                  <option value="2029">2029</option>
                                </select>
                              </div>
                            </div>

                            <div>
                              <label className="text-xs font-semibold text-slate-700 block mb-1">
                                Official Graphic Era Email (@gehu.ac.in)
                              </label>
                              <input
                                type="email"
                                value={signupEmail}
                                onChange={e => setSignupEmail(e.target.value)}
                                placeholder="e.g. name.240111116@gehu.ac.in"
                                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg outline-none focus:border-blue-600 bg-white"
                                required
                              />
                            </div>

                            <div>
                              <label className="text-xs font-semibold text-slate-700 block mb-1">Choose Account Password</label>
                              <input
                                type="password"
                                value={signupPassword}
                                onChange={e => setSignupPassword(e.target.value)}
                                placeholder="Create a secure password..."
                                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg outline-none focus:border-blue-600 bg-white font-mono"
                                required
                              />
                            </div>

                            {signupError && (
                              <div className="text-xs text-rose-700 bg-rose-50 p-2.5 rounded-lg border border-rose-200">
                                {signupError}
                              </div>
                            )}

                            <button
                              type="submit"
                              disabled={loadingSignup}
                              className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-xs rounded-lg transition shadow-md flex items-center justify-center gap-2"
                            >
                              {loadingSignup ? 'Sending Verification Code...' : 'Send 6-Digit OTP to College Email'}
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </form>
                        </>
                      ) : (
                        <>
                          <div>
                            <button
                              type="button"
                              onClick={() => setSignupStep(1)}
                              className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 mb-2 font-medium"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" /> Back to details
                            </button>
                            <span className="text-3xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              Step 2 of 2: Email Verification
                            </span>
                            <h2 className="text-lg font-bold text-slate-900 mt-1">Enter Verification Code</h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                              We sent a 6-digit OTP to <strong className="text-slate-800 font-mono">{signupEmail}</strong>.
                            </p>
                          </div>

                          <form onSubmit={handleVerifyOtpAndRegister} className="space-y-4">
                            <div className="relative">
                              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
                              <input
                                type="text"
                                maxLength={6}
                                value={signupOtp}
                                onChange={e => setSignupOtp(e.target.value.replace(/\D/g, ''))}
                                placeholder="e.g. 123456"
                                className="w-full text-base font-bold tracking-widest pl-10 pr-3 py-2.5 border border-slate-300 rounded-lg outline-none focus:border-emerald-600 bg-white font-mono text-center"
                                required
                                autoFocus
                              />
                            </div>

                            {signupError && (
                              <div className="text-xs text-rose-700 bg-rose-50 p-2.5 rounded-lg border border-rose-200">
                                {signupError}
                              </div>
                            )}

                            <button
                              type="submit"
                              disabled={loadingSignup || signupOtp.length !== 6}
                              className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold text-xs rounded-lg transition shadow-md flex items-center justify-center gap-2"
                            >
                              {loadingSignup ? 'Activating Account...' : 'Verify OTP & Activate Profile'}
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          </form>
                        </>
                      )}
                    </div>
                  )}

                  {/* FACULTY REGISTRATION (ONLY ON /faculty) */}
                  {authMode === 'signup' && portalMode === 'FACULTY' && (
                    <form onSubmit={handleRegisterFaculty} className="space-y-3">
                      <h2 className="text-lg font-bold text-slate-900">Faculty Coordinator Registration</h2>
                      <input type="text" value={facRegName} onChange={e => setFacRegName(e.target.value)} placeholder="Full Name (e.g. Prof. Amit Verma)" className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white" required />
                      <div className="grid grid-cols-2 gap-2">
                        <input type="text" value={facRegEmpCode} onChange={e => setFacRegEmpCode(e.target.value)} placeholder="Employee Code" className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white" required />
                        <select value={facRegDept} onChange={e => setFacRegDept(e.target.value)} className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white">
                          <option value="CSE">CSE</option><option value="IT">IT</option><option value="ECE">ECE</option><option value="MECH">MECH</option>
                        </select>
                      </div>
                      <input type="email" value={facRegEmail} onChange={e => setFacRegEmail(e.target.value)} placeholder="Official Faculty Email (@gehu.ac.in)" className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white" required />
                      <input type="password" value={facRegPassword} onChange={e => setFacRegPassword(e.target.value)} placeholder="Password" className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white" required />
                      <input type="password" value={facRegSecret} onChange={e => setFacRegSecret(e.target.value)} placeholder="Department Faculty Secret Code" className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white" required />
                      {signupError && <div className="text-xs text-rose-700 bg-rose-50 p-2.5 rounded-lg border border-rose-200">{signupError}</div>}
                      <button type="submit" disabled={loadingSignup} className="w-full py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs rounded-lg transition">
                        {loadingSignup ? 'Registering...' : 'Create Faculty Account'}
                      </button>
                    </form>
                  )}

                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex-1 w-full">
            {user.user_type === 'STUDENT' && <StudentPortal user={user} token={token} />}
            {user.user_type === 'FACULTY' && <FacultyPortal user={user} token={token} />}
            {user.user_type === 'ADMIN' && <AdminPortal user={user} token={token} />}
          </div>
        )}
      </main>

      {/* 3. UNIVERSITY FOOTER */}
      <footer className="bg-white border-t border-slate-200 py-6 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-1">
          <p className="text-xs font-semibold text-slate-700">
            Graphic Era Hill University • Bhimtal Campus (Uttarakhand)
          </p>
          <p className="text-3xs text-slate-500">
            Training & Placement Cell (TPO) • Department of Computer Science & Engineering
          </p>
          <p className="text-3xs text-slate-400 pt-1">
            © 2026 Graphic Era Hill University.
          </p>
        </div>
      </footer>
    </div>
  );
}
