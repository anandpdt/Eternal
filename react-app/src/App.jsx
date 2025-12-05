import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Activity,
  Server,
  Box,
  Search,
  Database,
  AlertCircle,
  QrCode,
  Zap
} from 'lucide-react';

/**
 * App.jsx
 * - Uses local SSE server for live updates: GET /inventory and EventSource /events
 * - Replace BASE_URL if your server is on a different machine
 */
const BASE_URL = 'http://localhost:5000'; // <-- change to http://<RPi-IP>:5000 if needed

export default function App() {
  const [inventory, setInventory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [lastUpdate, setLastUpdate] = useState(null);
  const esRef = useRef(null);

  // 1) Initial load from /inventory
  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        setLoading(true);
        const res = await fetch(`${BASE_URL}/inventory`);
        if (!res.ok) throw new Error('Network response not ok');
        const data = await res.json();
        if (!mounted) return;
        const normalized = data.map(normalizeItem);
        normalized.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        setInventory(normalized);
        setLastUpdate(new Date());
        setError(null);
      } catch (err) {
        console.error('Initial load failed', err);
        if (mounted) setError('Unable to load local inventory. Is the server running?');
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => { mounted = false; };
  }, []);

  // 2) SSE for live updates
  useEffect(() => {
    const url = `${BASE_URL}/events`;
    const es = new EventSource(url);
    esRef.current = es;

    es.onopen = () => console.log('SSE connected');
    es.onerror = (e) => {
      console.warn('SSE error', e);
      // optionally setError('Live feed interrupted.');
    };

    es.onmessage = (e) => {
      // ignore comments/pings which may not be JSON
      try {
        const payload = JSON.parse(e.data);
        // payload: { event: 'add'|'change'|'remove', file, data }
        setInventory(prev => {
          const copy = [...prev];
          const idx = copy.findIndex(it => it._file === payload.file || it.id === payload.file);

          if (payload.event === 'add' || payload.event === 'change') {
            const item = normalizeItem({ id: payload.file, _file: payload.file, ...payload.data });
            if (idx >= 0) copy[idx] = item;
            else copy.unshift(item);
          } else if (payload.event === 'remove') {
            if (idx >= 0) copy.splice(idx, 1);
          }

          copy.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
          return copy;
        });
        setLastUpdate(new Date());
      } catch (err) {
        // not JSON (e.g., keepalive pings), ignore
      }
    };

    return () => {
      es.close();
    };
  }, []);

  // Helpers
  const parseQrData = (qrString) => {
    const parts = (qrString || 'N/A_N/A_N/A').split('_');
    return {
      rackId: parts[0] || '?',
      shelfId: parts[1] || '?',
      itemCode: parts[2] || '?',
      fullCode: qrString,
    };
  };

  // Normalizes different timestamp formats into seconds (Number)
  function normalizeItem(item) {
    const out = { ...item };
    // If Firestore style: { timestamp: { seconds: 12345 } }
    if (out.timestamp && typeof out.timestamp === 'object' && 'seconds' in out.timestamp) {
      out.timestamp = Number(out.timestamp.seconds);
    } else if (out.timestamp && typeof out.timestamp === 'string') {
      // ISO string? convert to seconds
      const parsed = Date.parse(out.timestamp);
      if (!isNaN(parsed)) out.timestamp = Math.floor(parsed / 1000);
    } else if (out.timestamp && typeof out.timestamp === 'number') {
      // milliseconds? detect by length (>=13 digits)
      if (String(Math.abs(out.timestamp)).length > 12) {
        out.timestamp = Math.floor(out.timestamp / 1000);
      } else {
        out.timestamp = Number(out.timestamp);
      }
    } else {
      // fallback: now
      out.timestamp = Math.floor(Date.now() / 1000);
    }
    return out;
  }

  const filteredInventory = inventory.filter(item =>
    (item.qrCode || item._file || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const stats = useMemo(() => {
    const uniqueRacks = new Set();
    const uniqueItems = new Set();
    inventory.forEach(i => {
      const parsed = parseQrData(i.qrCode);
      if (parsed.rackId) uniqueRacks.add(parsed.rackId);
      if (parsed.itemCode) uniqueItems.add(parsed.itemCode);
    });
    return { total: inventory.length, racks: uniqueRacks.size, skus: uniqueItems.size };
  }, [inventory]);

  return (
    <div className="min-h-screen bg-[#0d1117] text-[#c9d1d9] font-sans selection:bg-green-900 selection:text-white">
      {/* Top Bar */}
      <header className="bg-[#161b22] border-b border-green-900/40 sticky top-0 z-50 backdrop-blur-md bg-opacity-95 shadow-2xl">
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-900/10 rounded-lg border border-green-500/20 shadow-[0_0_15px_rgba(74,222,128,0.1)]">
              <QrCode className="w-6 h-6 text-green-500" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold tracking-wider text-white">
                ETERNAL <span className="text-green-500">INVENTORY</span>
              </h1>
              <div className="flex items-center gap-2 text-xs font-mono text-gray-500">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                <span>SYSTEM ONLINE</span>
                {lastUpdate && (
                  <span className="hidden sm:inline text-green-500/50">
                    // LAST SYNC: {lastUpdate.toLocaleTimeString()}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="w-full md:w-auto relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 group-focus-within:text-green-500 transition-colors" />
            <input
              type="text"
              placeholder="Search Database..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full md:w-64 bg-[#0d1117] border border-gray-700 rounded-lg py-2 pl-10 pr-4 text-sm focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500/20 transition-all placeholder:text-gray-600"
            />
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
        {/* Error Notification */}
        {error && (
          <div className="bg-red-900/10 border border-red-500/20 text-red-200 p-4 rounded-lg flex items-center gap-3 animate-bounce-in">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <p className="text-sm">{error}</p>
          </div>
        )}

        {/* Live Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard
            title="Total Inventory"
            value={stats.total}
            icon={<Box className="w-5 h-5 text-green-500" />}
            color="border-green-500/20"
          />
          <StatCard
            title="Active Rack Units"
            value={`${stats.racks}/5`}
            icon={<Server className="w-5 h-5 text-blue-400" />}
            color="border-blue-500/20"
          />
          <StatCard
            title="Unique SKUs"
            value={stats.skus}
            icon={<Activity className="w-5 h-5 text-purple-400" />}
            color="border-purple-500/20"
          />
        </div>

        {/* Data Feed */}
        <div className="bg-[#161b22] rounded-xl border border-gray-800 shadow-xl overflow-hidden relative">
          <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-green-500 to-transparent opacity-50"></div>

          <div className="p-4 border-b border-gray-800 flex justify-between items-center bg-[#161b22]">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-gray-400" />
              Real-Time Feed
            </h2>
            <div className="flex items-center gap-2">
              {loading && <Zap className="w-4 h-4 text-yellow-500 animate-pulse" />}
              <span className="text-xs font-mono text-gray-500 bg-[#0d1117] px-2 py-1 rounded border border-gray-800">
                {filteredInventory.length} RECORDS
              </span>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[70vh] scrollbar-thin scrollbar-thumb-gray-700 scrollbar-track-transparent">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#0d1117] sticky top-0 z-10 shadow-sm text-xs uppercase tracking-wider text-gray-400 font-medium">
                <tr>
                  <th className="p-4 w-16">#</th>
                  <th className="p-4 text-green-500">Rack ID</th>
                  <th className="p-4 text-blue-400">Shelf ID</th>
                  <th className="p-4 text-purple-400">Item Code</th>
                  <th className="p-4 hidden sm:table-cell text-gray-500">Raw QR</th>
                  <th className="p-4 text-right text-gray-500">Logged At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan="6" className="p-12 text-center text-gray-500 animate-pulse">
                      Establishing secure downlink...
                    </td>
                  </tr>
                ) : filteredInventory.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="p-16 text-center text-gray-600">
                      <div className="flex flex-col items-center justify-center opacity-50">
                        <Box className="w-12 h-12 mb-2" />
                        <p>No inventory data detected.</p>
                        <p className="text-xs mt-1">System is listening for updates from host.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredInventory.map((item, index) => {
                    const parsed = parseQrData(item.qrCode);
                    return (
                      <tr key={item.id || index} className="group hover:bg-[#1c2128] transition-colors duration-100">
                        <td className="p-4 text-gray-600 font-mono text-xs">{inventory.length - index}</td>
                        <td className="p-4 font-bold text-white group-hover:text-green-400 transition-colors">{parsed.rackId}</td>
                        <td className="p-4 text-gray-300">{parsed.shelfId}</td>
                        <td className="p-4 font-mono text-gray-400">{parsed.itemCode}</td>
                        <td className="p-4 hidden sm:table-cell text-xs text-gray-600 font-mono tracking-tight">{parsed.fullCode}</td>
                        <td className="p-4 text-right text-gray-500 text-xs font-mono">
                          {item.timestamp ? new Date((item.timestamp || 0) * 1000).toLocaleTimeString() : '--:--:--'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}

function StatCard({ title, value, icon, color }) {
  return (
    <div className={`bg-[#161b22] p-5 rounded-xl border ${color || 'border-gray-800'} hover:bg-[#1c2128] transition-all shadow-lg group`}>
      <div className="flex justify-between items-start mb-4">
        <div>
          <p className="text-gray-500 text-xs uppercase tracking-wider font-bold mb-1 group-hover:text-gray-300 transition-colors">{title}</p>
          <h3 className="text-3xl font-bold text-white">{value}</h3>
        </div>
        <div className="p-2 bg-[#0d1117] rounded-lg border border-gray-800 group-hover:border-gray-600 transition-colors">
          {icon}
        </div>
      </div>
    </div>
  );
}
