import { ApiError } from "./errorHandler.js";
import { round2 } from "./gst.js";

/** Include for reading a party's loans and advances with everything that reduced them. */
export const loanHistoryInclude = {
  fund: true,
  adjustments: { include: { payment: true, fixing: true } },
  repayments: { include: { fund: true } },
} as const;

function statusFor(balance: number, amount: number) {
  if (balance <= 0.001) return "SETTLED";
  return balance >= amount - 0.001 ? "ACTIVE" : "PARTIALLY_SETTLED";
}

/** Reduce one loan/advance and record what reduced it. Must run inside a transaction. */
export async function reduceLoan(
  tx: any,
  loan: { id: string; amount: number; balanceAmount: number },
  amount: number,
  link: { paymentId?: string; fixingId?: string; date: Date; notes: string },
): Promise<void> {
  const balance = Math.max(0, round2(loan.balanceAmount - amount));
  // Matching on the balance we read makes a concurrent change fail instead of spending the advance twice
  const { count } = await tx.loan.updateMany({
    where: { id: loan.id, balanceAmount: loan.balanceAmount },
    data: { balanceAmount: balance, status: statusFor(balance, loan.amount) },
  });
  if (count !== 1) throw new ApiError(409, "This advance was just changed by someone else. Please try again.");
  await tx.advanceAdjustment.create({ data: { loanId: loan.id, amount, ...link } });
}

/**
 * Set a price-fixed bill off against the party's open advances, oldest first:
 * advances given pay for purchases, advances received pay for sales. Only
 * advances dated on or before the bill count, and an advance recorded for one
 * item is only used for that item. Returns the amount set off.
 */
export async function applyAdvances(tx: any, fixingId: string, onlyLoanId?: string): Promise<number> {
  const fixing = await tx.fixing.findUniqueOrThrow({
    where: { id: fixingId },
    include: { lot: true, adjustments: true },
  });
  const used = fixing.adjustments.reduce((s: number, a: any) => s + a.amount, 0);
  const due = round2(fixing.kg * fixing.rate + (fixing.tcsAmount || 0) - (fixing.tdsAmount || 0) - used);

  const advances = await tx.loan.findMany({
    where: {
      ...(onlyLoanId ? { id: onlyLoanId } : {}),
      partyId: fixing.lot.partyId,
      kind: fixing.lot.kind === "PURCHASE" ? "ADVANCE_GIVEN" : "ADVANCE_TAKEN",
      balanceAmount: { gt: 0 },
      date: { lte: fixing.date },
      OR: [{ itemId: null }, { itemId: fixing.lot.itemId }],
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });

  let applied = 0;
  for (const advance of advances) {
    const take = round2(Math.min(advance.balanceAmount, due - applied));
    if (take <= 0) break;
    await reduceLoan(tx, advance, take, {
      fixingId: fixing.id,
      date: fixing.date,
      notes: `Adjusted against bill ${fixing.billNo}`,
    });
    applied = round2(applied + take);
  }
  return applied;
}

/** Give back what a lot's price-fixed bills took from advances, before those bills are deleted. */
export async function releaseAdvances(tx: any, lotId: string): Promise<void> {
  const adjustments = await tx.advanceAdjustment.findMany({ where: { fixing: { lotId } } });
  for (const adj of adjustments) {
    const loan = await tx.loan.update({
      where: { id: adj.loanId },
      data: { balanceAmount: { increment: adj.amount } },
    });
    await tx.loan.update({ where: { id: loan.id }, data: { status: statusFor(loan.balanceAmount, loan.amount) } });
  }
  await tx.advanceAdjustment.deleteMany({ where: { fixing: { lotId } } });
}
