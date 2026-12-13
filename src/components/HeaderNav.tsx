import React from 'react';
import {
  Blocks,
  Clapperboard,
  Clock,
  Film,
  Flame,
  Heart,
  Home,
  Search,
  Settings,
  Radio,
  Trophy,
  Tv,
  User as UserIcon,
} from 'lucide-react';
import type { NavView } from '../types/media';
import { insertNavItemAfter } from '../utils/adultos';
import { SantsLogo } from './SantsLogo';

interface HeaderNavProps {
  activeView: NavView;
  userLabel: string;
  /** Aba Adultos: só existe com a fonte Restritos (18+) ligada. */
  showAdultos: boolean;
  onSelectView: (view: NavView) => void;
  /** Intenção (hover/foco/toque): pré-carregar a aba sem a abrir. */
  onIntentView?: (view: NavView) => void;
}

/** Handlers de intenção para pré-carregar chunks/dados da aba. */
function intentHandlers(
  onIntentView: ((view: NavView) => void) | undefined,
  view: NavView
): {
  onMouseEnter: () => void;
  onFocus: () => void;
  onTouchStart: () => void;
} {
  const fire = () => onIntentView?.(view);
  return { onMouseEnter: fire, onFocus: fire, onTouchStart: fire };
}

const ADULTOS_NAV_ITEM: { view: NavView; label: string; icon: React.ReactNode } = {
  view: 'adultos',
  label: 'Adultos',
  icon: <Flame className="w-[18px] h-[18px]" />,
};

const PRIMARY_NAV: Array<{ view: NavView; label: string; icon: React.ReactNode }> = [
  { view: 'inicio', label: 'Início', icon: <Home className="w-[18px] h-[18px]" /> },
  { view: 'canais', label: 'Ao vivo', icon: <Tv className="w-[18px] h-[18px]" /> },
  { view: 'filmes', label: 'Filmes', icon: <Film className="w-[18px] h-[18px]" /> },
  { view: 'series', label: 'Séries', icon: <Clapperboard className="w-[18px] h-[18px]" /> },
  { view: 'radios', label: 'Rádios', icon: <Radio className="w-[18px] h-[18px]" /> },
  { view: 'esportes', label: 'Futebol', icon: <Trophy className="w-[18px] h-[18px]" /> },
  { view: 'favoritos', label: 'Minha lista', icon: <Heart className="w-[18px] h-[18px]" /> },
  { view: 'historico', label: 'Histórico', icon: <Clock className="w-[18px] h-[18px]" /> },
  { view: 'search', label: 'Pesquisar', icon: <Search className="w-[18px] h-[18px]" /> },
  { view: 'addons', label: 'Addons', icon: <Blocks className="w-[18px] h-[18px]" /> },
  { view: 'perfil', label: 'Perfil', icon: <UserIcon className="w-[18px] h-[18px]" /> },
];

