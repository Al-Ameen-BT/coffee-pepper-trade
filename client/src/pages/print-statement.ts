import { api } from "../api.js";
import { esc, money, today, kg } from "../format.js";
import { loanTable } from "../components/loan-rows.js";
import type { CompanyInfoDTO, FixingDTO, LotDTO } from "../../../shared/types.js";

interface StatementTxn {
  date: string;
  amount: string | number;
  isDebit: boolean;
  billNo?: string | null;
  notes?: string | null;
  itemId?: string | null;
  itemName?: string | null;
  priceKg?: string | null;
  rate?: string | null;
}

interface StatementWeight {
  label: string;
  total: number;
  priced: number;
  pending: number;
}

export async function render(): Promise<void> {
  const dataStr = sessionStorage.getItem("print-statement-data");
  if (!dataStr) {
    document.getElementById("app")!.innerHTML = `<div class="print-doc"><p>No data found to print. Please close this tab and try again from the Bills page.</p></div>`;
    return;
  }

  const data = JSON.parse(dataStr);
  const { party, transactions, weights = [], loanRows = [] } = data;
  // Lots and fixings are sent only when the whole account is printed
  const lots: LotDTO[] | undefined = data.lots;
  const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
  const fixings: (FixingDTO & { lot?: LotDTO })[] = [...(data.fixings || [])].sort(byDate);
  const company = await api.get<CompanyInfoDTO>("/settings/company").catch(() => null);
  const companyName = company?.name || "Uzhunnungal Traders";

  transactions.sort(byDate);

  let totalDebit = 0;
  let totalCredit = 0;
  let bodyRows = "";

  for (const t of transactions as StatementTxn[]) {
    const isDebit = t.isDebit;
    const amt = Number(t.amount);
    let debitStr = "";
    let creditStr = "";

    if (isDebit) {
      debitStr = money(amt);
      totalDebit += amt;
    } else {
      creditStr = money(amt);
      totalCredit += amt;
    }

    let particular = "";
    if (t.priceKg) {
      particular = `${isDebit ? "Purchase" : "Sale"} Payment · ${kg(t.priceKg)}${t.itemName ? ` ${esc(t.itemName)}` : ""}${t.rate ? ` @ ₹${t.rate}` : ""}`;
    } else {
      particular = `${isDebit ? "Payment Made" : "Payment Received"}`;
    }
    if (t.billNo) particular += ` · Bill No: ${esc(t.billNo)}`;
    if (t.notes) particular += ` · ${esc(t.notes)}`;

    bodyRows += `
      <tr>
        <td>${esc(t.date)}</td>
        <td>${particular}</td>
        <td class="num">${debitStr}</td>
        <td class="num">${creditStr}</td>
      </tr>
    `;
  }

  const net = totalDebit - totalCredit;
  const balanceText = net >= 0 ? `${money(net)} Dr` : `${money(-net)} Cr`;

  document.getElementById("app")!.innerHTML = `
    <div class="print-bar no-print">
      <button class="btn secondary" onclick="goBack('/bills')">Back</button>
      <button class="btn secondary" onclick="window.close()">Close</button>
      <button class="btn clay" onclick="window.print()">Print Statement</button>
    </div>
    <div class="print-doc statement">
      <img class="letterhead-mark" src="/logo-mark.png" alt="">
      <h1 class="center">${esc(companyName)}</h1>
      <p class="doc-title center">Account Statement</p>

      <div class="print-meta">
        <div>
          <p><strong>To:</strong></p>
          <p><strong>${esc(party.name)}</strong></p>
          <p>${esc(party.place || "")}</p>
          <p>${esc(party.address || "")}</p>
          <p>${esc(party.phone || "")}</p>
        </div>
        <div class="right">
          <p><strong>Date:</strong> ${today()}</p>
          <p>Statement of ${lots ? "all" : "selected"} transactions</p>
        </div>
      </div>

      <table class="print-table">
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Particulars / Bill No.</th>
            <th scope="col" class="num">Debit (₹)</th>
            <th scope="col" class="num">Credit (₹)</th>
          </tr>
        </thead>
        <tbody>${bodyRows || `<tr><td colspan="4" class="center">No payments recorded</td></tr>`}</tbody>
      </table>

      <div class="print-totals">
        <table>
          <tr>
            <td>Total Debit:</td>
            <td class="num">${money(totalDebit)}</td>
          </tr>
          <tr>
            <td>Total Credit:</td>
            <td class="num">${money(totalCredit)}</td>
          </tr>
          <tr class="total-row">
            <td>Net Balance${lots ? "" : " (Selected)"}:</td>
            <td class="num">${balanceText}</td>
          </tr>
        </table>
      </div>

      ${lots?.length ? `
      <p class="print-section"><strong>Purchases and sales</strong></p>
      <table class="print-table">
        <thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Item</th><th scope="col" class="num">Weight</th><th scope="col" class="num">Price-fixed</th><th scope="col" class="num">Pending</th></tr></thead>
        <tbody>${lots.map((l) => `
          <tr>
            <td>${l.date}</td>
            <td>${l.kind === "PURCHASE" ? "Purchase" : "Sale"}</td>
            <td>${esc(l.itemName)}</td>
            <td class="num">${kg(l.totalKg)}</td>
            <td class="num">${kg(l.pricedKg)}</td>
            <td class="num">${kg(l.unpricedKg)}</td>
          </tr>`).join("")}
        </tbody>
      </table>` : ""}

      ${fixings.length ? `
      <p class="print-section"><strong>Price-fixed bills</strong></p>
      <table class="print-table">
        <thead><tr><th scope="col">Date</th><th scope="col">Bill No.</th><th scope="col">Item</th><th scope="col" class="num">Quantity</th><th scope="col" class="num">Rate</th><th scope="col" class="num">Value</th></tr></thead>
        <tbody>${fixings.map((f) => `
          <tr>
            <td>${f.date}</td>
            <td>${esc(f.billNo || "—")}</td>
            <td>${esc(f.lot?.itemName || "—")}</td>
            <td class="num">${kg(f.kg)}</td>
            <td class="num">₹${esc(f.rate)}</td>
            <td class="num">${money(Number(f.kg) * Number(f.rate))}</td>
          </tr>`).join("")}
        </tbody>
      </table>` : ""}

      ${loanRows.length ? `
      <p class="print-section"><strong>Loans &amp; advances (reduced as prices are fixed)</strong></p>
      ${loanTable(loanRows, "print-table")}` : ""}

      ${weights.length ? `
      <p class="print-section"><strong>Quantity summary (all lots up to ${today()})</strong></p>
      <table class="print-table">
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col" class="num">Total quantity</th>
            <th scope="col" class="num">Price-fixed</th>
            <th scope="col" class="num">Pending price fixing</th>
          </tr>
        </thead>
        <tbody>${(weights as StatementWeight[]).map((w) => `
          <tr>
            <td>${esc(w.label)}</td>
            <td class="num">${kg(w.total)}</td>
            <td class="num">${kg(w.priced)}</td>
            <td class="num"><strong>${kg(w.pending)}</strong></td>
          </tr>`).join("")}
        </tbody>
      </table>` : ""}
    </div>
  `;

  // Do not print before the logo has loaded; a missing logo must not block printing
  await document.querySelector<HTMLImageElement>(".letterhead-mark")!.decode().catch(() => {});
  setTimeout(() => {
    window.print();
  }, 500);
}
