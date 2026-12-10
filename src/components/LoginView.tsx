import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { AuthUser, UserRole } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { supabase } from '../lib/supabase.ts';

const OTP_RESEND_SECONDS = 60;

interface LoginViewProps {
  onPrepareAdminOtp: (active: boolean) => void;
  onAdminOtpVerified: (session: Session) => Promise<void>;
  onPortalAuthenticated: (token: string, user: AuthUser) => void;
  initialError?: string | null;
}

function formatAdminOtpSendError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : '';
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : undefined;
  const lower = message.toLowerCase();

  if (
    status === 504 ||
    lower.includes('504') ||
    lower.includes('gateway timeout') ||
    lower.includes('upstream request timeout')
  ) {
    return 'Supabase Auth email service timed out (HTTP 504) while sending the OTP. Please verify your SMTP / email settings in the Supabase Dashboard and try again.';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('for security purposes')
  ) {
    return 'Email rate limit reached. Please wait before requesting another OTP or verify your Supabase SMTP settings.';
  }
  return message || 'Unable to send Admin OTP.';
}

function formatOtpVerifyError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes('expired') ||
    lower.includes('invalid') ||
    lower.includes('token') ||
    lower.includes('otp')
  ) {
    return 'Invalid or expired verification code. Please check the numeric OTP or request a new code.';
  }
  return message || 'Unable to verify OTP.';
}

const ROLE_CARDS: Array<{
  role: UserRole;
  title: string;
  description: string;
  authBadge: string;
  ctaLabel: string;
  icon: typeof ShieldCheck;
}> = [
  {
    role: 'admin',
    title: 'Admin',
    description:
      'Manage campus blocks, rooms, sections, official timetables, and schedule conflict audits.',
    authBadge: 'Email OTP Login',
    ctaLabel: 'Admin Login',
    icon: ShieldCheck,
  },
  {
    role: 'faculty',
    title: 'Faculty',
    description:
      'Check live classroom and lab availability and browse department timetables across blocks.',
    authBadge: 'Name & Password',
    ctaLabel: 'Faculty Login',
    icon: GraduationCap,
  },
  {
    role: 'student',
    title: 'Student',
    description:
      'Quickly find available classrooms across SVB and SMVB blocks for any date and slot.',
    authBadge: 'Name Access',
    ctaLabel: 'Student Login',
    icon: User,
  },
];

