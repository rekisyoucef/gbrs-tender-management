import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';

export default function Login() {
  const { login, changePassword } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mustChange, setMustChange] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(username, password);
      if (user.must_change_password) setMustChange(true);
    } catch {
      setError('Identifiant ou mot de passe incorrect');
    }
    setLoading(false);
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas');
      return;
    }
    if (newPassword.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères');
      return;
    }
    setLoading(true);
    try {
      await changePassword(newPassword);
    } catch {
      setError('Échec du changement de mot de passe');
    }
    setLoading(false);
  };

  if (mustChange) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <h2 className="text-2xl font-display font-bold text-text-main mb-2">Changer votre mot de passe</h2>
          <p className="text-text-muted text-sm mb-6">Vous devez changer votre mot de passe avant de continuer.</p>
          {error && <div className="bg-danger/10 border border-danger/20 text-danger text-sm p-3 rounded-xl mb-4">{error}</div>}
          <form onSubmit={handleChangePassword} className="space-y-4">
            <Input
              label="Nouveau mot de passe"
              type="password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              required
            />
            <Input
              label="Confirmer le mot de passe"
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              required
            />
            <Button
              type="submit"
              disabled={loading}
              className="w-full"
              glow
            >
              {loading ? 'Enregistrement...' : 'Enregistrer le nouveau mot de passe'}
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-md border-primary/20">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-display font-bold text-primary tracking-tight">GBRS</h1>
          <p className="text-text-main font-medium mt-1">Système de gestion d'appels d'offres</p>
          <p className="text-text-muted text-xs uppercase tracking-widest mt-2">Groupement Bir Seba</p>
        </div>
        {error && <div className="bg-danger/10 border border-danger/20 text-danger text-sm p-3 rounded-xl mb-4">{error}</div>}
        <form onSubmit={handleLogin} className="space-y-6">
          <Input
            label="Nom d'utilisateur"
            type="text"
            value={username}
            onChange={e => setUsername(e.target.value)}
            placeholder="Entrez votre identifiant"
            required
          />
          <Input
            label="Mot de passe"
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="••••••••"
            required
          />
          <Button
            type="submit"
            disabled={loading}
            className="w-full"
            glow
          >
            {loading ? 'Connexion en cours...' : 'Se connecter'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
