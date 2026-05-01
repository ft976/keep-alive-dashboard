import { useState, useEffect, FormEvent } from 'react';
import { motion } from 'motion/react';
import { Activity, Play, Square, Trash2, Plus, Globe, Clock, CheckCircle2, XCircle, AlertCircle, ArrowUp, ArrowDown } from 'lucide-react';

type Target = {
  id: string;
  url: string;
  description?: string;
  intervalMs: number;
  status: 'running' | 'paused';
  lastPing: string | null;
  lastStatus: number | null;
};

export default function App() {
  const [targets, setTargets] = useState<Target[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [intervalInput, setIntervalInput] = useState('14');
  const [urlError, setUrlError] = useState('');
  const [isSyncing, setIsSyncing] = useState(true);
  const [sortBy, setSortBy] = useState<'url' | 'lastPing' | 'status'>('url');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [targetToDelete, setTargetToDelete] = useState<string | null>(null);

  // Sync with server on mount
  useEffect(() => {
    const syncWithServer = async () => {
      try {
        const saved = localStorage.getItem('keepAliveTargets');
        const clientTargets = saved ? JSON.parse(saved) : [];
        
        const res = await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientTargets })
        });
        
        if (res.ok) {
          const data = await res.json();
          setTargets(data.targets);
          // Update localstorage to match server's list of IDs/configs
          const toSave = data.targets.map((t: Target) => ({ 
            id: t.id, url: t.url, description: t.description, intervalMs: t.intervalMs, status: t.status 
          }));
          localStorage.setItem('keepAliveTargets', JSON.stringify(toSave));
        }
      } catch (e) {
        console.error("Failed to sync with server", e);
      } finally {
        setIsSyncing(false);
      }
    };
    syncWithServer();
  }, []);

  // Poll server for status
  useEffect(() => {
    if (isSyncing) return;
    const pollId = setInterval(async () => {
      try {
        const res = await fetch('/api/targets');
        if (res.ok) {
          const data = await res.json();
          setTargets(data.targets);
        }
      } catch (e) {
        // Ignore polling errors to prevent spam
      }
    }, 5000);
    return () => clearInterval(pollId);
  }, [isSyncing]);

  const saveToLocal = (newList: Target[]) => {
    const toSave = newList.map(t => ({ 
      id: t.id, url: t.url, description: t.description, intervalMs: t.intervalMs, status: t.status 
    }));
    localStorage.setItem('keepAliveTargets', JSON.stringify(toSave));
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setUrlError('');
    if (!urlInput.trim()) {
      setUrlError('URL is required.');
      return;
    }
    
    // Ensure URL has protocol
    let finalUrl = urlInput.trim();
    if (!finalUrl.startsWith('http://') && !finalUrl.startsWith('https://')) {
      finalUrl = 'https://' + finalUrl;
    }

    try {
      const parsed = new URL(finalUrl);
      if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
        setUrlError('Please enter a valid domain (e.g., example.com).');
        return;
      }
    } catch {
      setUrlError('Please enter a valid URL.');
      return;
    }

    try {
      const res = await fetch('/api/targets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: finalUrl, description: descriptionInput, intervalMinutes: parseInt(intervalInput) || 14 })
      });
      if (res.ok) {
        const data = await res.json();
        const newList = [...targets, data.target];
        setTargets(newList);
        saveToLocal(newList);
        setUrlInput('');
        setDescriptionInput('');
        setUrlError('');
      } else {
        setUrlError("Failed to add target. Check the URL.");
      }
    } catch (e) {
      setUrlError("Error adding target. Server might be down.");
    }
  };

  const confirmDelete = (id: string) => {
    setTargetToDelete(id);
  };

  const executeDelete = async () => {
    if (!targetToDelete) return;
    try {
      await fetch(`/api/targets/${targetToDelete}`, { method: 'DELETE' });
      const newList = targets.filter(t => t.id !== targetToDelete);
      setTargets(newList);
      saveToLocal(newList);
    } catch (e) {
      console.error(e);
    } finally {
      setTargetToDelete(null);
    }
  };

  const cancelDelete = () => {
    setTargetToDelete(null);
  };

  const handleToggle = async (id: string) => {
    try {
      const res = await fetch(`/api/targets/${id}/toggle`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        const newList = targets.map(t => t.id === id ? { ...t, status: data.status } : t);
        setTargets(newList);
        saveToLocal(newList);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const formatRelTime = (dateStr: string | null) => {
    if (!dateStr) return 'Never';
    const date = new Date(dateStr);
    const diff = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diff < 10) return 'Just now';
    if (diff < 60) return `${diff}s ago`;
    const mins = Math.floor(diff / 60);
    return `${mins}m ago`;
  };

  const getDomain = (url: string) => {
    try {
      return new URL(url).hostname;
    } catch {
      return url;
    }
  };

  const sortedTargets = [...targets].sort((a, b) => {
    let result = 0;
    if (sortBy === 'url') {
      result = a.url.localeCompare(b.url);
    } else if (sortBy === 'lastPing') {
      const timeA = a.lastPing ? new Date(a.lastPing).getTime() : 0;
      const timeB = b.lastPing ? new Date(b.lastPing).getTime() : 0;
      result = timeA - timeB;
    } else if (sortBy === 'status') {
      const statusA = a.status === 'running' ? 1 : 0;
      const statusB = b.status === 'running' ? 1 : 0;
      result = statusA - statusB;
    }
    return sortOrder === 'asc' ? result : -result;
  });

  return (
    <div className="min-h-screen bg-[#f5f5f5] text-[#1a1a1a] font-sans p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-8">
        
        {/* Header */}
        <header className="flex items-center gap-3 mb-8">
          <div className="w-12 h-12 rounded-2xl bg-black text-white flex items-center justify-center">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Keep-Alive Dashboard</h1>
            <p className="text-sm text-[#7a7a7a]">Prevent sleeping on Render, Heroku & more.</p>
          </div>
        </header>

        {/* Add Form */}
        <section className="bg-white p-6 rounded-[24px] shadow-sm border border-black/5">
          <form onSubmit={handleAdd} className="flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row gap-4 items-end">
              <div className="flex-1 w-full space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-[#7a7a7a]">Target URL</label>
                <div className="relative">
                  <Globe className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 ${urlError ? 'text-red-400' : 'text-[#a0a0a0]'}`} />
                  <input 
                    type="text" 
                    value={urlInput}
                    onChange={e => { setUrlInput(e.target.value); if (urlError) setUrlError(''); }}
                    placeholder="my-render-app.onrender.com" 
                    className={`w-full pl-10 pr-4 py-3 rounded-xl bg-[#f5f5f5] outline-none transition-all ${urlError ? 'border border-red-500 focus:ring-2 focus:ring-red-500' : 'border-none focus:ring-2 focus:ring-black'}`}
                    required
                  />
                </div>
                {urlError && <p className="text-xs text-red-500 mt-1">{urlError}</p>}
              </div>
              <div className="w-full sm:w-1/3 max-w-[200px] space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-[#7a7a7a] truncate">Interval (min)</label>
                <input 
                  type="number" 
                  min="1"
                  max="60"
                  value={intervalInput}
                  onChange={e => setIntervalInput(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-[#f5f5f5] border-none outline-none focus:ring-2 focus:ring-black transition-all"
                  required
                />
              </div>
            </div>
            
            <div className="flex flex-col sm:flex-row gap-4 items-end">
              <div className="flex-1 w-full space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-[#7a7a7a]">Description (Optional)</label>
                <input 
                  type="text" 
                  value={descriptionInput}
                  onChange={e => setDescriptionInput(e.target.value)}
                  placeholder="E.g., Production API server" 
                  className="w-full px-4 py-3 rounded-xl bg-[#f5f5f5] border-none outline-none focus:ring-2 focus:ring-black transition-all"
                />
              </div>
              <button type="submit" className="w-full sm:w-auto px-6 py-3 rounded-xl bg-black text-white font-medium hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2 h-[48px]">
                <Plus className="w-4 h-4" />
                Add
              </button>
            </div>
          </form>
        </section>

        {/* List */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#7a7a7a]">Active Targets</h2>
            {targets.length > 0 && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-[#a0a0a0]">Sort by:</span>
                <select 
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'url' | 'lastPing' | 'status')}
                  className="bg-white border border-black/10 rounded-lg px-2 py-1.5 outline-none focus:ring-2 focus:ring-black/5"
                >
                  <option value="url">URL</option>
                  <option value="lastPing">Last Ping Time</option>
                  <option value="status">Status</option>
                </select>
                <button
                  onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                  className="bg-white border border-black/10 rounded-lg p-1.5 hover:bg-neutral-50 transition-colors shrink-0"
                  title="Toggle sort order"
                >
                  {sortOrder === 'asc' ? <ArrowUp className="w-4 h-4 text-[#4a4a4a]" /> : <ArrowDown className="w-4 h-4 text-[#4a4a4a]" />}
                </button>
              </div>
            )}
          </div>
          
          {targets.length === 0 && !isSyncing && (
            <div className="text-center py-12 bg-white rounded-[24px] border border-black/5 border-dashed">
              <p className="text-[#a0a0a0]">No active targets. Add a URL above to start pinging.</p>
            </div>
          )}

          <div className="grid gap-4">
            {sortedTargets.map(target => (
              <motion.div 
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                key={target.id}
                className="bg-white p-5 rounded-[24px] shadow-sm border border-black/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4 overflow-hidden w-full">
                  <div className={`mt-1 shrink-0 w-2.5 h-2.5 rounded-full ${target.status === 'running' ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)] animate-pulse' : 'bg-neutral-300'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <img 
                        src={`https://www.google.com/s2/favicons?domain=${getDomain(target.url)}&sz=64`} 
                        alt="favicon" 
                        className="w-5 h-5 rounded-sm bg-neutral-100 object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                      <p className="font-medium truncate text-base">{target.url}</p>
                    </div>
                    {target.description && (
                      <p className="text-sm text-neutral-500 truncate mt-0.5">{target.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-sm text-[#7a7a7a]">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        Every {Math.round(target.intervalMs / 60000)}m
                      </span>
                      <span className="flex items-center gap-1">
                        <Activity className="w-3.5 h-3.5" />
                        Last ping: {formatRelTime(target.lastPing)}
                      </span>
                      {target.lastStatus !== null && (
                        <span className={`flex items-center gap-1 ${target.lastStatus === 200 ? 'text-emerald-600' : 'text-rose-500'}`}>
                          {target.lastStatus === 200 ? <CheckCircle2 className="w-3.5 h-3.5" /> : (target.lastStatus === 0 ? <AlertCircle className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />)}
                          {target.lastStatus === 0 ? 'Failed' : target.lastStatus}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                  <button 
                    onClick={() => handleToggle(target.id)}
                    className="p-2.5 rounded-xl bg-[#f5f5f5] text-[#1a1a1a] hover:bg-neutral-200 transition-colors"
                    title={target.status === 'running' ? 'Pause target' : 'Resume target'}
                  >
                    {target.status === 'running' ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                  </button>
                  <button 
                    onClick={() => confirmDelete(target.id)}
                    className="p-2.5 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-100 transition-colors"
                    title="Delete target"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        </section>

      </div>

      {/* Delete Confirmation Modal */}
      {targetToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-xl focus:outline-none"
          >
            <h3 className="text-lg font-semibold mb-2">Delete Target</h3>
            <p className="text-neutral-600 mb-6 text-sm">
              Are you sure you want to delete this target? The keep-alive pings will stop immediately.
            </p>
            <div className="flex justify-end gap-3">
              <button 
                onClick={cancelDelete}
                className="px-4 py-2 rounded-xl text-neutral-600 font-medium hover:bg-neutral-100 transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={executeDelete}
                className="px-4 py-2 rounded-xl bg-rose-500 text-white font-medium hover:bg-rose-600 transition-colors"
              >
                Delete
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}

