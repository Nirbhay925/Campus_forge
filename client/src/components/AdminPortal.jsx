import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, Check, RefreshCw, Sparkles, 
  ExternalLink, Send, Filter, Trash2, Users, Eye, Info, CheckCircle2,
  Globe, Cpu, Clock, Activity, GraduationCap
} from 'lucide-react';

const EXTRACTION_SOURCES = [
  { id: 'KRISHAN_KUMAR_LINKEDIN', label: 'Krishan Kumar LinkedIn (@krishan-kumar08)', badge: 'LinkedIn Creator' },
  { id: 'MAANG_CAREERS', label: 'MAANG Career Pages (Google, Amazon, Microsoft, NVIDIA, Qualcomm)', badge: 'MAANG' },
  { id: 'UNSTOP', label: 'Unstop Hackathons & Hiring Challenges', badge: 'Unstop' },
  { id: 'LINKEDIN_PUBLIC', label: 'LinkedIn Public & Startups (Postman, Razorpay, Atlassian, Zomato)', badge: 'LinkedIn Jobs' }
];

export default function AdminPortal({ user, token }) {
  const [activeTab, setActiveTab] = useState('moderation'); // 'moderation' | 'active_drives' | 'extraction' | 'priority_system'
  
  // Moderation state
  const [pendingQueue, setPendingQueue] = useState([]);
  const [loadingMod, setLoadingMod] = useState(true);

  // Active drives state
  const [activeDrives, setActiveDrives] = useState([]);
  const [loadingActive, setLoadingActive] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);

  // Multi-Source Extraction Hub state
  const [selectedSources, setSelectedSources] = useState([
    'MAANG_CAREERS',
    'UNSTOP',
    'LINKEDIN_PUBLIC'
  ]);
  const [extractKeyword, setExtractKeyword] = useState('');
  const [targetBatch, setTargetBatch] = useState('ALL');
  const [customUrl, setCustomUrl] = useState('');
  const [rawPasteText, setRawPasteText] = useState('');
  const [autoApproveExtract, setAutoApproveExtract] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractionResult, setExtractionResult] = useState(null);

  // OS Engine & Telemetry state
  const [telemetry, setTelemetry] = useState(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);
  const [optimizingPriority, setOptimizingPriority] = useState(false);
  const [optimizationResult, setOptimizationResult] = useState(null);

  // Load Pending Moderation Queue
  const loadModerationQueue = async () => {
    setLoadingMod(true);
    try {
      const res = await fetch('/api/admin/moderation', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setPendingQueue(data.opportunities || []);
      }
    } catch (err) {
      console.error('Error fetching moderation queue:', err);
    } finally {
      setLoadingMod(false);
    }
  };

  // Load Active Listed Drives
  const loadActiveDrives = async () => {
    setLoadingActive(true);
    try {
      const res = await fetch('/api/admin/active-drives', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setActiveDrives(data.drives || []);
      }
    } catch (err) {
      console.error('Error fetching active drives:', err);
    } finally {
      setLoadingActive(false);
    }
  };

  // Load OS Telemetry
  const loadTelemetry = async () => {
    setLoadingTelemetry(true);
    try {
      const res = await fetch('/api/admin/os-telemetry', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setTelemetry(data.telemetry);
      }
    } catch (err) {
      console.error('Error loading telemetry:', err);
    } finally {
      setLoadingTelemetry(false);
    }
  };

  useEffect(() => {
    loadModerationQueue();
    loadActiveDrives();
    loadTelemetry();
  }, [token]);

  // Handle 1-Click Verification
  const handleVerify = async (id) => {
    try {
      const res = await fetch(`/api/admin/moderation/${id}/verify`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setPendingQueue(prev => prev.filter(item => item.id !== id));
        loadActiveDrives();
        loadTelemetry();
        setActionMessage({ type: 'success', text: 'Drive approved and published to student feeds!' });
        setTimeout(() => setActionMessage(null), 4000);
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert('Error verifying drive: ' + err.message);
    }
  };

  // Handle Rejection
  const handleReject = async (id) => {
    if (!window.confirm('Are you sure you want to decline this circular?')) return;
    try {
      const res = await fetch(`/api/admin/moderation/${id}/reject`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setPendingQueue(prev => prev.filter(item => item.id !== id));
        setActionMessage({ type: 'info', text: 'Circular declined and archived.' });
        setTimeout(() => setActionMessage(null), 4000);
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert('Error rejecting drive: ' + err.message);
    }
  };

  // Handle Removing an Active Drive
  const handleRemoveActive = async (id, companyName) => {
    if (!window.confirm(`Remove ${companyName} from the student portal? Students will no longer see this listing.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/internships/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setActiveDrives(prev => prev.filter(item => item.id !== id));
        loadTelemetry();
        setActionMessage({ type: 'success', text: `${companyName} removed from student feeds.` });
        setTimeout(() => setActionMessage(null), 4000);
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert('Error removing drive: ' + err.message);
    }
  };

  const toggleSource = (srcId) => {
    setSelectedSources(prev =>
      prev.includes(srcId) ? prev.filter(s => s !== srcId) : [...prev, srcId]
    );
  };

  // Handle Multi-Source Extraction (LinkedIn, MAANG, Unstop, Custom URL/Text, Batch Year + Keyword)
  const handleMultiSourceExtract = async () => {
    if (selectedSources.length === 0 && !rawPasteText.trim() && !customUrl.trim()) {
      alert('Please select at least one source, provide a career URL, or paste raw job text.');
      return;
    }

    setExtracting(true);
    setExtractionResult(null);

    try {
      const res = await fetch('/api/admin/extract-opportunities', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          sources: selectedSources,
          keyword: extractKeyword.trim(),
          target_batch: targetBatch,
          custom_url: customUrl.trim() || null,
          raw_text: rawPasteText.trim() || null,
          auto_approve: autoApproveExtract
        })
      });
      const data = await res.json();
      if (data.success) {
        setExtractionResult(data.results);
        setRawPasteText('');
        loadModerationQueue();
        loadActiveDrives();
        loadTelemetry();
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert('Error running multi-source extraction: ' + err.message);
    } finally {
      setExtracting(false);
    }
  };

  // Handle OS MLFQ & Aging Optimization Tick
  const handleRunOptimization = async (forceEpochBoost = true, timeStepHours = 24) => {
    setOptimizingPriority(true);
    setOptimizationResult(null);

    try {
      const res = await fetch('/api/admin/trigger-aging', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          time_step_hours: timeStepHours,
          force_epoch_boost: forceEpochBoost,
          starvation_threshold: 3
        })
      });
      const data = await res.json();
      if (data.success) {
        setOptimizationResult(data.cycleSummary);
        loadTelemetry();
        loadActiveDrives();
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert('Error running OS scheduling tick: ' + err.message);
    } finally {
      setOptimizingPriority(false);
    }
  };

  // Handle Manual Process Reaper (Auto-delete expired drives)
  const handleReapExpired = async () => {
    setOptimizingPriority(true);
    try {
      const res = await fetch('/api/admin/reap-expired', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage({ type: 'info', text: data.message });
        setTimeout(() => setActionMessage(null), 5000);
        loadTelemetry();
        loadActiveDrives();
        loadModerationQueue();
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert('Error running OS Process Reaper: ' + err.message);
    } finally {
      setOptimizingPriority(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. TPO INSTITUTIONAL HEADER */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                Training & Placement Cell (TPO)
              </span>
              <span className="text-xs text-slate-500 font-medium">GEHU Bhimtal Campus</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 mt-1">{user?.full_name || 'TPO Placement Cell'}</h1>
            <p className="text-sm text-slate-600">
              Multi-source extraction, passout batch moderation, and OS MLFQ + Aging + TTL Reaper telemetry.
            </p>
          </div>
          
          <div className="flex items-center gap-2">
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2 text-center">
              <span className="text-3xs text-amber-700 uppercase tracking-wider block font-semibold">Pending Review</span>
              <span className="text-lg font-bold text-amber-800">{pendingQueue.length}</span>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2 text-center">
              <span className="text-3xs text-blue-700 uppercase tracking-wider block font-semibold">Live on Portal</span>
              <span className="text-lg font-bold text-blue-800">{activeDrives.length}</span>
            </div>
            <div className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2 text-center">
              <span className="text-3xs text-rose-700 uppercase tracking-wider block font-semibold">Auto-Expired</span>
              <span className="text-lg font-bold text-rose-800">{telemetry?.expiredCount || 0}</span>
            </div>
          </div>
        </div>

        {/* NOTIFICATION BANNER */}
        {actionMessage && (
          <div className={`mt-4 p-3 rounded-lg text-xs flex items-center gap-2 ${
            actionMessage.type === 'success' 
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' 
              : 'bg-blue-50 border border-blue-200 text-blue-800'
          }`}>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionMessage.text}</span>
          </div>
        )}

        {/* NAVIGATION TABS */}
        <div className="flex flex-wrap gap-2 mt-5 border-t border-slate-100 pt-3">
          <button
            onClick={() => setActiveTab('moderation')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-2 ${
              activeTab === 'moderation' 
                ? 'bg-slate-900 text-white shadow-xs' 
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Pending Verification ({pendingQueue.length})
          </button>

          <button
            onClick={() => { setActiveTab('active_drives'); loadActiveDrives(); }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-2 ${
              activeTab === 'active_drives' 
                ? 'bg-slate-900 text-white shadow-xs' 
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Users className="w-4 h-4 text-blue-400" />
            Active Listed Drives ({activeDrives.length})
          </button>

          <button
            onClick={() => setActiveTab('extraction')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-2 ${
              activeTab === 'extraction' 
                ? 'bg-sky-700 text-white shadow-xs' 
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Globe className="w-4 h-4 text-sky-300" />
            Multi-Source Extractor (LinkedIn / MAANG / Unstop)
          </button>

          <button
            onClick={() => { setActiveTab('priority_system'); loadTelemetry(); }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-2 ${
              activeTab === 'priority_system' 
                ? 'bg-indigo-700 text-white shadow-xs' 
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Cpu className="w-4 h-4 text-amber-300" />
            OS Scheduler (MLFQ, Aging & Auto-Expiry)
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* TAB 1: PENDING VERIFICATION QUEUE */}
      {/* ============================================================== */}
      {activeTab === 'moderation' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Pending Faculty Circulars & Extracted Listings ({pendingQueue.length})
              </h2>
              <p className="text-xs text-slate-500">
                Review incoming WhatsApp notices, LinkedIn streams, and MAANG career openings before publishing.
              </p>
            </div>
            <button 
              onClick={loadModerationQueue}
              className="text-xs text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-medium shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>

          {loadingMod ? (
            <div className="bg-white p-10 text-center text-slate-400 rounded-xl border border-slate-200">
              Loading pending circulars...
            </div>
          ) : pendingQueue.length === 0 ? (
            <div className="bg-white p-12 text-center text-slate-500 rounded-xl border border-slate-200 space-y-2">
              <Check className="w-10 h-10 text-emerald-500 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">All Circulars Reviewed!</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                No circulars awaiting moderation. Use the <strong>Multi-Source Extractor</strong> tab to pull drives from Krishan Kumar LinkedIn, MAANG pages, or Unstop!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pendingQueue.map(item => (
                <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3.5 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded">
                          {item.company_name}
                        </span>
                        <h3 className="text-base font-bold text-slate-900 mt-1">{item.title}</h3>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-3xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                          {item.source === 'FACULTY_WHATSAPP' ? 'Faculty Notice' : item.source === 'MAANG_FEED' ? 'MAANG Careers' : item.source === 'UNSTOP' ? 'Unstop' : 'LinkedIn Stream'}
                        </span>
                        <span className="text-3xs font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                          Batch: {item.eligible_batches || 'ALL'}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">{item.description}</p>

                    <div className="bg-slate-50 p-3 rounded-lg grid grid-cols-2 gap-2 text-xs text-slate-600">
                      <div><strong>Min CGPA:</strong> {Number(item.min_cgpa) > 0 ? Number(item.min_cgpa).toFixed(1) : 'No Cutoff'}</div>
                      <div><strong>Branches:</strong> {item.eligible_branches || 'ALL'}</div>
                      <div><strong>Stipend:</strong> {item.stipend_amount || 'Industry Standard'}</div>
                      <div><strong>Passout Batch:</strong> {item.eligible_batches || 'ALL'}</div>
                    </div>

                    {item.required_skills?.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {item.required_skills.map((s, idx) => (
                          <span key={idx} className="text-3xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <a
                      href={item.apply_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-blue-700 hover:text-blue-900 hover:underline flex items-center gap-1 font-medium"
                    >
                      Visit Official Portal <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleReject(item.id)}
                        className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs rounded-lg transition"
                      >
                        Decline
                      </button>
                      <button
                        onClick={() => handleVerify(item.id)}
                        className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs rounded-lg transition flex items-center gap-1.5 shadow-xs"
                      >
                        <Check className="w-4 h-4" />
                        Approve & Publish
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: ACTIVE LISTED DRIVES & MANAGEMENT */}
      {/* ============================================================== */}
      {activeTab === 'active_drives' && (
        <div className="space-y-4">
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4.5 text-xs text-blue-900 space-y-2 shadow-xs">
            <div className="flex items-center gap-2 font-bold text-sm text-blue-950">
              <Info className="w-4 h-4 text-blue-700 shrink-0" />
              Live Drives & Automated OS Validity Lifecycle
            </div>
            <ul className="list-disc pl-5 space-y-1 text-blue-800 leading-relaxed text-xs">
              <li>
                <strong>Auto-Delete on Expiry:</strong> The OS Process Reaper background worker monitors every drive&apos;s deadline and automatically terminates expired internships from student view.
              </li>
              <li>
                <strong>Manual Removal:</strong> Click <strong>"Remove from Portal"</strong> on any card to archive it immediately.
              </li>
            </ul>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Currently Live on Student Portal ({activeDrives.length})
              </h2>
              <p className="text-xs text-slate-500">
                Ordered by OS MLFQ + Aging Priority Score.
              </p>
            </div>
            <button 
              onClick={loadActiveDrives}
              className="text-xs text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-medium shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>

          {loadingActive ? (
            <div className="bg-white p-10 text-center text-slate-400 rounded-xl border border-slate-200">
              Loading active campus listings...
            </div>
          ) : activeDrives.length === 0 ? (
            <div className="bg-white p-12 text-center text-slate-500 rounded-xl border border-slate-200 space-y-2">
              <h3 className="text-base font-bold text-slate-800">No Active Drives Live</h3>
              <p className="text-xs text-slate-500">
                Approve pending notices or run Multi-Source Extraction to publish drives.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeDrives.map(drive => (
                <div key={drive.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3.5 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded">
                          {drive.company_name}
                        </span>
                        <h3 className="text-base font-bold text-slate-900 mt-1">{drive.title}</h3>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-3xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
                          Q{drive.current_queue ?? 1} • Score {Number(drive.final_priority_score || 75).toFixed(0)}
                        </span>
                        <span className="text-3xs font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                          Batch: {drive.eligible_batches || 'ALL'}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{drive.description}</p>

                    <div className="bg-slate-50 p-3 rounded-lg grid grid-cols-2 gap-2 text-xs text-slate-600">
                      <div><strong>Min CGPA:</strong> {Number(drive.min_cgpa) > 0 ? Number(drive.min_cgpa).toFixed(1) : 'Open to all'}</div>
                      <div><strong>Branches:</strong> {drive.eligible_branches || 'ALL'}</div>
                      <div><strong>Stipend:</strong> {drive.stipend_amount || 'Industry Standard'}</div>
                      <div>
                        <strong>Deadline:</strong> {drive.deadline ? new Date(drive.deadline).toLocaleDateString() : 'Rolling'}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-slate-500 pt-1">
                      <span className="flex items-center gap-1 font-medium">
                        <Eye className="w-3.5 h-3.5 text-slate-400" />
                        {drive.total_impressions || 0} views
                      </span>
                      <span className="flex items-center gap-1 font-medium">
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                        {drive.apply_clicks || 0} applied
                      </span>
                      <span className="flex items-center gap-1 font-medium text-indigo-700">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                        Aging +{Number(drive.aging_boost_score || 0).toFixed(1)}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <a
                      href={drive.apply_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-blue-700 hover:text-blue-900 hover:underline flex items-center gap-1 font-medium"
                    >
                      View Link <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    <button
                      onClick={() => handleRemoveActive(drive.id, drive.company_name)}
                      className="px-3.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs rounded-lg transition flex items-center gap-1.5 border border-rose-200 shadow-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove from Portal
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: MULTI-SOURCE EXTRACTION HUB (LINKEDIN / MAANG / UNSTOP / BATCH) */}
      {/* ============================================================== */}
      {activeTab === 'extraction' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5">
          <div className="border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-100 text-sky-800 border border-sky-200">
                Multi-Source Extraction Engine
              </span>
              <span className="text-xs text-slate-500">
                Krishan Kumar LinkedIn • MAANG Career Pages • Unstop • LinkedIn Jobs • Custom URLs
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-1.5">Extract Opportunities by Source, Keyword & Passout Year</h2>
            <p className="text-xs text-slate-600 mt-1">
              Extract internships and early-career openings across multiple curated & public sources using keywords (e.g. <strong>internship</strong>, <strong>sde</strong>, <strong>python</strong>) and/or graduation batch years (e.g. <strong>2027</strong>, <strong>2028</strong>, <strong>2029</strong>).
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Sources + Batch + Keyword */}
            <div className="lg:col-span-6 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
              <div>
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-sky-600" />
                  1. Select Sources to Extract From
                </h3>
                <div className="space-y-2">
                  {EXTRACTION_SOURCES.map(src => (
                    <label
                      key={src.id}
                      className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer text-xs transition ${
                        selectedSources.includes(src.id)
                          ? 'bg-white border-sky-400 shadow-2xs text-slate-900 font-semibold'
                          : 'bg-slate-100/70 border-slate-200 text-slate-500'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedSources.includes(src.id)}
                          onChange={() => toggleSource(src.id)}
                          className="rounded text-sky-600"
                        />
                        {src.label}
                      </span>
                      <span className="text-3xs px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 font-bold">
                        {src.badge}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-3xs text-slate-600 block mb-1 font-bold uppercase flex items-center gap-1">
                    <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />
                    Passout / Batch Year
                  </label>
                  <select
                    value={targetBatch}
                    onChange={e => setTargetBatch(e.target.value)}
                    className="w-full text-xs p-2.5 border border-slate-300 rounded-lg bg-white outline-none focus:border-sky-500 font-semibold"
                  >
                    <option value="ALL">All Batches (2026 - 2029)</option>
                    <option value="2026">2026 Passout</option>
                    <option value="2027">2027 Passout</option>
                    <option value="2028">2028 Passout</option>
                    <option value="2029">2029 Passout</option>
                  </select>
                </div>

                <div>
                  <label className="text-3xs text-slate-600 block mb-1 font-bold uppercase flex items-center gap-1">
                    <Filter className="w-3.5 h-3.5 text-sky-600" />
                    Keyword / Year (Optional)
                  </label>
                  <input
                    type="text"
                    value={extractKeyword}
                    onChange={e => setExtractKeyword(e.target.value)}
                    className="w-full text-xs p-2.5 border border-slate-300 rounded-lg bg-white outline-none focus:border-sky-500 font-medium"
                    placeholder="e.g. internship, 2028, sde (blank = all)"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={autoApproveExtract}
                  onChange={e => setAutoApproveExtract(e.target.checked)}
                  className="rounded text-emerald-600"
                />
                Auto-approve & publish extracted drives directly to Student Portal
              </label>
            </div>

            {/* Right: Custom URL / Quick-Paste Text */}
            <div className="lg:col-span-6 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-sky-600" />
                  2. Optional: Live URL / Raw Post Extractor
                </h3>

                <div>
                  <label className="text-3xs text-slate-600 block mb-1 font-semibold uppercase">
                    Public Career Page / Job List URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={customUrl}
                    onChange={e => setCustomUrl(e.target.value)}
                    placeholder="e.g. https://github.com/... or public job board URL"
                    className="w-full text-xs p-2.5 border border-slate-300 rounded-lg bg-white outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="text-3xs text-slate-600 block mb-1 font-semibold uppercase">
                    Paste LinkedIn / MAANG Career Post Text (Auto-detects 2027/2028 Batch & Skills)
                  </label>
                  <textarea
                    rows={5}
                    value={rawPasteText}
                    onChange={e => setRawPasteText(e.target.value)}
                    placeholder="Paste text from Krishan Kumar's LinkedIn, Google/Amazon career boards, etc.&#10;e.g.&#10;Google STEP Intern - 2028 Batch&#10;https://careers.google.com/jobs/step-2028"
                    className="w-full text-xs p-2.5 border border-slate-300 rounded-lg bg-white outline-none focus:border-sky-500 font-mono"
                  />
                </div>
              </div>

              <button
                onClick={handleMultiSourceExtract}
                disabled={extracting}
                className="w-full py-3 bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition shadow-sm flex items-center justify-center gap-2"
              >
                {extracting ? 'Extracting & Deduplicating Across Sources...' : 'Extract Opportunities Now'}
                <RefreshCw className={`w-4 h-4 ${extracting ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Live Playwright & API Extraction Telemetry + Extracted Jobs List */}
          {extractionResult && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="font-bold text-emerald-900 flex items-center gap-1.5 text-sm">
                  <Check className="w-4 h-4 text-emerald-600" />
                  Live Playwright Extraction Complete!
                </div>
                <span className="text-3xs px-2 py-0.5 rounded bg-white border border-emerald-300 text-emerald-800 font-semibold">
                  Engine: {extractionResult.engine || 'Playwright Headless Browser + Live APIs'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-emerald-800">
                <div><strong>Batch Filter:</strong> {extractionResult.targetBatch}</div>
                <div><strong>Keyword:</strong> {extractionResult.filterKeyword}</div>
                <div><strong>New Added:</strong> {extractionResult.newAdded}</div>
                <div><strong>Duplicates Skipped:</strong> {extractionResult.skippedDuplicates}</div>
              </div>

              {extractionResult.sourceDiagnostics && (
                <div className="space-y-1.5 pt-1">
                  {Object.entries(extractionResult.sourceDiagnostics).map(([src, diag]) => (
                    <div key={src} className="bg-white border border-emerald-200 rounded-lg px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-3xs">
                      <div>
                        <strong className="text-slate-900">{src}</strong>
                        <span className="ml-2 text-slate-600">{diag.note}</span>
                      </div>
                      <span className={`px-2 py-0.5 rounded font-bold shrink-0 ${
                        diag.status === 'AUTHWALL_NEEDS_PASTE' ? 'bg-amber-100 text-amber-800' :
                        diag.status === 'ERROR' || diag.status === 'NO_BROWSER' ? 'bg-rose-100 text-rose-800' :
                        'bg-emerald-100 text-emerald-800'
                      }`}>
                        {diag.status} ({diag.matched} matched)
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {extractionResult.details && extractionResult.details.length > 0 && (
                <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden">
                  <div className="bg-emerald-100/70 px-3 py-2 text-3xs font-bold text-emerald-950 uppercase tracking-wider">
                    Live Extracted Opportunities ({extractionResult.details.length})
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {extractionResult.details.map((item, idx) => (
                      <div key={idx} className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">{item.title}</div>
                          <div className="text-3xs text-slate-500">
                            {item.company} • {item.source} • Batch: {item.eligible_batches || 'ALL'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-3xs px-2 py-0.5 rounded font-bold ${
                            item.status === 'INGESTED' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {item.status === 'INGESTED' ? 'NEW' : 'DUPLICATE'}
                          </span>
                          {item.apply_url && (
                            <a
                              href={item.apply_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 hover:text-blue-800"
                              title="Open official job link"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-xs text-emerald-700 pt-1">
                {extractionResult.autoApproved
                  ? 'All newly extracted opportunities have been published directly to the Active Listed Drives tab.'
                  : 'All newly extracted opportunities are ready in the Pending Verification tab for your 1-click approval.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 4: OS SCHEDULER ENGINE (MLFQ, AGING & AUTO-EXPIRY REAPER) */}
      {/* ============================================================== */}
      {activeTab === 'priority_system' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <span className="px-2.5 py-0.5 rounded text-3xs font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">
                  OS Kernel Scheduling & Process Lifecycle Engine
                </span>
                <h2 className="text-lg font-bold text-slate-900 mt-1">MLFQ Queues, Anti-Starvation Aging & Auto-Expiry Reaper</h2>
                <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
                  Implements a 3-Level Feedback Queue (Q0: 48h, Q1: 96h, Q2: 240h), Dynamic Aging Boosts for zero-click opportunities, MLFQ Rule 5 Starvation Rescue, and automatic Process TTL Termination once deadlines expire.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={() => handleRunOptimization(false, 24)}
                  disabled={optimizingPriority}
                  className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white font-semibold text-xs rounded-lg transition shadow-xs flex items-center gap-1.5"
                >
                  <Clock className="w-3.5 h-3.5" />
                  {optimizingPriority ? 'Running...' : 'Simulate +24h OS Tick'}
                </button>
                <button
                  onClick={() => handleRunOptimization(true, 24)}
                  disabled={optimizingPriority}
                  className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs rounded-lg transition shadow-xs flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  MLFQ Rule 5 Boost
                </button>
                <button
                  onClick={handleReapExpired}
                  disabled={optimizingPriority}
                  className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs rounded-lg transition shadow-xs flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Reap Expired Now
                </button>
              </div>
            </div>

            {optimizationResult && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs space-y-1 text-emerald-900">
                <div className="font-bold flex items-center gap-1.5">
                  <Check className="w-4 h-4 text-emerald-600" />
                  OS Scheduling Cycle Executed!
                </div>
                <p className="text-xs text-emerald-800">
                  Evaluated {optimizationResult.totalEvaluated} active drives • Promoted/Rescued: <strong>{optimizationResult.promotionsCount}</strong> • Quantum Demoted: <strong>{optimizationResult.demotionsCount}</strong> • Expired Reaped: <strong>{optimizationResult.expiredReapedCount || 0}</strong>
                </p>
              </div>
            )}

            {/* Queue Distribution Cards + Reaped Counter */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <span className="text-xs font-bold text-indigo-800 block">Q0: Urgent (48h Quantum)</span>
                <span className="text-2xl font-black text-slate-900 mt-1 block">
                  {telemetry?.queueDistribution?.find(q => q.current_queue === 0)?.total_jobs || 0}
                </span>
                <p className="text-3xs text-slate-500 mt-1">Base Priority: 80 • Fresh & Starvation-Rescued drives</p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <span className="text-xs font-bold text-blue-800 block">Q1: Standard (96h Quantum)</span>
                <span className="text-2xl font-black text-slate-900 mt-1 block">
                  {telemetry?.queueDistribution?.find(q => q.current_queue === 1)?.total_jobs || 0}
                </span>
                <p className="text-3xs text-slate-500 mt-1">Base Priority: 50 • Active drives decaying over time</p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <span className="text-xs font-bold text-amber-800 block">Q2: Background (240h)</span>
                <span className="text-2xl font-black text-slate-900 mt-1 block">
                  {telemetry?.queueDistribution?.find(q => q.current_queue === 2)?.total_jobs || 0}
                </span>
                <p className="text-3xs text-slate-500 mt-1">Base Priority: 20 • Protected by Dynamic Aging Boost</p>
              </div>

              <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4">
                <span className="text-xs font-bold text-rose-800 block">Terminated / Auto-Expired</span>
                <span className="text-2xl font-black text-rose-900 mt-1 block">
                  {telemetry?.expiredCount || 0}
                </span>
                <p className="text-3xs text-rose-700 mt-1">Reaped automatically when validity deadline ended</p>
              </div>
            </div>
          </div>

          {/* Aging & Starvation Live Telemetry Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-600" />
              Live MLFQ Process States & Dynamic Aging Telemetry
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase text-3xs border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5">Company & Role</th>
                    <th className="px-3 py-2.5">Batch</th>
                    <th className="px-3 py-2.5">MLFQ Queue</th>
                    <th className="px-3 py-2.5">Quantum Left</th>
                    <th className="px-3 py-2.5">Clicks</th>
                    <th className="px-3 py-2.5">Starvation Cnt</th>
                    <th className="px-3 py-2.5">Aging Boost</th>
                    <th className="px-3 py-2.5">Final Priority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingTelemetry ? (
                    <tr><td colSpan={8} className="text-center py-6 text-slate-400">Loading OS telemetry...</td></tr>
                  ) : !telemetry?.starvingJobs?.length ? (
                    <tr><td colSpan={8} className="text-center py-6 text-slate-400">No active processes in MLFQ queues.</td></tr>
                  ) : (
                    telemetry.starvingJobs.map(job => (
                      <tr key={job.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-slate-900">{job.company_name}</div>
                          <div className="text-3xs text-slate-500">{job.title}</div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-3xs">{job.eligible_batches || 'ALL'}</td>
                        <td className="px-3 py-2.5">
                          <span className={`px-2 py-0.5 rounded font-bold text-3xs ${
                            job.current_queue === 0 ? 'bg-indigo-100 text-indigo-800' :
                            job.current_queue === 1 ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'
                          }`}>
                            Q{job.current_queue}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono">{job.quantum_remaining_hours}h</td>
                        <td className="px-3 py-2.5 font-mono">{job.apply_clicks}</td>
                        <td className="px-3 py-2.5 font-mono">{job.starvation_counter}</td>
                        <td className="px-3 py-2.5 font-mono text-emerald-700 font-bold">+{Number(job.aging_boost_score).toFixed(2)}</td>
                        <td className="px-3 py-2.5 font-mono font-black text-slate-900">{Number(job.final_priority_score).toFixed(2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Immutable OS Audit Trail */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Immutable OS Scheduler Audit Logs (`scheduler_audit_logs`)
            </h3>
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase text-3xs border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Event Type</th>
                    <th className="px-3 py-2">Company</th>
                    <th className="px-3 py-2">Queue Transition</th>
                    <th className="px-3 py-2">Aging Applied</th>
                    <th className="px-3 py-2">OS Reason</th>
                    <th className="px-3 py-2">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!telemetry?.recentAuditLogs?.length ? (
                    <tr><td colSpan={6} className="text-center py-6 text-slate-400">No scheduler transitions logged yet. Click "+24h OS Tick" above.</td></tr>
                  ) : (
                    telemetry.recentAuditLogs.map(log => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2">
                          <span className={`px-2 py-0.5 rounded font-bold text-3xs ${
                            log.action_type === 'TTL_EXPIRED_TERMINATE' ? 'bg-rose-100 text-rose-800' :
                            log.action_type === 'STARVATION_RESCUE' || log.action_type === 'PRIORITY_BOOST_CYCLE' || log.action_type === 'AGING_PROMOTION'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {log.action_type}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900">{log.company_name}</td>
                        <td className="px-3 py-2 font-mono">Q{log.old_queue} → Q{log.new_queue}</td>
                        <td className="px-3 py-2 font-mono">+{Number(log.aging_score_applied).toFixed(2)}</td>
                        <td className="px-3 py-2 text-slate-600">{log.reason}</td>
                        <td className="px-3 py-2 text-3xs text-slate-400">{new Date(log.executed_at).toLocaleString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
