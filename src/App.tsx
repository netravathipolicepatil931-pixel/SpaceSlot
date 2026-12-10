import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarDays,
  Compass,
  Download,
  FolderKanban,
  LayoutGrid,
  LogOut,
  Menu,
  Star,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser } from '../shared/types.ts';
import { api, setPortalAccessToken, type UniversityPayload } from './lib/api.ts';
import { supabase } from './lib/supabase.ts';
import { AdminDashboard, type AdminSectionTab } from './components/AdminDashboard.tsx';
import { AvailabilityFinder } from './components/AvailabilityFinder.tsx';
import { ExportCenter } from './components/ExportCenter.tsx';
import { LoginView } from './components/LoginView.tsx';
import { RoleWorkspaceOverview } from './components/RoleWorkspaceOverview.tsx';
import { TimetableExplorer } from './components/TimetableExplorer.tsx';

type FacultyTab = 'workspace' | 'availability' | 'timetables' | 'exports';
type StudentTab = 'workspace' | 'availability' | 'favourites' | 'exports';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [university, setUniversity] = useState<UniversityPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [adminTab, setAdminTab] = useState<AdminSectionTab>('overview');
  const [facultyTab, setFacultyTab] = useState<FacultyTab>('workspace');
  const [studentTab, setStudentTab] = useState<StudentTab>('availability');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const pendingAdminOtpRef = useRef(false);
  const inFlightTokenRef = useRef<string | null>(null);
  const inFlightPromiseRef = useRef<Promise<AuthUser> | null>(null);
  const lastResolvedRef = useRef<{ token: string; user: AuthUser } | null>(null);

  const loadUniversity = useCallback(async () => {
    try {
      setLoadError(null);
      const data = await api.getUniversity();
      setUniversity(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load university data.');
    }
  }, []);

  const resolveAdminSession = useCallback(
    async (session: Session, claimOtp: boolean): Promise<AuthUser> => {
      if (lastResolvedRef.current?.token === session.access_token) {
        return lastResolvedRef.current.user;
      }
      if (inFlightTokenRef.current === session.access_token && inFlightPromiseRef.current) {
        return inFlightPromiseRef.current;
      }

      const promise = (async () => {
        const resolved = claimOtp
          ? (await api.claimAdminOtpSession(session.access_token)).user
          : (await api.me(session.access_token)).user;
        if (resolved.role !== 'admin') {
          throw new Error('Admin OTP verification required for Admin dashboard access.');
        }
        lastResolvedRef.current = { token: session.access_token, user: resolved };
        return resolved;
      })();

      inFlightTokenRef.current = session.access_token;
      inFlightPromiseRef.current = promise;
      try {
        return await promise;
      } finally {
        if (inFlightTokenRef.current === session.access_token) {
          inFlightPromiseRef.current = null;
          inFlightTokenRef.current = null;
        }
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const { data, error: sessionErr } = await supabase.auth.getSession();
        if (sessionErr) {
          throw new Error(sessionErr.message);
        }
        if (data.session) {
          const resolved = await resolveAdminSession(data.session, false);
          if (!cancelled) {
            setPortalAccessToken(null);
            setUser(resolved);
            setAuthError(null);
          }
        }
      } catch {
        lastResolvedRef.current = null;
        await supabase.auth.signOut();
      } finally {
        if (!cancelled) setAuthChecking(false);
      }
    }
    bootstrap();

    const { data: listener } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (event === 'SIGNED_OUT') {
          pendingAdminOtpRef.current = false;
          inFlightTokenRef.current = null;
          inFlightPromiseRef.current = null;
          lastResolvedRef.current = null;
          setUser((prev) => (prev?.role === 'admin' ? null : prev));
          return;
        }
        if (event === 'SIGNED_IN' && session) {
          const claimOtp = pendingAdminOtpRef.current;
          pendingAdminOtpRef.current = false;
          try {
            const resolved = await resolveAdminSession(session, claimOtp);
            if (!cancelled) {
              setPortalAccessToken(null);
              setUser(resolved);
              setAuthError(null);
              setAuthChecking(false);
            }
          } catch (err) {
            lastResolvedRef.current = null;
            await supabase.auth.signOut();
            if (!cancelled) {
              setAuthError(
                err instanceof Error ? err.message : 'Unable to complete Admin OTP sign-in.',
              );
              setAuthChecking(false);
            }
          }
        }
      },
    );

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [resolveAdminSession]);

  useEffect(() => {
    if (user) {
      loadUniversity();
    } else {
      setUniversity(null);
    }
  }, [user, loadUniversity]);

  async function handleLogout() {
    pendingAdminOtpRef.current = false;
    lastResolvedRef.current = null;
    setPortalAccessToken(null);
    await supabase.auth.signOut();
    setUser(null);
    setMobileNavOpen(false);
  }

  const handlePrepareAdminOtp = useCallback((active: boolean) => {
    pendingAdminOtpRef.current = active;
  }, []);

  const handleAdminOtpVerified = useCallback(
    async (session: Session) => {
      try {
        const resolved = await resolveAdminSession(session, true);
        setPortalAccessToken(null);
        setAuthError(null);
        setUser(resolved);
      } catch (err) {
        lastResolvedRef.current = null;
        await supabase.auth.signOut();
        throw err;
      }
    },
    [resolveAdminSession],
  );

  const handlePortalAuthenticated = useCallback((token: string, portalUser: AuthUser) => {
    setPortalAccessToken(token);
    setAuthError(null);
    setUser(portalUser);
  }, []);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Loading SpaceSlot...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        initialError={authError}
        onPrepareAdminOtp={handlePrepareAdminOtp}
        onAdminOtpVerified={handleAdminOtpVerified}
        onPortalAuthenticated={handlePortalAuthenticated}
      />
    );
  }

  const navItems =
    user.role === 'admin'
      ? [
          { id: 'overview' as const, label: 'Availability & Overview', icon: Compass },
          { id: 'analytics' as const, label: 'Campus Analytics', icon: BarChart3 },
          { id: 'conflicts' as const, label: 'Conflict Audit', icon: AlertTriangle },
          { id: 'timetables' as const, label: 'Timetables', icon: CalendarDays },
          { id: 'blocks-rooms' as const, label: 'Blocks & Rooms', icon: Building2 },
          { id: 'courses-sections' as const, label: 'Courses & Sections', icon: FolderKanban },
          { id: 'faculty-users' as const, label: 'Faculty & Accounts', icon: Users },
          { id: 'exports' as const, label: 'Export Center', icon: Download },
        ]
      : user.role === 'faculty'
        ? [
            { id: 'workspace' as const, label: 'Faculty Workspace', icon: LayoutGrid },
            { id: 'availability' as const, label: 'Smart Room Finder', icon: Compass },
            { id: 'timetables' as const, label: 'Timetables & Docs', icon: CalendarDays },
            { id: 'exports' as const, label: 'Export Center', icon: Download },
          ]
        : [
            { id: 'availability' as const, label: 'Smart Room Finder', icon: Compass },
            { id: 'workspace' as const, label: 'Today & Upcoming', icon: LayoutGrid },
            { id: 'favourites' as const, label: 'Favourite Rooms', icon: Star },
            { id: 'exports' as const, label: 'Export Center', icon: Download },
          ];

  const activeNavId =
    user.role === 'admin' ? adminTab : user.role === 'faculty' ? facultyTab : studentTab;

  const activeNavTitle =
    navItems.find((item) => item.id === activeNavId)?.label ?? 'Dashboard';

  const roleDisplayName =
    user.role === 'admin' ? 'Admin' : user.role === 'faculty' ? 'Faculty' : 'Student';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-md bg-blue-700 flex items-center justify-center">
                <Building2 className="w-4 h-4 text-white" />
              </div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                SpaceSlot
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Find Your Space. Save Your Time.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1 text-slate-500 hover:text-slate-900"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400">
            {roleDisplayName} Portal
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeNavId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (user.role === 'admin') setAdminTab(item.id as AdminSectionTab);
                  if (user.role === 'faculty') setFacultyTab(item.id as FacultyTab);
                  if (user.role === 'student') setStudentTab(item.id as StudentTab);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-slate-900 truncate">{user.name}</div>
            {user.email && <div className="text-slate-500 truncate">{user.email}</div>}
            <div className="text-slate-500 mt-0.5">Role: {roleDisplayName}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile overlay */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">
                SpaceSlot · {roleDisplayName} Dashboard
              </div>
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                {activeNavTitle}
              </h1>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-3 text-xs text-slate-500 whitespace-nowrap shrink-0">
            <span>SVB & SMVB Blocks</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {university ? `${university.rooms.length} Rooms` : 'Loading...'}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {loadError ? (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800">
              {loadError}
            </div>
          ) : !university ? (
            <div className="p-8 bg-white border border-slate-200 rounded-lg text-sm text-slate-500">
              Loading university room plans and timetables...
            </div>
          ) : user.role === 'admin' ? (
            <AdminDashboard
              activeTab={adminTab}
              onTabChange={setAdminTab}
              blocks={university.blocks}
              rooms={university.rooms}
              sections={university.sections}
              faculty={university.faculty}
              timetables={university.timetables}
              sourceDocuments={university.sourceDocuments}
              onRefresh={loadUniversity}
            />
          ) : user.role === 'faculty' ? (
            facultyTab === 'workspace' ? (
              <RoleWorkspaceOverview
                user={user}
                blocks={university.blocks}
                rooms={university.rooms}
                timetables={university.timetables}
                sourceDocuments={university.sourceDocuments}
                onNavigate={(tab) => setFacultyTab(tab as FacultyTab)}
              />
            ) : facultyTab === 'availability' ? (
              <AvailabilityFinder role="faculty" blocks={university.blocks} />
            ) : facultyTab === 'timetables' ? (
              <TimetableExplorer
                sections={university.sections}
                rooms={university.rooms}
                timetables={university.timetables}
                sourceDocuments={university.sourceDocuments}
              />
            ) : (
              <ExportCenter
                role="faculty"
                blocks={university.blocks}
                rooms={university.rooms}
                sections={university.sections}
                faculty={university.faculty}
                timetables={university.timetables}
              />
            )
          ) : studentTab === 'workspace' ? (
            <RoleWorkspaceOverview
              user={user}
              blocks={university.blocks}
              rooms={university.rooms}
              timetables={university.timetables}
              sourceDocuments={university.sourceDocuments}
              onNavigate={(tab) => setStudentTab(tab as StudentTab)}
            />
          ) : studentTab === 'favourites' ? (
            <AvailabilityFinder
              key="student-favourites"
              role="student"
              blocks={university.blocks}
              initialShowFavouritesOnly
            />
          ) : studentTab === 'exports' ? (
            <ExportCenter
              role="student"
              blocks={university.blocks}
              rooms={university.rooms}
              sections={university.sections}
              faculty={university.faculty}
              timetables={university.timetables}
            />
          ) : (
            <AvailabilityFinder
              key="student-finder"
              role="student"
              blocks={university.blocks}
            />
          )}
        </main>
      </div>
    </div>
  );
}
