import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import express from "express";
import request from "supertest";
import { lotsRouter } from "../src/modules/lots/routes.js";
import { loansRouter } from "../src/modules/loans/routes.js";
import { paymentsRouter } from "../src/modules/payments/routes.js";
import { invoicesRouter } from "../src/modules/invoices/routes.js";
import { ledgerRouter } from "../src/modules/ledger/routes.js";
import { billsRouter } from "../src/modules/bills/routes.js";
import { errorHandler } from "../src/lib/errorHandler.js";
import { prisma } from "../src/db.js";
import { signToken } from "../src/auth/jwt.js";

const app = express();
app.use(express.json());
app.use("/lots", lotsRouter);
app.use("/loans", loansRouter);
app.use("/payments", paymentsRouter);
app.use("/invoices", invoicesRouter);
app.use("/ledger", ledgerRouter);
app.use("/bills", billsRouter);
app.use(errorHandler);
const auth = `Bearer ${signToken({ userId: "test-admin", email: "admin@test.com", role: "ADMIN" })}`;
const post = (url: string, body: object) => request(app).post(url).set("Authorization", auth).send(body);
const get = async (url: string) => (await request(app).get(url).set("Authorization", auth)).body;

describe("Advances reduce as prices are fixed", () => {
  let partyId: string, fundId: string, itemId: string, otherItemId: string;

  const advance = async (amount: number, extra: object = {}) =>
    (await post("/loans", { partyId, fundId, amount, date: "2026-01-01", kind: "ADVANCE_GIVEN", ...extra })).body.id as string;
  const lot = async (extra: object = {}) =>
    (await post("/lots", { kind: "PURCHASE", partyId, itemId, date: "2026-01-02", totalKg: 1000, ...extra })).body.id as string;
  const fix = (lotId: string, kg: number, rate: number, extra: object = {}) =>
    post(`/lots/${lotId}/fixings`, { date: "2026-01-03", kg, rate, ...extra });
  const loan = (id: string) => prisma.loan.findUniqueOrThrow({ where: { id } });

  beforeEach(async () => {
    const items = await prisma.item.findMany({ take: 2 });
    itemId = items[0].id;
    otherItemId = items[1].id;
    fundId = (await prisma.fund.findFirstOrThrow()).id;
    partyId = (await prisma.party.create({ data: { name: `Advance Party ${Date.now()}`, role: "BOTH" } })).id;
  });
  afterEach(async () => {
    await prisma.invoice.deleteMany({ where: { partyId } });
    await prisma.loan.deleteMany({ where: { partyId } });
    await prisma.fixing.deleteMany({ where: { lot: { partyId } } });
    await prisma.payment.deleteMany({ where: { partyId } });
    await prisma.lot.deleteMany({ where: { partyId } });
    await prisma.party.delete({ where: { id: partyId } });
  });
  afterAll(() => prisma.$disconnect());

  it("uses the oldest advance first and stops at zero", async () => {
    const newer = await advance(5000, { date: "2026-01-02" });
    const older = await advance(10000);
    const l = await lot();

    expect((await fix(l, 40, 100)).body.advanceApplied).toBe(4000);
    expect(await loan(older)).toMatchObject({ balanceAmount: 6000, status: "PARTIALLY_SETTLED" });

    expect((await fix(l, 200, 100)).body.advanceApplied).toBe(11000);
    expect(await loan(older)).toMatchObject({ balanceAmount: 0, status: "SETTLED" });
    expect(await loan(newer)).toMatchObject({ balanceAmount: 0, status: "SETTLED" });
  });

  it("covers a price entered together with the lot, and sales use advances received", async () => {
    const given = await advance(10000);
    const taken = await advance(8000, { kind: "ADVANCE_TAKEN" });
    await lot({ rate: 10, fixKg: 100 });
    expect((await loan(given)).balanceAmount).toBe(9000);
    expect((await loan(taken)).balanceAmount).toBe(8000);

    await fix(await lot({ kind: "SALE" }), 50, 100);
    expect((await loan(given)).balanceAmount).toBe(9000);
    expect((await loan(taken)).balanceAmount).toBe(3000);
  });

  it("leaves loans, later advances and other items' advances alone", async () => {
    const ids = [
      await advance(1000, { kind: "LOAN_GIVEN" }),
      await advance(1000, { date: "2026-02-01" }),
      await advance(1000, { itemId: otherItemId }),
    ];
    expect((await fix(await lot(), 10, 100)).body.advanceApplied).toBe(0);
    for (const id of ids) expect((await loan(id)).balanceAmount).toBe(1000);
  });

  it("applies an advance that is entered after the price was fixed, once", async () => {
    const l = await lot();
    await fix(l, 10, 100);
    const id = await advance(5000);
    expect((await loan(id)).balanceAmount).toBe(4000);
    const second = await advance(5000);
    expect((await loan(second)).balanceAmount).toBe(5000);
  });

  it("pays out only what the advance did not cover", async () => {
    await advance(600);
    await fix(await lot(), 10, 100, { settleNow: true, fundId });
    expect(await prisma.payment.findFirstOrThrow({ where: { partyId } }))
      .toMatchObject({ amount: 400, advanceDeducted: 600, grossAmount: 1000 });
  });

  it("gives the advance back when the lot is deleted", async () => {
    const id = await advance(5000);
    const l = await lot();
    await fix(l, 10, 100);
    await request(app).delete(`/lots/${l}`).set("Authorization", auth).expect(204);
    expect(await loan(id)).toMatchObject({ balanceAmount: 5000, status: "ACTIVE" });
    expect(await prisma.advanceAdjustment.count({ where: { loanId: id } })).toBe(0);
  });

  it("allows a zero-cash payment only when an advance covers it, and keeps the advance off the invoice", async () => {
    const id = await advance(1000);
    await lot();
    const base = { partyId, fundId, itemId, date: "2026-01-03", tradeType: "PURCHASE", amount: 0, priceKg: 10, rate: 100 };
    expect((await post("/payments", base)).status).toBe(400);
    expect((await post("/payments", { ...base, grossAmount: 1000, advanceDeductions: [{ loanId: id, amount: 600 }, { loanId: id, amount: 600 }] })).status).toBe(400);
    expect((await loan(id)).balanceAmount).toBe(1000);

    const paid = await post("/payments", { ...base, grossAmount: 1000, advanceDeductions: [{ loanId: id, amount: 1000 }] });
    expect(paid.status).toBe(201);
    expect((await loan(id)).balanceAmount).toBe(0);

    const fixing = await prisma.fixing.findFirstOrThrow({ where: { lot: { partyId } } });
    const inv = await post("/invoices", { paymentId: paid.body.id, partyId, date: "2026-01-03", kind: "PURCHASE", fixingIds: [fixing.id] });
    expect(inv.status).toBe(201);
    expect(Number(inv.body.tcsAmount)).toBe(0);
  });

  it("shows the running balance in the ledger and statement without changing cash outstanding", async () => {
    await advance(5000);
    await fix(await lot(), 10, 100);
    const [ledger, bill] = [await get(`/ledger/${partyId}`), await get(`/bills/${partyId}`)];
    expect(ledger.loanRows.map((r: any) => [r.debit, r.credit, r.balance]))
      .toEqual([["5000.00", "0", "5000.00"], ["0", "1000.00", "4000.00"]]);
    expect(bill.loanRows).toEqual(ledger.loanRows);
    expect(ledger.net).toBe("0.00");
  });
});
