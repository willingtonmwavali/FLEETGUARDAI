'use client';

import { FormEvent, useState } from 'react';
import {
  isAuthConfigured,
  signInWithPassword,
  signUpWithPassword,
  upsertCurrentUserProfile,
} from '../lib/auth';
import styles from './page.module.css';

const operationsMetrics = [
  { label: 'Active vehicles', value: '128', detail: '12 watched closely' },
  { label: 'High-risk alerts', value: '7', detail: '2 require service today' },
  { label: 'WhatsApp sent', value: '43', detail: 'driver and manager updates' },
  { label: 'Compliance warnings', value: '5', detail: 'expiry window under 7 days' },
  { label: 'Fleet health', value: '84%', detail: 'stable operating trend' },
];

const operationsRows = [
  { plate: 'KDC546Y', signal: 'Brake noise complaint', severity: 'critical', status: 'Alert sent' },
  { plate: 'KDA234A', signal: 'Service due in 4 days', severity: 'warning', status: 'Queued' },
  { plate: 'KBZ221X', signal: 'Battery condition improved', severity: 'safe', status: 'Resolved' },
];

const storyBlocks = [
  {
    title: 'Predict',
    kicker: 'Maintenance intelligence',
    copy: 'Spot breakdown risk from mileage, service age, driver complaints, and component condition before downtime hits the agency.',
    points: ['Risk scoring', 'Vehicle health trend', 'Prediction reasons'],
  },
  {
    title: 'Prevent',
    kicker: 'Compliance and fraud guardrails',
    copy: 'Surface insurance, PSV, NTSA inspection, and possible part swap signals early enough for teams to act with confidence.',
    points: ['Expiry reminders', 'Fraud signals', 'WhatsApp escalation'],
  },
  {
    title: 'Perform',
    kicker: 'Operational visibility',
    copy: 'Give managers a live command view of vehicles, alerts, agencies, and maintenance workflows without slowing daily operations.',
    points: ['Fleet uptime', 'Faster response', 'Owner reporting'],
  },
];

const hotspots = [
  {
    id: 'brakes',
    label: 'Brakes',
    left: '30%',
    top: '56%',
    title: 'Brake risk intelligence',
    copy: 'Combines driver complaints, service age, and condition history to flag brake failure risk.',
  },
  {
    id: 'tires',
    label: 'Tires',
    left: '69%',
    top: '59%',
    title: 'Tire condition tracking',
    copy: 'Highlights tire wear patterns, repeated failures, and suspicious condition drops after service.',
  },
  {
    id: 'battery',
    label: 'Battery',
    left: '48%',
    top: '43%',
    title: 'Battery lifecycle monitor',
    copy: 'Tracks battery age and replacement history to detect weak batteries and possible swap signals.',
  },
  {
    id: 'engine',
    label: 'Engine',
    left: '57%',
    top: '34%',
    title: 'Engine health signals',
    copy: 'Turns mileage, overheating complaints, and service timing into actionable maintenance guidance.',
  },
  {
    id: 'compliance',
    label: 'Compliance',
    left: '42%',
    top: '22%',
    title: 'Compliance readiness',
    copy: 'Keeps insurance, PSV, and NTSA inspection renewals visible before they become penalties.',
  },
] as const;

const complianceRows = [
  { item: 'Insurance expiry', vehicle: 'KDA234A', due: 'Expires in 5 days', status: 'Reminder ready' },
  { item: 'PSV expiry', vehicle: 'KDC546Y', due: 'Overdue', status: 'Escalate now' },
  { item: 'NTSA inspection', vehicle: 'KBZ221X', due: 'Expires in 12 days', status: 'Monitoring' },
];

const valueCards = [
  {
    title: 'Reduce downtime',
    copy: 'Prioritize the vehicles most likely to fail before they interrupt revenue days.',
  },
  {
    title: 'Respond faster',
    copy: 'Turn driver messages into structured maintenance alerts and manager notifications.',
  },
  {
    title: 'Catch renewals',
    copy: 'Keep compliance dates visible across agencies, vehicles, and reminder workflows.',
  },
  {
    title: 'Report better',
    copy: 'Prepare clean owner and investor views around fleet health, risk, and action history.',
  },
];

type HotspotId = (typeof hotspots)[number]['id'];

const severityClass: Record<string, string> = {
  critical: styles.severityCritical,
  warning: styles.severityWarning,
  safe: styles.severitySafe,
};

