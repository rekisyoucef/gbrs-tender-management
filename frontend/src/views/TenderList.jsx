import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

const STAGES = [
  '1 Tender preparation',
  '2 Tender issue',
  '3 Technical evaluation',
  '4 Commercial evaluation',
  '5 Contract Finalization',
  '6 SIGNED'
];

const STAGE_COLORS = {
  '1 Tender preparation':   'bg-gray-100 text-gray-700',
  '2 Tender issue':         'bg-blue-100 text-blue-700',
  '3 Technical evaluation': 'bg-yellow-100 text-yellow-700',
  '4 Commercial evaluation':'bg-orange-100 text-orange-700',
  '5 Contract Finalization':'bg-purple-100 text-purple-700',
  '6 SIGNED':               'bg-green-100 text-green-700',
};

const MODE_COLORS = {
  SS:   'bg-red-100 text-red-700',
  LCT:  'bg-amber-100 text-amber-700',
  ONT:  'bg-teal-100 text-teal-700',
  ONIT: 'bg-cyan-100 text-cyan-700',
};

const LEVEL_COLORS = {
  COGD: 'bg-slate-100 text-slate-700',
  TC:   'bg-indigo-100 text-indigo-700',
  MC:   'bg-rose-100 text-rose-700',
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

  useEffect(() => { fetchTenders(); fetchStats(); }, [filters]);

  const fetchTenders = async () => {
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
  };

  const fetchStats = async () => {
    try {
      const res = await axios.get('/api/dashboard/stats');
      setStats(res.data);
    } catch (e) { console.error(e); }
  };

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
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-screen-2xl mx-auto px-4 py-6">

        {/* KPI Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Active', value: stats.total_active, color: 'blue' },
            { label: 'Signed', value: stats.signed, color: 'green' },
            { label: 'Bid Bond Alerts', value: stats.bid_bond_alerts, color: 'red' },
            { label: 'Contract Alerts', value: stats.contract_alerts, color: 'orange' },
          ].map(k => (
            <div key={k.label} className={`bg-white rounded-xl p-4 shadow-sm border-l-4 ${
              k.color === 'blue' ? 'border-blue-500' :
              k.color === 'green' ? 'border-green-500' :
              k.color === 'red' ? 'border-red-500' : 'border-orange-500'
            }`}>
              <div className={`text-2xl font-bold ${
                k.color === 'blue' ? 'text-blue-600' :
                k.color === 'green' ? 'text-green-600' :
                k.color === 'red' ? 'text-red-600' : 'text-orange-600'
              }`}>{k.value ?? '—'}</div>
              <div className="text-xs text-gray-500 mt-1">{k.label}</div>
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-xl font-bold text-gray-800">
            Tenders <span className="text-gray-400 font-normal text-base">({tenders.length})</span>
          </h1>
          <div className="flex gap-2">
            <button onClick={exportCSV} className="text-sm border border-gray-300 hover:bg-gray-100 px-3 py-1.5 rounded-lg transition-colors">
              Export CSV
            </button>
            {canCreate && (
              <button onClick={() => setShowNewModal(true)}
                className="text-sm bg-blue-700 hover:bg-blue-800 text-white px-4 py-1.5 rounded-lg transition-colors font-medium">
                + New Tender
              </button>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl shadow-sm p-4 mb-4 flex flex-wrap gap-3">
          <input
            type="text" placeholder="Search ref, title, contractor..."
            value={filters.search}
            onChange={e => setFilter('search', e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-48 focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
          <select value={filters.dept} onChange={e => setFilter('dept', e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
            <option value="">All Departments</option>
            {DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
          <select value={filters.mode} onChange={e => setFilter('mode', e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
            <option value="">All Modes</option>
            <option value="SS">Single Source</option>
            <option value="LCT">Limited Competitive</option>
            <option value="ONT">Open National</option>
            <option value="ONIT">Open Nat. & Intl</option>
          </select>
          <select value={filters.level} onChange={e => setFilter('level', e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
            <option value="">All Levels</option>
            <option value="COGD">Co-GD</option>
            <option value="TC">TC</option>
            <option value="MC">MC</option>
          </select>
          <select value={filters.stage} onChange={e => setFilter('stage', e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
            <option value="">All Stages</option>
            {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={filters.status} onChange={e => setFilter('status', e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="cancelled">Cancelled</option>
            <option value="infructueux">Infructueux</option>
          </select>
          <button onClick={() => setFilters({ dept:'',mode:'',stage:'',level:'',status:'',search:'' })}
            className="text-sm text-gray-400 hover:text-gray-700 px-2">
            Clear
          </button>
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl shadow-sm overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center h-40 text-gray-400">Loading...</div>
          ) : tenders.length === 0 ? (
            <div className="flex items-center justify-center h-40 text-gray-400">No tenders found</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  {['No','Ref','Title','Dept','Mode','Level','Stage','Progress','Bid Closing','Bid Bond','Contractor','USD Amount','Assigned','Actions']
                    .map(h => <th key={h} className="text-left px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {tenders.map(t => (
                  <tr key={t.id} className={`hover:bg-blue-50 transition-colors ${t.is_cancelled ? 'opacity-50' : ''}`}>
                    <td className="px-3 py-3 text-gray-500 text-xs">{t.no}</td>
                    <td className="px-3 py-3 font-mono text-xs text-blue-700 whitespace-nowrap">{t.tender_ref}</td>
                    <td className="px-3 py-3 max-w-48 truncate font-medium text-gray-800" title={t.title}>{t.title}</td>
                    <td className="px-3 py-3">
                      <span className="bg-gray-100 text-gray-600 text-xs px-2 py-0.5 rounded font-medium">{t.department}</span>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded font-medium ${MODE_COLORS[t.tender_mode_code] || ''}`}>
                        {t.tender_mode_code}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded font-medium ${LEVEL_COLORS[t.approval_level_code] || ''}`}>
                        {t.approval_level_code}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${STAGE_COLORS[t.tender_stage] || 'bg-gray-100 text-gray-600'}`}>
                        {t.tender_stage || '—'}
                      </span>
                    </td>
                    <td className="px-3 py-3 min-w-24">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 bg-gray-100 rounded-full h-1.5">
                          <div className={`h-1.5 rounded-full ${
                            t.pct_complete >= 100 ? 'bg-green-500' :
                            t.pct_complete >= 50  ? 'bg-blue-500' : 'bg-amber-400'
                          }`} style={{ width: `${t.pct_complete || 0}%` }} />
                        </div>
                        <span className="text-xs text-gray-500 w-8">{t.pct_complete || 0}%</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-gray-600 whitespace-nowrap">{t.bid_closing_date || '—'}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {t.bid_bond_expiry_date ? (
                        <span className={`text-xs font-medium ${t.bid_bond_alert ? 'text-red-600' : 'text-gray-600'}`}>
                          {t.bid_bond_alert ? '🔴 ' : ''}{t.bid_bond_expiry_date}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-3 py-3 text-xs text-gray-600 max-w-32 truncate">{t.contractor_name || '—'}</td>
                    <td className="px-3 py-3 text-xs text-gray-600 whitespace-nowrap">
                      {t.contract_amount_usd ? `$${Number(t.contract_amount_usd).toLocaleString()}` : '—'}
                    </td>
                    <td className="px-3 py-3 text-xs text-gray-600">{t.assigned_name || '—'}</td>
                    <td className="px-3 py-3">
                      <button onClick={() => navigate(`/tenders/${t.id}`)}
                        className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded transition-colors">
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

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
  const { user } = useAuth();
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
      setError('No, Ref, Title and Department are required'); return;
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
      setError(e.response?.data?.error || 'Error creating tender');
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-screen overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-lg font-bold text-gray-800">New Tender</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-2xl leading-none">×</button>
        </div>
        <div className="p-6 space-y-4">
          {error && <div className="bg-red-50 text-red-600 text-sm p-3 rounded">{error}</div>}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">No *</label>
              <input type="number" value={form.no} onChange={e => set('no', e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Tender Ref *</label>
              <input type="text" value={form.tender_ref} onChange={e => set('tender_ref', e.target.value)}
                placeholder="0001/GBRS-SIE/26"
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Title *</label>
            <input type="text" value={form.title} onChange={e => set('title', e.target.value)}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Department *</label>
              <select value={form.department} onChange={e => set('department', e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
                <option value="">Select...</option>
                {['SIE','EP','MN','TEC','ITD','FIN','HSE','PRJ','SCM','SSF','DRL','HR','CPD'].map(d =>
                  <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Mode *</label>
              <select value={form.tender_mode_code} onChange={e => set('tender_mode_code', e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
                <option value="SS">Single Source</option>
                <option value="LCT">Limited Competitive Tender</option>
                <option value="ONT">Open National Tender</option>
                <option value="ONIT">Open National & International</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Cost Estimate USD</label>
              <input type="number" value={form.cost_estimate_usd} onChange={e => set('cost_estimate_usd', e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Cost Estimate DZD</label>
              <input type="number" value={form.cost_estimate_dzd} onChange={e => set('cost_estimate_dzd', e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Assign To</label>
              <select value={form.assigned_to} onChange={e => set('assigned_to', e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
                <option value="">Unassigned</option>
                {users.filter(u => ['CONTRACT_ENGINEER','HEAD'].includes(u.role)).map(u =>
                  <option key={u.id} value={u.id}>{u.full_name} ({u.role})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Stage</label>
              <select value={form.tender_stage} onChange={e => set('tender_stage', e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
                {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
              <input type="checkbox" checked={form.is_renewal === 1}
                onChange={e => set('is_renewal', e.target.checked ? 1 : 0)}
                className="rounded" />
              This is a renewal (Single Source renewal of previous contract)
            </label>
          </div>
        </div>
        <div className="flex justify-end gap-3 p-6 border-t">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50">Cancel</button>
          <button onClick={submit} disabled={loading}
            className="px-4 py-2 text-sm bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-medium disabled:opacity-50">
            {loading ? 'Creating...' : 'Create Tender'}
          </button>
        </div>
      </div>
    </div>
  );
}