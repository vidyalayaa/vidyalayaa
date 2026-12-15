import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Cookie,
  FileText,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../lib/auth';
import {
  readCookiePreferences,
  resetCookiePreferences,
  saveCookiePreferences,
  subscribeCookiePreferences,
  type CookiePreferences,
} from '../../lib/cookie-preferences';
import { ThemeSelect } from '../../components/ThemeSelect';
import { Button } from '../../components/ui/button';
import { ExploreBrand } from '../explore/Explore';
import { LegalLinks, legalRoutes } from './LegalLinks';
import '../explore/explore.css';
import './legal.css';

const LAST_UPDATED = 'December 2026';
const CONTACT_EMAIL = 'vidyalayaa.online@gmail.com';

const routeIcons = {
  '/disclaimer': ShieldAlert,
  '/terms': FileText,
  '/privacy': ShieldCheck,
  '/cookies': Cookie,
} as const;

function LegalLayout({
  title,
  documentTitle,
  eyebrow,
  summary,
  children,
}: {
  title: string;
  documentTitle: string;
  eyebrow: string;
  summary: string;
  children: ReactNode;
}) {
  const auth = useAuth();
  const location = useLocation();
  const currentPath = location.pathname === '/cookie-preferences' ? '/cookies' : location.pathname;
  const entryLabel = auth.session ? 'Back to workspace' : 'Sign in';
  const entryPath = auth.session ? '/' : '/login';

  useEffect(() => {
    const previous = document.title;
    document.title = `${documentTitle} | Vidyalayaa`;
    window.scrollTo(0, 0);
    return () => {
      document.title = previous;
    };
  }, [documentTitle]);

  return (
    <div className="legal-page">
      <a className="explore-skip" href="#legal-main">
        Skip to content
      </a>
      <header className="explore-header">
        <div className="explore-header-inner legal-header-inner">
          <ExploreBrand />
          <nav className="explore-desktop-nav" aria-label="Legal navigation">
            <Link to="/explore">Explore</Link>
            {legalRoutes.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                aria-current={currentPath === item.to ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="legal-header-actions">
            <ThemeSelect compact />
            <Link className="explore-button explore-button-dark legal-header-cta" to={entryPath}>
              <span className="legal-header-cta-label">{entryLabel}</span>
              <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
      </header>

      <main id="legal-main" className="legal-main" tabIndex={-1}>
        <div className="legal-shell">
          <Link className="legal-mobile-back" to="/explore">
            <ArrowLeft size={15} aria-hidden="true" />
            Back to Explore
          </Link>
          <nav className="legal-tabs" aria-label="Legal and preference sections">
            {legalRoutes.map((item) => {
              const Icon = routeIcons[item.to];
              const active = currentPath === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={active ? 'legal-tab legal-tab-active' : 'legal-tab'}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={15} aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <section className="legal-hero" aria-labelledby="legal-page-title">
            <p className="legal-eyebrow">VIDYALAYAA · {eyebrow}</p>
            <h1 id="legal-page-title">{title}</h1>
            <p className="legal-summary">{summary}</p>
            <div className="legal-meta">
              <span>Last updated: {LAST_UPDATED}</span>
              <span>
                Contact:{' '}
                <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
                  {CONTACT_EMAIL}
                </a>
              </span>
            </div>
          </section>

          <div className="legal-sections">{children}</div>
        </div>
      </main>

      <footer className="legal-footer">
        <div className="legal-footer-inner">
          <p>© {new Date().getFullYear()} Vidyalayaa · Your school. Your people. In sync.</p>
          <LegalLinks className="legal-footer-links" currentPath={currentPath} />
        </div>
      </footer>
    </div>
  );
}

export function DisclaimerPage() {
  return (
    <LegalLayout
      title="Disclaimer"
      documentTitle="Disclaimer"
      eyebrow="PLATFORM NOTICE"
      summary="Important information about the scope of Vidyalayaa’s public previews, school-managed records, AI guidance tools, NFC attendance hardware, and third-party integrations."
    >
      <article className="legal-card">
        <h2>1. Public Explore Previews &amp; Illustrative Data</h2>
        <p>
          The public Explore page (<code>/explore</code>) showcases Vidyalayaa’s capabilities using
          illustrative previews, sample weekly study plans, and role summaries. Those previews do not
          display real student records, do not call private school APIs, and do not grant access to
          any school workspace.
        </p>
      </article>

      <article className="legal-card">
        <h2>2. AI Guidance &amp; Operations Assistant Limitations</h2>
        <p>
          Vidyalayaa includes optional AI-assisted tools designed to support learning and school
          operations, subject to clear boundaries:
        </p>
        <ul>
          <li>
            <strong>Academic AI:</strong> Performance analysis, focused recommendations, weekly
            study plans, and the AI Academic Assistant rely strictly on published exam marks,
            percentages, and subject indices. Outputs are optional educational guidance only—they
            never modify official marks, grades, or ranks, and they flag when assessment evidence is
            insufficient.
          </li>
          <li>
            <strong>Ask Vidyalayaa (Operations Assistant):</strong> Available only to authorized
            school staff roles for permitted operational topics (attendance, fees, corrections, NFC
            devices, and timetables). Summaries reflect the records available to your role at the
            time of the query.
          </li>
          <li>
            <strong>Human Oversight:</strong> AI guidance does not replace teacher evaluation,
            school leadership judgment, or official academic transcripts.
          </li>
        </ul>
      </article>

      <article className="legal-card">
        <h2>3. School-Controlled Records &amp; Accuracy</h2>
        <p>
          Each participating school administers its own students, families, staff invitations,
          timetables, homework, attendance records, official results, calendars, and fee ledgers.
          Vidyalayaa is a software platform and does not independently verify the accuracy,
          completeness, or timeliness of records entered or published by school personnel.
        </p>
      </article>

      <article className="legal-card">
        <h2>4. NFC Hardware, Connectivity &amp; Offline Mode</h2>
        <p>
          Attendance tracking, NFC/RFID card tap check-ins, and device status depend on school
          reader hardware, firmware, and network connectivity. When your browser is offline, the app
          shell may load cached static views, and unsaved edits cannot be persisted until a live
          connection to the server is restored.
        </p>
      </article>

      <article className="legal-card">
        <h2>5. Third-Party Services &amp; External Payment Gateways</h2>
        <p>
          Where enabled by your school or deployment, Vidyalayaa integrates with external services
          such as Supabase (authentication), Google Sign-In, Cloudflare Turnstile (bot protection),
          Firebase Cloud Messaging (browser push alerts), and school-configured fee payment
          gateways (Razorpay, Stripe, or Signed Checkout). Use of those services is also subject to
          the respective provider’s terms and your school’s policies.
        </p>
      </article>

      <article className="legal-card">
        <h2>6. No Legal, Financial, or Professional Advice</h2>
        <p>
          Nothing on Vidyalayaa constitutes legal, financial, tax, or educational accreditation
          advice. For questions about specific student, attendance, or fee records, contact your
          School Admin. For platform inquiries, email{' '}
          <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </article>
    </LegalLayout>
  );
}

export function TermsPage() {
  return (
    <LegalLayout
      title="Terms And Conditions"
      documentTitle="Terms And Conditions"
      eyebrow="TERMS OF USE"
      summary="Terms governing access to Vidyalayaa’s public website, school workspaces, role-based portals, NFC attendance tools, and administrative features."
    >
      <article className="legal-card">
        <h2>1. Acceptance of Terms</h2>
        <p>
          By browsing Vidyalayaa or signing in to a school or platform workspace, you agree to
          comply with these Terms And Conditions and the accompanying{' '}
          <Link className="underline" to="/privacy">
            Privacy Policy
          </Link>
          . If you are using Vidyalayaa on behalf of a school or campus group, you represent that
          you have authority to bind that institution to these terms.
        </p>
      </article>

      <article className="legal-card">
        <h2>2. Eligibility, Invitations &amp; Role-Based Access</h2>
        <ul>
          <li>
            <strong>Public Access:</strong> Anyone may browse the public Explore page, sign-in
            screens, and legal pages without an account.
          </li>
          <li>
            <strong>School Workspaces:</strong> Access to school records requires authentication
            (email/password or Google Sign-In) and an active school invitation or membership assigned
            by a School Admin.
          </li>
          <li>
            <strong>Scoped Permissions:</strong> Features and records are restricted by role
            (School Admin, Principal, Teacher, Finance Staff, Parent, Student, and Platform Super
            Admin). Class Teachers and Subject Teachers operate within their assigned classes and
            subjects; Parents see linked children only; Students see their own permitted records.
          </li>
        </ul>
      </article>

      <article className="legal-card">
        <h2>3. Account Security &amp; Acceptable Use</h2>
        <p>
          You are responsible for safeguarding your password, authenticator (TOTP MFA) device, and
          active browser sessions. You agree not to:
        </p>
        <ul>
          <li>Share credentials or allow unauthorized individuals to use your session.</li>
          <li>
            Attempt to access records belonging to another school, student, family, or higher
            privilege level, or circumvent MFA, bot challenges, or rate limits.
          </li>
          <li>
            Tamper with NFC attendance readers, firmware endpoints, or API routes, or upload
            malicious files through study materials, homework, or profile attachments.
          </li>
        </ul>
      </article>

      <article className="legal-card">
        <h2>4. School Responsibilities &amp; Governance</h2>
        <p>Participating schools are solely responsible for:</p>
        <ul>
          <li>
            Verifying user identities before sending invitations and accurately maintaining
            parent–student family links and staff role assignments.
          </li>
          <li>
            Configuring school security policies (including MFA enforcement, student/parent sign-in
            switches, and inactivity timeouts) and document/notification retention policies.
          </li>
          <li>
            Reviewing and approving temporary support access grants when platform assistance is
            requested, and completing final exports before any permanent school closure.
          </li>
        </ul>
      </article>

      <article className="legal-card">
        <h2>5. Fee Records &amp; Online Payments</h2>
        <p>
          Schools may use Vidyalayaa to track fee schedules, receipts, reminders, and online payment
          intents through a school-configured gateway (Razorpay, Stripe, or Signed Checkout).
          Vidyalayaa records payment allocations and receipts based on gateway verification, while
          fee amounts, due dates, late fees, and refund policies are governed exclusively by the
          school.
        </p>
      </article>

      <article className="legal-card">
        <h2>6. Intellectual Property &amp; Platform Availability</h2>
        <p>
          The Vidyalayaa name, interface, branding, and software remain the property of Vidyalayaa
          and its licensors, while schools retain ownership of their institutional records. Features
          may be updated, restricted by subscription plan limits, or suspended for security or
          maintenance reasons.
        </p>
      </article>

      <article className="legal-card">
        <h2>7. Limitation of Liability &amp; Contact</h2>
        <p>
          To the fullest extent permitted by law, Vidyalayaa is provided on an “as is” and “as
          available” basis without warranties of uninterrupted availability. For questions or
          notices under these Terms, contact{' '}
          <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </article>
    </LegalLayout>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout
      title="Privacy"
      documentTitle="Privacy"
      eyebrow="DATA &amp; PRIVACY"
      summary="How Vidyalayaa collects, isolates, protects, and processes account, school, AI, notification, and diagnostic data across the website."
    >
      <article className="legal-card">
        <h2>1. Role of Schools &amp; Vidyalayaa</h2>
        <p>
          Participating schools control the student, parent, staff, academic, attendance, and fee
          records stored in their Vidyalayaa workspace. Vidyalayaa operates tenant-isolated
          databases and role-based access controls so each school’s records remain separated and
          available only to authorized members behind sign-in.
        </p>
      </article>

      <article className="legal-card">
        <h2>2. Information Collected Across the Website</h2>
        <ul>
          <li>
            <strong>Public Visitors:</strong> Visiting <code>/explore</code> or legal pages does not
            trigger private school API queries or expose student or school data.
          </li>
          <li>
            <strong>Account &amp; Authentication Details:</strong> Email address, full name, sign-in
            method (email/password or Google OAuth via Supabase Auth), email verification status,
            TOTP MFA enrollment status, theme preference metadata, and per-browser session metadata.
          </li>
          <li>
            <strong>School &amp; Learning Records (Signed-in Users):</strong> Student profiles,
            parent-child links, staff assignments, attendance and NFC tap history, timetables,
            homework, study materials, exam marks, fee records/receipts, announcements, and
            administrative audit logs—strictly scoped by your school and role permissions.
          </li>
          <li>
            <strong>Security &amp; Audit Events:</strong> Sign-in timestamps, session revocations,
            support access grants, and security policy version history (audit logs retained for
            accountability and security review).
          </li>
        </ul>
      </article>

      <article className="legal-card">
        <h2>3. Privacy-First AI Processing</h2>
        <p>
          Vidyalayaa minimizes personal data shared with AI services:
        </p>
        <ul>
          <li>
            <strong>No Student Names or Personal Identifiers Sent:</strong> Academic AI receives only
            published percentages, score trends, and generic subject indices (such as{' '}
            <code>[S1]</code>, <code>[S2]</code>) along with broad discipline labels.
          </li>
          <li>
            <strong>No Raw Typed Questions Forwarded:</strong> Questions entered into the AI
            Academic Assistant are matched locally in the API to predefined academic topics and
            permitted subject indices before generating guidance.
          </li>
          <li>
            <strong>Role-Scoped Staff Briefs:</strong> Ask Vidyalayaa answers staff questions using
            only the operational datasets authorized for the signed-in staff member’s role.
          </li>
        </ul>
      </article>

      <article className="legal-card">
        <h2>4. Push Notifications &amp; Lock-Screen Privacy</h2>
        <p>
          If your school enables browser alerts and you grant browser notification permission,
          Vidyalayaa registers a Firebase Cloud Messaging web token (storing only a SHA-256 token
          hash in your browser session for deregistration on sign-out). Parent accounts also include
          a <strong>Notification privacy</strong> control in Settings to hide school update details
          and student names on device lock screens.
        </p>
      </article>

      <article className="legal-card">
        <h2>5. Security, Diagnostics &amp; Service Providers</h2>
        <ul>
          <li>
            <strong>Bot Protection:</strong> When enabled, Cloudflare Turnstile verifies sign-in,
            password reset, and email-change requests against automated abuse.
          </li>
          <li>
            <strong>Error Reporting:</strong> Optional Sentry render-failure reporting (when
            enabled in deployment and permitted in{' '}
            <Link className="underline" to="/cookies">
              Cookie Preferences
            </Link>
            ) disables default integrations, sets <code>sendDefaultPii: false</code>, strips error
            message payloads, and removes URL query strings and hashes.
          </li>
          <li>
            <strong>Transport &amp; Browser Security:</strong> Strict HTTPS/HSTS headers, Content
            Security Policy rules, and independent browser session revocation protect active
            workspaces.
          </li>
        </ul>
      </article>

      <article className="legal-card">
        <h2>6. Retention, Exports &amp; Your Choices</h2>
        <p>
          School Admins can configure approved retention policies for automatic cleanup of
          generated PDF reports and completed notification history (while core academic, attendance,
          fee, and audit records are preserved per school governance) and can export school data or
          initiate approved school offboarding. You can update your email, password, MFA, active
          sessions, notification privacy, and{' '}
          <Link className="underline" to="/cookies">
            Cookie Preferences
          </Link>{' '}
          at any time, or contact your School Admin /{' '}
          <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </article>
    </LegalLayout>
  );
}

export function CookiePreferencesPage() {
  const [saved, setSaved] = useState<CookiePreferences>(() => readCookiePreferences());
  const [preferences, setPreferences] = useState(saved.preferences);
  const [diagnostics, setDiagnostics] = useState(saved.diagnostics);
  const [status, setStatus] = useState('');

  useEffect(() => {
    return subscribeCookiePreferences(() => {
      const latest = readCookiePreferences();
      setSaved(latest);
      setPreferences(latest.preferences);
      setDiagnostics(latest.diagnostics);
    });
  }, []);

  function applySave(next: { preferences: boolean; diagnostics: boolean }, message: string) {
    const updated = saveCookiePreferences(next);
    setSaved(updated);
    setPreferences(updated.preferences);
    setDiagnostics(updated.diagnostics);
    setStatus(message);
  }

  return (
    <LegalLayout
      title="Cookie Preferences"
      documentTitle="Cookie Preferences"
      eyebrow="COOKIES &amp; BROWSER STORAGE"
      summary="Vidyalayaa uses zero third-party advertising or marketing tracking cookies. Manage optional browser storage for appearance preferences and diagnostics below."
    >
      <article className="cookie-category">
        <div className="cookie-category-header">
          <div>
            <h2>Strictly Necessary Storage &amp; Security</h2>
            <p>
              Required for sign-in sessions, school workspace routing, CSRF/bot protection, offline
              app-shell availability, and security cooldowns. These cannot be disabled because the
              authenticated website relies on them to function safely.
            </p>
          </div>
          <span className="cookie-badge-locked">
            <Lock size={13} aria-hidden="true" />
            Always active
          </span>
        </div>
        <ul className="cookie-keys">
          <li>
            <strong>Authentication &amp; Session State:</strong> <code>sb-*-auth-token</code> in
            local storage (Supabase Auth session), plus session-scoped keys{' '}
            <code>vidyalayaa.identity</code>, <code>vidyalayaa.school</code>,{' '}
            <code>vidyalayaa.oauth.returnTo</code>, <code>vidyalayaa.push_hash</code>,{' '}
            <code>vidyalayaa_splash_shown</code>, and auth email cooldowns (cleared on sign-out or
            tab close).
          </li>
          <li>
            <strong>Security Verification:</strong> Cloudflare Turnstile security challenge tokens
            and cookies on sign-in or password requests when bot protection is enabled.
          </li>
          <li>
            <strong>Offline App Shell:</strong> Production service worker cache{' '}
            <code>vidyalayaa-pwa-v1</code> for static shell files only (never caches{' '}
            <code>/api</code> or <code>/auth</code> data).
          </li>
        </ul>
      </article>

      <article className="cookie-category">
        <div className="cookie-category-header">
          <div>
            <h2>Functional Preferences</h2>
            <p>
              Remembers your Light, Dark, or System theme selection in local storage and keeps your
              selected child view across reloads in the parent workspace.
            </p>
          </div>
          <label className="cookie-toggle">
            <input
              type="checkbox"
              checked={preferences}
              onChange={(event) => {
                setPreferences(event.target.checked);
                setStatus('');
              }}
            />
            <span>{preferences ? 'Enabled' : 'Disabled'}</span>
          </label>
        </div>
        <ul className="cookie-keys">
          <li>
            <code>vidyalayaa.theme.guest</code> &amp; <code>vidyalayaa.theme.&lt;userId&gt;</code>{' '}
            (local storage) — applies your preferred theme immediately before the app paints.
          </li>
          <li>
            <code>vidyalayaa.parent-child:*</code> (session storage) — remembers the currently
            selected child during your parent session. Turning this category off clears these keys.
          </li>
        </ul>
      </article>

      <article className="cookie-category">
        <div className="cookie-category-header">
          <div>
            <h2>Reliability &amp; Error Diagnostics</h2>
            <p>
              Allows optional client-side render crash reports (Sentry, when configured in your
              deployment) with personal information disabled and error messages/URL parameters
              stripped.
            </p>
          </div>
          <label className="cookie-toggle">
            <input
              type="checkbox"
              checked={diagnostics}
              onChange={(event) => {
                setDiagnostics(event.target.checked);
                setStatus('');
              }}
            />
            <span>{diagnostics ? 'Enabled' : 'Disabled'}</span>
          </label>
        </div>
        <ul className="cookie-keys">
          <li>
            <strong>Sentry Render Error Boundary:</strong> Reports sanitized component stack frames
            only when a view crashes and this setting is enabled.
          </li>
        </ul>
      </article>

      <div className="cookie-actions">
        <Button
          type="button"
          variant="lime"
          onClick={() =>
            applySave(
              { preferences, diagnostics },
              'Your cookie and storage preferences have been saved.',
            )
          }
        >
          <Check size={16} />
          Save preferences
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            applySave(
              { preferences: true, diagnostics: true },
              'All optional storage and diagnostic categories are now enabled.',
            )
          }
        >
          Accept all
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            applySave(
              { preferences: false, diagnostics: false },
              'Saved necessary-only mode and cleared optional browser storage.',
            )
          }
        >
          Necessary only
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            const reset = resetCookiePreferences();
            setSaved(reset);
            setPreferences(reset.preferences);
            setDiagnostics(reset.diagnostics);
            setStatus('Preferences reset to defaults and optional local storage cleared.');
          }}
        >
          Reset &amp; clear optional storage
        </Button>
      </div>

      <div className="cookie-status" role="status" aria-live="polite">
        {status ||
          (saved.updatedAt
            ? `Saved preferences active (last updated ${new Date(saved.updatedAt).toLocaleString()}).`
            : 'Using default preferences (Functional Preferences and Diagnostics enabled; no advertising cookies used).')}
      </div>

      <article className="legal-card">
        <h2>Summary of Browser Storage &amp; Third-Party Controls</h2>
        <p>
          Unlike ad-supported websites, Vidyalayaa does not set advertising cookies or share
          browsing history with ad networks. Browser push notifications are controlled separately by
          your browser’s notification permission prompt and in{' '}
          {authLinkHint(
            'Settings → Notification privacy',
            'your workspace Settings once signed in',
          )}
          .
        </p>
        <div
          className="legal-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Browser storage and third-party controls"
        >
          <table className="legal-table">
            <thead>
              <tr>
                <th>Item / Service</th>
                <th>Category</th>
                <th>Purpose</th>
                <th>Retention</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td data-label="Item / Service">
                  <code>sb-*-auth-token</code>
                </td>
                <td data-label="Category">Strictly Necessary</td>
                <td data-label="Purpose">
                  Maintains your authenticated Supabase session across reloads.
                </td>
                <td data-label="Retention">Until sign-out or session expiry</td>
              </tr>
              <tr>
                <td data-label="Item / Service">
                  <code>vidyalayaa.identity</code>, <code>vidyalayaa.school</code>
                </td>
                <td data-label="Category">Strictly Necessary</td>
                <td data-label="Purpose">
                  Tracks active user and selected school workspace in the current tab.
                </td>
                <td data-label="Retention">Session / cleared on sign-out</td>
              </tr>
              <tr>
                <td data-label="Item / Service">
                  <code>vidyalayaa.cookie_preferences</code>
                </td>
                <td data-label="Category">Strictly Necessary</td>
                <td data-label="Purpose">
                  Stores the choices you make on this Cookie Preferences page.
                </td>
                <td data-label="Retention">Until reset or browser data cleared</td>
              </tr>
              <tr>
                <td data-label="Item / Service">Cloudflare Turnstile</td>
                <td data-label="Category">Strictly Necessary</td>
                <td data-label="Purpose">
                  Protects sign-in and password reset flows from automated bots (if enabled).
                </td>
                <td data-label="Retention">Controlled by Cloudflare security policy</td>
              </tr>
              <tr>
                <td data-label="Item / Service">
                  <code>vidyalayaa.theme.*</code>
                </td>
                <td data-label="Category">Functional Preferences</td>
                <td data-label="Purpose">
                  Remembers Light / Dark / System appearance mode locally.
                </td>
                <td data-label="Retention">Until cleared or disabled above</td>
              </tr>
              <tr>
                <td data-label="Item / Service">
                  Sentry (<code>VITE_SENTRY_DSN</code>)
                </td>
                <td data-label="Category">Reliability Diagnostics</td>
                <td data-label="Purpose">
                  Captures sanitized UI render crash traces without PII (if configured).
                </td>
                <td data-label="Retention">Per transmission only when enabled</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
    </LegalLayout>
  );
}

function authLinkHint(label: string, fallback: string) {
  return `${label} (${fallback})`;
}
