import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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

const STAGE_STEPS = [
  { id: 1, label: 'Preparation', value: '1 Tender preparation', icon: '📝' },
  { id: 2, label: 'Issuance & Bidders', value: '2 Tender issue', icon: '📢' },
  { id: 3, label: 'Technical Evaluation', value: '3 Technical evaluation', icon: '⚙️' },
  { id: 4, label: 'Commercial Evaluation', value: '4 Commercial evaluation', icon: '⚖️' },
  { id: 5, label: 'Award & Contract', value: '5 Contract Finalization', icon: '🤝' },
  { id: 6, label: 'SIGNED / Closed', value: '6 SIGNED', icon: '🖊️' }
];

const DEPTS = ['SIE', 'EP', 'MN', 'TEC', 'ITD', 'FIN', 'HSE', 'PRJ', 'SCM', 'SSF', 'DRL', 'HR', 'CPD'];

export default function TenderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  
  const [tender, setTender] = useState(null);
  const [steps, setSteps] = useState([]);
  const [comments, setComments] = useState([]);
  const [bidders, setBidders] = useState([]);
  const [clarifications, setClarifications] = useState([]);
  const [extensions, setExtensions] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [form, setForm] = useState(null);
  const [activeStageId, setActiveStageId] = useState(1);
  const [showExtModal, setShowExtModal] = useState(false);
  const [extForm, setExtForm] = useState({ request_date: '', nb_bidders_requesting: 0, days_requested: '', notes: '' });

  // Stage 3 new clarification form state
  const [showAddClar, setShowAddClar] = useState(false);
  const [clarForm, setClarForm] = useState({ bidder_id: '', received_date: '', question: '', deadline: '', closed: 0 });

  // Stage 2 new bidder form state
  const [showAddBidder, setShowAddBidder] = useState(false);
  const [bidderForm, setBidderForm] = useState({ company_name: '', rc_number: '', rc_valid: null });

  const canEdit = ['ADMIN', 'HEAD', 'CONTRACT_ENGINEER'].includes(user?.role);
  const isOwn = tender?.assigned_to === user?.id;
  const canEditTender = user?.role === 'ADMIN' || user?.role === 'HEAD' || (user?.role === 'CONTRACT_ENGINEER' && isOwn);

  useEffect(() => {
    const link = document.createElement('link');
    link.href = 'https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800&display=swap';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    fetchAll();
  }, [id]);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [t, s, c, b, cl, ext, u] = await Promise.all([
        axios.get(`/api/tenders/${id}`),
        axios.get(`/api/tenders/${id}/steps`),
        axios.get(`/api/tenders/${id}/comments`),
        axios.get(`/api/tenders/${id}/bidders`),
        axios.get(`/api/tenders/${id}/clarifications`),
        axios.get(`/api/tenders/${id}/extensions`),
        user?.role === 'ADMIN' || user?.role === 'CPD_MANAGER'
          ? axios.get('/api/users')
          : Promise.resolve({ data: [] })
      ]);
      
      setTender(t.data);
      setForm(t.data);
      setSteps(s.data);
      setComments(c.data);
      setBidders(b.data);
      setClarifications(cl.data);
      setExtensions(ext.data);
      setUsers(u.data);

      // Set active stage in stepper to the tender's current stage
      const stageIdx = getStageId(t.data.tender_stage);
      setActiveStageId(stageIdx);
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  };

  const getStageId = (stageStr) => {
    if (stageStr?.includes('6')) return 6;
    if (stageStr?.includes('5')) return 5;
    if (stageStr?.includes('4')) return 4;
    if (stageStr?.includes('3')) return 3;
    if (stageStr?.includes('2')) return 2;
    return 1;
  };

  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const saveTender = async (overrideForm = null) => {
    setSaving(true);
    try {
      await axios.put(`/api/tenders/${id}`, overrideForm || form);
      await fetchAll();
    } catch (e) {
      alert(e.response?.data?.error || 'Error saving tender');
    }
    setSaving(false);
  };

  const updateStep = async (code, status, notes) => {
    try {
      await axios.put(`/api/tenders/${id}/steps/${code}`, { status, notes });
      setSteps(steps.map(s => s.step_code === code ? { ...s, status, notes } : s));
    } catch (e) {
      alert('Error updating process step');
    }
  };

  const cycleStatus = (current) => {
    const cycle = [null, 'O', 'F'];
    const idx = cycle.indexOf(current);
    return cycle[(idx + 1) % cycle.length];
  };

  const sendComment = async () => {
    if (!newComment.trim()) return;
    await axios.post(`/api/tenders/${id}/comments`, { comment: newComment });
    setNewComment('');
    const res = await axios.get(`/api/tenders/${id}/comments`);
    setComments(res.data);
  };

  // Helper for real-time approval level
  const calcApprovalLevel = (mode, usd) => {
    if (!usd) return '—';
    const val = parseFloat(usd);
    if (mode === 'SS') {
      if (val <= 50000) return 'COGD';
      if (val <= 150000) return 'TC';
      return 'MC';
    } else {
      if (val <= 100000) return 'COGD';
      if (val <= 2000000) return 'TC';
      return 'MC';
    }
  };

  // MC Requirement Check
  const getLowestQualifiedOffer = () => {
    const qualified = bidders.filter(b => 
      b.offer_submitted === 1 && 
      (b.technical_score === null || b.technical_score >= 70) && 
      (b.financial_score === null || b.financial_score >= 5) &&
      b.commercial_offer_amount !== null
    );
    if (!qualified.length) return null;
    return Math.min(...qualified.map(b => b.commercial_offer_amount));
  };

  const hasMCRequirement = () => {
    if (!tender) return false;
    const initialLevel = calcApprovalLevel(form?.tender_mode_code || tender.tender_mode_code, form?.cost_estimate_usd || tender.cost_estimate_usd);
    if (initialLevel === 'MC') return true;

    const lowest = getLowestQualifiedOffer();
    if (lowest && lowest >= 2000000) return true;

    return false;
  };

  const isMCLocked = () => {
    if (!hasMCRequirement()) return false;
    // Check steps CET_10, CET_11, CET_12
    const mcSteps = steps.filter(s => ['CET_10', 'CET_11', 'CET_12'].includes(s.step_code));
    if (!mcSteps.length) return false;
    return mcSteps.some(s => s.status !== 'F');
  };

  // Stage transition validation & execution
  const advanceStage = async (nextStageName) => {
    // Validations
    const currentIdx = getStageId(tender.tender_stage);
    
    if (currentIdx === 2) {
      // Must have at least 1 bidder with offer_submitted = 1
      const submittedBidders = bidders.filter(b => b.offer_submitted === 1);
      if (submittedBidders.length === 0) {
        alert("Au moins un fournisseur avec [Submitted Offer = OUI] est requis pour passer à l'évaluation technique.");
        return;
      }
    }

    if (currentIdx === 3) {
      // TER must be signed by authority
      if (form.ter_validation_status !== 'APPROVED_AUTHORITY') {
        alert("Le rapport TER doit être finalisé et signé par l'autorité compétente (Co-GD / Committee) avant d'avancer.");
        return;
      }
    }

    const updatedForm = { ...form, tender_stage: nextStageName };
    await saveTender(updatedForm);
  };

  // Stage 2 Relaunch Bis handler
  const handleRelaunchBis = async () => {
    if (!window.confirm("Êtes-vous sûr de vouloir déclarer ce dossier infructueux et le relancer en Bis ? Cela créera une nouvelle fiche Tender.")) return;
    try {
      const res = await axios.post(`/api/tenders/${id}/relance-bis`);
      alert("Tender relancé avec succès. Redirection vers le nouveau cycle.");
      navigate(`/tenders/${res.data.new_tender_id}`);
    } catch (e) {
      alert(e.response?.data?.error || "Erreur lors de la relance");
    }
  };

  // Stage 2 Switch to Single Source
  const handleSwitchToSingleSource = async () => {
    if (!window.confirm("Déclarer infructueux et basculer ce dossier en mode de passation de gré à gré (Single Source) ?")) return;
    const updated = {
      ...form,
      tender_mode_code: 'SS',
      infructueux: 1,
      infructueux_outcome: 'SINGLE_SOURCE',
      manual_status: 'Switched to Single Source'
    };
    setForm(updated);
    await saveTender(updated);
    alert("Dossier basculé en Single Source avec succès.");
  };

  // Stage 2 Cancel Tender
  const handleCancelTender = async () => {
    const reason = window.prompt("Veuillez saisir le motif d'annulation :");
    if (reason === null) return; // Prompt cancelled
    const updated = {
      ...form,
      is_cancelled: 1,
      cancel_reason: reason,
      manual_status: 'CANCELLED'
    };
    setForm(updated);
    await saveTender(updated);
    alert("Tender annulé.");
  };

  // Stage 2 Add Bidder
  const handleAddBidder = async () => {
    if (!bidderForm.company_name) return;
    try {
      await axios.post(`/api/tenders/${id}/bidders`, bidderForm);
      const res = await axios.get(`/api/tenders/${id}/bidders`);
      setBidders(res.data);
      setShowAddBidder(false);
      setBidderForm({ company_name: '', rc_number: '', rc_valid: null });
    } catch (e) {
      alert("Erreur lors de l'ajout du soumissionnaire");
    }
  };

  // Stage 2 Toggle Bidder checkbox funnel
  const saveBidderFunnel = async (bidder, field, value) => {
    let updatedBidder = { ...bidder, [field]: value };
    
    // Automatically set dates or reset subsequents if unchecked
    if (field === 'itb_requested') {
      updatedBidder.itb_requested = value ? new Date().toISOString().split('T')[0] : null;
      if (!value) {
        updatedBidder.rc_valid = null;
        updatedBidder.confirmed_participation = 0;
        updatedBidder.offer_submitted = 0;
        updatedBidder.offer_date = null;
      }
    } else if (field === 'rc_valid') {
      updatedBidder.rc_valid = value;
      if (value !== 1) {
        updatedBidder.confirmed_participation = 0;
        updatedBidder.offer_submitted = 0;
        updatedBidder.offer_date = null;
      }
    } else if (field === 'confirmed_participation') {
      updatedBidder.confirmed_participation = value ? 1 : 0;
      if (!value) {
        updatedBidder.offer_submitted = 0;
        updatedBidder.offer_date = null;
      }
    } else if (field === 'offer_submitted') {
      updatedBidder.offer_submitted = value ? 1 : 0;
      updatedBidder.offer_date = value ? new Date().toISOString().split('T')[0] : null;
    }

    try {
      await axios.put(`/api/tenders/${id}/bidders/${bidder.id}`, updatedBidder);
      const res = await axios.get(`/api/tenders/${id}/bidders`);
      setBidders(res.data);
    } catch (e) {
      alert("Erreur lors de la mise à jour");
    }
  };

  // Stage 2 Delete Bidder
  const handleDeleteBidder = async (bidderId) => {
    if (!window.confirm("Supprimer ce soumissionnaire ?")) return;
    try {
      await axios.delete(`/api/tenders/${id}/bidders/${bidderId}`);
      const res = await axios.get(`/api/tenders/${id}/bidders`);
      setBidders(res.data);
    } catch (e) {
      alert("Erreur lors de la suppression");
    }
  };

  // Stage 3 Bidder evaluations save
  const handleSaveBidderEval = async (bidder) => {
    try {
      await axios.put(`/api/tenders/${id}/bidders/${bidder.id}`, bidder);
      alert("Évaluation du fournisseur sauvegardée.");
      await fetchAll();
    } catch (e) {
      alert("Erreur lors de la sauvegarde.");
    }
  };

  // Stage 3 Clarification alert validator
  const isClarificationAlert = (c) => {
    if (c.closed || c.ud_response) return false;
    if (!c.deadline) return false;
    const deadlineDate = new Date(c.deadline);
    // Set warning to 1 day before at 15:00
    const alertTime = new Date(deadlineDate.getTime() - 24 * 60 * 60 * 1000);
    alertTime.setHours(15, 0, 0, 0);
    return new Date() >= alertTime;
  };

  // Stage 3 Add Clarification
  const handleAddClarification = async () => {
    if (!clarForm.question || !clarForm.received_date) return;
    try {
      await axios.post(`/api/tenders/${id}/clarifications`, { ...clarForm, phase: 'TET' });
      const res = await axios.get(`/api/tenders/${id}/clarifications`);
      setClarifications(res.data);
      setShowAddClar(false);
      setClarForm({ bidder_id: '', received_date: '', question: '', deadline: '', closed: 0 });
    } catch (e) {
      alert("Erreur lors de l'ajout de la clarification");
    }
  };

  // Stage 3 Update Clarification Response
  const handleUpdateClarification = async (clar) => {
    try {
      await axios.put(`/api/tenders/${id}/clarifications/${clar.id}`, clar);
      alert("Clarification mise à jour.");
      const res = await axios.get(`/api/tenders/${id}/clarifications`);
      setClarifications(res.data);
    } catch (e) {
      alert("Erreur");
    }
  };

  // Stage 5 Bid Extensions Modal Submit
  const handleAddExtension = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`/api/tenders/${id}/extensions`, extForm);
      setShowExtModal(false);
      setExtForm({ request_date: '', nb_bidders_requesting: 0, days_requested: '', notes: '' });
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.error || "Error adding extension");
    }
  };

  if (loading) return <div className="flex items-center justify-center h-screen text-slate-400 font-sans">Chargement...</div>;
  if (!tender) return <div className="flex items-center justify-center h-screen text-slate-400 font-sans">Tender introuvable</div>;

  const pct = tender.pct_complete || 0;
  const currentStageIdx = getStageId(tender.tender_stage);
  
  // Dynamic filter for Stage 4 Commercial candidates
  // Seuls les fournisseurs ayant obtenu PASS (tech_qualified = 1 / technical_score >= 70)
  // ET un score financier >= 5 s'affichent pour la saisie des offres commerciales.
  const commercialBidders = bidders.filter(b => 
    b.offer_submitted === 1 &&
    b.technical_score >= 70 &&
    b.financial_score >= 5
  ).map(b => ({
    ...b,
    // Provide display calculations
    rank: 0 
  }));

  // Rank calculation for Stage 4
  const sortedCommercialBidders = [...commercialBidders]
    .filter(b => b.commercial_offer_amount !== null && b.commercial_offer_amount > 0)
    .sort((a, b) => a.commercial_offer_amount - b.commercial_offer_amount);

  const getBidderRank = (bidderId) => {
    const index = sortedCommercialBidders.findIndex(b => b.id === bidderId);
    if (index === -1) return '—';
    return index + 1;
  };

  const getRankSuffix = (rank) => {
    if (rank === 1) return '1er (Moins Disant)';
    return `${rank}ème`;
  };

  // Stage 5 dynamic calculations
  const winningBidder = sortedCommercialBidders[0] || null;
  const initialOfferAmount = winningBidder ? winningBidder.commercial_offer_amount : 0;
  const discountRate = form?.discount_rate || 0;
  const finalContractAmount = initialOfferAmount * (1 - discountRate / 100);

  // Group steps by phase for process checklists
  const groupedSteps = steps.reduce((acc, s) => {
    if (!acc[s.phase]) acc[s.phase] = { label: s.phase_label, steps: [] };
    acc[s.phase].steps.push(s);
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-sans" style={{ fontFamily: "'Outfit', sans-serif" }}>
      
      {/* GLOBAL HEADER */}
      <header className="sticky top-0 z-50 bg-slate-950/80 backdrop-blur-md border-b border-slate-800 shadow-lg px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <button 
                onClick={() => navigate('/')} 
                className="text-indigo-400 hover:text-indigo-300 font-medium text-sm flex items-center gap-1 transition-all"
              >
                ← Back
              </button>
              <span className="text-slate-600">|</span>
              <span className="font-mono text-indigo-400 bg-indigo-950/50 px-3 py-0.5 rounded-full border border-indigo-800/60 text-xs font-semibold tracking-wide">
                {tender.tender_ref}
              </span>
              {tender.is_cancelled ? <span className="bg-red-500/20 text-red-400 border border-red-900/50 text-xs px-2.5 py-0.5 rounded-full font-medium">ANNULÉ</span> : null}
              {tender.infructueux ? <span className="bg-amber-500/20 text-amber-400 border border-amber-900/50 text-xs px-2.5 py-0.5 rounded-full font-medium">INFRUCTUEUX</span> : null}
              {tender.is_renewal ? <span className="bg-purple-500/20 text-purple-400 border border-purple-900/50 text-xs px-2.5 py-0.5 rounded-full font-medium">RENOUVELLEMENT</span> : null}
            </div>
            
            <h1 className="text-2xl font-bold tracking-tight text-white">{tender.title}</h1>
            
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="bg-slate-800 text-slate-300 px-2.5 py-0.5 rounded font-medium border border-slate-700/50">{tender.department}</span>
              <span className="bg-blue-950/40 text-blue-400 px-2.5 py-0.5 rounded font-medium border border-blue-900/40">{form?.tender_mode_code || tender.tender_mode_code}</span>
              <span className="bg-indigo-950/40 text-indigo-400 px-2.5 py-0.5 rounded font-medium border border-indigo-900/40">
                Seuil: {calcApprovalLevel(form?.tender_mode_code || tender.tender_mode_code, form?.cost_estimate_usd || tender.cost_estimate_usd)}
              </span>
              <span className="text-slate-400 font-medium">Stage Actuel: {tender.tender_stage}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 bg-slate-900/80 p-3 rounded-xl border border-slate-800">
            <div className="text-right">
              <div className="text-xs text-slate-400">Progression</div>
              <div className="text-2xl font-black text-indigo-400">{pct}%</div>
            </div>
            <div className="w-24 bg-slate-800 rounded-full h-3 overflow-hidden border border-slate-700">
              <div 
                className={`h-full rounded-full transition-all duration-500 ${pct >= 100 ? 'bg-green-400 shadow-[0_0_8px_#4ade80]' : pct >= 50 ? 'bg-indigo-400 shadow-[0_0_8px_#818cf8]' : 'bg-amber-400 shadow-[0_0_8px_#fbbf24]'}`}
                style={{ width: `${pct}%` }} 
              />
            </div>
          </div>

        </div>

        {/* CPD Instructions Banner in Header */}
        {comments.some(c => c.is_instruction) && (
          <div className="max-w-7xl mx-auto mt-4 bg-amber-950/40 border border-amber-900/40 rounded-xl p-3.5 flex items-start gap-3 shadow-inner">
            <span className="text-amber-400 text-xl leading-none">⚠️</span>
            <div className="space-y-1">
              <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">Instructions CPD Manager</div>
              <div className="space-y-1 max-h-20 overflow-y-auto pr-2">
                {comments.filter(c => c.is_instruction).map(c => (
                  <p key={c.id} className="text-sm text-amber-200">
                    · {c.comment} <span className="text-xs text-amber-400/70">({c.full_name} - {c.created_at?.slice(0, 10)})</span>
                  </p>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8 space-y-8">

        {/* CHRONOLOGICAL STAGE STEPPER */}
        <section className="bg-slate-950 border border-slate-800/80 rounded-2xl p-6 shadow-xl">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {STAGE_STEPS.map((step) => {
              const isCurrent = getStageId(tender.tender_stage) === step.id;
              const isPast = getStageId(tender.tender_stage) > step.id;
              const isViewed = activeStageId === step.id;

              return (
                <button
                  key={step.id}
                  onClick={() => setActiveStageId(step.id)}
                  className={`relative flex flex-col items-center p-3 rounded-xl border text-center transition-all duration-300
                    ${isViewed 
                      ? 'bg-indigo-950/40 border-indigo-500 shadow-[0_0_12px_rgba(99,102,241,0.15)] text-white' 
                      : 'bg-slate-900/40 border-slate-800 hover:border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-lg">{step.icon}</span>
                    <span className="text-xs font-semibold text-slate-500">Stage {step.id}</span>
                  </div>
                  
                  <div className="text-sm font-bold truncate max-w-full">{step.label}</div>

                  {/* Indicators */}
                  <div className="absolute top-2 right-2 flex gap-1">
                    {isCurrent && (
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-sky-500"></span>
                      </span>
                    )}
                    {isPast && (
                      <span className="text-green-400 text-xs font-bold">✓</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* MAIN PANEL CONTENT */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          
          <section className="lg:col-span-2 space-y-6">
            
            {/* STAGE 1: PREPARATION PANEL */}
            {activeStageId === 1 && form && (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
                <div className="border-b border-slate-800 pb-4">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span>Stage 1 : Preparation & Cahier des charges</span>
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Configurez l'estimation interne budgetaire et définissez le circuit d'approbation théorique.</p>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Titre du Tender</label>
                      <input 
                        value={form.title || ''} 
                        onChange={e => setF('title', e.target.value)}
                        disabled={!canEditTender}
                        className="w-full bg-slate-900 border border-slate-800 hover:border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 text-sm text-white transition-all disabled:opacity-50" 
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Département émetteur</label>
                      <select 
                        value={form.department || ''} 
                        onChange={e => setF('department', e.target.value)}
                        disabled={!canEditTender}
                        className="w-full bg-slate-900 border border-slate-800 hover:border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 text-sm text-white transition-all disabled:opacity-50"
                      >
                        {DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Mode de Passation</label>
                      <select 
                        value={form.tender_mode_code || ''} 
                        onChange={e => setF('tender_mode_code', e.target.value)}
                        disabled={!canEditTender}
                        className="w-full bg-slate-900 border border-slate-800 hover:border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 text-sm text-white transition-all disabled:opacity-50"
                      >
                        <option value="SS">Single Source (Gré à Gré)</option>
                        <option value="LCT">Limited Competitive Tender (LCT)</option>
                        <option value="ONT">Open National Tender (ONT)</option>
                        <option value="ONIT">Open National & International Tender (ONIT)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Niveau d'approbation théorique</label>
                      <div className="bg-slate-900/60 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-indigo-400 font-bold">
                        {calcApprovalLevel(form.tender_mode_code, form.cost_estimate_usd)} (Calculé automatiquement)
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Internal Cost Estimate (USD)</label>
                      <input 
                        type="number" 
                        value={form.cost_estimate_usd || ''} 
                        onChange={e => setF('cost_estimate_usd', e.target.value)}
                        disabled={!canEditTender}
                        className="w-full bg-slate-900 border border-slate-800 hover:border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 text-sm text-white transition-all disabled:opacity-50 font-semibold text-emerald-400" 
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Internal Cost Estimate (DZD)</label>
                      <input 
                        type="number" 
                        value={form.cost_estimate_dzd || ''} 
                        onChange={e => setF('cost_estimate_dzd', e.target.value)}
                        disabled={!canEditTender}
                        className="w-full bg-slate-900 border border-slate-800 hover:border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 text-sm text-white transition-all disabled:opacity-50" 
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-6 bg-slate-900/30 p-4 rounded-xl border border-slate-800/80">
                    <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer select-none">
                      <input 
                        type="checkbox" 
                        checked={form.is_renewal === 1}
                        onChange={e => setF('is_renewal', e.target.checked ? 1 : 0)}
                        disabled={!canEditTender} 
                        className="rounded bg-slate-950 border-slate-800 text-indigo-600 focus:ring-indigo-500" 
                      />
                      Dossier de renouvellement
                    </label>
                  </div>

                  {(user?.role === 'ADMIN' || user?.role === 'CPD_MANAGER') && (
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Ingénieur Contrat Assigné</label>
                      <select 
                        value={form.assigned_to || ''} 
                        onChange={e => setF('assigned_to', e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 hover:border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 text-sm text-white transition-all"
                      >
                        <option value="">Non assigné</option>
                        {users.filter(u => ['CONTRACT_ENGINEER', 'HEAD'].includes(u.role)).map(u => (
                          <option key={u.id} value={u.id}>{u.full_name} ({u.role})</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex gap-4 pt-4 border-t border-slate-800">
                    {canEditTender && (
                      <>
                        <button 
                          onClick={() => saveTender()} 
                          disabled={saving}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                        </button>
                        {currentStageIdx === 1 && (
                          <button 
                            onClick={() => advanceStage('2 Tender issue')}
                            className="bg-green-600 hover:bg-green-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                          >
                            Valider & Passer à la publication ➔
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* CS / IR steps listing */}
                <div className="pt-6 border-t border-slate-800">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-3">Check-list du Cahier des Charges / Recommandation</h3>
                  <div className="space-y-1">
                    {steps.filter(s => s.phase === (form.tender_mode_code === 'SS' ? 'IR' : 'CS_ITB')).map(step => (
                      <StepRow 
                        key={step.step_code} 
                        step={step}
                        canEdit={canEditTender && step.status !== 'N/A'}
                        onUpdate={updateStep}
                        onCycle={() => {
                          if (!canEditTender || step.status === 'N/A') return;
                          updateStep(step.step_code, cycleStatus(step.status), step.notes);
                        }}
                      />
                    ))}
                  </div>
                </div>

              </div>
            )}

            {/* STAGE 2: ISSUANCE & BIDDERS FUNNEL */}
            {activeStageId === 2 && form && (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
                <div className="border-b border-slate-800 pb-4 flex justify-between items-start">
                  <div>
                    <h2 className="text-xl font-bold text-white">Stage 2 : Publication (Issuance) & Entonnoir des Bidders</h2>
                    <p className="text-sm text-slate-400 mt-1">Saisie de publication et suivi de la participation des soumissionnaires.</p>
                  </div>
                </div>

                {/* BAOSEM inputs */}
                {['ONT', 'ONIT'].includes(form.tender_mode_code) && (
                  <div className="bg-slate-900/40 p-4 rounded-xl border border-slate-800 space-y-4">
                    <h3 className="text-sm font-bold text-indigo-400 uppercase tracking-wider">Informations Publication BAOSEM</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Numéro de publication BAOSEM</label>
                        <input 
                          value={form.baosem_number || ''} 
                          onChange={e => setF('baosem_number', e.target.value)}
                          disabled={!canEditTender}
                          placeholder="Ex: N° 1928/BAOSEM"
                          className="w-full bg-slate-900 border border-slate-800 hover:border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 text-sm text-white transition-all disabled:opacity-50" 
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Date de Publication</label>
                        <input 
                          type="date" 
                          value={form.baosem_pub_date || ''} 
                          onChange={e => setF('baosem_pub_date', e.target.value)}
                          disabled={!canEditTender}
                          className="w-full bg-slate-900 border border-slate-800 hover:border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 text-sm text-white transition-all disabled:opacity-50" 
                        />
                      </div>
                    </div>

                    {form.baosem_pub_date && (
                      <div className="bg-indigo-950/40 border border-indigo-900/40 rounded-xl p-4 flex justify-between items-center">
                        <div>
                          <div className="text-xs text-indigo-400 uppercase font-semibold">Calcul automatique de clôture</div>
                          <div className="text-lg font-bold text-white mt-0.5">
                            {(() => {
                              const d = new Date(form.baosem_pub_date);
                              d.setDate(d.getDate() + parseInt(form.baosem_delay_days || 45));
                              return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
                            })()}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">Date de publication + {form.baosem_delay_days || 45} jours</div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Bidders Funnel Module */}
                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">Le Funnel des Soumissionnaires ({bidders.length})</h3>
                    {canEditTender && (
                      <button 
                        onClick={() => setShowAddBidder(!showAddBidder)}
                        className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg transition-colors font-semibold"
                      >
                        + Ajouter un Soumissionnaire
                      </button>
                    )}
                  </div>

                  {showAddBidder && (
                    <div className="bg-slate-900/60 rounded-xl p-4 border border-slate-800 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input 
                          placeholder="Nom de la compagnie *" 
                          value={bidderForm.company_name} 
                          onChange={e => setBidderForm(f => ({ ...f, company_name: e.target.value }))}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white" 
                        />
                        <input 
                          placeholder="Numéro RC" 
                          value={bidderForm.rc_number || ''} 
                          onChange={e => setBidderForm(f => ({ ...f, rc_number: e.target.value }))}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white" 
                        />
                      </div>
                      <div className="flex gap-3">
                        <button onClick={handleAddBidder} className="bg-indigo-600 text-white text-xs px-4 py-2 rounded-lg font-bold">Ajouter</button>
                        <button onClick={() => setShowAddBidder(false)} className="text-xs text-slate-400">Annuler</button>
                      </div>
                    </div>
                  )}

                  {bidders.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">Aucun fournisseur ajouté pour le moment.</p>
                  ) : (
                    <div className="space-y-3">
                      {bidders.map(b => {
                        const isItbRequested = !!b.itb_requested;
                        const isRcCompliant = b.rc_valid === 1;
                        const isConfirmed = b.confirmed_participation === 1;
                        const isSubmitted = b.offer_submitted === 1;

                        return (
                          <div key={b.id} className="bg-slate-900/40 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                            
                            <div className="space-y-1">
                              <div className="font-bold text-white text-sm">{b.company_name}</div>
                              {b.rc_number && <div className="text-xs text-slate-500">RC: {b.rc_number}</div>}
                            </div>

                            <div className="flex flex-wrap gap-4 items-center">
                              
                              {/* Funnel sequence checkboxes */}
                              <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                                <input 
                                  type="checkbox"
                                  checked={isItbRequested}
                                  onChange={e => saveBidderFunnel(b, 'itb_requested', e.target.checked)}
                                  disabled={!canEditTender}
                                  className="rounded bg-slate-950 border-slate-800 text-indigo-600"
                                />
                                ITB Demandé
                              </label>

                              <div className="flex items-center gap-1">
                                <label className="text-xs text-slate-300">RC Conforme:</label>
                                <select
                                  value={b.rc_valid ?? ''}
                                  onChange={e => saveBidderFunnel(b, 'rc_valid', e.target.value === '' ? null : parseInt(e.target.value))}
                                  disabled={!canEditTender || !isItbRequested}
                                  className="bg-slate-950 border border-slate-800 rounded text-xs px-2 py-0.5 text-white disabled:opacity-50"
                                >
                                  <option value="">A vérifier</option>
                                  <option value="1">Oui (Conforme)</option>
                                  <option value="0">Non (Invalid)</option>
                                </select>
                              </div>

                              <label className={`flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer ${(!isItbRequested || b.rc_valid !== 1) ? 'opacity-50' : ''}`}>
                                <input 
                                  type="checkbox"
                                  checked={isConfirmed}
                                  onChange={e => saveBidderFunnel(b, 'confirmed_participation', e.target.checked)}
                                  disabled={!canEditTender || !isItbRequested || b.rc_valid !== 1}
                                  className="rounded bg-slate-950 border-slate-800 text-indigo-600"
                                />
                                Confirmé
                              </label>

                              <label className={`flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer ${(!isItbRequested || b.rc_valid !== 1 || !isConfirmed) ? 'opacity-50' : ''}`}>
                                <input 
                                  type="checkbox"
                                  checked={isSubmitted}
                                  onChange={e => saveBidderFunnel(b, 'offer_submitted', e.target.checked)}
                                  disabled={!canEditTender || !isItbRequested || b.rc_valid !== 1 || !isConfirmed}
                                  className="rounded bg-slate-950 border-slate-800 text-indigo-600"
                                />
                                Offre Déposée
                              </label>

                              {canEditTender && (
                                <button 
                                  onClick={() => handleDeleteBidder(b.id)}
                                  className="text-red-400 hover:text-red-300 text-xs font-medium ml-2"
                                >
                                  Supprimer
                                </button>
                              )}

                            </div>

                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Infructueux Handling Section */}
                {(() => {
                  const submittedOffersCount = bidders.filter(b => b.offer_submitted === 1).length;
                  const isInfructueuxThreshold = submittedOffersCount < 2 && submittedOffersCount > 0;
                  
                  if (!isInfructueuxThreshold) return null;

                  return (
                    <div className="bg-amber-950/40 border-2 border-amber-900/50 rounded-2xl p-5 space-y-4 shadow-md">
                      <div className="flex items-start gap-3">
                        <span className="text-2xl">⚠️</span>
                        <div>
                          <h3 className="text-base font-bold text-amber-300">Option Alerte : Cycle Infructueux Détecté</h3>
                          <p className="text-sm text-amber-200 mt-1">
                            Moins de 2 fournisseurs ont déposé une offre. Veuillez choisir l'une des options réglementaires ci-dessous :
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3 pt-2">
                        <button 
                          onClick={handleCancelTender}
                          className="bg-red-950/40 border border-red-800 hover:bg-red-900/30 text-red-200 text-xs px-4 py-2 rounded-xl font-bold cursor-pointer transition-colors"
                        >
                          Annuler le Tender (CANCELLED)
                        </button>
                        <button 
                          onClick={handleRelaunchBis}
                          className="bg-slate-900 hover:bg-slate-850 text-indigo-300 border border-indigo-900 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                        >
                          Relancer avec la référence "Bis"
                        </button>
                        <button 
                          onClick={handleSwitchToSingleSource}
                          className="bg-amber-900/40 border border-amber-800 hover:bg-amber-900/30 text-amber-200 text-xs px-4 py-2 rounded-xl font-bold cursor-pointer transition-colors"
                        >
                          Basculer en Single Source (Gré à gré)
                        </button>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex gap-4 pt-4 border-t border-slate-800">
                  {canEditTender && (
                    <>
                      <button 
                        onClick={() => saveTender()} 
                        disabled={saving}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                      </button>
                      {currentStageIdx === 2 && (
                        <button 
                          onClick={() => advanceStage('3 Technical evaluation')}
                          className="bg-green-600 hover:bg-green-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                        >
                          Clôturer et Passer à l'évaluation technique ➔
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Steps listing */}
                <div className="pt-6 border-t border-slate-800">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-3">Processus Publication & Bidding</h3>
                  <div className="space-y-1">
                    {steps.filter(s => ['ISSUANCE', 'BIDDING'].includes(s.phase)).map(step => (
                      <StepRow 
                        key={step.step_code} 
                        step={step}
                        canEdit={canEditTender && step.status !== 'N/A'}
                        onUpdate={updateStep}
                        onCycle={() => {
                          if (!canEditTender || step.status === 'N/A') return;
                          updateStep(step.step_code, cycleStatus(step.status), step.notes);
                        }}
                      />
                    ))}
                  </div>
                </div>

              </div>
            )}

            {/* STAGE 3: TECHNICAL EVALUATION (TER) */}
            {activeStageId === 3 && form && (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
                <div className="border-b border-slate-800 pb-4">
                  <h2 className="text-xl font-bold text-white">Stage 3 : Technical Bid Opening & Evaluation (TER)</h2>
                  <p className="text-sm text-slate-400 mt-1">Saisie des résultats d'évaluations techniques et financières.</p>
                </div>

                {/* Technical opening minute input */}
                <div className="bg-slate-900/60 p-4 rounded-xl border border-slate-800 space-y-3">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                    Rapport d'Ouverture Technique (Technical Bid Opening Minute) *
                  </label>
                  <input 
                    value={form.tech_bid_opening_minute || ''}
                    onChange={e => setF('tech_bid_opening_minute', e.target.value)}
                    disabled={!canEditTender}
                    placeholder="Référence / Nom du document requis pour déverrouiller"
                    className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-2.5 text-sm text-white"
                  />
                  {!form.tech_bid_opening_minute && (
                    <div className="text-xs text-amber-400 font-semibold mt-1">
                      🔒 Saisie obligatoire pour déverrouiller la grille d'évaluation ci-dessous.
                    </div>
                  )}
                </div>

                {/* Bidders Evaluation List */}
                <div className="space-y-4">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">Évaluations des Soumissionnaires Qualifiés</h3>
                  
                  {!form.tech_bid_opening_minute ? (
                    <div className="bg-slate-900/30 p-8 rounded-xl border border-slate-850 text-center text-slate-500 italic text-sm">
                      Veuillez renseigner le document d'ouverture technique pour accéder aux évaluations.
                    </div>
                  ) : bidders.filter(b => b.offer_submitted === 1).length === 0 ? (
                    <p className="text-xs text-slate-500 italic">Aucun fournisseur qualifié (offre soumise) disponible.</p>
                  ) : (
                    <div className="space-y-4">
                      {bidders.filter(b => b.offer_submitted === 1).map(b => {
                        const financialScoreVal = b.financial_score;
                        const techScoreVal = b.technical_score;

                        return (
                          <div key={b.id} className="bg-slate-900/30 border border-slate-800 rounded-2xl p-4 space-y-4">
                            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                              <div className="font-bold text-indigo-400 text-sm">{b.company_name}</div>
                              
                              {/* Dynamic Badges */}
                              <div className="flex gap-2">
                                {techScoreVal !== null && techScoreVal !== undefined && (
                                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${techScoreVal >= 70 ? 'bg-green-500/20 text-green-400 border-green-900/50' : 'bg-red-500/20 text-red-400 border-red-900/50'}`}>
                                    {techScoreVal >= 70 ? 'PASS' : 'FAIL'}
                                  </span>
                                )}
                                {financialScoreVal !== null && financialScoreVal !== undefined && (
                                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${financialScoreVal > 10 ? 'bg-green-500/20 text-green-400 border-green-900/50' : financialScoreVal >= 5 ? 'bg-amber-500/20 text-amber-400 border-amber-900/50' : 'bg-red-500/20 text-red-400 border-red-900/50'}`}>
                                    {financialScoreVal > 10 ? 'Low Risk' : financialScoreVal >= 5 ? 'Avg Risk' : 'High Risk'}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                              <div>
                                <label className="block text-xs text-slate-400 mb-1">Bid Bond (Caution)</label>
                                <select
                                  value={b.bid_bond_status || 'Not Submitted'}
                                  disabled={!canEditTender}
                                  onChange={e => {
                                    setBidders(bidders.map(item => item.id === b.id ? { ...item, bid_bond_status: e.target.value } : item));
                                  }}
                                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                                >
                                  <option value="Submitted">Submitted (Soumise)</option>
                                  <option value="Not Submitted">Not Submitted (Non Soumise)</option>
                                </select>
                                {b.bid_bond_status === 'Not Submitted' && (
                                  <div className="text-red-400 text-xs font-bold mt-1">⚠️ Caution non soumise (Anomaly)</div>
                                )}
                              </div>

                              <div>
                                <label className="block text-xs text-slate-400 mb-1">Financial Score X (0-20)</label>
                                <input
                                  type="number"
                                  value={b.financial_score ?? ''}
                                  disabled={!canEditTender}
                                  onChange={e => {
                                    setBidders(bidders.map(item => item.id === b.id ? { ...item, financial_score: e.target.value === '' ? null : parseFloat(e.target.value) } : item));
                                  }}
                                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-xs text-slate-400 mb-1">Technical Score (0-100)</label>
                                <input
                                  type="number"
                                  value={b.technical_score ?? ''}
                                  disabled={!canEditTender}
                                  onChange={e => {
                                    setBidders(bidders.map(item => item.id === b.id ? { ...item, technical_score: e.target.value === '' ? null : parseFloat(e.target.value) } : item));
                                  }}
                                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs text-slate-400 mb-1">Commentaires Évaluation</label>
                              <textarea
                                value={b.tech_evaluation_notes || ''}
                                disabled={!canEditTender}
                                onChange={e => {
                                    setBidders(bidders.map(item => item.id === b.id ? { ...item, tech_evaluation_notes: e.target.value } : item));
                                }}
                                rows={2}
                                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                              />
                            </div>

                            {canEditTender && (
                              <button 
                                onClick={() => handleSaveBidderEval(b)}
                                className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs px-4 py-1.5 rounded-lg font-bold cursor-pointer"
                              >
                                Sauvegarder évaluation
                              </button>
                            )}

                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Clarifications techniques Sub-Module */}
                <div className="space-y-4 pt-4 border-t border-slate-800">
                  <div className="flex justify-between items-center">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">Clarifications Techniques</h3>
                    {canEditTender && form.tech_bid_opening_minute && (
                      <button 
                        onClick={() => setShowAddClar(!showAddClar)}
                        className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg transition-colors font-bold"
                      >
                        + Ajouter clarification
                      </button>
                    )}
                  </div>

                  {showAddClar && (
                    <div className="bg-slate-900/60 p-4 border border-slate-800 rounded-xl space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <select 
                          value={clarForm.bidder_id} 
                          onChange={e => setClarForm(f => ({ ...f, bidder_id: e.target.value }))}
                          className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                        >
                          <option value="">Tous les soumissionnaires</option>
                          {bidders.filter(b => b.offer_submitted === 1).map(b => (
                            <option key={b.id} value={b.id}>{b.company_name}</option>
                          ))}
                        </select>
                        <input 
                          type="date"
                          placeholder="Reçu le"
                          value={clarForm.received_date} 
                          onChange={e => setClarForm(f => ({ ...f, received_date: e.target.value }))}
                          className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                        />
                        <input 
                          type="date"
                          placeholder="Deadline"
                          value={clarForm.deadline} 
                          onChange={e => setClarForm(f => ({ ...f, deadline: e.target.value }))}
                          className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                        />
                      </div>
                      <textarea 
                        placeholder="Description / Question de clarification *"
                        value={clarForm.question} 
                        onChange={e => setClarForm(f => ({ ...f, question: e.target.value }))}
                        rows={2} 
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                      />
                      <div className="flex gap-3">
                        <button onClick={handleAddClarification} className="bg-indigo-600 text-white text-xs px-4 py-2 rounded-lg font-bold">Ajouter</button>
                        <button onClick={() => setShowAddClar(false)} className="text-xs text-slate-400">Annuler</button>
                      </div>
                    </div>
                  )}

                  {clarifications.filter(c => c.phase === 'TET').length === 0 ? (
                    <p className="text-xs text-slate-500 italic">Aucune clarification technique enregistrée.</p>
                  ) : (
                    <div className="space-y-3">
                      {clarifications.filter(c => c.phase === 'TET').map(c => {
                        const isRed = isClarificationAlert(c);

                        return (
                          <div 
                            key={c.id} 
                            className={`rounded-xl border p-4 text-sm transition-all duration-300 ${isRed ? 'bg-red-950/20 border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.1)]' : 'bg-slate-900/40 border-slate-800'}`}
                          >
                            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-2">
                              <div>
                                <span className="text-xs text-slate-500 font-mono">Reçu le: {c.received_date}</span>
                                {c.bidder_name && <span className="text-xs text-indigo-400 font-bold ml-3">{c.bidder_name}</span>}
                              </div>
                              <div className="flex gap-2 items-center">
                                {c.deadline && <span className={`text-xs px-2 py-0.5 rounded font-mono ${isRed ? 'bg-red-500/20 text-red-400 border border-red-900/40' : 'bg-slate-800 text-slate-400'}`}>DL: {c.deadline}</span>}
                                <span className={`text-xs px-2 py-0.5 rounded font-bold ${c.closed ? 'bg-green-500/20 text-green-400' : 'bg-amber-500/20 text-amber-400'}`}>
                                  {c.closed ? '✓ Fermé' : 'Ouvert'}
                                </span>
                              </div>
                            </div>

                            <p className="text-slate-200 mt-1 font-semibold">{c.question}</p>
                            
                            {/* Inline reply edit */}
                            <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-2">
                              <input 
                                placeholder="Réponse technique..."
                                value={c.ud_response || ''}
                                disabled={!canEditTender}
                                onChange={e => {
                                  setClarifications(clarifications.map(item => item.id === c.id ? { ...item, ud_response: e.target.value } : item));
                                }}
                                className="w-full bg-slate-950 border border-slate-850 rounded-lg px-3 py-1.5 text-xs text-white"
                              />
                              <div className="flex items-center justify-between">
                                <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
                                  <input 
                                    type="checkbox"
                                    checked={c.closed === 1}
                                    disabled={!canEditTender}
                                    onChange={e => {
                                      setClarifications(clarifications.map(item => item.id === c.id ? { ...item, closed: e.target.checked ? 1 : 0 } : item));
                                    }}
                                    className="rounded bg-slate-950 border-slate-800 text-indigo-600"
                                  />
                                  Marquer comme fermé
                                </label>
                                {canEditTender && (
                                  <button 
                                    onClick={() => handleUpdateClarification(c)}
                                    className="bg-indigo-600/40 hover:bg-indigo-600 text-white text-[10px] px-2.5 py-1 rounded font-bold transition-colors cursor-pointer"
                                  >
                                    Enregistrer réponse
                                  </button>
                                )}
                              </div>
                            </div>

                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* TER report validation circuit */}
                <div className="bg-slate-900/40 p-4 border border-slate-800 rounded-xl space-y-3 pt-4">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">Circuit de Validation du Rapport TER</h3>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1.5">État de Validation du TER</label>
                      <select
                        value={form.ter_validation_status || 'PREPARATION'}
                        disabled={!canEditTender || !form.tech_bid_opening_minute}
                        onChange={e => setF('ter_validation_status', e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                      >
                        <option value="PREPARATION">En préparation</option>
                        <option value="SIGNED_MEMBERS">Signé par les membres</option>
                        <option value="APPROVED_AUTHORITY">Signé par l'autorité compétente (Co-GD / TC)</option>
                      </select>
                    </div>
                    <div className="flex items-center">
                      {form.ter_validation_status === 'APPROVED_AUTHORITY' ? (
                        <div className="text-green-400 text-xs font-bold flex items-center gap-1">
                          <span>✓ TER validé par l'autorité. Prêt pour l'étape commerciale.</span>
                        </div>
                      ) : (
                        <div className="text-amber-400 text-xs font-bold">
                          ⚠️ Le circuit doit atteindre "Signé par l'autorité" pour débloquer le passage au Stage 4.
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex gap-4 pt-4 border-t border-slate-800">
                  {canEditTender && (
                    <>
                      <button 
                        onClick={() => saveTender()} 
                        disabled={saving}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                      </button>
                      {currentStageIdx === 3 && (
                        <button 
                          onClick={() => advanceStage('4 Commercial evaluation')}
                          disabled={form.ter_validation_status !== 'APPROVED_AUTHORITY'}
                          className="bg-green-600 hover:bg-green-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Valider TER & Passer au Commercial ➔
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Steps listing */}
                <div className="pt-6 border-t border-slate-800">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-3">Check-list Technique (TET)</h3>
                  <div className="space-y-1">
                    {steps.filter(s => s.phase === 'TET').map(step => (
                      <StepRow 
                        key={step.step_code} 
                        step={step}
                        canEdit={canEditTender && step.status !== 'N/A'}
                        onUpdate={updateStep}
                        onCycle={() => {
                          if (!canEditTender || step.status === 'N/A') return;
                          updateStep(step.step_code, cycleStatus(step.status), step.notes);
                        }}
                      />
                    ))}
                  </div>
                </div>

              </div>
            )}

            {/* STAGE 4: COMMERCIAL EVALUATION */}
            {activeStageId === 4 && form && (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
                <div className="border-b border-slate-800 pb-4">
                  <h2 className="text-xl font-bold text-white">Stage 4 : Commercial Bid Opening & Evaluation</h2>
                  <p className="text-sm text-slate-400 mt-1">Saisie des offres financières et classement des moins disants.</p>
                </div>

                {/* Qualified/Passing Bidders List */}
                <div className="space-y-4">
                  <div className="bg-slate-900/60 p-4 border border-slate-800 rounded-xl">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-2">Filtrage Strict Éliminatoire Appliqué</h3>
                    <p className="text-xs text-slate-400">
                      Seuls s'affichent les soumissionnaires qualifiés : Technique [PASS] (score $\ge 70$) ET score financier [$\ge 5$].
                    </p>
                  </div>

                  {commercialBidders.length === 0 ? (
                    <div className="bg-red-950/20 border border-red-900/40 rounded-xl p-6 text-center text-red-300 font-semibold text-sm">
                      ⚠️ Aucun soumissionnaire n'est qualifié pour l'évaluation commerciale. 
                      Tous ont été éliminés au technique ou financier. Le tender est de facto infructueux.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {bidders.filter(b => 
                        b.offer_submitted === 1 && 
                        b.technical_score >= 70 && 
                        b.financial_score >= 5
                      ).map(b => {
                        const rank = getBidderRank(b.id);

                        return (
                          <div key={b.id} className="bg-slate-900/30 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                            
                            <div className="space-y-1 flex-1">
                              <div className="font-bold text-white text-sm">{b.company_name}</div>
                              <div className="flex gap-3 text-xs text-slate-500">
                                <span>Note Tech: <span className="font-bold text-green-400">{b.technical_score}/100</span></span>
                                <span>Score Fin: <span className="font-bold text-green-400">{b.financial_score}/20</span></span>
                              </div>
                            </div>

                            <div className="flex gap-4 items-center">
                              <div>
                                <label className="block text-[10px] text-slate-400 uppercase tracking-wider mb-1">Montant Offre (USD)</label>
                                <input
                                  type="number"
                                  value={b.commercial_offer_amount ?? ''}
                                  disabled={!canEditTender}
                                  onChange={e => {
                                    setBidders(bidders.map(item => item.id === b.id ? { ...item, commercial_offer_amount: e.target.value === '' ? null : parseFloat(e.target.value) } : item));
                                  }}
                                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-sm text-emerald-400 font-bold w-40"
                                />
                              </div>

                              <div className="w-32 text-center">
                                <span className="block text-[10px] text-slate-400 uppercase tracking-wider mb-1">Classement</span>
                                <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${rank === 1 ? 'bg-green-500/20 text-green-400 border border-green-900/50' : 'bg-slate-800 text-slate-400'}`}>
                                  {getRankSuffix(rank)}
                                </span>
                              </div>

                              {canEditTender && (
                                <button 
                                  onClick={() => handleSaveBidderEval(b)}
                                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] px-3 py-1.5 rounded-lg font-bold cursor-pointer"
                                >
                                  Sauver
                                </button>
                              )}
                            </div>

                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* MC threshold alert logic */}
                {(() => {
                  const lowest = getLowestQualifiedOffer();
                  const requiresMc = lowest && lowest >= 2000000;
                  if (!requiresMc) return null;

                  return (
                    <div className="bg-sky-950/40 border-2 border-sky-900/50 rounded-2xl p-5 shadow-md flex items-start gap-3">
                      <span className="text-2xl">⚡</span>
                      <div>
                        <h3 className="text-sm font-bold text-sky-300">Aiguillage Réel de Seuil : validation MC requise</h3>
                        <p className="text-xs text-sky-200 mt-1">
                          Le montant de l'offre moins disant est supérieur ou égal à 2 000 000 USD ({lowest.toLocaleString('en-US')} USD). 
                          Le circuit d'approbation requiert obligatoirement la validation du Management Committee (MC). Les étapes de validation MC ont été activées.
                        </p>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex gap-4 pt-4 border-t border-slate-800">
                  {canEditTender && (
                    <>
                      <button 
                        onClick={() => saveTender()} 
                        disabled={saving}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                      </button>
                      {currentStageIdx === 4 && (
                        <button 
                          onClick={() => advanceStage('5 Contract Finalization')}
                          className="bg-green-600 hover:bg-green-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                        >
                          Valider Offres & Passer à l'attribution ➔
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Steps listing */}
                <div className="pt-6 border-t border-slate-800">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-3">Check-list Commerciale (CET)</h3>
                  <div className="space-y-1">
                    {steps.filter(s => s.phase === 'CET').map(step => (
                      <StepRow 
                        key={step.step_code} 
                        step={step}
                        canEdit={canEditTender && step.status !== 'N/A'}
                        onUpdate={updateStep}
                        onCycle={() => {
                          if (!canEditTender || step.status === 'N/A') return;
                          updateStep(step.step_code, cycleStatus(step.status), step.notes);
                        }}
                      />
                    ))}
                  </div>
                </div>

              </div>
            )}

            {/* STAGE 5: AWARD & CONTRACT SIGNING */}
            {activeStageId === 5 && form && (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
                <div className="border-b border-slate-800 pb-4">
                  <h2 className="text-xl font-bold text-white">Stage 5 : Award, Discount & Contract Signing</h2>
                  <p className="text-sm text-slate-400 mt-1">Négociation finale avec le moins disant et processus d'attribution.</p>
                </div>

                {/* MC Lock Card */}
                {isMCLocked() ? (
                  <div className="bg-red-950/20 border-2 border-red-900/50 rounded-2xl p-5 shadow-lg flex items-start gap-3">
                    <span className="text-2xl">🔒</span>
                    <div>
                      <h3 className="text-base font-bold text-red-300">Dossier Verrouillé - Approbation MC Requise</h3>
                      <p className="text-sm text-red-200 mt-1">
                        Ce dossier requiert le niveau MC. Toutes les étapes d'approbation MC dans la check-list commerciale 
                        (Submit to MC, MC1, MC2) doivent être complétées (status: F) avant d'attribuer le contrat.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    
                    {/* Discount Negotiation loop */}
                    <div className="bg-slate-900/60 p-4 border border-slate-800 rounded-xl space-y-4">
                      <h3 className="text-sm font-bold text-indigo-400 uppercase tracking-wider">Boucle de Négociation (Discount)</h3>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer">
                          <input 
                            type="checkbox"
                            checked={form.discount_letter_sent === 1}
                            onChange={e => setF('discount_letter_sent', e.target.checked ? 1 : 0)}
                            disabled={!canEditTender}
                            className="rounded bg-slate-950 border-slate-800 text-indigo-600"
                          />
                          Lettre de Discount envoyée (Signée Co-GD)
                        </label>
                        
                        {form.discount_letter_sent === 1 && (
                          <div>
                            <label className="block text-xs text-slate-400 mb-1">Date d'envoi</label>
                            <input 
                              type="date"
                              value={form.discount_letter_sent_date || ''}
                              onChange={e => setF('discount_letter_sent_date', e.target.value)}
                              disabled={!canEditTender}
                              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-white"
                            />
                          </div>
                        )}
                      </div>

                      {/* Display calculations */}
                      {winningBidder && (
                        <div className="bg-slate-950 p-4 rounded-xl border border-slate-850 space-y-3">
                          <div className="text-xs text-slate-500 uppercase font-semibold">Attributaire pressenti</div>
                          <div className="flex justify-between items-center text-sm">
                            <span className="text-slate-400 font-bold">{winningBidder.company_name}</span>
                            <span className="font-mono text-emerald-400 font-bold">Montant Initial: {initialOfferAmount.toLocaleString('en-US')} USD</span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-850/80">
                            <div>
                              <label className="block text-xs text-slate-400 mb-1">Taux de Discount (%)</label>
                              <input 
                                type="number"
                                step="0.01"
                                value={form.discount_rate ?? 0}
                                onChange={e => {
                                  const val = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                  setF('discount_rate', val);
                                  // Update contract amounts
                                  const finalUsd = initialOfferAmount * (1 - val / 100);
                                  setF('contract_amount_usd', finalUsd);
                                  setF('contractor_name', winningBidder.company_name);
                                }}
                                disabled={!canEditTender}
                                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1 text-sm text-emerald-400 font-bold w-full"
                              />
                            </div>
                            
                            <div>
                              <label className="block text-xs text-slate-400 mb-1">Montant Final du Contrat (USD)</label>
                              <div className="bg-slate-900 border border-slate-850 px-3 py-1.5 rounded-lg text-emerald-400 font-extrabold text-lg">
                                {finalContractAmount.toLocaleString('en-US')} USD
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* LOA Section */}
                    <div className="bg-slate-900/60 p-4 border border-slate-800 rounded-xl space-y-4">
                      <h3 className="text-sm font-bold text-indigo-400 uppercase tracking-wider">Letter of Award (LOA)</h3>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer">
                          <input 
                            type="checkbox"
                            checked={form.loa_sent === 1}
                            onChange={e => setF('loa_sent', e.target.checked ? 1 : 0)}
                            disabled={!canEditTender}
                            className="rounded bg-slate-950 border-slate-800 text-indigo-600"
                          />
                          LOA signée (Signée Co-GD) & envoyée
                        </label>
                        
                        {form.loa_sent === 1 && (
                          <div>
                            <label className="block text-xs text-slate-400 mb-1">Date LOA</label>
                            <input 
                              type="date"
                              value={form.loa_date || ''}
                              onChange={e => setF('loa_date', e.target.value)}
                              disabled={!canEditTender}
                              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-white"
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Contract final details inputs */}
                    <div className="bg-slate-900/60 p-4 border border-slate-800 rounded-xl space-y-4">
                      <h3 className="text-sm font-bold text-indigo-400 uppercase tracking-wider">Informations Finales de Signature</h3>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Référence Contrat</label>
                          <input 
                            value={form.contract_ref || ''}
                            onChange={e => setF('contract_ref', e.target.value)}
                            disabled={!canEditTender}
                            placeholder="Ex: CONTRAT N° 8219/GBRS/26"
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Nom du Contractant final</label>
                          <input 
                            value={form.contractor_name || ''}
                            onChange={e => setF('contractor_name', e.target.value)}
                            disabled={!canEditTender}
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Date d'effet (Effective Date)</label>
                          <input 
                            type="date"
                            value={form.contract_effective_date || ''}
                            onChange={e => setF('contract_effective_date', e.target.value)}
                            disabled={!canEditTender}
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Date d'expiration (Expiry Date)</label>
                          <input 
                            type="date"
                            value={form.contract_expiry_date || ''}
                            onChange={e => setF('contract_expiry_date', e.target.value)}
                            disabled={!canEditTender}
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-4 pt-4 border-t border-slate-800">
                      {canEditTender && (
                        <>
                          <button 
                            onClick={() => saveTender()} 
                            disabled={saving}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                          </button>
                          {currentStageIdx === 5 && (
                            <button 
                              onClick={() => advanceStage('6 SIGNED')}
                              className="bg-green-600 hover:bg-green-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                            >
                              Finaliser & Clôturer le dossier ➔
                            </button>
                          )}
                        </>
                      )}
                    </div>

                  </div>
                )}

                {/* Steps listing */}
                <div className="pt-6 border-t border-slate-800">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-3">Check-list Finalisation & Signature</h3>
                  <div className="space-y-1">
                    {steps.filter(s => ['CONTRACT', 'SIGNED'].includes(s.phase)).map(step => (
                      <StepRow 
                        key={step.step_code} 
                        step={step}
                        canEdit={canEditTender && step.status !== 'N/A' && !isMCLocked()}
                        onUpdate={updateStep}
                        onCycle={() => {
                          if (!canEditTender || step.status === 'N/A' || isMCLocked()) return;
                          updateStep(step.step_code, cycleStatus(step.status), step.notes);
                        }}
                      />
                    ))}
                  </div>
                </div>

              </div>
            )}

            {/* STAGE 6: SIGNED VIEW */}
            {activeStageId === 6 && form && (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
                <div className="border-b border-slate-800 pb-4 text-center">
                  <div className="text-5xl mb-2">🎉</div>
                  <h2 className="text-2xl font-black text-green-400">Dossier Finalisé & Signé (SIGNED)</h2>
                  <p className="text-sm text-slate-400 mt-1">Le cycle de vie de ce Tender est désormais complété et archivé.</p>
                </div>

                <div className="bg-slate-900/60 rounded-2xl p-6 border border-slate-850 space-y-4 max-w-lg mx-auto">
                  <h3 className="text-sm font-bold text-indigo-400 uppercase tracking-wider border-b border-slate-800 pb-2">Résumé du Contrat</h3>
                  
                  <div className="grid grid-cols-2 gap-y-3 text-sm">
                    <div className="text-slate-400">Contractant :</div>
                    <div className="font-bold text-white text-right">{tender.contractor_name || '—'}</div>

                    <div className="text-slate-400">Référence Contrat :</div>
                    <div className="font-mono text-white text-right">{tender.contract_ref || '—'}</div>

                    <div className="text-slate-400">Montant Final :</div>
                    <div className="font-bold text-emerald-400 text-right">
                      {tender.contract_amount_usd ? `${tender.contract_amount_usd.toLocaleString('en-US')} USD` : '—'}
                    </div>

                    <div className="text-slate-400">Date d'effet :</div>
                    <div className="text-white text-right">{tender.contract_effective_date || '—'}</div>

                    <div className="text-slate-400">Date d'expiration :</div>
                    <div className="text-white text-right">{tender.contract_expiry_date || '—'}</div>
                  </div>
                </div>
              </div>
            )}

          </section>

          {/* SIDE PERSISTENT PANEL (COMMENTS & ACTIONS) */}
          <section className="space-y-6 lg:sticky lg:top-36">
            
            {/* COMMENTS PANEL */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-slate-800 pb-2 flex justify-between items-center">
                <span>Commentaires ({comments.length})</span>
              </h3>

              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {comments.length === 0 ? (
                  <p className="text-slate-500 text-xs italic">Aucun commentaire.</p>
                ) : (
                  comments.map(c => (
                    <div 
                      key={c.id} 
                      className={`rounded-xl p-3 border text-xs ${c.is_instruction ? 'bg-amber-950/20 border-amber-900/30' : 'bg-slate-900/60 border-slate-850'}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <span className="font-bold text-slate-200">{c.full_name}</span>
                        <span className="text-[10px] text-slate-500 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                          {c.role}
                        </span>
                        {c.is_instruction === 1 && (
                          <span className="text-[9px] bg-amber-400 text-amber-950 font-extrabold px-1.5 py-0.5 rounded-full uppercase">
                            Instruction
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500 font-mono ml-auto">
                          {c.created_at?.slice(5, 16)}
                        </span>
                      </div>
                      <p className="text-slate-300 leading-relaxed break-words">{c.comment}</p>
                    </div>
                  ))
                )}
              </div>

              {/* Add comment inputs */}
              <div className="pt-3 border-t border-slate-800 flex gap-2">
                <textarea 
                  value={newComment} 
                  onChange={e => setNewComment(e.target.value)}
                  placeholder="Écrire un commentaire..." 
                  rows={2}
                  className="flex-1 bg-slate-900 border border-slate-850 hover:border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-3 py-2 text-xs text-white" 
                />
                <button 
                  onClick={sendComment}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs px-3.5 py-2 rounded-xl font-bold self-end transition-colors cursor-pointer"
                >
                  Envoyer
                </button>
              </div>
            </div>

            {/* EXTENSIONS SUMMARY IN DATES & BID BOND CARD */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-slate-800 pb-2 flex justify-between items-center">
                <span>Bid Extensions ({extensions.length}/3)</span>
                {canEditTender && extensions.length < 3 && (
                  <button 
                    onClick={() => setShowExtModal(true)}
                    className="text-[10px] bg-amber-600 hover:bg-amber-700 text-white px-2 py-1 rounded font-bold"
                  >
                    + Nouvelle extension
                  </button>
                )}
              </h3>

              {extensions.length === 0 ? (
                <p className="text-xs text-slate-500 italic">Aucune extension.</p>
              ) : (
                <div className="space-y-3 max-h-60 overflow-y-auto">
                  {extensions.map(ext => (
                    <div 
                      key={ext.id} 
                      className={`rounded-xl border p-3 text-xs space-y-1.5 ${ext.status === 'APPROVED' ? 'bg-green-950/20 border-green-900/30' : ext.status === 'REJECTED' ? 'bg-red-950/20 border-red-900/30' : 'bg-amber-950/20 border-amber-900/30'}`}
                    >
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-white">Demande #{ext.extension_no}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${ext.status === 'APPROVED' ? 'bg-green-500/20 text-green-400' : ext.status === 'REJECTED' ? 'bg-red-500/20 text-red-400' : 'bg-amber-500/20 text-amber-400'}`}>
                          {ext.status}
                        </span>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-y-1 text-slate-400">
                        <div>Bidders: <span className="text-white font-semibold">{ext.nb_bidders_requesting}</span></div>
                        <div>Days: <span className="text-white font-semibold">{ext.days_requested}</span></div>
                        {ext.new_closing_date && (
                          <div className="col-span-2 text-indigo-400 font-bold">New Close: {ext.new_closing_date}</div>
                        )}
                      </div>

                      {ext.status === 'PENDING' && canEditTender && (
                        <div className="pt-2 border-t border-slate-800/80">
                          <ApproveExtension ext={ext} tenderId={id} onUpdated={fetchAll} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

          </section>

        </div>

      </main>

      {/* EXTENSION MODAL */}
      {showExtModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-md space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-white">Demander une extension de clôture</h3>
            
            <form onSubmit={handleAddExtension} className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Date de la demande</label>
                <input 
                  type="date"
                  required
                  value={extForm.request_date}
                  onChange={e => setExtForm(f => ({ ...f, request_date: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Bidders demandeurs</label>
                  <input 
                    type="number"
                    value={extForm.nb_bidders_requesting}
                    onChange={e => setExtForm(f => ({ ...f, nb_bidders_requesting: parseInt(e.target.value) || 0 }))}
                    className="w-full bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Nombre de jours</label>
                  <input 
                    type="number"
                    required
                    value={extForm.days_requested}
                    onChange={e => setExtForm(f => ({ ...f, days_requested: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Notes</label>
                <textarea 
                  value={extForm.notes}
                  onChange={e => setExtForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  className="w-full bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button 
                  type="button" 
                  onClick={() => setShowExtModal(false)}
                  className="text-xs text-slate-400 hover:text-white px-3 py-2"
                >
                  Annuler
                </button>
                <button 
                  type="submit" 
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs px-4 py-2 rounded-lg font-bold"
                >
                  Soumettre
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

function StepRow({ step, canEdit, onCycle }) {
  const statusStyle = {
    'F': 'bg-green-500/20 text-green-400 border border-green-900/50 font-bold',
    'O': 'bg-amber-500/20 text-amber-400 border border-amber-900/50 font-bold',
    'N/A': 'bg-slate-900/30 text-slate-600 border border-slate-950',
    null: 'bg-slate-950 text-slate-500 border border-slate-850',
  };

  const isNA = step.status === 'N/A';

  return (
    <div className={`flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-slate-900/30 border border-transparent hover:border-slate-850/60 transition-all ${isNA ? 'opacity-35' : ''}`}>
      <button
        onClick={onCycle}
        disabled={!canEdit || isNA}
        className={`w-7 h-7 rounded-lg text-xs flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default ${statusStyle[step.status] || statusStyle[null]}`}
        title={isNA ? 'Non applicable' : 'Cliquez pour modifier le statut'}
      >
        {step.status || '—'}
      </button>
      <div className="flex-1 min-w-0">
        <span className="text-xs text-slate-300 font-medium">{step.label}</span>
        {step.updated_by_name && (
          <span className="text-[10px] text-slate-500 ml-2">· {step.updated_by_name} {step.updated_at?.slice(0, 10)}</span>
        )}
      </div>
      <span className="text-[10px] text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-850">{step.actor}</span>
    </div>
  );
}

function ApproveExtension({ ext, tenderId, onUpdated }) {
  const [daysGranted, setDaysGranted] = useState(ext.days_requested);
  const [notes, setNotes] = useState('');

  const handleApprove = async () => {
    try {
      await axios.put(`/api/tenders/${tenderId}/extensions/${ext.id}`, {
        status: 'APPROVED',
        days_granted: daysGranted,
        notes,
        ud_informed: 1,
        cogd_approved: 1
      });
      onUpdated();
    } catch (e) {
      alert("Erreur lors de l'approbation");
    }
  };

  const handleReject = async () => {
    try {
      await axios.put(`/api/tenders/${tenderId}/extensions/${ext.id}`, {
        status: 'REJECTED',
        notes
      });
      onUpdated();
    } catch (e) {
      alert("Erreur lors du rejet");
    }
  };

  return (
    <div className="bg-slate-950 rounded-xl p-3 border border-amber-900/40 mt-2 space-y-2">
      <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">Review Request</div>
      <div className="flex gap-2 items-center text-xs">
        <label className="text-slate-400">Jours accordés:</label>
        <input 
          type="number" 
          value={daysGranted} 
          onChange={e => setDaysGranted(e.target.value)}
          className="w-16 bg-slate-900 border border-slate-800 rounded px-2 py-0.5 text-white" 
        />
      </div>
      <input 
        placeholder="Notes de décision..." 
        value={notes} 
        onChange={e => setNotes(e.target.value)}
        className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-white" 
      />
      <div className="flex gap-2">
        <button onClick={handleApprove} className="bg-green-600 hover:bg-green-700 text-white text-[10px] px-2 py-1 rounded font-bold cursor-pointer">
          Approuver
        </button>
        <button onClick={handleReject} className="bg-red-600 hover:bg-red-700 text-white text-[10px] px-2 py-1 rounded font-bold cursor-pointer">
          Rejeter
        </button>
      </div>
    </div>
  );
}