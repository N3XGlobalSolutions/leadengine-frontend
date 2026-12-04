import React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Megaphone, Cpu, Package, Calendar, MessageSquare, BarChart3 } from 'lucide-react';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import { cn } from '../../../utils/cn';

/**
 * Sub-navigation for the outbound (WhatsApp) section, in the admin black/white design:
 * a bordered card holding rounded chips; the active chip is solid black (white in dark mode).
 */
export const OutboundTabs: React.FC = () => {
  const { clientId } = useParams<{ clientId: string }>();
  const location = useLocation();
  const { isDark } = useAdminTheme();

  const base = `/admin/clients/${clientId}/outbound`;
  const tabs = [
    { name: 'Campaigns', path: base, icon: Megaphone, exact: true },
    { name: 'AI Settings', path: `${base}/ai-settings`, icon: Cpu },
    { name: 'Products', path: `${base}/products`, icon: Package },
    { name: 'Calendar', path: `${base}/calendar`, icon: Calendar },
    { name: 'Conversations', path: `${base}/conversations`, icon: MessageSquare },
    { name: 'AI Analytics', path: `${base}/analytics`, icon: BarChart3 },
  ];

  // "Campaigns" also stays active on campaign create/detail pages.
  const isActive = (path: string, exact?: boolean) =>
    exact
      ? location.pathname === path || location.pathname.startsWith(`${base}/campaigns`)
      : location.pathname.startsWith(path);

  return (
    <div className={cn('p-1.5 rounded-2xl border overflow-x-auto scrollbar-none font-jakarta',
      isDark ? 'bg-neutral-900 border-neutral-800' : 'bg-white border-[#E5E5E5]')}>
      <nav className="flex items-center gap-1 min-w-max" aria-label="Outbound sections">
        {tabs.map(({ name, path, icon: Icon, exact }) => {
          const active = isActive(path, exact);
          return (
            <Link
              key={name}
              to={path}
              aria-current={active ? 'page' : undefined}
              className={cn('inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-xl text-[13px] font-bold whitespace-nowrap no-underline transition-colors',
                active
                  ? (isDark ? 'bg-white text-black' : 'bg-[#0A0A0A] text-white')
                  : (isDark ? 'text-neutral-400 hover:text-white hover:bg-neutral-800' : 'text-[#525252] hover:text-[#0A0A0A] hover:bg-[#F2F2F2]'))}
            >
              <Icon size={16} strokeWidth={2} aria-hidden="true" />
              {name}
            </Link>
          );
        })}
      </nav>
    </div>
  );
};
