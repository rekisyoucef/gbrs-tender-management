import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Input from '../components/ui/Input';

const STAGES = [
  '1 Tender preparation',
  '2 Tender issue',
  '3 Technical evaluation',
  '4 Commercial evaluation',
  '5 Contract Finalization',
  '6 SIGNED'
];

const STAGE_CONFIG = {
  '1 Tender preparation':   { color: 'primary', label: 'Préparation' },
  '2 Tender issue':         { color: 'secondary', label: 'Émission' },
  '3 Technical evaluation': { color: 'warning', label: 'Eval. Tech' },
  '4 Commercial evaluation':{ color: 'warning', label: 'Eval. Comm' },
  '5 Contract Finalization': { color: 'primary', label: 'Finalisation' },
  '6 SIGNED':               { color: 'success', label: 'Signé' },
};

const MODE_COLORS = {
  SS:   'bg-danger/10 text-danger border-danger/20',
  LCT:  'bg-warning/10 text-warning border-warning/20',
  ONT:  'bg-secondary/10 text-secondary border-secondary/20',
  ONIT: 'bg-primary/10 text-primary border-primary/20',
};

const DEPTS = ['SIE','EP','MN','TEC','ITD','FIN','HSE','PRJ','SCM','SSF','DRL','HR','CPD'];

