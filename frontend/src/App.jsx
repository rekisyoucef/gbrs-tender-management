import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Login from './views/Login';
import TenderList from './views/TenderList';
import TenderDetail from './views/TenderDetail';
import Dashboard from './views/Dashboard';
import AdminPanel from './views/AdminPanel';
import Navbar from './components/Navbar';

function PrivateRoute({ children, roles }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center h-screen">Loading...</div>;
  if (!user) return <Navigate to="/login" />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" />;
  return children;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center h-screen">Loading...</div>;

  return (
    <BrowserRouter>
      {user && <Navbar />}
      <div className={user ? 'pt-16' : ''}>
        <Routes>
          <Route path="/login" element={!user ? <Login /> : <Navigate to="/" />} />
          <Route path="/" element={
            <PrivateRoute>
              <TenderList />
            </PrivateRoute>
          } />
          <Route path="/tenders/:id" element={
            <PrivateRoute>
              <TenderDetail />
            </PrivateRoute>
          } />
          <Route path="/dashboard" element={
            <PrivateRoute>
              <Dashboard />
            </PrivateRoute>
          } />
          <Route path="/admin" element={
            <PrivateRoute roles={['ADMIN']}>
              <AdminPanel />
            </PrivateRoute>
          } />
        </Routes>
      </div>
    </BrowserRouter>
  );
}