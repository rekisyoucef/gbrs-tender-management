import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

const STAGE_COLORS = {
  '1 Tender preparation':   'bg-gray-100 text-gray-700 border-gray-200',
  '2 Tender issue':         'bg-blue-100 text-blue-700 border-blue-200',
  '3 Technical evaluation': 'bg-yellow-100 text-yellow-700 border-yellow-200',
  '4 Commercial evaluation':'bg-orange-100 text-orange-700 border-orange-200',
  '5 Contract Finalization':'bg-purple-100 text-purple-700 border-purple-200',
  '6 SIGNED':               'bg-green-100 text-green-700 border-green-200',
};

const STAGES = [
  '1 Tender preparation','2 Tender issue','3 Technical evaluation',
  '4 Commercial evaluation','5 Contract Finalization','6 SIGNED'
];

export default function Dashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState({});
  const [tenders, setTenders] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetchAll(); }, []);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [s, t, a] = await Promise.all([
        axios.get('/api/dashboard/stats'),
        axios.get('/api/tenders'),
        axios.get('/api/dashboard/alerts'),
      ]);
      setStats(s.data);
      setTenders(t.data);
      setAlerts(a.data);
    } catch (e) { console.error(e); }
    setLoading(false);
  };

  const byStage = STAGES.reduce((acc, s) => {
    acc[s] = tenders.filter(t => t.tender_stage === s && !t.is_cancelled);
    return acc;
  }, {});

  if (loading) return (
    <div className="flex items-center justify-center h-screen text-gray-400">Loading...</div>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-screen-2xl mx-auto px-4 py-6">
        <h1 className="text-xl font-bold text-gray-800 mb-6">Dashboard</h1>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3 mb-8">
          {[
            { label: 'Total Active',      value: stats.total_active,    color: 'blue' },
            { label: 'Preparation',       value: stats.preparation,     color: 'gray' },
            { label: 'In Evaluation',     value: stats.in_evaluation,   color: 'yellow' },
            { label: 'Contract Phase',    value: stats.contract_phase,  color: 'purple' },
            { label: 'Signed',            value: stats.signed,          color: 'green' },
            { label: 'Cancelled',         value: stats.cancelled,       color: 'slate' },
            { label: '🔴 Bid Bond',       value: stats.bid_bond_alerts, color: 'red' },
            { label: '🔴 Contract Exp.',  value: stats.contract_alerts, color: 'orange' },
          ].map(k => (
            <div key={k.label} className={`bg-white rounded-xl p-4 shadow-sm border-t-4 ${
              k.color === 'blue'   ? 'border-blue-500' :
              k.color === 'gray'   ? 'border-gray-400' :
              k.color === 'yellow' ? 'border-yellow-500' :
              k.color === 'purple' ? 'border-purple-500' :
              k.color === 'green'  ? 'border-green-500' :
              k.color === 'slate'  ? 'border-slate-400' :
              k.color === 'red'    ? 'border-red-500' : 'border-orange-500'
            }`}>
              <div className={`text-2xl font-bold ${
                k.color === 'red' || k.color === 'orange' ? 'text-red-600' : 'text-gray-800'
              }`}>{k.value ?? '—'}</div>
              <div className="text-xs text-gray-500 mt-1 leading-tight">{k.label}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">

          {/* Kanban */}
          <div className="lg:col-span-3">
            <h2 className="text-sm font-semibold text-gray-700 mb-3">Pipeline by Stage</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {STAGES.map(stage => (
                <div key={stage} className={`rounded-xl border p-3 ${STAGE_COLORS[stage]}`}>
                  <div className="text-xs font-bold mb-2 leading-tight">{stage}</div>
                  <div className="text-2xl font-bold mb-3">{byStage[stage]?.length || 0}</div>
                  <div className="space-y-2">
                    {(byStage[stage] || []).slice(0, 4).map(t => (
                      <div key={t.id}
                        onClick={() => navigate(`/tenders/${t.id}`)}
                        className="bg-white bg-opacity-70 rounded-lg p-2 cursor-pointer hover:bg-opacity-100 transition-all shadow-sm">
                        <div className="font-mono text-xs font-semibold truncate">{t.tender_ref}</div>
                        <div className="text-xs text-gray-600 truncate mt-0.5">{t.title}</div>
                        <div className="flex items-center gap-1 mt-1">
                          <div className="flex-1 bg-gray-200 rounded-full h-1">
                            <div className="bg-blue-500 h-1 rounded-full"
                              style={{ width: `${t.pct_complete || 0}%` }} />
                          </div>
                          <span className="text-xs text-gray-400">{t.pct_complete || 0}%</span>
                        </div>
                        {t.bid_bond_alert ? <div className="text-xs text-red-500 mt-1">🔴 Bid Bond</div> : null}
                      </div>
                    ))}
                    {(byStage[stage] || []).length > 4 && (
                      <div className="text-xs text-center opacity-60">
                        +{byStage[stage].length - 4} more
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Alerts Panel */}
          <div>
            <h2 className="text-sm font-semibold text-gray-700 mb-3">
              Active Alerts
              {alerts.length > 0 && (
                <span className="ml-2 bg-red-500 text-white text-xs px-2 py-0.5 rounded-full">{alerts.length}</span>
              )}
            </h2>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {alerts.length === 0 ? (
                <div className="bg-white rounded-xl p-4 text-sm text-gray-400 text-center">
                  ✅ No active alerts
                </div>
              ) : alerts.map(a => (
                <div key={a.id}
                  onClick={() => navigate(`/tenders/${a.id}`)}
                  className="bg-white rounded-xl p-3 shadow-sm border-l-4 border-red-400 cursor-pointer hover:shadow-md transition-shadow">
                  <div className="font-mono text-xs text-blue-700 font-semibold">{a.tender_ref}</div>
                  <div className="text-xs text-gray-600 truncate mt-0.5">{a.title}</div>
                  {a.bid_bond_alert_type && (
                    <div className={`text-xs mt-1 font-medium ${
                      a.bid_bond_alert_type === 'BID_BOND_CRITICAL' ? 'text-red-600' : 'text-orange-500'
                    }`}>
                      {a.bid_bond_alert_type === 'BID_BOND_CRITICAL' ? '🔴' : '🟡'} Bid Bond: {a.bid_bond_expiry_date}
                    </div>
                  )}
                  {a.contract_alert_type && (
                    <div className="text-xs mt-1 font-medium text-red-600">
                      🔴 Contract expires: {a.contract_expiry_date}
                    </div>
                  )}
                  {a.assigned_name && (
                    <div className="text-xs text-gray-400 mt-1">{a.assigned_name}</div>
                  )}
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}