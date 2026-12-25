// Intra-state (Kerala → Kerala) GST. Every buyer of this business is inside
// state code 32, so tax is always a CGST + SGST split of the same rate — half
// each. Interstate sales (IGST) are deliberately not modelled.

export function splitCgstSgst(
  taxableValue: number,
  cgstRate: number,
): { cgstAmount: number; sgstAmount: number } {
  const tax = (taxableValue * cgstRate) / 100;
  return {
    cgstAmount: round2(tax),
    sgstAmount: round2(tax),
  };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Round the invoice total to the nearest rupee and report the adjustment, so the
 * printed grand total is the figure that matches the payment exactly.
 */
export function roundOff(total: number): { roundOff: number; total: number } {
  const rounded = Math.round(total);
  return { roundOff: round2(rounded - total), total: rounded };
}

const GST_STATE_CODES: Record<string, string> = {
  jammuandkashmir: "01", himachalpradesh: "02", punjab: "03", chandigarh: "04", uttarakhand: "05",
  haryana: "06", delhi: "07", rajasthan: "08", uttarpradesh: "09", bihar: "10", sikkim: "11",
  arunachalpradesh: "12", nagaland: "13", manipur: "14", mizoram: "15", tripura: "16", meghalaya: "17",
  assam: "18", westbengal: "19", jharkhand: "20", odisha: "21", chhattisgarh: "22", madhyapradesh: "23",
  gujarat: "24", dadraandnagarhavelianddamananddiu: "26", maharashtra: "27", karnataka: "29", goa: "30",
  lakshadweep: "31", kerala: "32", tamilnadu: "33", puducherry: "34", andamanandnicobarislands: "35",
  telangana: "36", andhrapradesh: "37", ladakh: "38",
};

/** GST code for a free-text state name, else the GSTIN's prefix, else "" — never a guessed state. */
export function gstStateCode(state: string, gstin?: string | null): string {
  const key = state.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
  return GST_STATE_CODES[key] ?? gstin?.trim().match(/^\d{2}/)?.[0] ?? "";
}
