import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Input from '../components/ui/Input';

const ROLES = ['ADMIN','CPD_MANAGER','HEAD','CONTRACT_ENGINEER','END_USER'];

export default function AdminPanel() {
  const [users, setUsers] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/users');
      setUsers(res.data);
    } catch (e) { console.error(e); }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const openCreate = () => { setEditUser(null); setShowModal(true); };
  const openEdit = (u) => { setEditUser(u); setShowModal(true); };

  const roleVariant = (role) => ({
    ADMIN:               'danger',
    CPD_MANAGER:         'warning',
    HEAD:                'primary',
    CONTRACT_ENGINEER:   'success',
    END_USER:            'primary',
  }[role] || 'primary');

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold">Administration</h1>
          <p className="text-sm text-text-muted mt-1">Gérez les utilisateurs et les accès au système</p>
        </div>
        <Button onClick={openCreate} glow>
          + Créer un utilisateur
        </Button>
      </div>

      <Card className="p-0 overflow-hidden border-white/5">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center h-40">
              <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white/5 border-b border-white/5">
                  {['Utilisateur','Nom complet','Rôle','Statut','Créé le','Actions'].map(h => (
                    <th key={h} className="px-6 py-4 text-[10px] uppercase tracking-widest font-bold text-text-muted">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {users.map(u => (
                  <tr key={u.id} className={`hover:bg-white/[0.02] transition-colors group ${!u.is_active ? 'opacity-40' : ''}`}>
                    <td className="px-6 py-4 font-mono text-sm font-bold text-primary">{u.username}</td>
                    <td className="px-6 py-4 text-sm font-medium text-text-main">{u.full_name}</td>
                    <td className="px-6 py-4">
                      <Badge variant={roleVariant(u.role)}>{u.role}</Badge>
                    </td>
                    <td className="px-6 py-4">
                      <Badge variant={u.is_active ? 'success' : 'danger'}>
                        {u.is_active ? 'Actif' : 'Inactif'}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 text-xs text-text-muted">{u.created_at?.slice(0,10)}</td>
                    <td className="px-6 py-4">
                      <Button variant="outline" onClick={() => openEdit(u)} className="text-[10px] py-1 px-3">
                        Modifier
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="space-y-4">
          <h3 className="text-sm font-bold uppercase tracking-widest text-text-muted border-b border-white/5 pb-2">Permissions par rôle</h3>
          <div className="space-y-3">
            {[
              { role: 'ADMIN', desc: 'Accès total — gestion utilisateurs et tous dossiers' },
              { role: 'CPD_MANAGER', desc: 'Lecture totale, création et assignation, instructions' },
              { role: 'HEAD', desc: 'Lecture et édition de ses dossiers et ceux de son équipe' },
              { role: 'CONTRACT_ENGINEER', desc: 'Lecture et édition de ses dossiers assignés uniquement' },
              { role: 'END_USER', desc: 'Accès lecture seule (future v2)' },
            ].map(r => (
              <div key={r.role} className="flex items-start gap-3 text-xs leading-relaxed">
                <Badge variant={roleVariant(r.role)} className="shrink-0 w-32 justify-center">{r.role}</Badge>
                <span className="text-text-muted">{r.desc}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {showModal && (
        <UserModal
          user={editUser}
          onClose={() => setShowModal(false)}
          onSaved={() => { setShowModal(false); fetchUsers(); }}
        />
      )}
    </div>
  );
}

function UserModal({ user, onClose, onSaved }) {
  const isEdit = !!user;
  const [form, setForm] = useState({
    username:  user?.username  || '',
    full_name: user?.full_name || '',
    role:      user?.role      || 'CONTRACT_ENGINEER',
    password:  '',
    is_active: user?.is_active ?? 1,
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!form.username || !form.full_name) { setError('Identifiant et Nom Complet requis'); return; }
    if (!isEdit && !form.password) { setError('Mot de passe requis pour les nouveaux utilisateurs'); return; }
    if (form.password && form.password.length < 6) { setError('Le mot de passe doit faire au moins 6 caractères'); return; }
    setLoading(true);
    try {
      if (isEdit) {
        await axios.put(`/api/users/${user.id}`, form);
      } else {
        await axios.post('/api/users', form);
      }
      onSaved();
    } catch (e) {
      setError(e.response?.data?.error || 'Erreur lors de la sauvegarde');
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
      <Card className="w-full max-md border-primary/20 shadow-[0_0_50px_rgba(0,0,0,0.5)]">
        <div className="flex items-center justify-between mb-8">
          <h2 className="text-xl font-display font-bold">{isEdit ? 'Modifier utilisateur' : 'Créer utilisateur'}</h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-main text-2xl">×</button>
        </div>

        <div className="space-y-6">
          {error && <div className="bg-danger/10 border border-danger/20 text-danger text-xs p-3 rounded-xl font-bold">{error}</div>}

          <Input label="Identifiant *" value={form.username} onChange={e => set('username', e.target.value)} disabled={isEdit} />
          <Input label="Nom complet *" value={form.full_name} onChange={e => set('full_name', e.target.value)} />

          <div className="space-y-1">
            <label className="text-[10px] uppercase tracking-wider text-text-muted font-bold">Rôle *</label>
            <select value={form.role} onChange={e => set('role', e.target.value)}
              className="w-full bg-background border border-white/10 rounded-xl px-4 py-2 text-sm text-text-main focus:border-primary focus:outline-none transition-all">
              {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>

          <Input
            label={isEdit ? 'Nouveau mot de passe (laisser vide pour inchangé)' : 'Mot de passe *'}
            type="password"
            value={form.password}
            onChange={e => set('password', e.target.value)}
            placeholder={isEdit ? 'Inchangé' : 'Min. 6 caractères'}
          />

          {isEdit && (
            <label className="flex items-center gap-3 group cursor-pointer">
              <div className="relative">
                <input type="checkbox" checked={form.is_active === 1}
                  onChange={e => set('is_active', e.target.checked ? 1 : 0)}
                  className="peer sr-only" />
                <div className="w-10 h-5 bg-white/10 rounded-full peer-checked:bg-primary transition-colors"></div>
                <div className="absolute left-1 top-1 w-3 h-3 bg-text-muted rounded-full peer-checked:translate-x-5 peer-checked:bg-background transition-all"></div>
              </div>
              <span className="text-xs text-text-muted group-hover:text-text-main transition-colors">Utilisateur actif</span>
            </label>
          )}
        </div>

        <div className="flex justify-end gap-3 mt-10">
          <Button variant="outline" onClick={onClose} className="text-xs">Annuler</Button>
          <Button onClick={submit} disabled={loading} glow className="text-xs min-w-[120px]">
            {loading ? 'Sauvegarde...' : isEdit ? 'Sauvegarder' : 'Créer l\'utilisateur'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
