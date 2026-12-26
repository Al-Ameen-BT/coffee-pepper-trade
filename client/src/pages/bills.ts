import { api } from "../api.js";
import { esc, money, kg, today } from "../format.js";
import { renderShell, toast } from "../main.js";
import { loanTable } from "../components/loan-rows.js";
import type { PartyBill, PartyDTO, CompanyInfoDTO } from "../../../shared/types.js";

export async function render(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const partyId = params.get("party");

  const parties = await api.get<PartyDTO[]>("/parties");
  if (parties.length === 0) {
    renderShell(`<div class="card empty">Add a party first.</div>`);
    return;
  }

  const selected = parties.find((p) => p.id === partyId) || parties[0];
  const [bill, company] = await Promise.all([
    api.get<PartyBill>(`/bills/${selected.id}`),
    api.get<CompanyInfoDTO>("/settings/company"),
  ]);

  // One bill narrows the lists to its lot, price fixing and payment; otherwise everything is shown
  const fixings = bill.fixings || [];
  const picked = fixings.find((f) => f.id === params.get("bill"));
  const purchases = bill.realizedPurchases.filter((x) => !picked || x.id === picked.paymentId);
  const sales = bill.realizedSales.filter((x) => !picked || x.id === picked.paymentId);
  const lots = bill.goodsOnFile.filter((l) => !picked || l.id === picked.lotId);
  const shownFixings = picked ? [picked] : fixings;

  const due = bill.settled ? "Settled" : bill.outstanding.startsWith("-") ? `To pay ${money(bill.outstanding)}` : `To receive ${money(bill.outstanding)}`;

  const rowPay = (list: any[], isDebit: boolean) => list.length
    ? list.map((x) => `
      <tr>
        <td class="no-print cb-cell"><input type="checkbox" class="stmt-cb" aria-label="Select ${esc(x.billNo || `transaction of ${x.date}`)}" data-json="${esc(JSON.stringify({...x, isDebit}))}"></td>
        <td>${x.date}</td>
        <td>${esc(x.billNo || "—")}</td>
        <td>${esc(x.itemName || "—")}</td>
        <td class="num">${x.priceKg ? kg(x.priceKg) : "—"}</td>
        <td class="num">${x.rate ? money(x.rate) : "—"}</td>
        <td class="num">${money(x.amount)}</td>
        <td>${esc(x.fundName || "")}</td>
        <td>${esc(x.notes || "")}</td>
      </tr>
    `).join("")
    : `<tr><td colspan="9" class="empty">None</td></tr>`;

  // Purchases and sales, and different items, are never added together.
  const weightTotals = new Map<string, { label: string; total: number; priced: number; pending: number }>();
  for (const l of bill.goodsOnFile) {
    const key = `${l.kind}:${l.itemId}`;
    const t = weightTotals.get(key) || { label: `${l.itemName} ${l.kind === "PURCHASE" ? "purchased" : "sold"}`, total: 0, priced: 0, pending: 0 };
    t.total += Number(l.totalKg);
    t.priced += Number(l.pricedKg);
    t.pending += Number(l.unpricedKg);
    weightTotals.set(key, t);
  }

  renderShell(`
    
    <div class="topbar no-print">
      <div>
        <h2>Bills & Print Module</h2>
        <p>Select a party to view their statements or print individual formal bills.</p>
      </div>
      <div class="actions">
        <label class="field-inline">Party
          <select id="bill-party">
            ${parties.map((p) => `<option value="${p.id}" ${p.id === selected.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
          </select>
        </label>
        <label class="field-inline">Bill Number
          <select id="bill-select">
            <option value="">All transactions</option>
            ${fixings.map(f => f.billNo ? `<option value="${f.id}" ${f === picked ? "selected" : ""}>${esc(f.billNo)} (${f.date})</option>` : '').join('')}
          </select>
        </label>
        <a href="/bill-register" data-nav="/bill-register" class="btn secondary">Invoices Register</a>
        <a href="/print-bill?kind=SALE" class="btn secondary">Tax Invoice</a>
        ${picked ? `<a href="/print-bill?fixingId=${picked.id}" class="btn secondary">Open Selected Bill</a>` : ""}
        <button class="btn clay" type="button" id="print-selected">Print Statement</button>
      </div>
    </div>

    <div class="card" id="bill">
      <div class="print-head">
        <div>
          <div class="bill-brand"><img class="letterhead-mark" src="/logo-mark.png" alt="">${esc(company.name)}</div>
          <div class="note">Party statement · Cash accounting (realized on payment)</div>
        </div>
        <div class="right">
          <strong>${esc(bill.party.name)}</strong><br>
          ${esc(bill.party.place || "")} ${esc(bill.party.phone || "")}<br>
          ${esc(bill.party.address || "")}<br>
          Printed ${today()}
        </div>
      </div>
      <p class="bill-outstanding"><strong>Outstanding:</strong> ${due} · Outflow ${money(bill.totalPaid)} · Inflow ${money(bill.totalReceived)}</p>
      <p class="note">Showing ${picked ? `bill ${esc(picked.billNo || "")} only. Outstanding, loans and advances are for the whole account.` : "all transactions of this party."}</p>
      <h3>Realized purchases (items bought — via payment)</h3>
      <div class="table-wrap"><table><thead><tr><th class="no-print"><span class="sr-only">Select</span></th><th scope="col">Date</th><th scope="col">Bill No.</th><th scope="col">Item</th><th scope="col" class="num">Kg</th><th scope="col" class="num">Rate</th><th scope="col" class="num">Amount</th><th scope="col">Account</th><th scope="col">Notes</th></tr></thead><tbody>${rowPay(purchases, true)}</tbody></table></div>
      <h3>Realized sales (items sold — via payment)</h3>
      <div class="table-wrap"><table><thead><tr><th class="no-print"><span class="sr-only">Select</span></th><th scope="col">Date</th><th scope="col">Bill No.</th><th scope="col">Item</th><th scope="col" class="num">Kg</th><th scope="col" class="num">Rate</th><th scope="col" class="num">Amount</th><th scope="col">Account</th><th scope="col">Notes</th></tr></thead><tbody>${rowPay(sales, false)}</tbody></table></div>
      <h3>Goods on file (not realized until payment)</h3>
      <div class="table-wrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Item</th><th scope="col" class="num">Total weight</th><th scope="col" class="num">Price-fixed</th><th scope="col" class="num">Pending (unpriced)</th><th scope="col">Notes</th></tr></thead><tbody>
        ${lots.length ? lots.map((l) => `
          <tr>
            <td>${l.date}</td>
            <td>${l.kind === "PURCHASE" ? "Purchase lot" : "Sale lot"}</td>
            <td>${esc(l.itemName)}</td>
            <td class="num">${kg(l.totalKg)}</td>
            <td class="num">${kg(l.pricedKg)}</td>
            <td class="num pending">${kg(l.unpricedKg)}</td>
            <td>${esc(l.notes || "")}</td>
          </tr>
        `).join("") : `<tr><td colspan="7" class="empty">No goods lots</td></tr>`}
        ${picked ? "" : [...weightTotals.values()].map((t) => `
          <tr>
            <td colspan="3"><strong>Total ${esc(t.label)}</strong></td>
            <td class="num"><strong>${kg(t.total)}</strong></td>
            <td class="num"><strong>${kg(t.priced)}</strong></td>
            <td class="num pending">${kg(t.pending)}</td>
            <td></td>
          </tr>
        `).join("")}
      </tbody></table></div>
      <h3>Loans & advances (reduced as prices are fixed)</h3>
      <div class="table-wrap">${loanTable(bill.loanRows)}</div>
      <h3>Price fixings</h3>
      <div class="table-wrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Bill No.</th><th scope="col" class="num">Kg</th><th scope="col" class="num">Rate</th><th scope="col">Notes</th><th scope="col">Action</th></tr></thead><tbody>
        ${shownFixings.length ? shownFixings.map((f) => `
          <tr>
            <td>${f.date}</td>
            <td>${esc(f.billNo || "—")}</td>
            <td class="num">${kg(f.kg)}</td>
            <td class="num">${money(f.rate)}</td>
            <td>${esc(f.notes || "")}</td>
            <td><a href="/print-bill?fixingId=${f.id}" class="btn secondary sm">Print Formal Bill</a></td>
          </tr>
        `).join("") : `<tr><td colspan="6" class="empty">No price fixings</td></tr>`}
      </tbody></table></div>
    </div>
  `);

  document.getElementById("bill-party")!.addEventListener("change", (e) => {
    window.location.href = `/bills?party=${(e.target as HTMLSelectElement).value}`;
  });

  document.getElementById("bill-select")!.addEventListener("change", (e) => {
    const id = (e.target as HTMLSelectElement).value;
    window.location.href = `/bills?party=${selected.id}${id ? `&bill=${id}` : ""}`;
  });

  document.getElementById("print-selected")!.addEventListener("click", () => {
    const selectedRows = Array.from(document.querySelectorAll('.stmt-cb:checked')).map(cb => {
      const data = (cb as HTMLElement).dataset.json;
      return data ? JSON.parse(data) : null;
    }).filter(Boolean);

    // Nothing ticked prints what the page shows: the whole account, or the chosen bill
    const none = selectedRows.length === 0;
    const transactions = none
      ? [...purchases.map((x) => ({ ...x, isDebit: true })), ...sales.map((x) => ({ ...x, isDebit: false }))]
      : selectedRows;

    if (transactions.length + bill.goodsOnFile.length + bill.loanRows.length === 0) {
      toast("Nothing to print for this party yet.", "error");
      return;
    }

    sessionStorage.setItem("print-statement-data", JSON.stringify({
      party: bill.party,
      transactions,
      weights: [...weightTotals.values()],
      loanRows: bill.loanRows,
      ...(none && {
        lots: picked ? undefined : bill.goodsOnFile,
        fixings: shownFixings.map((f) => ({ ...f, lot: bill.goodsOnFile.find((l) => l.id === f.lotId) })),
      }),
    }));
    window.location.href = "/print-statement";
  });
}
