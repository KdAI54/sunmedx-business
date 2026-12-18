import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { SunMedXLogo } from './SunMedXLogo';

interface HeaderProps {
  isDark: boolean;
  onToggleTheme: () => void;
}

const NAV_LINKS = [
  { label: 'Solutions', to: '/solutions' },
  { label: 'Spares & Consumables', to: '/spares-consumables' },
  { label: 'AMC/CMC', to: '/amc-cmc' },
  { label: 'Consultancy', to: '/consultancy' },
  { label: 'Coming Soon', to: '/coming-soon' },
  { label: 'Contact', to: '/contact' },
];

export const Header: React.FC<HeaderProps> = ({ isDark, onToggleTheme }) => {
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-[#0B0E1A]/95">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8 lg:px-8">
        {/* Zone 1: Brand Logo */}
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1F6B] dark:focus-visible:outline-white"
          aria-label="SunMedX Home"
        >
          <SunMedXLogo />
        </Link>

        {/* Zone 2: Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-5 lg:flex xl:gap-7"
        >
          {NAV_LINKS.map((item) => {
            const isActive = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-sm font-medium transition-colors duration-150 ${
                  isActive
                    ? 'border-[#D9232D] text-[#1F1F6B] dark:text-white'
                    : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-[#1F1F6B] dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: Theme Toggle & Primary Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1F6B] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <Link
            to="/contact?type=CMMS+demo#enquiry-form"
            onClick={() => setMobileOpen(false)}
            className="hidden sm:inline-flex h-10 items-center justify-center rounded-xl bg-[#D9232D] px-4 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#B81C25] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9232D]"
          >
            Book a Demo
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 lg:hidden dark:border-slate-800 dark:bg-[#0B0E1A]">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => {
              const isActive = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] items-center rounded-xl px-3 text-base font-medium transition-colors ${
                    isActive
                      ? 'bg-[#1F1F6B]/10 text-[#1F1F6B] dark:bg-white/10 dark:text-white'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              to="/contact?type=CMMS+demo#enquiry-form"
              onClick={() => setMobileOpen(false)}
              className="mt-3 flex min-h-[44px] items-center justify-center rounded-xl bg-[#D9232D] px-4 text-base font-semibold text-white transition-colors hover:bg-[#B81C25]"
            >
              Book a Demo
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
};
