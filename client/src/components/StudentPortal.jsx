import React, { useState, useEffect, useRef } from 'react';
import { 
  Briefcase, CheckCircle, Clock, Search, Upload, AlertCircle, 
  ExternalLink, Sparkles, Check, FileText,
  Edit2, Eye, EyeOff, X, GraduationCap, Calendar, ShieldAlert
} from 'lucide-react';

const PASSOUT_YEARS = [2025, 2026, 2027, 2028, 2029, 2030];

function formatTimeRemaining(deadlineStr, nowMs) {
  if (!deadlineStr) return 'Rolling Deadline';
  const diffMs = new Date(deadlineStr).getTime() - nowMs;
  if (diffMs <= 0) return 'Expired';
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export default function StudentPortal({ user, token }) {
  const [feed, setFeed] = useState([]);
  const [studentProfile, setStudentProfile] = useState(null);
  const [totalBeforeBatchFilter, setTotalBeforeBatchFilter] = useState(0);
  const [skills, setSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [resumeMessage, setResumeMessage] = useState(null);
  const [dragActive, setDragActive] = useState(false);

  // Resume Document Viewer State (Blob URL avoids iframe 401 header issue)
  const [showResumeViewer, setShowResumeViewer] = useState(true);
  const [showExtractedText, setShowExtractedText] = useState(false);
  const [resumeKey, setResumeKey] = useState(Date.now());
  const [resumeBlobUrl, setResumeBlobUrl] = useState(null);
  const [loadingPdfBlob, setLoadingPdfBlob] = useState(false);
  const blobUrlRef = useRef(null);
  const [detectedCgpaSuggestion, setDetectedCgpaSuggestion] = useState(null);

  // Student CGPA Management State (Empty beforehand until entered or extracted from PDF)
  const [editingCGPA, setEditingCGPA] = useState(false);
  const [cgpaInputValue, setCgpaInputValue] = useState('');
  const [savingCGPA, setSavingCGPA] = useState(false);
  const [cgpaStatusMsg, setCgpaStatusMsg] = useState(null);

  // CGPA Required Modal when student tries to Apply with empty CGPA
  const [cgpaApplyModalJob, setCgpaApplyModalJob] = useState(null);
  const [modalCgpaInput, setModalCgpaInput] = useState('');

  // Passout Batch Year State
  const [showAllBatches, setShowAllBatches] = useState(false);
  const [updatingBatch, setUpdatingBatch] = useState(false);

  // Live clock for real-time auto-expiry hiding
  const [nowMs, setNowMs] = useState(Date.now());

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterEligibleOnly, setFilterEligibleOnly] = useState(false);
  const [newSkillName, setNewSkillName] = useState('');

  // Fetch secure PDF as authenticated Blob so iframe always renders cleanly
  const loadResumeBlob = async (cacheBust) => {
    setLoadingPdfBlob(true);
    try {
      const res = await fetch(`/api/students/resume/file?t=${cacheBust || Date.now()}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        if (blobUrlRef.current) {
          URL.revokeObjectURL(blobUrlRef.current);
        }
        blobUrlRef.current = objectUrl;
        setResumeBlobUrl(objectUrl);
      } else {
        if (blobUrlRef.current) {
          URL.revokeObjectURL(blobUrlRef.current);
          blobUrlRef.current = null;
        }
        setResumeBlobUrl(null);
      }
    } catch (err) {
      console.error('Error loading resume PDF blob:', err);
    } finally {
      setLoadingPdfBlob(false);
    }
  };

  // Fetch student feed & skills
  const loadData = async (batchOverride = showAllBatches) => {
    setLoading(true);
    try {
      const feedRes = await fetch(`/api/students/feed?showAllBatches=${batchOverride}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const feedData = await feedRes.json();
      if (feedData.success) {
        setFeed(feedData.feed);
        setStudentProfile(feedData.studentProfile);
        setTotalBeforeBatchFilter(feedData.totalBeforeBatchFilter || feedData.feed.length);

        if (feedData.studentProfile?.resume_url) {
          await loadResumeBlob(resumeKey);
        } else {
          setResumeBlobUrl(null);
        }
      }

      const skillsRes = await fetch('/api/students/skills', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const skillsData = await skillsRes.json();
      if (skillsData.success) {
        setSkills(skillsData.skills);
      }
    } catch (err) {
      console.error('Error loading student data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(showAllBatches);
  }, [token, showAllBatches]);

  // Clean up blob URL on unmount
  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  // Real-time countdown & OS auto-expiry sync (removes expired drives automatically from view)
  useEffect(() => {
    const clockTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);

    const serverSyncTimer = setInterval(() => {
      loadData(showAllBatches);
    }, 120000);

    return () => {
      clearInterval(clockTimer);
      clearInterval(serverSyncTimer);
    };
  }, [token, showAllBatches]);

  // Handle Student CGPA Update
  const handleUpdateCGPA = async (cgpaToSave) => {
    const val = cgpaToSave !== undefined ? cgpaToSave : cgpaInputValue;
    const num = parseFloat(val);
    if (isNaN(num) || num <= 0.0 || num > 10.0) {
      alert('Please enter a valid CGPA between 0.01 and 10.00');
      return false;
    }

    setSavingCGPA(true);
    setCgpaStatusMsg(null);
    try {
      const res = await fetch('/api/students/cgpa', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ cgpa: num.toFixed(2) })
      });
      const data = await res.json();
      if (data.success) {
        setEditingCGPA(false);
        setDetectedCgpaSuggestion(null);
        setCgpaStatusMsg({ type: 'success', text: `CGPA saved as ${num.toFixed(2)}` });
        await loadData(showAllBatches);
        return true;
      } else {
        setCgpaStatusMsg({ type: 'error', text: data.message });
        return false;
      }
    } catch (err) {
      setCgpaStatusMsg({ type: 'error', text: 'Error updating CGPA: ' + err.message });
      return false;
    } finally {
      setSavingCGPA(false);
    }
  };

  // Handle Graduation / Passout Batch Year Change
  const handleBatchYearChange = async (newYear) => {
    setUpdatingBatch(true);
    try {
      const res = await fetch('/api/students/batch-year', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ batch_year: parseInt(newYear, 10) })
      });
      const data = await res.json();
      if (data.success) {
        await loadData(showAllBatches);
      } else {
        alert(data.message || 'Failed to update passout year');
      }
    } catch (err) {
      alert('Error updating passout year: ' + err.message);
    } finally {
      setUpdatingBatch(false);
    }
  };

  // Robust Resume PDF Upload Handler
  const processResumeFile = async (file) => {
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      alert('Please select a valid PDF document (.pdf).');
      return;
    }

    setUploadingResume(true);
    setResumeMessage(null);
    setCgpaStatusMsg(null);

    const formData = new FormData();
    formData.append('resume', file);

    try {
      const res = await fetch('/api/students/resume', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        const newKey = Date.now();
        setResumeKey(newKey);
        setShowResumeViewer(true);
        setResumeMessage({
          type: 'success',
          text: data.message
        });
        if (data.suggestedCGPA) {
          setDetectedCgpaSuggestion(data.suggestedCGPA);
        }
        await loadResumeBlob(newKey);
        await loadData(showAllBatches);
      } else {
        setResumeMessage({ type: 'error', text: data.message || 'Error processing resume.' });
      }
    } catch (err) {
      setResumeMessage({ type: 'error', text: 'Error uploading resume: ' + err.message });
    } finally {
      setUploadingResume(false);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      processResumeFile(e.target.files[0]);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processResumeFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  // Handle Manual Skill Add
  const handleAddSkill = async (e) => {
    e.preventDefault();
    if (!newSkillName.trim()) return;

    try {
      const res = await fetch('/api/students/skills', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ skill_name: newSkillName.trim(), proficiency_level: 'INTERMEDIATE' })
      });
      const data = await res.json();
      if (data.success) {
        setNewSkillName('');
        loadData(showAllBatches);
      }
    } catch (err) {
      console.error('Error adding skill:', err);
    }
  };

  // Handle Skill Remove
  const handleRemoveSkill = async (skillId) => {
    try {
      const res = await fetch(`/api/students/skills/${skillId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        loadData(showAllBatches);
      } else {
        alert(data.message);
      }
    } catch (err) {
      console.error('Error deleting skill:', err);
    }
  };

  // Handle Apply Action (Checks CGPA beforehand; prompts modal if CGPA is missing!)
  const handleApply = async (job, skipCgpaCheck = false) => {
    if (!skipCgpaCheck && (studentProfile?.cgpa === null || studentProfile?.cgpa === undefined)) {
      setModalCgpaInput('');
      setCgpaApplyModalJob(job);
      return;
    }

    try {
      const res = await fetch(`/api/students/apply/${job.id}`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.status === 400 && data.requires_cgpa) {
        setModalCgpaInput('');
        setCgpaApplyModalJob(job);
        return;
      }
      if (res.status === 410 && data.expired) {
        alert(data.message);
        loadData(showAllBatches);
        return;
      }
      if (data.success) {
        setFeed(prev => prev.map(item => item.id === job.id ? { ...item, has_applied: true } : item));
        window.open(job.apply_url, '_blank', 'noopener,noreferrer');
      } else {
        alert(data.message || 'Could not apply to internship.');
      }
    } catch (err) {
      console.error('Error recording application:', err);
    }
  };

  // Save CGPA inside Apply Modal & proceed directly to apply
  const handleSaveModalCgpaAndApply = async (e) => {
    e.preventDefault();
    const ok = await handleUpdateCGPA(modalCgpaInput);
    if (ok && cgpaApplyModalJob) {
      const targetJob = cgpaApplyModalJob;
      setCgpaApplyModalJob(null);
      await handleApply(targetJob, true);
    }
  };

  // Filter feed + Auto-hide any job whose deadline passed in real-time
  const filteredFeed = feed.filter(job => {
    if (job.deadline && new Date(job.deadline).getTime() <= nowMs) {
      return false;
    }

    const matchesSearch =
      job.company_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      job.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (job.required_skills && job.required_skills.some(s => s.toLowerCase().includes(searchQuery.toLowerCase())));

    if (filterEligibleOnly && !job.is_eligible) return false;
    return matchesSearch;
  });

  const currentBatch = studentProfile?.batch_year || user?.batch_year || 2028;
  const hasCGPA = studentProfile?.cgpa !== null && studentProfile?.cgpa !== undefined;

  return (
    <div className="space-y-6">
      {/* CGPA REQUIRED MODAL BEFORE APPLYING */}
      {cgpaApplyModalJob && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-100 text-amber-700">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Enter Your Verified CGPA</h3>
                  <p className="text-xs text-slate-500">Required before applying to {cgpaApplyModalJob.company_name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCgpaApplyModalJob(null)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200">
              Your academic CGPA is currently empty (we never assume a random number). Please enter your current CGPA (0.01 – 10.00) or upload a resume PDF containing your CGPA.
            </p>

            <form onSubmit={handleSaveModalCgpaAndApply} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Your University CGPA (out of 10.00)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="10"
                  required
                  autoFocus
                  value={modalCgpaInput}
                  onChange={e => setModalCgpaInput(e.target.value)}
                  placeholder="e.g. 8.45"
                  className="w-full text-sm font-bold px-3.5 py-2.5 border border-slate-300 rounded-xl outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCgpaApplyModalJob(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCGPA}
                  className="px-4 py-2 text-xs font-bold bg-blue-700 hover:bg-blue-800 text-white rounded-xl shadow-sm transition flex items-center gap-1.5"
                >
                  {savingCGPA ? 'Saving...' : 'Save CGPA & Proceed to Apply'}
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 1. STUDENT PROFILE & RESUME HEADER */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                Enrolled Student
              </span>
              <span className="text-xs text-slate-500 font-mono">
                University Roll No: <strong className="text-slate-800">{studentProfile?.roll_number || user?.roll_number}</strong>
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">{user?.full_name}</h1>
            <p className="text-xs text-slate-600">
              Department of {studentProfile?.department || user?.department || 'CSE'} • Graphic Era Hill University, Bhimtal
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* PASSOUT / GRADUATION YEAR SELECTOR */}
            <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl px-3.5 py-2 text-center min-w-[140px]">
              <span className="text-3xs text-indigo-700 uppercase tracking-wider block font-bold flex items-center justify-center gap-1 mb-0.5">
                <GraduationCap className="w-3 h-3" /> Passout Batch
              </span>
              <select
                value={currentBatch}
                onChange={e => handleBatchYearChange(e.target.value)}
                disabled={updatingBatch}
                className="text-sm font-black text-indigo-950 bg-white border border-indigo-300 rounded-lg px-2 py-0.5 outline-none focus:ring-1 focus:ring-indigo-600 cursor-pointer"
                title="Select your graduation year to filter internships automatically"
              >
                {PASSOUT_YEARS.map(yr => (
                  <option key={yr} value={yr}>{yr} Passout</option>
                ))}
              </select>
            </div>

            {/* CGPA BOX (Empty beforehand unless user fills or PDF extracts it) */}
            <div className={`border rounded-xl px-4 py-2 text-center min-w-[140px] ${hasCGPA ? 'bg-slate-50 border-slate-200' : 'bg-amber-50 border-amber-300'}`}>
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <span className={`text-3xs uppercase tracking-wider block font-semibold ${hasCGPA ? 'text-slate-500' : 'text-amber-800'}`}>
                  Your CGPA
                </span>
                {!editingCGPA && (
                  <button
                    type="button"
                    onClick={() => {
                      setCgpaInputValue(hasCGPA ? Number(studentProfile.cgpa).toFixed(2) : '');
                      setEditingCGPA(true);
                      setCgpaStatusMsg(null);
                    }}
                    className="text-3xs text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-0.5 hover:underline"
                    title="Enter or update your verified CGPA"
                  >
                    <Edit2 className="w-2.5 h-2.5" /> {hasCGPA ? 'Edit' : 'Set'}
                  </button>
                )}
              </div>

              {editingCGPA ? (
                <div className="flex items-center justify-center gap-1 mt-1">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="10"
                    value={cgpaInputValue}
                    onChange={e => setCgpaInputValue(e.target.value)}
                    className="w-16 text-xs px-1.5 py-1 font-bold border border-blue-400 rounded outline-none text-center bg-white"
                    placeholder="e.g. 8.5"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => handleUpdateCGPA()}
                    disabled={savingCGPA}
                    className="p-1 rounded bg-blue-600 hover:bg-blue-700 text-white"
                    title="Save CGPA"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCGPA(false)}
                    className="p-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-700"
                    title="Cancel"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : hasCGPA ? (
                <div className="flex items-baseline justify-center gap-0.5">
                  <span className="text-xl font-black text-slate-900">
                    {Number(studentProfile.cgpa).toFixed(2)}
                  </span>
                  <span className="text-3xs text-slate-400 font-medium">/ 10</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setCgpaInputValue('');
                    setEditingCGPA(true);
                  }}
                  className="text-xs font-bold text-amber-800 hover:text-amber-950 underline py-1"
                >
                  Not Set (Click to Enter)
                </button>
              )}

              {cgpaStatusMsg && (
                <div className={`mt-1 text-3xs font-medium px-1 rounded ${cgpaStatusMsg.type === 'success' ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {cgpaStatusMsg.text}
                </div>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-center">
              <span className="text-3xs text-slate-500 uppercase tracking-wider block font-semibold">Profile Skills</span>
              <span className="text-xl font-black text-blue-700">{skills.length}</span>
            </div>
          </div>
        </div>

        {/* 2. RESUME UPLOAD & SKILLS EXTRACTION */}
        <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-5">
          <div className="md:col-span-5">
            <label className="text-xs font-bold text-slate-700 block mb-1.5 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-blue-600" />
              Upload Resume (.PDF)
            </label>
            
            <div 
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-4 text-center transition ${dragActive ? 'border-blue-600 bg-blue-50/60' : 'border-slate-300 bg-slate-50/60 hover:border-blue-500'}`}
            >
              <input 
                id="resume-upload-input"
                type="file" 
                accept=".pdf,application/pdf"
                className="sr-only" 
                onChange={handleFileChange}
                disabled={uploadingResume} 
              />
              <label htmlFor="resume-upload-input" className="cursor-pointer block">
                <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center mx-auto mb-1.5 shadow-2xs">
                  <Upload className="w-4 h-4" />
                </div>
                <div className="text-xs font-semibold text-slate-800">
                  {uploadingResume ? 'Saving & Extracting Resume Data...' : resumeBlobUrl ? 'Replace Uploaded Resume PDF' : 'Click to Browse or Drag PDF Here'}
                </div>
                <div className="text-3xs text-slate-500 mt-0.5">
                  PDF stays saved here • Auto-extracts skills & CGPA (if present in PDF)
                </div>
              </label>
            </div>
          </div>

          <div className="md:col-span-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-slate-700 block">
                  Your Technical & Placement Skills ({skills.length})
                </label>
                <form onSubmit={handleAddSkill} className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Add skill (e.g. Docker, SQL)..."
                    value={newSkillName}
                    onChange={e => setNewSkillName(e.target.value)}
                    className="text-xs px-2.5 py-1 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 outline-none bg-white"
                  />
                  <button type="submit" className="text-xs px-2.5 py-1 bg-slate-800 text-white rounded-lg hover:bg-slate-700 font-semibold transition">
                    + Add
                  </button>
                </form>
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-2 bg-slate-50 rounded-xl border border-slate-200">
                {skills.map(s => {
                  const isDefaultSkill = ['C', 'C++', 'Python'].includes(s.skill_name);
                  return (
                    <span 
                      key={s.id} 
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border shadow-2xs ${
                        isDefaultSkill 
                          ? 'bg-blue-50 text-blue-900 border-blue-200 font-semibold' 
                          : 'bg-white text-slate-800 border-slate-200'
                      }`}
                    >
                      {s.skill_name}
                      {isDefaultSkill ? (
                        <span className="text-3xs px-1 py-0.2 bg-blue-200 text-blue-800 rounded font-bold uppercase tracking-wider" title="Mandatory Default Skill">
                          Default
                        </span>
                      ) : (
                        <button 
                          onClick={() => handleRemoveSkill(s.id)}
                          className="text-slate-400 hover:text-rose-600 font-bold ml-0.5 text-sm"
                          title="Remove skill"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  );
                })}
                {skills.length === 0 && (
                  <span className="text-xs text-slate-400 italic py-2">Loading default skills (C, C++, Python)...</span>
                )}
              </div>
            </div>

            {detectedCgpaSuggestion && (
              <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-blue-900 font-medium">
                  <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Resume PDF contains CGPA <strong>{detectedCgpaSuggestion}</strong>. Update your profile CGPA?</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleUpdateCGPA(detectedCgpaSuggestion)}
                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-xs shadow-xs"
                  >
                    Use {detectedCgpaSuggestion}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetectedCgpaSuggestion(null)}
                    className="text-xs text-slate-500 hover:text-slate-700 px-2 py-1"
                  >
                    Keep Current
                  </button>
                </div>
              </div>
            )}

            {resumeMessage && (
              <div className={`mt-3 p-2.5 rounded-lg text-xs flex items-center gap-2 ${resumeMessage.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                <CheckCircle className="w-4 h-4 shrink-0" />
                <span>{resumeMessage.text}</span>
              </div>
            )}
          </div>
        </div>

        {/* 2B. PERSISTENT LIVE RESUME PDF DOCUMENT VIEWER (AUTHENTICATED BLOB) */}
        {(studentProfile?.resume_url || resumeBlobUrl) && (
          <div className="mt-6 pt-5 border-t border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">Your Uploaded College Resume (PDF)</h3>
                    <span className="text-3xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                      Saved on Portal
                    </span>
                  </div>
                  <p className="text-3xs text-slate-500">
                    Your PDF remains saved here across sessions along with extracted skills
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {studentProfile?.resume_summary && (
                  <button
                    type="button"
                    onClick={() => setShowExtractedText(!showExtractedText)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{showExtractedText ? 'Hide Extracted Text' : 'View Extracted Text'}</span>
                  </button>
                )}
                <a
                  href={`/api/students/resume/file?token=${encodeURIComponent(token)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Fullscreen</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShowResumeViewer(!showResumeViewer)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition"
                >
                  {showResumeViewer ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hide PDF</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Show PDF</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {showExtractedText && studentProfile?.resume_summary && (
              <div className="mb-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 font-mono whitespace-pre-wrap max-h-48 overflow-y-auto">
                <div className="text-3xs font-bold uppercase text-indigo-700 mb-1 font-sans">
                  Extracted PDF Text Preview:
                </div>
                {studentProfile.resume_summary}
              </div>
            )}

            {showResumeViewer && (
              <div className="rounded-2xl overflow-hidden border border-slate-300 shadow-md bg-slate-900">
                <div className="bg-slate-800 text-slate-300 px-4 py-2 flex items-center justify-between text-xs border-b border-slate-700">
                  <span className="font-mono text-3xs text-slate-400">
                    Persistent PDF Preview • application/pdf
                  </span>
                  {resumeBlobUrl && (
                    <a
                      href={resumeBlobUrl}
                      download={`Resume_${studentProfile?.roll_number || 'Student'}.pdf`}
                      className="text-3xs text-blue-300 hover:text-white underline font-medium"
                    >
                      Download PDF
                    </a>
                  )}
                </div>
                {loadingPdfBlob ? (
                  <div className="h-[480px] flex items-center justify-center bg-slate-100 text-slate-500 text-xs">
                    Loading PDF document stream...
                  </div>
                ) : resumeBlobUrl ? (
                  <iframe
                    src={resumeBlobUrl}
                    title="Placement Resume PDF Preview"
                    className="w-full h-[540px] bg-white border-0"
                  />
                ) : (
                  <div className="h-40 flex items-center justify-center bg-slate-100 text-slate-500 text-xs">
                    Could not render inline PDF. Click "Open Fullscreen" above to view.
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. SEARCH, PASSOUT BATCH & ELIGIBILITY CONTROLS */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search by company, role, or skill..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full text-xs pl-9 pr-3 py-2 border border-slate-200 rounded-lg outline-none focus:border-blue-600 bg-slate-50 focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showAllBatches}
                onChange={e => setShowAllBatches(e.target.checked)}
                className="rounded text-indigo-600 focus:ring-0"
              />
              Show All Batches (currently filtering for <strong>{currentBatch}</strong>)
            </label>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={filterEligibleOnly}
                onChange={e => setFilterEligibleOnly(e.target.checked)}
                className="rounded text-blue-600 focus:ring-0"
              />
              Eligible Only
            </label>

            <span className="text-xs text-slate-500 font-medium">
              Showing <strong className="text-slate-900">{filteredFeed.length}</strong> Active
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-3xs text-slate-500 border-t border-slate-100 pt-2">
          <span className="flex items-center gap-1.5">
            <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />
            {showAllBatches
              ? `Viewing all ${totalBeforeBatchFilter} verified drives across all passout years.`
              : `Filtered for ${currentBatch} Passout Batch (+ Open to All). ${totalBeforeBatchFilter - feed.length > 0 ? `(${totalBeforeBatchFilter - feed.length} other-year drives hidden)` : ''}`}
          </span>
          <span className="flex items-center gap-1 text-emerald-700 font-medium">
            <Clock className="w-3 h-3" />
            OS Auto-Expiry Active: Expired drives are automatically deleted from view
          </span>
        </div>
      </div>

      {/* 4. PLACEMENT OPPORTUNITY CARDS */}
      <div className="space-y-4">
        {loading ? (
          <div className="bg-white p-12 text-center text-slate-500 rounded-2xl border border-slate-200">
            <div className="animate-spin w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full mx-auto mb-3"></div>
            <p className="text-sm font-medium">Ranking opportunities for {currentBatch} batch using OS MLFQ & Aging...</p>
          </div>
        ) : filteredFeed.length === 0 ? (
          <div className="bg-white p-12 text-center text-slate-500 rounded-2xl border border-slate-200">
            <Briefcase className="w-12 h-12 text-slate-300 mx-auto mb-2" />
            <h3 className="text-base font-semibold text-slate-700">No active opportunities found for {currentBatch} Passout</h3>
            <p className="text-xs text-slate-500 mt-1">
              Try toggling "Show All Batches" above or ask TPO to sync drives for {currentBatch} batch.
            </p>
          </div>
        ) : (
          filteredFeed.map((job) => (
            <div 
              key={job.id} 
              className={`bg-white rounded-2xl border transition duration-200 shadow-xs hover:shadow-md p-5 ${job.is_eligible ? 'border-slate-200 hover:border-blue-400' : 'border-amber-200 bg-amber-50/20'}`}
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                {/* Left Side: Job Title & Meta */}
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200">
                      {job.company_name}
                    </span>

                    {/* Source Attribution Badge */}
                    {job.source === 'LINKEDIN_PUBLIC' ? (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                        LinkedIn / Krishan Kumar
                      </span>
                    ) : job.source === 'MAANG_FEED' ? (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200">
                        MAANG Careers
                      </span>
                    ) : job.source === 'UNSTOP' ? (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-orange-50 text-orange-800 border border-orange-200">
                        Unstop Challenge
                      </span>
                    ) : (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                        Campus Faculty Notice
                      </span>
                    )}

                    {/* Target Passout Batch Badge */}
                    <span className="text-3xs font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 flex items-center gap-1">
                      <GraduationCap className="w-3 h-3" />
                      {job.eligible_batches === 'ALL' ? 'All Batches' : `${job.eligible_batches} Batch`}
                    </span>

                    {/* OS Aging / MLFQ Featured Tag */}
                    {job.is_featured && (
                      <span className="text-3xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-amber-600" />
                        {job.is_starvation_rescued ? 'Boosted (OS Aging)' : `Priority Q${job.current_queue}`}
                      </span>
                    )}

                    {/* Validity Countdown */}
                    <span className="text-3xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-500" />
                      {formatTimeRemaining(job.deadline, nowMs)}
                    </span>

                    <span className="text-xs font-medium px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                      {job.work_mode} • {job.location || 'Remote'}
                    </span>
                  </div>

                  <h2 className="text-lg font-bold text-slate-900">{job.title}</h2>
                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{job.description}</p>

                  {/* Skills Match Section */}
                  <div className="pt-2">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-slate-700">Skills Matching:</span>
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${job.skill_match_percentage >= 70 ? 'bg-emerald-100 text-emerald-800' : job.skill_match_percentage >= 40 ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'}`}>
                        {job.skill_match_percentage}% Skill Overlap
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {job.required_skills?.map((sk, i) => {
                        const isMatched = job.matched_skills?.includes(sk);
                        return (
                          <span 
                            key={i} 
                            className={`text-xs px-2.5 py-0.5 rounded font-medium border ${isMatched ? 'bg-emerald-50 text-emerald-900 border-emerald-300 font-semibold' : 'bg-slate-50 text-slate-500 border-slate-200'}`}
                          >
                            {isMatched ? '✓ ' : ''}{sk}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right Side: Stipend, Eligibility & Apply Button */}
                <div className="lg:w-72 shrink-0 flex flex-col justify-between border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-5 space-y-3">
                  <div>
                    <div className="text-3xs text-slate-500 uppercase tracking-wider font-semibold">Stipend / Package</div>
                    <div className="text-base font-black text-slate-900">{job.stipend_amount || 'Competitive'}</div>
                    <div className="text-3xs text-slate-500 mt-0.5">
                      Min Cutoff: {Number(job.min_cgpa) > 0 ? `${Number(job.min_cgpa).toFixed(1)} CGPA` : 'Open (CGPA Required)'}
                    </div>
                  </div>

                  {/* Eligibility Checklist */}
                  {!job.is_eligible ? (
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-3xs text-amber-900 space-y-1">
                      <div className="font-bold flex items-center gap-1 text-amber-800">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        Eligibility Notice:
                      </div>
                      <ul className="list-disc list-inside space-y-0.5 text-amber-800">
                        {job.eligibility_warnings?.map((w, wi) => (
                          <li key={wi}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-semibold bg-emerald-50 p-2 rounded-lg border border-emerald-200">
                      <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Eligible for this drive</span>
                    </div>
                  )}

                  {/* Apply Action Button */}
                  {job.has_applied ? (
                    <button 
                      disabled
                      className="w-full py-2.5 bg-emerald-100 text-emerald-800 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-default border border-emerald-300"
                    >
                      <Check className="w-4 h-4" />
                      Applied on Portal
                    </button>
                  ) : (
                    <button
                      onClick={() => handleApply(job)}
                      className={`w-full py-2.5 font-bold text-xs rounded-xl shadow-sm transition flex items-center justify-center gap-1.5 ${
                        !hasCGPA
                          ? 'bg-amber-600 hover:bg-amber-700 text-white'
                          : 'bg-blue-700 hover:bg-blue-800 text-white'
                      }`}
                    >
                      {!hasCGPA ? 'Enter CGPA & Apply' : 'Apply on Portal'}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
