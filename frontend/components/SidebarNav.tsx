'use client';

import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react';
import { isAuthConfigured, signOut } from '../lib/auth';

type SidebarItem = {
  key: 'overview' | 'vehicles' | 'alerts' | 'agencies';
  label: string;
  href: string;
  icon: 'overview' | 'vehicles' | 'alerts' | 'agencies';
};

const sidebarItems: SidebarItem[] = [
  { key: 'overview', label: 'Overview', href: '/dashboard?tab=overview', icon: 'overview' },
  { key: 'vehicles', label: 'Vehicles', href: '/dashboard?tab=vehicles', icon: 'vehicles' },
  { key: 'alerts', label: 'Alerts', href: '/dashboard?tab=alerts', icon: 'alerts' },
  { key: 'agencies', label: 'Agencies', href: '/agencies', icon: 'agencies' },
];

type SidebarNavProps = {
  activeItem: SidebarItem['key'];
  onSectionChange?: (section: 'overview' | 'vehicles' | 'alerts') => void;
};

function SidebarIcon({ icon }: { icon: SidebarItem['icon'] }) {
  const paths = {
    overview: 'M4 5a1 1 0 0 1 1-1h5v7H4V5Zm10-1h5a1 1 0 0 1 1 1v3h-6V4ZM4 15h6v5H5a1 1 0 0 1-1-1v-4Zm10-3h6v7a1 1 0 0 1-1 1h-5v-8Z',
    vehicles: 'M4 13h2l1.5-4.2A3 3 0 0 1 10.3 7h3.4a3 3 0 0 1 2.8 1.8L18 13h2v5h-2a2 2 0 1 1-4 0H10a2 2 0 1 1-4 0H4v-5Zm4.2 0h7.6l-1-2.8a1.2 1.2 0 0 0-1.1-.8h-3.4a1.2 1.2 0 0 0-1.1.8L8.2 13Z',
    alerts: 'M12 3 2.7 19h18.6L12 3Zm0 5.2c.6 0 1 .4 1 1v4.3a1 1 0 0 1-2 0V9.2c0-.6.4-1 1-1Zm0 8.8a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4Z',
    agencies: 'M7 10a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm10 0a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM3 20a4 4 0 0 1 8 0H3Zm10 0a4 4 0 0 1 8 0h-8Z',
  };

  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={paths[icon]} />
    </svg>
  );
}