export default function TenderList() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tenders, setTenders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    dept: '', mode: '', stage: '', level: '', status: '', search: ''
  });
  const [showNewModal, setShowNewModal] = useState(false);
  const [stats, setStats] = useState({});

  const fetchTenders = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filters.dept)   params.dept   = filters.dept;
      if (filters.mode)   params.mode   = filters.mode;
      if (filters.stage)  params.stage  = filters.stage;
      if (filters.level)  params.level  = filters.level;
      if (filters.status) params.status = filters.status;
      if (filters.search) params.search = filters.search;
      const res = await axios.get('/api/tenders', { params });
      setTenders(res.data);
    } catch (e) { console.error(e); }
    setLoading(false);
  }, [filters]);

  const fetchStats = useCallback(async () => {
    try {
      const res = await axios.get('/api/dashboard/stats');
      setStats(res.data);
    } catch (e) { console.error(e); }
  }, []);

  useEffect(() => {
    fetchTenders();
    fetchStats();
  }, [fetchTenders, fetchStats]);

  const setFilter = (key, val) => setFilters(f => ({ ...f, [key]: val }));

  const exportCSV = () => {
    const headers = ['No','Ref','Title','Dept','Mode','Level','Stage','Progress','Bid Closing','Bid Bond Expiry','Contractor','Amount USD','Status','Assigned'];
    const rows = tenders.map(t => [
      t.no, t.tender_ref, t.title, t.department,
      t.tender_mode_code, t.approval_level_code, t.tender_stage,
      t.pct_complete + '%', t.bid_closing_date, t.bid_bond_expiry_date,
      t.contractor_name, t.contract_amount_usd, t.manual_status, t.assigned_name
    ]);
    const csv = [headers, ...rows].map(r => r.map(v => `"${v||''}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'gbrs_tenders.csv'; a.click();
  };

  const canCreate = ['ADMIN','CPD_MANAGER'].includes(user?.role);

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Actifs', value: stats.total_active, color: 'primary' },
          { label: 'Signés', value: stats.signed, color: 'success' },
          { label: 'Alertes Caution', value: stats.bid_bond_alerts, color: 'danger' },
          { label: 'Alertes Contrat', value: stats.contract_alerts, color: 'warning' },
        ].map(k => (
          <Card key={k.label} className="p-4 flex flex-col justify-between hover:border-primary/20 transition-colors">
            <div className={`text-2xl font-display font-bold ${
              k.color === 'primary' ? 'text-primary' :
              k.color === 'success' ? 'text-success' :
              k.color === 'danger' ? 'text-danger' : 'text-warning'
            }`}>{k.value ?? '—'}</div>
            <div className="text-[10px] uppercase tracking-wider text-text-muted font-bold mt-2">{k.label}</div>
          </Card>
        ))}
      </div>

      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-display font-bold">
          Appels d'offres <span className="text-text-muted font-normal text-lg ml-2">({tenders.length})</span>
        </h1>
        <div className="flex gap-3">
          <Button variant="outline" onClick={exportCSV} className="text-xs">
            Exporter CSV
          </Button>
          {canCreate && (
            <Button onClick={() => setShowNewModal(true)} glow className="text-xs">
              + Nouvel Appel d'Offres
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4 flex flex-wrap gap-4 items-end">
        <div className="flex-1 min-w-[250px]">
          <Input
            placeholder="Rechercher réf, titre, contractant..."
            value={filters.search}
            onChange={e => setFilter('search', e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wider text-text-muted font-bold">Département</label>
          <select value={filters.dept} onChange={e => setFilter('dept', e.target.value)}
            className="w-full bg-background border border-white/10 rounded-xl px-3 py-2 text-xs text-text-main focus:outline-none focus:border-primary transition-all">
            <option value="">Tous</option>
            {DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wider text-text-muted font-bold">Mode</label>
          <select value={filters.mode} onChange={e => setFilter('mode', e.target.value)}
            className="w-full bg-background border border-white/10 rounded-xl px-3 py-2 text-xs text-text-main focus:outline-none focus:border-primary transition-all">
            <option value="">Tous</option>
            <option value="SS">Single Source</option>
            <option value="LCT">Limited Competitive</option>
            <option value="ONT">Open National</option>
            <option value="ONIT">Open Nat. & Intl</option>
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] uppercase tracking-wider text-text-muted font-bold">Étape</label>
          <select value={filters.stage} onChange={e => setFilter('stage', e.target.value)}
            className="w-full bg-background border border-white/10 rounded-xl px-3 py-2 text-xs text-text-main focus:outline-none focus:border-primary transition-all">
            <option value="">Toutes</option>
            {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <Button variant="outline" onClick={() => setFilters({ dept:'',mode:'',stage:'',level:'',status:'',search:'' })} className="text-[10px] py-2 px-3">
          Réinitialiser
        </Button>
      </Card>

      {/* Table */}
      <Card className="p-0 overflow-hidden border-white/5">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
            </div>
          ) : tenders.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-text-muted font-medium italic">Aucun appel d'offres trouvé</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white/5 border-b border-white/5">
                  {['Réf', 'Titre', 'Dép.', 'Mode', 'Étape', 'Progrès', 'Échéance', 'Caution', 'Actions'].map(h => (
                    <th key={h} className="px-6 py-4 text-[10px] uppercase tracking-widest font-bold text-text-muted">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {tenders.map(t => (
                  <tr key={t.id} className={`hover:bg-white/[0.02] transition-colors group ${t.is_cancelled ? 'opacity-40' : ''}`}>
                    <td className="px-6 py-4 font-mono text-[10px] text-primary font-bold">{t.tender_ref}</td>
                    <td className="px-6 py-4 max-w-[200px] truncate text-sm font-medium text-text-main" title={t.title}>{t.title}</td>
                    <td className="px-6 py-4">
                      <span className="text-[10px] font-bold text-text-muted">{t.department}</span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${MODE_COLORS[t.tender_mode_code] || 'border-white/10 text-text-muted'}`}>
                        {t.tender_mode_code}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      {t.tender_stage ? (
                        <Badge variant={STAGE_CONFIG[t.tender_stage]?.color || 'primary'}>
                          {STAGE_CONFIG[t.tender_stage]?.label || t.tender_stage}
                        </Badge>
                      ) : '—'}
                    </td>
                    <td className="px-6 py-4 min-w-[120px]">
                      <div className="flex items-center gap-3">
                        <div className="flex-1 bg-background rounded-full h-1">
                          <div className={`h-1 rounded-full shadow-[0_0_8px_rgba(75,228,228,0.3)] ${
                            t.pct_complete >= 100 ? 'bg-success' :
                            t.pct_complete >= 50  ? 'bg-primary' : 'bg-warning'
                          }`} style={{ width: `${t.pct_complete || 0}%` }} />
                        </div>
                        <span className="text-[10px] font-bold text-text-muted w-8">{t.pct_complete || 0}%</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-[10px] font-medium text-text-muted whitespace-nowrap">{t.bid_closing_date || '—'}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {t.bid_bond_expiry_date ? (
                        <div className={`flex items-center gap-1.5 text-[10px] font-bold ${t.bid_bond_alert ? 'text-danger' : 'text-text-muted'}`}>
                          {t.bid_bond_alert && <span className="w-1.5 h-1.5 rounded-full bg-danger animate-pulse shadow-[0_0_8px_#FF6B6B]" />}
                          {t.bid_bond_expiry_date}
                        </div>
                      ) : '—'}
                    </td>
                    <td className="px-6 py-4">
                      <button onClick={() => navigate(`/tenders/${t.id}`)}
                        className="p-2 bg-primary/10 text-primary hover:bg-primary hover:text-background rounded-lg transition-all border border-primary/20">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* New Tender Modal */}
      {showNewModal && (
        <NewTenderModal
          onClose={() => setShowNewModal(false)}
          onCreated={() => { setShowNewModal(false); fetchTenders(); }}
        />
      )}
    </div>
  );
}

