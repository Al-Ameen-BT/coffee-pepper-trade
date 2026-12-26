import { esc, money } from "../format.js";
import type { LedgerRow } from "../../../shared/types.js";

export function drCr(balance: string | number): string {
  const n = Number(balance);
  return `${money(Math.abs(n))} ${n >= 0 ? "Dr" : "Cr"}`;
}

/** A party's loans and advances with what has reduced them; `tableClass` styles printed documents. */
export function loanTable(rows: LedgerRow[], tableClass = ""): string {
  return `
    <table class="loan-table ${tableClass}">
      <thead><tr><th scope="col">Date</th><th scope="col">Particulars</th><th scope="col" class="num">Debit</th><th scope="col" class="num">Credit</th><th scope="col" class="num">Balance</th></tr></thead>
      <tbody>${rows.map((r) => `
        <tr>
          <td>${r.date}</td>
          <td>${esc(r.particular)}</td>
          <td class="num">${Number(r.debit) ? money(r.debit) : ""}</td>
          <td class="num">${Number(r.credit) ? money(r.credit) : ""}</td>
          <td class="num"><strong>${drCr(r.balance)}</strong></td>
        </tr>`).join("") || `<tr><td colspan="5" class="empty">No loans or advances</td></tr>`}
      </tbody>
    </table>`;
}
