"use client";
import { useEffect, useMemo, useState } from "react";

// Interactive stock calculator for the Reports page. The backend sends one
// row per product (unsold pieces already valued at today's gold rate) and
// every filter / total is computed here, so any combination is instant.

interface Stone { name: string; weight: number; total_price: number; notes: string | null; }
interface Row {
  id: string; name: string; barcode: string | null;
  category: string | null; sub_category: string | null;
  purity: string | null; metal: string | null; vendor: string | null;
  is_sold: boolean; on_approval: boolean;
  gross_weight: number; gold_weight: number;
  making_charges: number; total_price: number; cost_price: number | null;
  stones: Stone[];
}

type Status = "IN_HAND" | "SOLD" | "ALL";

const GOLD  = "#C9A84C";
const GREEN = "#5CB87A";
const BLUE  = "#7A9BC9";
const ORANGE = "#E8A45A";

const fmt  = (n: number) => (n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt3 = (n: number) => (n || 0).toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const keyOf = (s: string | null | undefined) => (s || "").trim().toLowerCase();
const NONE = "—";

const pill = (active: boolean) => ({
  padding: "7px 12px",
  border: `1px solid ${active ? "var(--gold)" : "var(--border)"}`,
  background: active ? "var(--gold-subtle)" : "transparent",
  color: active ? "var(--gold)" : "var(--text-muted)",
  fontFamily: "'Didact Gothic', sans-serif", fontSize: "11px",
  letterSpacing: "0.06em", cursor: "pointer",
});

const toggle = (list: string[], v: string) =>
  list.includes(v) ? list.filter(x => x !== v) : [...list, v];

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: "12px", alignItems: "start", marginBottom: "14px" }}>
      <p className="label-caps" style={{ fontSize: "9px", paddingTop: "9px" }}>{label}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{children}</div>
    </div>
  );
}

function Stat({ label, value, unit, color = GOLD, sub }: { label: string; value: string; unit?: string; color?: string; sub?: string }) {
  return (
    <div className="card-luxury" style={{ padding: "18px 20px" }}>
      <p className="label-caps" style={{ marginBottom: "8px", fontSize: "9px" }}>{label}</p>
      <p style={{ fontFamily: "'Playfair Display', serif", fontSize: "24px", fontWeight: 600, color, lineHeight: 1 }}>
        {value}{unit && <span style={{ fontSize: "13px", marginLeft: "4px", color: "var(--text-muted)" }}>{unit}</span>}
      </p>
      {sub && <p style={{ fontSize: "11px", color: "var(--text-muted)", marginTop: "6px" }}>{sub}</p>}
    </div>
  );
}

