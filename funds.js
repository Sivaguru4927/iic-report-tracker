// Fund utilisation tab: fund allocated to each department (typed by the coordinator), fund utilised
// (added up from the reports departments submit, never typed) and the balance (allocated − utilised, never typed).
// Works on { depts, reports, funds } from the tracker. The host page sets IICFunds.save = async (id, row) => {…}.
(function () {
  const ACAD_START = 8;            // IIC year runs September – August
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const byName = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: "base" });
  const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const dateOf = r => {
    const m = /^(\d{4})-(\d{2})$/.exec(r.month || "");
    return m ? new Date(+m[1], +m[2] - 1, 15) : new Date(r.created_at || r.createdAt || 0);
  };
  const ayOf = d => d.getMonth() >= ACAD_START ? d.getFullYear() : d.getFullYear() - 1;
  const ayLabel = y => y + "–" + String((y + 1) % 100).padStart(2, "0");
  const monthLabel = k => { const m = /^(\d{4})-(\d{2})$/.exec(k || ""); return m ? FULL[+m[2] - 1] + " " + m[1] : ""; };
  const day = s => { try { return new Date(s).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); } catch (e) { return ""; } };
  const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
  const money = n => { const v = num(n), f = Math.abs(v) % 1 ? 2 : 0; return (v < 0 ? "−" : "") + "₹ " + Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: f, maximumFractionDigits: 2 }); };
  const fid = (y, type, dept) => y + "|" + type + "|" + dept;
  // a report's fund counts unless the report was rejected
  const usedOf = r => (r.fund_used || r.fundUsed) && r.verification !== "Rejected" && (!r.submission || r.submission === "Submitted") ? num(r.fund_amount ?? r.fundAmount) : 0;

  const LOCK = '<svg class="lock" viewBox="0 0 16 16" width="11" height="11" role="img" aria-label="locked"><rect x="3" y="7" width="10" height="8" rx="1.5" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  let last = null, inited = false, deferred = false;
  const api = { save: null, noDownload: false, render, data, ayLabel };

  function init() {
    inited = true;
    ["fu_year", "fu_type"].forEach(id => $(id) && $(id).addEventListener("change", () => render(last)));
    const tbl = $("fu_table");
    tbl.addEventListener("change", async e => {
      const inp = e.target.closest("input[data-fund]"); if (!inp) return;
      const m = $("fu_msg"), v = inp.value.trim() === "" ? 0 : Number(inp.value);
      if (!isFinite(v) || v < 0 || v > 100000000) { m.className = "msg err"; m.textContent = "Enter the amount in rupees (0 or more)."; return; }
      if (!api.save) { m.className = "msg err"; m.textContent = "Saving fund allocations isn't set up yet."; return; }
      const [y, type, ...rest] = inp.dataset.fund.split("|"), dept = rest.join("|");
      m.className = "msg"; m.textContent = "Saving…"; inp.disabled = true;
      try {
        await api.save(inp.dataset.fund, { year: +y, type, dept, allocated: Math.round(v * 100) / 100 });
        m.className = "msg ok"; m.textContent = "Saved: " + dept + " (" + type + ") · fund allocated " + money(v);
      } catch (err) { m.className = "msg err"; m.textContent = err.message || String(err); }
      inp.disabled = false;
      render(last);
    });
    tbl.addEventListener("focusout", () => setTimeout(() => { if (deferred && !tbl.contains(document.activeElement)) render(last); }, 0));
  }

  // rows for the table and for Excel / PDF
  function data(state) {
    state = state || last || {};
    const reps = (state.reports || []).map(r => ({ r, d: dateOf(r) }));
    const now = new Date();
    const ySel = $("fu_year");
    const Y = ySel && ySel.value ? +ySel.value : ayOf(now), T = $("fu_type") ? $("fu_type").value : "";
    const yr = reps.filter(x => ayOf(x.d) === Y);
    const keys = new Map();
    (state.depts || []).forEach(d => keys.set(d.type + "|" + d.name, { type: d.type, dept: d.name }));
    yr.forEach(({ r }) => { if (usedOf(r) && !keys.has(r.type + "|" + r.dept)) keys.set(r.type + "|" + r.dept, { type: r.type, dept: r.dept }); });
    const funds = state.funds || {};
    const rows = [...keys.values()].filter(k => !T || k.type === T)
      .sort((a, b) => byName(a.type, b.type) || byName(a.dept, b.dept))
      .map(k => {
        const id = fid(Y, k.type, k.dept), mine = yr.filter(x => x.r.type === k.type && x.r.dept === k.dept && usedOf(x.r));
        const allocated = num(funds[id] && funds[id].allocated), used = mine.reduce((s, x) => s + usedOf(x.r), 0);
        return { id, ...k, allocated, used, balance: allocated - used, count: mine.length };
      });
    const list = yr.filter(x => usedOf(x.r) && (!T || x.r.type === T)).sort((a, b) => b.d - a.d || byName(a.r.dept, b.r.dept)).map(x => x.r);
    const tot = rows.reduce((s, x) => ({ allocated: s.allocated + x.allocated, used: s.used + x.used, balance: s.balance + x.balance, count: s.count + x.count }), { allocated: 0, used: 0, balance: 0, count: 0 });
    return { Y, T, rows, list, tot, years: [...new Set([ayOf(now), ...reps.map(x => ayOf(x.d))])].sort((a, b) => b - a) };
  }

  function render(state) {
    last = state || last;
    if (!$("tab-funds") || !last) return;
    if (!inited) init();
    const tbl = $("fu_table");
    if (tbl.contains(document.activeElement) && document.activeElement.matches("input")) { deferred = true; return; }
    deferred = false;
    const ySel = $("fu_year"), prev = ySel.value;
    const { years } = data(last);
    ySel.innerHTML = years.map(y => `<option value="${y}">${ayLabel(y)}</option>`).join("");
    ySel.value = years.includes(+prev) ? prev : String(years.includes(ayOf(new Date())) ? ayOf(new Date()) : years[0]);
    const d = data(last);
    $("fu_label").textContent = "IIC year " + ayLabel(d.Y) + (d.T ? " · " + d.T : " · Aided & SF");
    const canEdit = !!api.save;
    if (!d.rows.length) { tbl.innerHTML = '<div class="empty">No departments yet. Add them in Departments &amp; faculty.</div>'; }
    else tbl.innerHTML = `<table class="rep fu-tbl"><thead><tr><th>Aided / SF</th><th>Department</th><th class="n">Fund allocated (₹)</th>
        <th class="n frz" title="Added up from the reports; can't be typed">Fund utilised (₹) ${LOCK}</th>
        <th class="n frz" title="Fund allocated minus fund utilised; can't be typed">Balance (₹) ${LOCK}</th>
        <th class="n">Reports using funds</th></tr></thead><tbody>` +
      d.rows.map(x => `<tr><td><span class="tag">${esc(x.type)}</span></td><td style="min-width:160px">${esc(x.dept)}</td>
        <td class="n"><input class="fund-in" type="number" inputmode="decimal" min="0" step="1" data-fund="${esc(x.id)}" value="${x.allocated || ""}" placeholder="0" aria-label="Fund allocated to ${esc(x.dept)} (${esc(x.type)})"${canEdit ? "" : " disabled"}></td>
        <td class="n frz">${money(x.used)}</td>
        <td class="n frz${x.balance < 0 ? " neg" : ""}">${money(x.balance)}${x.balance < 0 ? '<div class="hint neg">Over by ' + money(-x.balance) + "</div>" : ""}</td>
        <td class="n">${x.count || "—"}</td></tr>`).join("") +
      `<tr class="grand"><td colspan="2">Total</td><td class="n">${money(d.tot.allocated)}</td><td class="n">${money(d.tot.used)}</td><td class="n">${money(d.tot.balance)}</td><td class="n">${d.tot.count}</td></tr></tbody></table>`;
    const lt = $("fu_list");
    lt.innerHTML = !d.list.length ? '<div class="empty">No reports with fund utilisation in this IIC year yet.</div>'
      : `<table class="rep"><thead><tr><th>Submitted on</th><th>Department</th><th>Month</th><th>Report title</th><th class="n">Amount utilised (₹)</th><th>Reason for the fund utilisation</th><th>Verification</th></tr></thead><tbody>` +
        d.list.map(r => `<tr><td style="white-space:nowrap">${day(r.created_at || r.createdAt)}</td><td style="min-width:130px">${esc(r.dept)}<div><span class="tag">${esc(r.type)}</span></div></td>
          <td style="white-space:nowrap">${esc(monthLabel(r.month))}</td><td style="min-width:200px">${esc(r.title)}</td>
          <td class="n" style="white-space:nowrap">${money(r.fund_amount ?? r.fundAmount)}</td><td style="min-width:220px">${esc(r.fund_reason ?? r.fundReason)}</td>
          <td>${esc(r.verification || "")}</td></tr>`).join("") + "</tbody></table>";
    if ($("fu_dl")) $("fu_dl").hidden = !d.rows.length || api.noDownload;
  }

  window.IICFunds = api;
})();