export function LoginView({
  onPrepareAdminOtp,
  onAdminOtpVerified,
  onPortalAuthenticated,
  initialError = null,
}: LoginViewProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);

  // Admin OTP state
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Faculty state
  const [facultyName, setFacultyName] = useState('');
  const [facultyPassword, setFacultyPassword] = useState('');
  const [showFacultyPassword, setShowFacultyPassword] = useState(false);

  // Student state
  const [studentName, setStudentName] = useState('');

  // Shared UI state
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setError(initialError);
  }, [initialError]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  function handleSelectRole(role: UserRole) {
    setSelectedRole(role);
    setOtp('');
    setOtpSent(false);
    setResendCooldown(0);
    setNotice(null);
    setError(null);
  }

  function handleBackToWelcome() {
    setSelectedRole(null);
    setOtp('');
    setOtpSent(false);
    setResendCooldown(0);
    setNotice(null);
    setError(null);
    setLoading(false);
    onPrepareAdminOtp(false);
  }

  async function requestAdminOtp(isResend: boolean) {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError('Please enter your email address.');
      return;
    }

    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
        },
      });
      if (otpErr) {
        throw new Error(formatAdminOtpSendError(otpErr));
      }

      setOtp('');
      setOtpSent(true);
      setResendCooldown(OTP_RESEND_SECONDS);
      setNotice(
        isResend
          ? `A new verification code has been sent to ${cleanEmail}.`
          : `A verification code has been sent to ${cleanEmail}. Enter the numeric code below to open the Admin dashboard.`,
      );
    } catch (err) {
      setError(formatAdminOtpSendError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSendAdminOtp(e: FormEvent) {
    e.preventDefault();
    await requestAdminOtp(false);
  }

  async function handleVerifyAdminOtp(e: FormEvent) {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otp.replace(/\D/g, '').trim();

    if (cleanOtp.length < 6 || cleanOtp.length > 8) {
      setError('Please enter the numeric verification code (6–8 digits) sent to your email.');
      return;
    }

    setError(null);
    setNotice(null);
    setLoading(true);
    onPrepareAdminOtp(true);

    try {
      const { data, error: verifyErr } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanOtp,
        type: 'email',
      });

      if (verifyErr || !data.session) {
        onPrepareAdminOtp(false);
        throw new Error(
          formatOtpVerifyError(verifyErr?.message || 'Invalid or expired verification code.'),
        );
      }

      await onAdminOtpVerified(data.session);
    } catch (err) {
      onPrepareAdminOtp(false);
      setError(err instanceof Error ? err.message : 'Admin OTP verification failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleFacultyLogin(e: FormEvent) {
    e.preventDefault();
    const cleanName = facultyName.trim();
    if (!cleanName || !facultyPassword.trim()) {
      setError('Please enter both your faculty name and password.');
      return;
    }

    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      const res = await api.createPortalSession({
        role: 'faculty',
        name: cleanName,
        password: facultyPassword,
      });
      onPortalAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in as Faculty.');
    } finally {
      setLoading(false);
    }
  }

  async function handleStudentLogin(e: FormEvent) {
    e.preventDefault();
    const cleanName = studentName.trim();
    if (!cleanName) {
      setError('Please enter your student name.');
      return;
    }

    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      const res = await api.createPortalSession({
        role: 'student',
        name: cleanName,
      });
      onPortalAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enter Student dashboard.');
    } finally {
      setLoading(false);
    }
  }

  // --- Screen 1: Welcome & Role Selection Page ---
  if (!selectedRole) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto w-full max-w-5xl space-y-6">
          {/* Welcome Header Banner */}
          <div className="bg-slate-900 text-white rounded-lg border border-slate-800 p-6 sm:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-md bg-blue-600 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5 text-white" />
                </div>
                <div>
                  <span className="text-xl font-bold tracking-tight block leading-none">
                    SpaceSlot
                  </span>
                  <span className="text-xs text-blue-200 font-medium">
                    Find Your Space. Save Your Time.
                  </span>
                </div>
              </div>
              <h1 className="mt-5 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Welcome to SpaceSlot
              </h1>
              <p className="mt-2 text-sm text-slate-300 max-w-xl leading-relaxed">
                University Classroom Availability Finder backed by verified SVB and SMVB floor plans and official department timetables. Select your role to continue.
              </p>
            </div>

            <div className="bg-slate-800/70 border border-slate-700/80 rounded-lg p-4 sm:p-5 shrink-0">
              <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                Campus Overview
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                <div>
                  <dt className="text-xs text-slate-400">Blocks</dt>
                  <dd className="font-mono font-semibold text-white tabular-nums">SVB · SMVB</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Rooms</dt>
                  <dd className="font-mono font-semibold text-white tabular-nums">31 Rooms</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Timetables</dt>
                  <dd className="font-mono font-semibold text-white tabular-nums">4 Official PDFs</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Hours</dt>
                  <dd className="font-mono font-semibold text-white tabular-nums">08:30–12:30</dd>
                </div>
              </dl>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="px-4 py-3 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
            >
              {error}
            </div>
          )}

          {/* Three Role Selection Cards */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700">
                Choose Your Portal
              </h2>
              <span className="text-xs text-slate-500">
                3 Role Portals
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
              {ROLE_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.role}
                    type="button"
                    onClick={() => handleSelectRole(card.role)}
                    className="group text-left bg-white border border-slate-200 hover:border-blue-600 rounded-lg p-6 flex flex-col justify-between transition-all shadow-xs hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="w-11 h-11 rounded-lg bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center group-hover:bg-blue-700 group-hover:text-white group-hover:border-blue-700 transition-colors">
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded">
                          {card.authBadge}
                        </span>
                      </div>

                      <h3 className="mt-5 text-lg font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                        {card.description}
                      </p>
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-blue-700">
                      <span>{card.ctaLabel}</span>
                      <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- Screen 2: Dedicated Role Login Page ---
  const roleTitle =
    selectedRole === 'admin'
      ? 'Admin Login'
      : selectedRole === 'faculty'
        ? 'Faculty Login'
        : 'Student Login';

  const roleContextText =
    selectedRole === 'admin'
      ? 'Authenticate with your email address and one-time verification code to manage blocks, rooms, and official timetables.'
      : selectedRole === 'faculty'
        ? 'Enter your faculty name and password to check live room availability and view department timetables.'
        : 'Enter your full name to search available classrooms across SVB and SMVB blocks in real time.';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
        {/* Left University Context Panel */}
        <div className="lg:col-span-5 bg-slate-900 text-white p-7 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-md bg-blue-600 flex items-center justify-center">
                <Building2 className="w-4 h-4 text-white" />
              </div>
              <span className="text-xl font-bold tracking-tight">SpaceSlot</span>
            </div>
            <p className="mt-2 text-sm text-blue-200 font-medium">
              Find Your Space. Save Your Time.
            </p>
            <p className="mt-6 text-sm text-slate-300 leading-relaxed">
              {roleContextText}
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800 space-y-3">
            <div className="text-xs font-medium text-slate-400">
              Configured Campus Scope
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-slate-400">Blocks</dt>
                <dd className="font-mono font-semibold text-white tabular-nums">SVB · SMVB</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Total Rooms</dt>
                <dd className="font-mono font-semibold text-white tabular-nums">31 Rooms</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Timetables</dt>
                <dd className="font-mono font-semibold text-white tabular-nums">4 Official PDFs</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Operating Hours</dt>
                <dd className="font-mono font-semibold text-white tabular-nums">08:30–12:30</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Right Dedicated Role Login Form */}
        <div className="lg:col-span-7 p-6 sm:p-8">
          <button
            type="button"
            onClick={handleBackToWelcome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Role Selection
          </button>

          <div className="border-b border-slate-200 pb-4 flex items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-slate-900">{roleTitle}</h1>
              <p className="mt-0.5 text-xs text-slate-500">
                {selectedRole === 'admin'
                  ? 'Email OTP Verification'
                  : selectedRole === 'faculty'
                    ? 'Faculty Portal Credentials'
                    : 'Student Portal Access'}
              </p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              {selectedRole === 'admin' ? (
                <ShieldCheck className="w-5 h-5" />
              ) : selectedRole === 'faculty' ? (
                <GraduationCap className="w-5 h-5" />
              ) : (
                <User className="w-5 h-5" />
              )}
            </div>
          </div>

          {notice && (
            <div
              role="status"
              className="mt-4 px-3.5 py-3 text-sm text-blue-900 bg-blue-50 border border-blue-200 rounded-md flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 px-3.5 py-2.5 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-md"
            >
              {error}
            </div>
          )}

          {selectedRole === 'admin' ? (
            !otpSent ? (
              <form onSubmit={handleSendAdminOtp} className="mt-5 space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Enter your email address to receive a one-time numeric verification code via Supabase Authentication.
                </p>

                <div>
                  <label
                    htmlFor="spaceslot-admin-email"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Email Address <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      id="spaceslot-admin-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email address"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
                >
                  {loading ? 'Sending OTP...' : 'Send OTP'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyAdminOtp} className="mt-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="spaceslot-admin-otp"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Numeric OTP Code <span className="text-rose-600">*</span>
                    </label>
                    <span className="text-[11px] text-slate-500 font-mono truncate max-w-[220px]">
                      {email.trim().toLowerCase()}
                    </span>
                  </div>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                    <input
                      id="spaceslot-admin-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      minLength={6}
                      maxLength={8}
                      pattern="\d{6,8}"
                      value={otp}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 8);
                        setOtp(digits);
                      }}
                      placeholder="Enter OTP code"
                      className="w-full pl-9 pr-3 py-2.5 text-base font-mono tracking-[0.35em] text-center bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || otp.length < 6}
                  className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
                >
                  {loading ? 'Verifying OTP...' : 'Verify OTP'}
                </button>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setOtpSent(false);
                      setOtp('');
                      setResendCooldown(0);
                      setNotice(null);
                      setError(null);
                    }}
                    className="text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Use a different email
                  </button>

                  <button
                    type="button"
                    disabled={loading || resendCooldown > 0}
                    onClick={() => requestAdminOtp(true)}
                    className="text-blue-700 hover:text-blue-800 disabled:text-slate-400 font-medium cursor-pointer disabled:cursor-not-allowed tabular-nums"
                  >
                    {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
                  </button>
                </div>
              </form>
            )
          ) : selectedRole === 'faculty' ? (
            <form onSubmit={handleFacultyLogin} className="mt-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Enter your faculty name and password to access room availability and department timetables.
              </p>

              <div>
                <label
                  htmlFor="spaceslot-faculty-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Faculty Name <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    id="spaceslot-faculty-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={facultyName}
                    onChange={(e) => setFacultyName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="spaceslot-faculty-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Password <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    id="spaceslot-faculty-password"
                    type={showFacultyPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={facultyPassword}
                    onChange={(e) => setFacultyPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-9 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFacultyPassword((prev) => !prev)}
                    aria-label={showFacultyPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showFacultyPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
              >
                {loading ? 'Signing In...' : 'Sign In as Faculty'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleStudentLogin} className="mt-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Enter your name to search available classrooms across SVB and SMVB blocks.
              </p>

              <div>
                <label
                  htmlFor="spaceslot-student-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Student Name <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    id="spaceslot-student-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
              >
                {loading ? 'Opening Dashboard...' : 'Continue as Student'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
