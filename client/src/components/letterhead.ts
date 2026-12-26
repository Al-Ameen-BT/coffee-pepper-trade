import { esc } from "../format.js";
import type { CompanyInfoDTO } from "../../../shared/types.js";

/** Wraps a printed bill in the company letterhead: header, watermark and footer bands. */
export function letterhead(company: CompanyInfoDTO, body: string, bodyClass = ""): string {
  const contacts = [["Mob", company.phone], ["Email", company.email], ["GSTIN", company.gstin]]
    .filter(([, value]) => value)
    .map(([label, value]) => `<span><strong>${label}:</strong> ${esc(value)}</span>`)
    .join("");
  return `
    <div class="print-doc letter">
      <header class="lh">
        <div class="lh-bands"><i></i><i></i></div>
        <div class="lh-main">
          <img src="/logo.png" alt="">
          <div>
            <h1>${esc(company.name).toUpperCase()}</h1>
            <p class="lh-tagline">${esc(company.tagline)}</p>
            <p class="lh-address">${esc(company.address)}${company.pincode ? ` - ${esc(company.pincode)}` : ""}</p>
          </div>
        </div>
        <div class="lh-contact">${contacts}</div>
      </header>
      <img class="lh-watermark" src="/logo.png" alt="">
      <div class="letter-body ${bodyClass}">${body}</div>
      <footer class="lh-bands lh-foot"><i></i><i></i></footer>
    </div>`;
}
