import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json());

  // In-memory store for ping targets (since we don't have a DB).
  // In a real scenario, the client could restore these to the server on load.
  const targets = new Map<string, {
    id: string;
    url: string;
    description: string;
    intervalMs: number;
    status: 'running' | 'paused';
    lastPing: Date | null;
    lastStatus: number | null;
    timerId: ReturnType<typeof setInterval> | null;
  }>();

  // Ping logic
  const doPing = async (id: string) => {
    const target = targets.get(id);
    if (!target || target.status !== 'running') return;
    
    try {
      const response = await fetch(target.url, { 
        method: 'GET',
        // Some free tier sites block simple bot user agents, let's fake a normal one
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;'
        }
      });
      target.lastStatus = response.status;
    } catch (e) {
      target.lastStatus = 0; // Error / Unreachable
    } finally {
      target.lastPing = new Date();
    }
  };

  // API Routes
  app.get("/api/targets", (req, res) => {
    const list = Array.from(targets.values()).map(t => ({
      id: t.id,
      url: t.url,
      description: t.description,
      intervalMs: t.intervalMs,
      status: t.status,
      lastPing: t.lastPing,
      lastStatus: t.lastStatus
    }));
    res.json({ targets: list });
  });

  app.post("/api/targets", (req, res) => {
    const { url, description, intervalMinutes } = req.body;
    if (!url || !intervalMinutes) {
      res.status(400).json({ error: "Missing url or intervalMinutes" });
      return;
    }

    try {
      new URL(url); // validate url
    } catch {
      res.status(400).json({ error: "Invalid URL" });
      return;
    }

    const id = Date.now().toString();
    const intervalMs = intervalMinutes * 60 * 1000;
    
    const target = {
      id,
      url,
      description: description || "",
      intervalMs,
      status: 'running' as const,
      lastPing: null,
      lastStatus: null,
      timerId: null as ReturnType<typeof setInterval> | null
    };

    target.timerId = setInterval(() => doPing(id), intervalMs);
    targets.set(id, target);
    
    // Do initial ping immediately
    doPing(id);

    res.json({ success: true, target: { ...target, timerId: undefined } });
  });

  app.delete("/api/targets/:id", (req, res) => {
    const id = req.params.id;
    const target = targets.get(id);
    if (target) {
      if (target.timerId) clearInterval(target.timerId);
      targets.delete(id);
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Not found" });
    }
  });

  app.post("/api/targets/:id/toggle", (req, res) => {
    const id = req.params.id;
    const target = targets.get(id);
    if (target) {
      if (target.status === 'running') {
        target.status = 'paused';
        if (target.timerId) {
          clearInterval(target.timerId);
          target.timerId = null;
        }
      } else {
        target.status = 'running';
        target.timerId = setInterval(() => doPing(id), target.intervalMs);
        doPing(id); // Immediate ping on resume
      }
      res.json({ success: true, status: target.status });
    } else {
      res.status(404).json({ error: "Not found" });
    }
  });

  // Since we might lose in-memory state on container restart, provide a sync endpoint
  // where the client can send its saved targets state to restore the timers.
  app.post("/api/sync", (req, res) => {
    const { clientTargets } = req.body; // Array of { id, url, intervalMs, status }
    
    if (Array.isArray(clientTargets)) {
      clientTargets.forEach(ct => {
        if (!targets.has(ct.id)) {
          const target = {
            id: ct.id,
            url: ct.url,
            description: ct.description || "",
            intervalMs: ct.intervalMs,
            status: ct.status,
            lastPing: null,
            lastStatus: null,
            timerId: null as ReturnType<typeof setInterval> | null
          };
          
          if (target.status === 'running') {
            target.timerId = setInterval(() => doPing(target.id), target.intervalMs);
            doPing(target.id);
          }
          
          targets.set(target.id, target);
        }
      });
    }
    
    const list = Array.from(targets.values()).map(t => ({
      id: t.id,
      url: t.url,
      intervalMs: t.intervalMs,
      status: t.status,
      lastPing: t.lastPing,
      lastStatus: t.lastStatus
    }));
    res.json({ targets: list });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch(console.error);