export default function SidebarNav({ activeItem, onSectionChange }: SidebarNavProps) {
  const [isMobile, setIsMobile] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const updateMode = () => {
      const nextIsMobile = window.innerWidth <= 760;
      setIsMobile(nextIsMobile);
      if (!nextIsMobile) setIsOpen(false);
    };

    updateMode();
    window.addEventListener('resize', updateMode);
    return () => window.removeEventListener('resize', updateMode);
  }, []);

  const itemStyle = (isActive: boolean) => ({
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '11px 12px',
    borderRadius: '12px',
    border: isActive ? '1px solid rgba(154, 240, 68, 0.34)' : '1px solid transparent',
    background: isActive ? 'rgba(114, 197, 39, 0.12)' : 'transparent',
    color: isActive ? '#eef4f0' : '#aab6b0',
    textDecoration: 'none',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: isActive ? 900 : 700,
    boxSizing: 'border-box' as const,
    transition: 'background 0.2s ease, color 0.2s ease, border-color 0.2s ease, transform 0.2s ease',
  });

  const iconStyle = (isActive: boolean) => ({
    width: '34px',
    height: '34px',
    borderRadius: '12px',
    background: isActive ? 'linear-gradient(135deg, #9af044, #72c527)' : 'rgba(255, 255, 255, 0.045)',
    border: '1px solid rgba(222, 232, 225, 0.13)',
    color: isActive ? '#071006' : '#eef4f0',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 800,
    flexShrink: 0,
  });

  const handleClick = (event: MouseEvent<HTMLAnchorElement>, item: SidebarItem) => {
    setIsOpen(false);
    if (!onSectionChange || item.key === 'agencies') return;

    event.preventDefault();
    onSectionChange(item.key);
  };

  const handleLogout = async () => {
    try {
      await signOut();
    } catch (error) {
      console.warn('FleetGuardAI logout failed; clearing local session anyway.', error);
    } finally {
      if (typeof window !== 'undefined') window.location.href = '/';
    }
  };

  const asideStyle: CSSProperties = {
    width: '248px',
    flex: '0 0 248px',
    minHeight: '100vh',
    background: 'rgba(3, 6, 4, 0.88)',
    borderRight: '1px solid rgba(222, 232, 225, 0.12)',
    padding: '20px 14px',
    boxSizing: 'border-box',
    position: isMobile ? 'fixed' : 'sticky',
    top: 0,
    left: 0,
    zIndex: 20,
    transform: isMobile && !isOpen ? 'translateX(-104%)' : 'translateX(0)',
    transition: 'transform 0.24s ease',
    backdropFilter: 'blur(18px)',
    boxShadow: '18px 0 44px rgba(0, 0, 0, 0.22)',
  };

  return (
    <>
    {isMobile && (
      <button
        type="button"
        aria-label="Toggle navigation"
        onClick={() => setIsOpen((current) => !current)}
        style={{
          position: 'fixed',
          top: '14px',
          left: '14px',
          zIndex: 24,
          width: '42px',
          height: '42px',
          display: 'grid',
          placeItems: 'center',
          border: '1px solid rgba(154, 240, 68, 0.32)',
          borderRadius: '14px',
          color: '#eef4f0',
          background: 'rgba(3, 6, 4, 0.78)',
          boxShadow: '0 18px 40px rgba(0, 0, 0, 0.28), 0 0 22px rgba(114, 197, 39, 0.12)',
          backdropFilter: 'blur(16px)',
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M4 6.5h16v2H4v-2Zm0 4.5h16v2H4v-2Zm0 4.5h16v2H4v-2Z" />
        </svg>
      </button>
    )}

    {isMobile && isOpen && (
      <button
        type="button"
        aria-label="Close navigation overlay"
        onClick={() => setIsOpen(false)}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 19,
          border: 0,
          background: 'rgba(0, 0, 0, 0.42)',
        }}
      />
    )}

    <aside style={asideStyle}>
      <a
        href="/dashboard?tab=overview"
        onClick={(event) => {
          setIsOpen(false);
          if (!onSectionChange) return;
          event.preventDefault();
          onSectionChange('overview');
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '11px',
          marginBottom: '28px',
          padding: '8px 6px',
          borderRadius: '14px',
          color: '#eef4f0',
          textDecoration: 'none',
          transition: 'background 0.2s ease, box-shadow 0.2s ease, filter 0.2s ease',
        }}
        onMouseEnter={(event) => {
          event.currentTarget.style.background = 'rgba(114, 197, 39, 0.08)';
          event.currentTarget.style.boxShadow = '0 0 24px rgba(114, 197, 39, 0.12)';
          event.currentTarget.style.filter = 'brightness(1.08)';
        }}
        onMouseLeave={(event) => {
          event.currentTarget.style.background = 'transparent';
          event.currentTarget.style.boxShadow = 'none';
          event.currentTarget.style.filter = 'brightness(1)';
        }}
      >
        <span style={{ width: '40px', height: '40px', borderRadius: '12px', border: '1px solid rgba(154, 240, 68, 0.26)', background: 'rgba(255, 255, 255, 0.045)', display: 'grid', placeItems: 'center', overflow: 'hidden', boxShadow: '0 0 24px rgba(114, 197, 39, 0.18)', flexShrink: 0 }}>
          <img src="/fleetguard_logo.jpeg" alt="FleetGuardAI" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        </span>
        <span>
          <span style={{ display: 'block', color: '#eef4f0', fontWeight: 900, fontSize: '15px' }}>FleetGuardAI</span>
          <span style={{ display: 'block', color: '#738078', fontSize: '11px', marginTop: '2px', fontWeight: 700 }}>Admin Console</span>
        </span>
      </a>

      <nav style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
        {sidebarItems.map((item) => {
          const isActive = activeItem === item.key;

          return (
            <a
              key={item.key}
              href={item.href}
              onClick={(event) => handleClick(event, item)}
              style={itemStyle(isActive)}
              onMouseEnter={(event) => {
                event.currentTarget.style.transform = 'translateX(2px)';
              }}
              onMouseLeave={(event) => {
                event.currentTarget.style.transform = 'translateX(0)';
              }}
            >
              <span style={iconStyle(isActive)}><SidebarIcon icon={item.icon} /></span>
              <span>{item.label}</span>
            </a>
          );
        })}
      </nav>

      {isAuthConfigured() && (
        <button
          type="button"
          onClick={handleLogout}
          style={{
            width: '100%',
            minHeight: '40px',
            marginTop: '22px',
            border: '1px solid rgba(222, 232, 225, 0.14)',
            borderRadius: '12px',
            color: '#aab6b0',
            background: 'rgba(255, 255, 255, 0.045)',
            cursor: 'pointer',
            font: 'inherit',
            fontSize: '13px',
            fontWeight: 900,
          }}
        >
          Logout
        </button>
      )}
    </aside>
    </>
  );
}
