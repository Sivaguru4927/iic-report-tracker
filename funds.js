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
    ["fu_year", "fu_type", "fu_dept"].forEach(id => $(id) && $(id).addEventListener("change", () => render(last)));
    // clicking a department's name in the table opens its details below
    $("fu_table").addEventListener("click", e => {
      const b = e.target.closest("[data-fu-pick]"); if (!b || !$("fu_dept")) return;
      $("fu_dept").value = b.dataset.fuPick; render(last);
      $("fu_dept").scrollIntoView({ behavior: "smooth", block: "center" });
    });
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
    const all = [...keys.values()].filter(k => !T || k.type === T)
      .sort((a, b) => byName(a.type, b.type) || byName(a.dept, b.dept))
      .map(k => {
        const id = fid(Y, k.type, k.dept), mine = yr.filter(x => x.r.type === k.type && x.r.dept === k.dept && usedOf(x.r));
        const allocated = num(funds[id] && funds[id].allocated), used = mine.reduce((s, x) => s + usedOf(x.r), 0);
        return { id, ...k, allocated, used, balance: allocated - used, count: mine.length };
      });
    const others = all.filter(x => !(x.allocated > 0 || x.count > 0));
    const rows = all.filter(x => x.allocated > 0 || x.count > 0);
    const list = yr.filter(x => usedOf(x.r) && (!T || x.r.type === T)).sort((a, b) => b.d - a.d || byName(a.r.dept, b.r.dept)).map(x => x.r);
    const tot = rows.reduce((s, x) => ({ allocated: s.allocated + x.allocated, used: s.used + x.used, balance: s.balance + x.balance, count: s.count + x.count }), { allocated: 0, used: 0, balance: 0, count: 0 });
    return { Y, T, rows, others, list, tot, years: [...new Set([ayOf(now), ...reps.map(x => ayOf(x.d))])].sort((a, b) => b - a) };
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
    renderAdd(d, canEdit);
    if (!d.rows.length) { tbl.innerHTML = '<div class="empty">No department has a fund allocated or has used funds in this IIC year yet. Use <b>Allocate a fund</b> above to add one.</div>'; }
    else tbl.innerHTML = `<table class="rep fu-tbl"><thead><tr><th>Aided / SF</th><th>Department</th><th class="n">Fund allocated (₹)</th>
        <th class="n frz" title="Added up from the reports; can't be typed">Fund utilised (₹) ${LOCK}</th>
        <th class="n frz" title="Fund allocated minus fund utilised; can't be typed">Balance (₹) ${LOCK}</th>
        <th class="n">Reports using funds</th></tr></thead><tbody>` +
      d.rows.map(x => `<tr><td><span class="tag">${esc(x.type)}</span></td><td style="min-width:160px">${x.count ? `<button type="button" class="linkbtn" data-fu-pick="${esc(x.type + "|" + x.dept)}" title="See how this department used its fund">${esc(x.dept)}</button>` : esc(x.dept)}</td>
        <td class="n"><input class="fund-in" type="number" inputmode="decimal" min="0" step="1" data-fund="${esc(x.id)}" value="${x.allocated || ""}" placeholder="0" aria-label="Fund allocated to ${esc(x.dept)} (${esc(x.type)})"${canEdit ? "" : " disabled"}></td>
        <td class="n frz">${money(x.used)}</td>
        <td class="n frz${x.balance < 0 ? " neg" : ""}">${money(x.balance)}${x.balance < 0 ? '<div class="hint neg">Over by ' + money(-x.balance) + "</div>" : ""}</td>
        <td class="n">${x.count || "—"}</td></tr>`).join("") +
      `<tr class="grand"><td colspan="2">Total</td><td class="n">${money(d.tot.allocated)}</td><td class="n">${money(d.tot.used)}</td><td class="n">${money(d.tot.balance)}</td><td class="n">${d.tot.count}</td></tr></tbody></table>`;
    renderDept(d);
    if ($("fu_dl")) $("fu_dl").hidden = !d.rows.length || api.noDownload;
  }

  // "Allocate a fund": departments not yet in the table (no allocation and no fund use this year)
  function renderAdd(d, canEdit) {
    let box = $("fu_add");
    if (!box) {
      box = document.createElement("div"); box.id = "fu_add"; box.className = "fu-add";
      box.innerHTML = `<label>Allocate a fund to a department<select id="fu_newDept"></select></label>
        <label>Fund allocated (₹)<input id="fu_newAmt" type="number" inputmode="decimal" min="1" step="1" placeholder="e.g. 25000"></label>
        <button class="btn small" type="button" id="fu_addBtn">Add</button>`;
      $("fu_table").before(box);
      $("fu_addBtn").addEventListener("click", async () => {
        const m = $("fu_msg"), key = $("fu_newDept").value, v = Number($("fu_newAmt").value);
        if (!key) { m.className = "msg err"; m.textContent = "Choose the department to allocate a fund to."; return; }
        if (!(v > 0 && v <= 100000000)) { m.className = "msg err"; m.textContent = "Enter the fund allocated in rupees."; $("fu_newAmt").focus(); return; }
        if (!api.save) { m.className = "msg err"; m.textContent = "Saving fund allocations isn't set up yet."; return; }
        const [type, ...rest] = key.split("|"), dept = rest.join("|"), y = +$("fu_year").value;
        m.className = "msg"; m.textContent = "Saving…"; $("fu_addBtn").disabled = true;
        try {
          await api.save(fid(y, type, dept), { year: y, type, dept, allocated: Math.round(v * 100) / 100 });
          m.className = "msg ok"; m.textContent = "Added: " + dept + " (" + type + ") · fund allocated " + money(v);
          $("fu_newDept").value = ""; $("fu_newAmt").value = "";
        } catch (err) { m.className = "msg err"; m.textContent = err.message || String(err); }
        $("fu_addBtn").disabled = false;
        render(last);
      });
    }
    box.hidden = !canEdit;
    const sel = $("fu_newDept"); if (document.activeElement === sel) return;
    const prev = sel.value;
    sel.innerHTML = `<option value="">${d.others.length ? "Select department…" : "All departments are already listed"}</option>` +
      d.others.map(x => `<option value="${esc(x.type + "|" + x.dept)}">${esc(x.dept)} (${esc(x.type)})</option>`).join("");
    sel.value = d.others.some(x => x.type + "|" + x.dept === prev) ? prev : "";
  }

  // Department fund utilisation: a dropdown of the departments that used funds; choosing one shows its details
  function renderDept(d) {
    const sel = $("fu_dept"), using = d.rows.filter(x => x.count > 0), prev = sel ? sel.value : "";
    if (sel) {
      sel.innerHTML = `<option value="">All departments using funds (${using.length})</option>` +
        using.map(x => `<option value="${esc(x.type + "|" + x.dept)}">${esc(x.dept)} (${esc(x.type)}) · ${esc(money(x.used))} · ${x.count} report${x.count > 1 ? "s" : ""}</option>`).join("");
      sel.value = using.some(x => x.type + "|" + x.dept === prev) ? prev : "";
    }
    const pick = sel && sel.value ? using.find(x => x.type + "|" + x.dept === sel.value) : null;
    let dl = $("fu_deptDl");
    if (!dl && sel) {
      dl = document.createElement("div"); dl.id = "fu_deptDl"; dl.className = "row";
      dl.innerHTML = '<button class="btn ghost small" type="button" data-fu-export="xlsxFunds"></button><button class="btn ghost small" type="button" data-fu-export="pdfFunds"></button>';
      sel.closest("label").after(dl);
      dl.addEventListener("click", e => { const b = e.target.closest("[data-fu-export]"); if (b && $(b.dataset.fuExport)) $(b.dataset.fuExport).click(); });
    }
    if (dl) {
      dl.hidden = api.noDownload || !(pick || using.length);
      const [x, p] = dl.querySelectorAll("button");
      x.textContent = pick ? "Download this department's report (Excel)" : "Download Excel";
      p.textContent = pick ? "Download this department's report (PDF)" : "Download PDF";
    }
    const det = $("fu_detail"), lt = $("fu_list");
    const list = pick ? d.list.filter(r => r.type === pick.type && r.dept === pick.dept) : d.list;
    if (det) det.innerHTML = !pick ? "" :
      `<h3 style="margin:0 0 8px">${esc(pick.dept)} <span class="tag">${esc(pick.type)}</span> · IIC year ${esc(ayLabel(d.Y))}</h3>
       <div class="tiles">
         <div class="tile"><div class="v">${esc(money(pick.allocated))}</div><div class="k">Fund allocated</div></div>
         <div class="tile"><div class="v">${esc(money(pick.used))}</div><div class="k">Fund utilised</div></div>
         <div class="tile"><div class="v${pick.balance < 0 ? " neg" : ""}">${esc(money(pick.balance))}</div><div class="k">${pick.balance < 0 ? "Over the allocation" : "Balance"}</div></div>
         <div class="tile"><div class="v">${pick.count}</div><div class="k">Report${pick.count > 1 ? "s" : ""} using funds</div></div>
       </div>`;
    if (!list.length) { lt.innerHTML = '<div class="empty">No reports with fund utilisation in this IIC year yet.</div>'; return; }
    const sum = list.reduce((s, r) => s + num(r.fund_amount ?? r.fundAmount), 0);
    lt.innerHTML = `<table class="rep fu-list"><thead><tr><th>Submitted on</th>${pick ? "<th>Faculty</th>" : "<th>Department</th>"}<th>Month</th><th>Report title</th><th class="n">Amount utilised (₹)</th><th>Reason for the fund utilisation</th><th>Verification</th></tr></thead><tbody>` +
      list.map(r => `<tr><td style="white-space:nowrap">${day(r.created_at || r.createdAt)}</td>` +
        (pick ? `<td style="min-width:120px">${esc(r.faculty)}</td>` : `<td style="min-width:130px">${esc(r.dept)}<div><span class="tag">${esc(r.type)}</span></div></td>`) +
        `<td style="white-space:nowrap">${esc(monthLabel(r.month))}</td><td style="min-width:200px">${esc(r.title)}</td>
        <td class="n" style="white-space:nowrap">${money(r.fund_amount ?? r.fundAmount)}</td><td style="min-width:220px">${esc(r.fund_reason ?? r.fundReason)}</td>
        <td>${esc(r.verification || "")}</td></tr>`).join("") +
      `<tr class="sub"><td colspan="4">Total · ${list.length} report${list.length > 1 ? "s" : ""}</td><td class="n" style="white-space:nowrap">${money(sum)}</td><td colspan="2"></td></tr></tbody></table>`;
  }

  // What Excel / PDF downloads contain: with a department chosen, its report (summary + split-up of every
  // report that used funds); otherwise all listed departments + the split-up of every report using funds.
  function exportSpec(state) {
    const d = data(state), rs = n => Math.round(num(n) * 100) / 100;
    const sel = $("fu_dept"), pick = sel && sel.value ? d.rows.find(x => x.type + "|" + x.dept === sel.value && x.count > 0) : null;
    const sub = "IIC year " + ayLabel(d.Y) + (pick ? "" : " · " + (d.T || "Aided & SF"));
    const list = pick ? d.list.filter(r => r.type === pick.type && r.dept === pick.dept) : d.list;
    const amt = r => rs(r.fund_amount ?? r.fundAmount), why = r => r.fund_reason ?? r.fundReason ?? "";
    const sum = list.reduce((s, r) => s + amt(r), 0);
    if (pick) {
      return { file: "IIC_Fund_Utilisation_" + pick.dept.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, ""),
        title: "Fund Utilisation – " + pick.dept + " (" + pick.type + ")", sub,
        head: ["Fund allocated (₹)", "Fund utilised (₹)", "Balance (₹)", "Reports using funds"],
        rows: [[rs(pick.allocated), rs(pick.used), rs(pick.balance), pick.count]], kinds: [""], money: [0, 1, 2], widths: [20, 20, 20, 18],
        splitTitle: "Split-up of the fund utilised",
        splitHead: ["S.No", "Submitted on", "Month", "Report title", "Faculty", "Amount utilised (₹)", "Reason for the fund utilisation", "Verification"],
        split: [...list.map((r, i) => [i + 1, day(r.created_at || r.createdAt), monthLabel(r.month), r.title, r.faculty || "", amt(r), why(r), r.verification || ""]),
                ["", "", "", "Total", "", rs(sum), "", ""]],
        splitMoney: [5], splitWidths: [6, 13, 15, 40, 20, 16, 50, 18] };
    }
    if (!d.rows.length) throw new Error("No department has a fund allocated or has used funds in this IIC year.");
    return { file: "IIC_Fund_Utilisation", title: "Department-wise Fund Utilisation", sub,
      head: ["S.No", "Aided/SF", "Department", "Fund allocated (₹)", "Fund utilised (₹)", "Balance (₹)", "Reports using funds"],
      rows: [...d.rows.map((x, i) => [i + 1, x.type, x.dept, rs(x.allocated), rs(x.used), rs(x.balance), x.count]),
             ["", "", "Total", rs(d.tot.allocated), rs(d.tot.used), rs(d.tot.balance), d.tot.count]],
      kinds: [...d.rows.map(() => ""), "grand"], money: [3, 4, 5], widths: [6, 9, 36, 18, 18, 16, 12],
      splitTitle: "Split-up of the fund utilised (every report using funds)",
      splitHead: ["S.No", "Submitted on", "Aided/SF", "Department", "Month", "Report title", "Amount utilised (₹)", "Reason for the fund utilisation", "Verification"],
      split: [...list.map((r, i) => [i + 1, day(r.created_at || r.createdAt), r.type, r.dept, monthLabel(r.month), r.title, amt(r), why(r), r.verification || ""]),
              ["", "", "", "", "", "Total", rs(sum), "", ""]],
      splitMoney: [6], splitWidths: [6, 13, 9, 28, 15, 38, 16, 46, 18] };
  }
  // the same spec as Excel sheets / PDF options, ready for IICExport
  api.excelSheets = state => { const f = exportSpec(state); return { file: f.file, sheets: [
    { name: "Fund utilisation", title: f.title, subtitle: f.sub, head: f.head, rows: f.rows, widths: f.widths },
    { name: "Split-up", title: f.title + " – " + f.splitTitle, subtitle: f.sub, head: f.splitHead, rows: f.split, widths: f.splitWidths }] }; };
  api.pdfOptions = state => {
    // the PDF font has no ₹ sign, so amounts are shown as "Rs." with two decimals
    const f = exportSpec(state), fm = v => typeof v === "number" ? v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v;
    const rsHead = h => h.map(x => String(x).replace("(₹)", "(Rs.)"));
    const fmt = (rows, cols) => rows.map(r => r.map((v, i) => cols.includes(i) ? fm(v) : v));
    const right = cols => Object.fromEntries(cols.map(i => [i, { halign: "right" }]));
    return { file: f.file, opts: { title: f.title, subtitle: f.sub, orientation: "landscape", fontSize: 9,
      head: rsHead(f.head), rows: fmt(f.rows, f.money), rowKinds: f.kinds, columnStyles: right(f.money),
      more: [{ heading: f.splitTitle, head: rsHead(f.splitHead), rows: fmt(f.split, f.splitMoney), rowKinds: f.split.map((r, i) => i === f.split.length - 1 ? "grand" : ""),
               columnStyles: { 0: { halign: "center", cellWidth: 28 }, ...right(f.splitMoney) } }] } };
  };

  window.IICFunds = api;
})();
