import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();

  const navLink = (to, label) => (
    <Link
      to={to}
      className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200
        ${location.pathname === to
          ? 'bg-primary/10 text-primary border border-primary/20'
          : 'text-text-muted hover:bg-white/5 hover:text-text-main'}`}
    >
      <span>{label}</span>
    </Link>
  );

  return (
    <aside className="bg-sidebar fixed top-0 left-0 bottom-0 w-64 border-r border-white/5 z-50 flex flex-col">
      <div className="p-6">
        <div className="flex flex-col gap-1">
          <span className="text-primary font-display font-bold text-xl tracking-wider">GBRS</span>
          <span className="text-text-muted text-[10px] uppercase tracking-[0.2em] font-semibold">Command Center</span>
        </div>
      </div>

      <nav className="flex-1 px-4 py-2 space-y-1">
        {navLink('/', 'Appels d\'offres')}
        {navLink('/dashboard', 'Tableau de bord')}
        {user?.role === 'ADMIN' && navLink('/admin', 'Administration')}
      </nav>

      <div className="p-4 mt-auto border-t border-white/5">
        <div className="bg-card rounded-xl p-4 space-y-3">
          <div className="flex flex-col">
            <span className="text-text-main text-sm font-semibold truncate">{user?.full_name}</span>
            <span className="text-text-muted text-xs capitalize">{user?.role?.toLowerCase()}</span>
          </div>
          <button
            onClick={logout}
            className="w-full text-center text-xs bg-danger/10 hover:bg-danger/20 text-danger py-2 rounded-lg transition-colors font-medium border border-danger/20"
          >
            Déconnexion
          </button>
        </div>
      </div>
    </aside>
  );
}