export default function LandingPage() {
  const [loading, setLoading] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeHotspot, setActiveHotspot] = useState<HotspotId>('brakes');

  const hotspotDetails = hotspots.find((hotspot) => hotspot.id === activeHotspot) || hotspots[0];

  const enterDashboard = () => {
    const redirect = new URLSearchParams(window.location.search).get('redirect');
    window.location.href = redirect || '/dashboard';
  };

  const handleSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get('email') || '').trim();
    const password = String(formData.get('password') || '');

    if (!email || !password) {
      setError('Enter your email and password.');
      return;
    }

    setLoading(true);

    try {
      if (!isAuthConfigured()) {
        window.setTimeout(enterDashboard, 500);
        return;
      }

      if (authMode === 'signup') {
        const session = await signUpWithPassword(email, password);
        if (!session) {
          setNotice('Account created. Check your email to confirm access, then sign in.');
          return;
        }
        await upsertCurrentUserProfile({ role: 'agency_manager' });
        window.location.href = '/onboarding/agency';
        return;
      }

      await signInWithPassword(email, password);
      enterDashboard();
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoAccess = () => {
    setError('');
    if (isAuthConfigured()) {
      setError('Demo access is disabled when Supabase Auth is configured. Sign in or create an agency account.');
      return;
    }

    setLoading(true);
    window.setTimeout(enterDashboard, 450);
  };

  return (
    <main className={styles.landingPage}>
      <div className={styles.gridLayer} />
      <div className={styles.scanLine} />
      <div className={styles.telemetryLayer} aria-hidden="true">
        <span />
        <span />
        <span />
      </div>

      <header className={styles.navbar}>
        <a className={styles.navBrand} href="#top" aria-label="FleetGuardAI home">
          <img src="/fleetguard_logo.jpeg" alt="FleetGuardAI logo" />
          <span>FleetGuardAI</span>
        </a>
        <nav className={styles.navLinks} aria-label="Landing page">
          <a href="#story">Platform</a>
          <a href="#operations-preview">Live preview</a>
          <a href="#vehicle-intelligence">Intelligence</a>
          <a href="#access">Sign in</a>
        </nav>
      </header>

      <section className={styles.heroSection} id="top">
        <div className={styles.heroCopy}>
          <div className={styles.logoAura}>
            <img className={styles.logoMark} src="/fleetguard_logo.jpeg" alt="FleetGuardAI" />
          </div>
          <p className={styles.eyebrow}>FleetGuardAI Intelligence Suite</p>
          <h1>Predictive Intelligence for Every Fleet.</h1>
          <p className={styles.subtext}>
            FleetGuardAI helps rental agencies predict breakdowns, prevent compliance risks, detect fraud signals,
            and send automated WhatsApp alerts.
          </p>
          <div className={styles.heroActions}>
            <a className={styles.primaryLink} href="/onboarding/agency">
              Start Onboarding
            </a>
            <a className={styles.secondaryLink} href="#operations-preview">
              Watch Live Demo
            </a>
          </div>
          <div className={styles.trustStrip} aria-label="FleetGuardAI capabilities">
            <span>Predict</span>
            <span>Prevent</span>
            <span>Perform</span>
          </div>
        </div>

        <aside className={styles.heroPanel} id="access" aria-label="Secure access">
          <div className={styles.panelHeader}>
            <p className={styles.cardKicker}>Secure Access</p>
            <h2>{authMode === 'signin' ? 'Enter the operations cockpit' : 'Create your agency account'}</h2>
          </div>

          <form className={styles.loginCard} onSubmit={handleSignIn}>
            {error && <div className={styles.authMessageError}>{error}</div>}
            {notice && <div className={styles.authMessageSuccess}>{notice}</div>}

            <label className={styles.field}>
              <span>Email</span>
              <input type="email" name="email" placeholder="fleet@agency.com" autoComplete="email" />
            </label>

            <label className={styles.field}>
              <span>Password</span>
              <input
                type="password"
                name="password"
                placeholder="Password"
                autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
              />
            </label>

            <button className={styles.primaryButton} type="submit" disabled={loading}>
              {loading ? 'Working...' : authMode === 'signin' ? 'Sign in' : 'Create account'}
            </button>

            <button
              className={styles.modeButton}
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setAuthMode((current) => (current === 'signin' ? 'signup' : 'signin'));
              }}
              disabled={loading}
            >
              {authMode === 'signin' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
            </button>

            <button className={styles.demoButton} type="button" onClick={handleDemoAccess} disabled={loading}>
              Demo access
            </button>
          </form>
        </aside>
      </section>

      <section className={styles.storySection} id="story" aria-labelledby="story-title">
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}>Predict. Prevent. Perform.</p>
          <h2 id="story-title">A guided operating layer for modern fleet agencies.</h2>
        </div>
        <div className={styles.storyGrid}>
          {storyBlocks.map((block) => (
            <article className={styles.storyBlock} key={block.title}>
              <span>{block.kicker}</span>
              <h3>{block.title}</h3>
              <p>{block.copy}</p>
              <div className={styles.storyPoints}>
                {block.points.map((point) => (
                  <strong key={point}>{point}</strong>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.operationsSection} id="operations-preview" aria-labelledby="operations-title">
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}>Live Operations Preview</p>
          <h2 id="operations-title">A realistic command center preview, powered by mock data.</h2>
        </div>
        <div className={styles.operationShell}>
          <div className={styles.metricGrid}>
            {operationsMetrics.map((metric) => (
              <div className={styles.metricTile} key={metric.label}>
                <span>{metric.label}</span>
                <strong>{metric.value}</strong>
                <small>{metric.detail}</small>
              </div>
            ))}
          </div>

          <div className={styles.previewTable} aria-label="Demo fleet alerts">
            <div className={styles.previewTableHead}>
              <span>Vehicle</span>
              <span>Signal</span>
              <span>Severity</span>
              <span>Status</span>
            </div>
            {operationsRows.map((row) => (
              <div className={styles.previewTableRow} key={row.plate}>
                <strong>{row.plate}</strong>
                <span>{row.signal}</span>
                <span className={`${styles.severityPill} ${severityClass[row.severity]}`}>{row.severity}</span>
                <span>{row.status}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.showcaseSection} id="vehicle-intelligence" aria-labelledby="showcase-title">
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}>Vehicle Intelligence Showcase</p>
          <h2 id="showcase-title">Every vehicle becomes an explainable risk profile.</h2>
        </div>
        <div className={styles.showcaseGrid}>
          <div className={styles.vehicleStage}>
            <div className={styles.vehicleGlow} />
            <img className={styles.vehicleImage} src="/fleetguard_vehicle_hero.png" alt="FleetGuardAI vehicle render" />
            <div className={styles.runway} />
            {hotspots.map((hotspot) => (
              <button
                className={`${styles.hotspot} ${activeHotspot === hotspot.id ? styles.hotspotActive : ''}`}
                key={hotspot.id}
                type="button"
                style={{ left: hotspot.left, top: hotspot.top }}
                onMouseEnter={() => setActiveHotspot(hotspot.id)}
                onFocus={() => setActiveHotspot(hotspot.id)}
                onClick={() => setActiveHotspot(hotspot.id)}
                aria-pressed={activeHotspot === hotspot.id}
              >
                <span>{hotspot.label}</span>
              </button>
            ))}
          </div>
          <article className={styles.hotspotPanel}>
            <p className={styles.cardKicker}>Active hotspot</p>
            <h3>{hotspotDetails.title}</h3>
            <p>{hotspotDetails.copy}</p>
            <div className={styles.hotspotSignal}>
              <span>AI signal</span>
              <strong>{hotspotDetails.label}</strong>
            </div>
          </article>
        </div>
      </section>

      <section className={styles.messagingSection} aria-labelledby="messaging-title">
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}>WhatsApp Automation</p>
          <h2 id="messaging-title">Driver messages become structured action.</h2>
        </div>
        <div className={styles.messageFlow}>
          <div className={styles.messageCard}>
            <span className={styles.whatsappBadge}>WA</span>
            <small>Driver sends</small>
            <p>"KDC546Y brake noise"</p>
          </div>
          <div className={styles.messageCard}>
            <span className={styles.aiBadge}>AI</span>
            <small>FleetGuardAI replies</small>
            <p>"Update received. Brake risk is high. Manager has been notified."</p>
          </div>
          <div className={styles.messageCard}>
            <span className={styles.alertBadge}>!</span>
            <small>Manager receives</small>
            <p>"High-risk brake alert for KDC546Y. Schedule inspection today."</p>
          </div>
        </div>
      </section>

      <section className={styles.complianceSection} aria-labelledby="compliance-title">
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}>Compliance Monitor</p>
          <h2 id="compliance-title">Keep Kenyan fleet renewals visible before penalties arrive.</h2>
        </div>
        <div className={styles.complianceGrid}>
          {complianceRows.map((row) => (
            <article className={styles.complianceCard} key={`${row.item}-${row.vehicle}`}>
              <span>{row.item}</span>
              <strong>{row.vehicle}</strong>
              <p>{row.due}</p>
              <small>{row.status}</small>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.valueSection} aria-labelledby="value-title">
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}>Operational ROI</p>
          <h2 id="value-title">Designed for better fleet decisions, not louder dashboards.</h2>
        </div>
        <div className={styles.valueGrid}>
          {valueCards.map((card) => (
            <article className={styles.valueCard} key={card.title}>
              <h3>{card.title}</h3>
              <p>{card.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.ctaSection} aria-labelledby="pilot-title">
        <div className={styles.ctaPanel}>
          <p className={styles.eyebrow}>Pilot Program</p>
          <h2 id="pilot-title">Pilot FleetGuardAI with your agency</h2>
          <p>
            Start with one agency, one fleet, and a focused view of risk, compliance, fraud signals, and WhatsApp
            escalation.
          </p>
          <div className={styles.heroActions}>
            <a className={styles.primaryLink} href="/onboarding/agency">
              Start Onboarding
            </a>
            <a className={styles.secondaryLink} href="mailto:hello@fleetguard.ai?subject=FleetGuardAI%20Demo%20Request">
              Request Demo
            </a>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        <div>
          <strong>FleetGuardAI</strong>
          <p>Predict. Prevent. Perform.</p>
        </div>
        <div className={styles.footerLinks}>
          <a href="mailto:hello@fleetguard.ai">Contact placeholder</a>
          <a href="#privacy">Privacy</a>
          <a href="#terms">Terms</a>
        </div>
      </footer>
    </main>
  );
}