const MOBILE_BOTTOM_NAV: Array<{ view: NavView; label: string; icon: React.ReactNode }> = [
  { view: 'inicio', label: 'Início', icon: <Home className="w-[18px] h-[18px]" /> },
  { view: 'canais', label: 'Ao vivo', icon: <Tv className="w-[18px] h-[18px]" /> },
  { view: 'filmes', label: 'Filmes', icon: <Film className="w-[18px] h-[18px]" /> },
  { view: 'series', label: 'Séries', icon: <Clapperboard className="w-[18px] h-[18px]" /> },
  { view: 'favoritos', label: 'Minha lista', icon: <Heart className="w-[18px] h-[18px]" /> },
];

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeView,
  userLabel,
  showAdultos,
  onSelectView,
  onIntentView,
}) => {
  // Adultos entra logo depois de Rádios, só com Restritos ligado;
  // desligado, a aba desaparece do menu por completo.
  const primaryNav = insertNavItemAfter(PRIMARY_NAV, ADULTOS_NAV_ITEM, 'radios', showAdultos);
  return (
    <>
      {/* Desktop / Smart TV Static Sidebar (#0A0F1F) */}
      <aside data-tv-nav="sidebar" className="sants-sidebar hidden md:flex w-52 lg:w-56 shrink-0 h-full bg-[#0A0F1F] border-r border-white/[0.06] flex-col select-none">
        {/* Brand Header */}
        <div className="sants-sidebar-brand h-16 px-5 flex items-center shrink-0">
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onSelectView('inicio')}
            className="flex items-center gap-2 focus-visible:rounded-xl px-1 py-1 cursor-pointer group"
            aria-label="SantsTV Pro Max Início"
          >
            <SantsLogo size="sm" />
          </button>
        </div>

        {/* Scrollable Primary Nav */}
        <nav
          className="sants-sidebar-nav flex-1 min-h-0 px-3 py-2 space-y-1 overflow-y-auto sants-scroll"
          aria-label="Navegação principal"
        >
          {primaryNav.map((item) => {
            const isActive = activeView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                data-tv-nav-item={item.view}
                onClick={() => onSelectView(item.view)}
                {...intentHandlers(onIntentView, item.view)}
                className={`sants-nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#286BFF] text-white shadow-[0_6px_20px_rgba(40,107,255,0.35)]'
                    : 'text-[#8E9BB8] hover:text-[#F4F7FF] hover:bg-white/[0.05]'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className={isActive ? 'text-white' : 'text-[#8E9BB8]'}>{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Static Bottom Configurações Item */}
        <div className="sants-sidebar-footer p-3 border-t border-white/[0.06] shrink-0">
          <button
            type="button"
            data-tv-nav-item="configuracoes"
            onClick={() => onSelectView('configuracoes')}
            {...intentHandlers(onIntentView, 'configuracoes')}
            className={`sants-nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeView === 'configuracoes'
                ? 'bg-[#286BFF] text-white shadow-[0_6px_20px_rgba(40,107,255,0.35)]'
                : 'text-[#8E9BB8] hover:text-[#F4F7FF] hover:bg-white/[0.05]'
            }`}
            aria-current={activeView === 'configuracoes' ? 'page' : undefined}
          >
            <Settings className="w-[18px] h-[18px]" />
            <span>Configurações</span>
          </button>
        </div>
      </aside>

      {/* Mobile Compact Top Utility Bar (<= 48px, never bloats viewport) */}
      <header data-tv-nav="topbar" className="sants-topbar md:hidden h-12 shrink-0 px-3 bg-[#0A0F1F] border-b border-white/[0.06] flex items-center justify-between gap-2 z-30">
        <button
          type="button"
          data-tv-nav-item="inicio"
          onClick={() => onSelectView('inicio')}
          className="flex items-center cursor-pointer"
          aria-label="SantsTV Pro Max Início"
        >
          <SantsLogo size="sm" />
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-tv-nav-item="search"
          onClick={() => onSelectView('search')}
            {...intentHandlers(onIntentView, 'search')}
            aria-label="Pesquisar"
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              activeView === 'search'
                ? 'bg-[#286BFF] text-white'
                : 'bg-[#11182A] text-[#8E9BB8] hover:text-white'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-tv-nav-item="favoritos"
          onClick={() => onSelectView('favoritos')}
            {...intentHandlers(onIntentView, 'favoritos')}
            aria-label="Minha lista"
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              activeView === 'favoritos'
                ? 'bg-[#286BFF] text-white'
                : 'bg-[#11182A] text-[#8E9BB8] hover:text-white'
            }`}
          >
            <Heart className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-tv-nav-item="historico"
          onClick={() => onSelectView('historico')}
            {...intentHandlers(onIntentView, 'historico')}
            aria-label="Histórico"
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              activeView === 'historico'
                ? 'bg-[#286BFF] text-white'
                : 'bg-[#11182A] text-[#8E9BB8] hover:text-white'
            }`}
          >
            <Clock className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-tv-nav-item="addons"
          onClick={() => onSelectView('addons')}
            {...intentHandlers(onIntentView, 'addons')}
            aria-label="Addons"
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              activeView === 'addons'
                ? 'bg-[#286BFF] text-white'
                : 'bg-[#11182A] text-[#8E9BB8] hover:text-white'
            }`}
          >
            <Blocks className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-tv-nav-item="perfil"
          onClick={() => onSelectView('perfil')}
            {...intentHandlers(onIntentView, 'perfil')}
            aria-label={`Perfil (${userLabel})`}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              activeView === 'perfil' || activeView === 'configuracoes'
                ? 'bg-[#286BFF] text-white'
                : 'bg-[#11182A] text-[#8E9BB8] hover:text-white'
            }`}
          >
            <UserIcon className="w-4 h-4" />
          </button>
        </div>
      </header>
    </>
  );
};

export const MobileBottomNav: React.FC<{
  activeView: NavView;
  /** Aba Adultos: só existe com a fonte Restritos (18+) ligada. */
  showAdultos: boolean;
  onSelectView: (view: NavView) => void;
  onIntentView?: (view: NavView) => void;
}> = ({ activeView, showAdultos, onSelectView, onIntentView }) => {
  const mobileNav = insertNavItemAfter(MOBILE_BOTTOM_NAV, ADULTOS_NAV_ITEM, 'series', showAdultos);
  return (
  <nav
    data-tv-nav="bottombar"
    className="sants-bottomnav md:hidden h-14 shrink-0 bg-[#0A0F1F]/95 border-t border-white/[0.08] grid items-center px-1 z-30"
    style={{ gridTemplateColumns: `repeat(${mobileNav.length}, minmax(0, 1fr))` }}
    aria-label="Navegação móvel"
  >
    {mobileNav.map((item) => {
      const isActive = activeView === item.view;
      return (
        <button
          key={item.view}
          type="button"
          data-tv-nav-item={item.view}
          onClick={() => onSelectView(item.view)}
          {...intentHandlers(onIntentView, item.view)}
          className={`flex flex-col items-center justify-center gap-0.5 h-full rounded-lg transition-colors cursor-pointer ${
            isActive ? 'text-[#286BFF]' : 'text-[#8E9BB8] hover:text-white'
          }`}
          aria-current={isActive ? 'page' : undefined}
        >
          {item.icon}
          <span className="text-[10px] font-semibold leading-none whitespace-nowrap max-w-full truncate">
            {item.label}
          </span>
        </button>
      );
    })}
  </nav>
  );
};
