import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import Card from '../components/ui/Card';
import Badge from '../components/ui/Badge';

const STAGE_CONFIG = {
  '1 Tender preparation':   { color: 'primary', label: 'Préparation' },
  '2 Tender issue':         { color: 'secondary', label: 'Émission' },
  '3 Technical evaluation': { color: 'warning', label: 'Eval. Tech' },
  '4 Commercial evaluation':{ color: 'warning', label: 'Eval. Comm' },
  '5 Contract Finalization':{ color: 'primary', label: 'Finalisation' },
  '6 SIGNED':               { color: 'success', label: 'Signé' },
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

  const fetchAll = useCallback(async () => {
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
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const byStage = STAGES.reduce((acc, s) => {
    acc[s] = tenders.filter(t => t.tender_stage === s && !t.is_cancelled);
    return acc;
  }, {});

  if (loading) return (
    <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
      <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
    </div>
  );

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-display font-bold">Tableau de bord</h1>
        <div className="text-sm text-text-muted">Mise à jour en temps réel</div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
        {[
          { label: 'Actifs',           value: stats.total_active,    color: 'primary' },
          { label: 'Préparation',      value: stats.preparation,     color: 'secondary' },
          { label: 'Évaluation',       value: stats.in_evaluation,   color: 'warning' },
          { label: 'Contractuel',      value: stats.contract_phase,  color: 'primary' },
          { label: 'Signés',           value: stats.signed,          color: 'success' },
          { label: 'Annulés',          value: stats.cancelled,       color: 'text-muted' },
          { label: 'Alertes Caution',  value: stats.bid_bond_alerts, color: 'danger' },
          { label: 'Alertes Contrat',  value: stats.contract_alerts, color: 'danger' },
        ].map(k => (
          <Card key={k.label} className="p-4 flex flex-col justify-between group hover:border-primary/30 transition-colors">
            <div className={`text-2xl font-display font-bold ${
              k.color === 'danger' ? 'text-danger' :
              k.color === 'primary' ? 'text-primary' :
              k.color === 'success' ? 'text-success' :
              k.color === 'warning' ? 'text-warning' :
              k.color === 'secondary' ? 'text-secondary' : 'text-text-muted'
            }`}>{k.value ?? '—'}</div>
            <div className="text-[10px] uppercase tracking-wider text-text-muted font-bold mt-2 leading-tight">{k.label}</div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Kanban */}
        <div className="lg:col-span-3 space-y-4">
          <h2 className="text-lg font-display font-semibold">Pipeline par étape</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {STAGES.map(stage => (
              <Card key={stage} className="p-4 bg-sidebar/50 border-white/5">
                <div className="flex items-center justify-between mb-4">
                  <Badge variant={STAGE_CONFIG[stage].color}>{STAGE_CONFIG[stage].label}</Badge>
                  <span className="text-xl font-display font-bold text-text-main">{byStage[stage]?.length || 0}</span>
                </div>
                <div className="space-y-3">
                  {(byStage[stage] || []).slice(0, 3).map(t => (
                    <div key={t.id}
                      onClick={() => navigate(`/tenders/${t.id}`)}
                      className="bg-card hover:bg-white/5 border border-white/5 rounded-xl p-3 cursor-pointer transition-all">
                      <div className="font-mono text-[10px] text-primary font-bold mb-1">{t.tender_ref}</div>
                      <div className="text-xs text-text-main truncate font-medium">{t.title}</div>
                      <div className="flex items-center gap-2 mt-3">
                        <div className="flex-1 bg-background rounded-full h-1">
                          <div className="bg-primary h-1 rounded-full shadow-[0_0_8px_rgba(75,228,228,0.5)]"
                            style={{ width: `${t.pct_complete || 0}%` }} />
                        </div>
                        <span className="text-[10px] text-text-muted font-bold">{t.pct_complete || 0}%</span>
                      </div>
                      {t.bid_bond_alert && <div className="text-[10px] text-danger font-bold mt-2 uppercase tracking-tighter">⚠️ Alerte Caution</div>}
                    </div>
                  ))}
                  {(byStage[stage] || []).length > 3 && (
                    <div className="text-[10px] text-center text-text-muted font-bold py-1">
                      + {byStage[stage].length - 3} supplémentaires
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>

        {/* Alerts Panel */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-display font-semibold">Alertes actives</h2>
            {alerts.length > 0 && (
              <span className="bg-danger text-white text-[10px] px-2 py-0.5 rounded-full font-bold animate-pulse">{alerts.length}</span>
            )}
          </div>
          <div className="space-y-3">
            {alerts.length === 0 ? (
              <Card className="p-6 text-center border-dashed border-white/10">
                <div className="text-success mb-2 text-xl">✓</div>
                <div className="text-xs text-text-muted">Aucune alerte active</div>
              </Card>
            ) : alerts.map(a => (
              <Card key={a.id}
                onClick={() => navigate(`/tenders/${a.id}`)}
                className="p-3 border-l-4 border-l-danger bg-danger/5 hover:bg-danger/10 transition-colors cursor-pointer group">
                <div className="font-mono text-[10px] text-primary font-bold">{a.tender_ref}</div>
                <div className="text-xs text-text-main truncate font-medium mt-1">{a.title}</div>
                {a.bid_bond_alert_type && (
                  <div className={`text-[10px] mt-2 font-bold uppercase tracking-tighter ${
                    a.bid_bond_alert_type === 'BID_BOND_CRITICAL' ? 'text-danger' : 'text-warning'
                  }`}>
                    Caution: {a.bid_bond_expiry_date}
                  </div>
                )}
                {a.contract_alert_type && (
                  <div className="text-[10px] mt-1 font-bold text-danger uppercase tracking-tighter">
                    Contrat: {a.contract_expiry_date}
                  </div>
                )}
                <div className="text-[10px] text-text-muted mt-2 font-bold group-hover:text-text-main transition-colors">{a.assigned_name}</div>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