function NewTenderModal({ onClose, onCreated }) {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({
    no: '', tender_ref: '', title: '', department: '',
    tender_mode_code: 'SS', cost_estimate_usd: '',
    cost_estimate_dzd: '', assigned_to: '',
    tender_stage: '1 Tender preparation',
    bid_closing_method: 'FIXED',
    baosem_pub_date: '', baosem_delay_days: 45,
    bid_closing_date: '', is_renewal: 0
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    axios.get('/api/users').then(r => setUsers(r.data)).catch(() => {});
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!form.no || !form.tender_ref || !form.title || !form.department) {
      setError('Les champs No, Réf, Titre et Département sont requis'); return;
    }
    setLoading(true);
    try {
      await axios.post('/api/tenders', { ...form,
        cost_estimate_usd: parseFloat(form.cost_estimate_usd) || null,
        cost_estimate_dzd: parseFloat(form.cost_estimate_dzd) || null,
        assigned_to: form.assigned_to || null,
        baosem_delay_days: parseInt(form.baosem_delay_days) || 45,
      });
      onCreated();
    } catch (e) {
      setError(e.response?.data?.error || 'Erreur lors de la création');
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto border-primary/20 shadow-[0_0_50px_rgba(0,0,0,0.5)]">
        <div className="flex items-center justify-between mb-8">
          <h2 className="text-xl font-display font-bold">Nouvel Appel d'Offres</h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-main text-2xl">×</button>
        </div>

        <div className="space-y-6">
          {error && <div className="bg-danger/10 border border-danger/20 text-danger text-xs p-3 rounded-xl font-bold">{error}</div>}

          <div className="grid grid-cols-2 gap-4">
            <Input label="Numéro" type="number" value={form.no} onChange={e => set('no', e.target.value)} required />
            <Input label="Référence" placeholder="0001/GBRS-SIE/26" value={form.tender_ref} onChange={e => set('tender_ref', e.target.value)} required />
          </div>

          <Input label="Titre de l'Appel d'Offres" value={form.title} onChange={e => set('title', e.target.value)} required />

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wider text-text-muted font-bold">Département *</label>
              <select value={form.department} onChange={e => set('department', e.target.value)}
                className="w-full bg-background border border-white/10 rounded-xl px-4 py-2 text-sm text-text-main focus:border-primary focus:outline-none transition-all">
                <option value="">Sélectionner...</option>
                {DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wider text-text-muted font-bold">Mode *</label>
              <select value={form.tender_mode_code} onChange={e => set('tender_mode_code', e.target.value)}
                className="w-full bg-background border border-white/10 rounded-xl px-4 py-2 text-sm text-text-main focus:border-primary focus:outline-none transition-all">
                <option value="SS">Single Source</option>
                <option value="LCT">Limited Competitive</option>
                <option value="ONT">Open National</option>
                <option value="ONIT">Open Nat. & Intl</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Input label="Estimation Coût (USD)" type="number" value={form.cost_estimate_usd} onChange={e => set('cost_estimate_usd', e.target.value)} />
            <Input label="Estimation Coût (DZD)" type="number" value={form.cost_estimate_dzd} onChange={e => set('cost_estimate_dzd', e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wider text-text-muted font-bold">Assigner à</label>
              <select value={form.assigned_to} onChange={e => set('assigned_to', e.target.value)}
                className="w-full bg-background border border-white/10 rounded-xl px-4 py-2 text-sm text-text-main focus:border-primary focus:outline-none transition-all">
                <option value="">Non assigné</option>
                {users.filter(u => ['CONTRACT_ENGINEER','HEAD'].includes(u.role)).map(u =>
                  <option key={u.id} value={u.id}>{u.full_name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wider text-text-muted font-bold">Étape</label>
              <select value={form.tender_stage} onChange={e => set('tender_stage', e.target.value)}
                className="w-full bg-background border border-white/10 rounded-xl px-4 py-2 text-sm text-text-main focus:border-primary focus:outline-none transition-all">
                {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-3 group cursor-pointer">
            <div className="relative">
              <input type="checkbox" checked={form.is_renewal === 1}
                onChange={e => set('is_renewal', e.target.checked ? 1 : 0)}
                className="peer sr-only" />
              <div className="w-10 h-5 bg-white/10 rounded-full peer-checked:bg-primary transition-colors"></div>
              <div className="absolute left-1 top-1 w-3 h-3 bg-text-muted rounded-full peer-checked:translate-x-5 peer-checked:bg-background transition-all"></div>
            </div>
            <span className="text-xs text-text-muted group-hover:text-text-main transition-colors">C'est un renouvellement (Single Source)</span>
          </label>
        </div>

        <div className="flex justify-end gap-3 mt-10">
          <Button variant="outline" onClick={onClose} className="text-xs">Annuler</Button>
          <Button onClick={submit} disabled={loading} glow className="text-xs min-w-[120px]">
            {loading ? 'Création...' : 'Créer l\'Appel d\'Offres'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
