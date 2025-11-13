// src/App.tsx
import React, { useEffect, useMemo, useState } from "react";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";

const BASE_URL = (import.meta as any).env?.VITE_API_URL ?? "http://localhost:4000/api";

async function http(path: string) {
  const res = await fetch(`${BASE_URL}${path}`);
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || res.statusText);
  return res.json();
}

const api = {
  recommended: (params?: { limit?: number; days?: number; from?: string; category?: string }) => {
    const q = new URLSearchParams();
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.days) q.set("days", String(params.days));
    if (params?.from) q.set("from", params.from);
    if (params?.category) q.set("category", params.category);
    const qs = q.toString() ? `?${q.toString()}` : "";
    return http(`/events/recommended${qs}`);
  },
};

function HomePage() {
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const data = await api.recommended({ limit: 8, days: 30 });
        setEvents(data?.events ?? []);
      } catch (e: any) {
        setErr(e.message ?? String(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div style={{ maxWidth: 900, margin: "0 auto" }}>
      <header style={{ padding: "24px 0" }}>
        <h1 style={{ margin: 0 }}>MindPlanner Lite</h1>
        <p style={{ color: "#555", marginTop: 6 }}>Find upcoming events you’ll actually go to.</p>
        <nav style={{ display: "flex", gap: 12, marginTop: 12 }}>
          <Link to="/">Home</Link>
          <Link to="/page">Public Page</Link>
        </nav>
      </header>

      <section>
        <h2>Recommended</h2>
        {loading && <p>Loading…</p>}
        {err && <p style={{ color: "crimson" }}>{err}</p>}
        {!loading && !err && events.length === 0 && <p>No recommended events yet.</p>}
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
          {events.map((e) => (
            <li key={e.eventId} style={{ border: "1px solid #eee", borderRadius: 12, padding: 12 }}>
              <strong>{e.title}</strong>
              {e.category ? <span style={{ color: "#666" }}> · {e.category}</span> : null}
              <div style={{ fontSize: 13, color: "#666", marginTop: 6 }}>
                {new Date(e.startsAt).toLocaleString()} → {new Date(e.endsAt).toLocaleString()}
              </div>
              {e.location && <div style={{ fontSize: 13, color: "#666" }}>{e.location}</div>}
              {"popularity" in e && (
                <div style={{ marginTop: 6, fontSize: 12, color: "#888" }}>
                  Popularity: {e.popularity}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function PublicPage() {
  const [category, setCategory] = useState("");
  const [days, setDays] = useState(30);
  const [limit, setLimit] = useState(12);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [events, setEvents] = useState<any[]>([]);

  const params = useMemo(() => {
    const p: any = { limit, days };
    if (category.trim()) p.category = category.trim();
    return p;
  }, [category, days, limit]);

  async function load() {
    setLoading(true);
    setErr("");
    try {
      const d = await api.recommended(params);
      setEvents(d?.events ?? []);
    } catch (e: any) {
      setErr(e.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto" }}>
      <header style={{ padding: "16px 0" }}>
        <h2 style={{ margin: 0 }}>All Upcoming (Recommended)</h2>
        <p style={{ color: "#666", marginTop: 6 }}>Public list, ranked by popularity then soonest start.</p>
        <nav style={{ display: "flex", gap: 12, marginTop: 8 }}>
          <Link to="/">← Home</Link>
          <Link to="/page">/page</Link>
        </nav>
      </header>

      <div style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 16, flexWrap: "wrap" }}>
        <div>
          <label style={{ display: "block", fontSize: 12, color: "#666" }}>Category</label>
          <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. tech" />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 12, color: "#666" }}>Days ahead</label>
          <input type="number" min={1} max={120} value={days} onChange={(e) => setDays(Number(e.target.value) || 30)} />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 12, color: "#666" }}>Limit</label>
          <input type="number" min={1} max={50} value={limit} onChange={(e) => setLimit(Number(e.target.value) || 12)} />
        </div>
        <button onClick={load} disabled={loading}>{loading ? "Loading…" : "Apply"}</button>
      </div>

      {err && <p style={{ color: "crimson" }}>{err}</p>}
      {!err && events.length === 0 && !loading && <p>No events found for these filters.</p>}

      <ul style={{ listStyle: "none", padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
        {events.map((e) => (
          <li key={e.eventId} style={{ border: "1px solid #eee", borderRadius: 12, padding: 12 }}>
            <strong>{e.title}</strong>
            {e.category ? <span style={{ color: "#666" }}> · {e.category}</span> : null}
            <div style={{ fontSize: 13, color: "#666", marginTop: 6 }}>
              {new Date(e.startsAt).toLocaleString()} → {new Date(e.endsAt).toLocaleString()}
            </div>
            {e.location && <div style={{ fontSize: 13, color: "#666" }}>{e.location}</div>}
            {"popularity" in e && (
              <div style={{ marginTop: 6, fontSize: 12, color: "#888" }}>
                Popularity: {e.popularity}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/page" element={<PublicPage />} />
      </Routes>
    </BrowserRouter>
  );
}
