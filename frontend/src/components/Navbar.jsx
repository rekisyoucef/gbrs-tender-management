import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();

  const navLink = (to, label) => (
    <Link
      to={to}
      className={`px-3 py-2 rounded text-sm font-medium transition-colors
        ${location.pathname === to
          ? 'bg-blue-700 text-white'
          : 'text-blue-100 hover:bg-blue-700 hover:text-white'}`}
    >
      {label}
    </Link>
  );

  return (
    <nav className="bg-blue-900 fixed top-0 left-0 right-0 z-50 shadow-lg">
      <div className="max-w-screen-xl mx-auto px-4 flex items-center justify-between h-16">
        <div className="flex items-center gap-2">
          <span className="text-white font-bold text-lg tracking-wide">GBRS</span>
          <span className="text-blue-300 text-sm">Tender Management</span>
        </div>
        <div className="flex items-center gap-1">
          {navLink('/', 'Tenders')}
          {navLink('/dashboard', 'Dashboard')}
          {user?.role === 'ADMIN' && navLink('/admin', 'Admin')}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-blue-200 text-sm">
            {user?.full_name}
            <span className="ml-2 bg-blue-700 text-white text-xs px-2 py-0.5 rounded-full">
              {user?.role}
            </span>
          </span>
          <button
            onClick={logout}
            className="text-sm bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded transition-colors"
          >
            Logout
          </button>
        </div>
      </div>
    </nav>
  );
}