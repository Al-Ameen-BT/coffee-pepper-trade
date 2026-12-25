import { describe, it, expect, afterAll } from "vitest";
import express from "express";
import request from "supertest";
import { billsRouter } from "../src/modules/bills/routes.js";
import { errorHandler } from "../src/lib/errorHandler.js";
import { prisma } from "../src/db.js";
import { signToken } from "../src/auth/jwt.js";

describe("Party statement weights", () => {
  const app = express();
  app.use("/api/v1/bills", billsRouter);
  app.use(errorHandler);
  const token = signToken({ userId: "test-admin", email: "admin@test.com", role: "ADMIN" });

  afterAll(() => prisma.$disconnect());

  it("splits each lot into price-fixed and pending weight", async () => {
    const item = await prisma.item.findFirstOrThrow();
    const party = await prisma.party.create({ data: { name: `Statement Party ${Date.now()}`, role: "SUPPLIER" } });
    try {
      const lot = { kind: "PURCHASE" as const, partyId: party.id, itemId: item.id };
      await prisma.lot.create({
        data: {
          ...lot, date: new Date("2026-01-01"), totalKg: 1000,
          fixings: { create: [
            { date: new Date("2026-01-02"), kg: 300, rate: 100 },
            { date: new Date("2026-01-03"), kg: 100.5, rate: 200 },
          ] },
        },
      });
      await prisma.lot.create({ data: { ...lot, date: new Date("2026-01-04"), totalKg: 50 } });

      const res = await request(app).get(`/api/v1/bills/${party.id}`).set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.goodsOnFile).toMatchObject([
        { totalKg: 1000, pricedKg: "400.500", unpricedKg: "599.500", fixingValue: "50100.00" },
        { totalKg: 50, pricedKg: "0.000", unpricedKg: "50.000", fixingValue: "0.00" },
      ]);
      expect(res.body.fixings).toHaveLength(2);
    } finally {
      await prisma.fixing.deleteMany({ where: { lot: { partyId: party.id } } });
      await prisma.lot.deleteMany({ where: { partyId: party.id } });
      await prisma.party.delete({ where: { id: party.id } });
    }
  });
});