export default function StockCalculator() {
  const [rows, setRows]       = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState("");

  const [status, setStatus]             = useState<Status>("IN_HAND");
  const [includeApproval, setInclApp]   = useState(true);
  const [categories, setCategories]     = useState<string[]>([]);
  const [subCats, setSubCats]           = useState<string[]>([]);
  const [metals, setMetals]             = useState<string[]>([]);
  const [vendor, setVendor]             = useState("");
  const [stoneKeys, setStoneKeys]       = useState<string[]>([]);
  const [stoneText, setStoneText]       = useState("");
  const [search, setSearch]             = useState("");
  const [showList, setShowList]         = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("token");
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/reports/stock-calculator`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => setRows(Array.isArray(d) ? d : []))
      .catch(() => setError("Could not load stock data."))
      .finally(() => setLoading(false));
  }, []);

  // Distinct option lists, taken from the data so new names appear on their own.
  const options = useMemo(() => {
    const cats = new Set<string>(), subs = new Set<string>(), mets = new Set<string>(), vens = new Set<string>();
    const stones = new Map<string, string>(); // normalised key -> display name
    for (const r of rows) {
      cats.add(r.category || NONE);
      subs.add(r.sub_category || NONE);
      mets.add(r.metal || NONE);
      if (r.vendor) vens.add(r.vendor);
      for (const s of r.stones) if (!stones.has(keyOf(s.name))) stones.set(keyOf(s.name), s.name.trim());
    }
    const sort = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b));
    return {
      cats: sort(cats), subs: sort(subs), mets: sort(mets), vens: sort(vens),
      stones: [...stones.entries()].sort((a, b) => a[1].localeCompare(b[1])),
    };
  }, [rows]);

  const stoneMatches = (s: Stone) => {
    const k = keyOf(s.name);
    const words = stoneText.toLowerCase().split(",").map(w => w.trim()).filter(Boolean);
    if (stoneKeys.length === 0 && words.length === 0) return true;
    return stoneKeys.includes(k) || words.some(w => k.includes(w) || keyOf(s.notes).includes(w));
  };
  const stoneFilterOn = stoneKeys.length > 0 || stoneText.trim() !== "";

  const result = useMemo(() => {
    const q = search.trim().toLowerCase();
    const picked = rows.filter(r => {
      if (status === "IN_HAND" && r.is_sold) return false;
      if (status === "SOLD" && !r.is_sold) return false;
      if (!includeApproval && r.on_approval && !r.is_sold) return false;
      if (categories.length && !categories.includes(r.category || NONE)) return false;
      if (subCats.length && !subCats.includes(r.sub_category || NONE)) return false;
      if (metals.length && !metals.includes(r.metal || NONE)) return false;
      if (vendor && r.vendor !== vendor) return false;
      if (q && !(r.name.toLowerCase().includes(q) || (r.barcode || "").toLowerCase().includes(q))) return false;
      if (stoneFilterOn && !r.stones.some(stoneMatches)) return false;
      return true;
    });

    const t = { pieces: picked.length, gross: 0, gold: 0, value: 0, cost: 0, costMissing: 0, making: 0,
                stoneCt: 0, stoneValue: 0, stoneCount: 0, approval: 0 };
    const byStone = new Map<string, { name: string; count: number; pieces: Set<string>; weight: number; value: number }>();
    const bySub   = new Map<string, { pieces: number; gross: number; gold: number; stoneCt: number; value: number }>();

    for (const r of picked) {
      t.gross += r.gross_weight; t.gold += r.gold_weight; t.value += r.total_price; t.making += r.making_charges;
      if (r.cost_price == null) t.costMissing++; else t.cost += r.cost_price;
      if (r.on_approval && !r.is_sold) t.approval++;
      let rowCt = 0;
      for (const s of r.stones) {
        if (!stoneMatches(s)) continue;
        t.stoneCt += s.weight; t.stoneValue += s.total_price; t.stoneCount++; rowCt += s.weight;
        const k = keyOf(s.name);
        const acc = byStone.get(k) || { name: s.name.trim(), count: 0, pieces: new Set<string>(), weight: 0, value: 0 };
        acc.count++; acc.pieces.add(r.id); acc.weight += s.weight; acc.value += s.total_price;
        byStone.set(k, acc);
      }
      const sk = r.sub_category || r.category || NONE;
      const sa = bySub.get(sk) || { pieces: 0, gross: 0, gold: 0, stoneCt: 0, value: 0 };
      sa.pieces++; sa.gross += r.gross_weight; sa.gold += r.gold_weight; sa.stoneCt += rowCt; sa.value += r.total_price;
      bySub.set(sk, sa);
    }

    return {
      picked, t,
      stones: [...byStone.values()].sort((a, b) => b.weight - a.weight),
      subs: [...bySub.entries()].sort((a, b) => b[1].value - a[1].value),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, status, includeApproval, categories, subCats, metals, vendor, stoneKeys, stoneText, search]);

  const reset = () => {
    setStatus("IN_HAND"); setInclApp(true); setCategories([]); setSubCats([]); setMetals([]);
    setVendor(""); setStoneKeys([]); setStoneText(""); setSearch("");
  };

  if (loading) return <p style={{ color: "var(--text-muted)", fontStyle: "italic", fontFamily: "'Cormorant', serif" }}>Loading stock…</p>;
  if (error)   return <p style={{ color: "var(--text-muted)" }}>{error}</p>;

  const { t } = result;
  const valueLabel = status === "SOLD" ? "Sale Value" : status === "IN_HAND" ? "Current Value" : "Value";

  return (
    <div>
      {/* Filters */}
      <div className="card-ornate" style={{ padding: "24px 28px", marginBottom: "20px" }}>
        <FilterRow label="Stock">
          {([["IN_HAND", "In Hand"], ["SOLD", "Sold"], ["ALL", "All"]] as [Status, string][]).map(([v, l]) => (
            <button key={v} style={pill(status === v)} onClick={() => setStatus(v)}>{l}</button>
          ))}
          {status !== "SOLD" && (
            <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "var(--text-muted)", marginLeft: "10px", cursor: "pointer" }}>
              <input type="checkbox" checked={includeApproval} onChange={e => setInclApp(e.target.checked)} />
              Include pieces on approval from vendors
            </label>
          )}
        </FilterRow>

        <FilterRow label="Category">
          {options.cats.map(c => <button key={c} style={pill(categories.includes(c))} onClick={() => setCategories(toggle(categories, c))}>{c}</button>)}
        </FilterRow>

        <FilterRow label="Type">
          {options.subs.map(c => <button key={c} style={pill(subCats.includes(c))} onClick={() => setSubCats(toggle(subCats, c))}>{c}</button>)}
        </FilterRow>

        <FilterRow label="Metal">
          {options.mets.map(c => <button key={c} style={pill(metals.includes(c))} onClick={() => setMetals(toggle(metals, c))}>{c}</button>)}
        </FilterRow>

        {options.stones.length > 0 && (
          <FilterRow label="Stones">
            {options.stones.map(([k, name]) => (
              <button key={k} style={pill(stoneKeys.includes(k))} onClick={() => setStoneKeys(toggle(stoneKeys, k))}>{name}</button>
            ))}
            <input
              className="input-luxury"
              placeholder="or type e.g. uncut, polki"
              value={stoneText}
              onChange={e => setStoneText(e.target.value)}
              style={{ minWidth: "200px", padding: "7px 10px", fontSize: "12px" }}
            />
          </FilterRow>
        )}

        <FilterRow label="Vendor / Search">
          <select className="input-luxury" value={vendor} onChange={e => setVendor(e.target.value)}
            style={{ padding: "7px 10px", fontSize: "12px", minWidth: "180px" }}>
            <option value="">All vendors</option>
            {options.vens.map(v => <option key={v} value={v}>{v}</option>)}
          </select>
          <input className="input-luxury" placeholder="Product name or barcode" value={search}
            onChange={e => setSearch(e.target.value)} style={{ minWidth: "220px", padding: "7px 10px", fontSize: "12px" }} />
          <button onClick={reset} className="btn-outline" style={{ fontSize: "11px", padding: "7px 14px" }}>Reset</button>
        </FilterRow>

        {stoneFilterOn && (
          <p style={{ fontSize: "11px", color: "var(--text-muted)", fontStyle: "italic", marginTop: "4px" }}>
            Stone filter on: only pieces containing these stones are counted, and stone totals include only the matching stones.
          </p>
        )}
      </div>

      {/* Totals */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "14px", marginBottom: "14px" }}>
        <Stat label="Pieces" value={t.pieces.toLocaleString("en-IN")} color="var(--text-primary)"
          sub={t.approval ? `${t.approval} on approval` : undefined} />
        <Stat label="Gross Weight" value={fmt3(t.gross)} unit="g" />
        <Stat label="Net Gold Weight" value={fmt3(t.gold)} unit="g" color={GOLD} sub="Pure-gold estimate where not entered" />
        <Stat label={stoneFilterOn ? "Matching Stone Weight" : "Total Stone Weight"} value={fmt3(t.stoneCt)} unit="ct" color={BLUE}
          sub={`${t.stoneCount} stone entr${t.stoneCount === 1 ? "y" : "ies"}`} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "14px", marginBottom: "24px" }}>
        <Stat label={valueLabel} value={`₹${fmt(t.value)}`} color={GOLD}
          sub={status === "SOLD" ? "Price at time of sale" : "Unsold pieces at today's gold rate"} />
        <Stat label="Stone Value" value={`₹${fmt(t.stoneValue)}`} color={BLUE} />
        <Stat label="Cost Price" value={`₹${fmt(t.cost)}`} color={ORANGE}
          sub={t.costMissing ? `${t.costMissing} piece(s) have no cost price` : undefined} />
        <Stat label="Making Charges" value={`₹${fmt(t.making)}`} color={GREEN} />
      </div>

      {/* Stone breakdown */}
      {result.stones.length > 0 && (
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border-gold)", overflow: "hidden", marginBottom: "20px" }}>
          <table className="table-luxury">
            <thead><tr><th>Stone</th><th>Entries</th><th>Pieces</th><th>Total Weight</th><th>Total Value</th></tr></thead>
            <tbody>
              {result.stones.map(s => (
                <tr key={s.name}>
                  <td style={{ color: "var(--text-primary)", fontWeight: 500 }}>{s.name}</td>
                  <td>{s.count}</td>
                  <td>{s.pieces.size}</td>
                  <td style={{ color: BLUE }}>{fmt3(s.weight)} ct</td>
                  <td style={{ color: GOLD, fontFamily: "'Playfair Display', serif" }}>₹{fmt(s.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* By type */}
      {result.subs.length > 0 && (
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border-gold)", overflow: "hidden", marginBottom: "20px" }}>
          <table className="table-luxury">
            <thead><tr><th>Type</th><th>Pieces</th><th>Gross Weight</th><th>Net Gold</th><th>Stone Weight</th><th>{valueLabel}</th></tr></thead>
            <tbody>
              {result.subs.map(([name, s]) => (
                <tr key={name}>
                  <td style={{ color: "var(--text-primary)", fontWeight: 500 }}>{name}</td>
                  <td>{s.pieces}</td>
                  <td>{fmt3(s.gross)} g</td>
                  <td style={{ color: GOLD }}>{fmt3(s.gold)} g</td>
                  <td style={{ color: BLUE }}>{fmt3(s.stoneCt)} ct</td>
                  <td style={{ color: GOLD, fontFamily: "'Playfair Display', serif" }}>₹{fmt(s.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Matching products */}
      <button onClick={() => setShowList(!showList)} className="btn-outline" style={{ fontSize: "11px", marginBottom: "12px" }}>
        {showList ? "▾ Hide" : "▸ Show"} the {t.pieces} matching piece{t.pieces === 1 ? "" : "s"}
      </button>
      {showList && (
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--border-gold)", overflow: "auto", maxHeight: "480px" }}>
          <table className="table-luxury">
            <thead><tr><th>Product</th><th>Type</th><th>Metal</th><th>Gross</th><th>Net Gold</th><th>Stones</th><th>Value</th><th>Status</th></tr></thead>
            <tbody>
              {result.picked.map(r => {
                const st = r.stones.filter(stoneMatches);
                return (
                  <tr key={r.id}>
                    <td><a href={`/products/${r.id}`} style={{ color: "var(--text-primary)" }}>{r.name}</a>
                      {r.barcode && <span style={{ fontSize: "10px", color: "var(--text-muted)", marginLeft: "6px" }}>{r.barcode}</span>}</td>
                    <td>{r.sub_category || r.category || NONE}</td>
                    <td>{r.metal || NONE}</td>
                    <td>{fmt3(r.gross_weight)} g</td>
                    <td>{fmt3(r.gold_weight)} g</td>
                    <td style={{ fontSize: "11px" }}>{st.length ? st.map(s => `${s.name} ${fmt3(s.weight)}ct`).join(", ") : NONE}</td>
                    <td style={{ color: GOLD }}>₹{fmt(r.total_price)}</td>
                    <td style={{ fontSize: "11px" }}>{r.is_sold ? "Sold" : r.on_approval ? "On approval" : "In hand"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
