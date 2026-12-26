import { prisma } from "../db.js";
import type { CompanyInfoDTO } from "../../shared/types.js";

// Printed identity of the business — used when no CompanyInfo row exists yet.
export const COMPANY_DEFAULTS: CompanyInfoDTO = {
  name: "UZHUNNUNGAL TRADERS",
  tagline: "Hill Produce Dealer",
  gstin: "32APFPJ6004B1ZP",
  address: "KARIAMBADI P.O., WAYANAD DT., KERALA",
  state: "Kerala",
  pincode: "673591",
  stateCode: "32",
  phone: "9497644377, 9447204847",
  email: "uzhunnungal@gmail.com",
  bankName: null,
  bankAccount: null,
  bankIfsc: null,
};

export async function getCompanyInfo(): Promise<CompanyInfoDTO> {
  const row = await prisma.companyInfo.findFirst({ orderBy: { id: "asc" } });
  if (!row) return COMPANY_DEFAULTS;
  return {
    name: row.name,
    tagline: row.tagline,
    gstin: row.gstin,
    address: row.address,
    state: row.state,
    pincode: row.pincode || "673591",
    stateCode: row.stateCode,
    phone: row.phone,
    // null = never set (rows older than this field); "" = deliberately blank
    email: row.email ?? COMPANY_DEFAULTS.email,
    bankName: row.bankName,
    bankAccount: row.bankAccount,
    bankIfsc: row.bankIfsc,
  };
}
