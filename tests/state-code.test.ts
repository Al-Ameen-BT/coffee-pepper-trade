import { describe, it, expect, afterAll } from "vitest";
import express from "express";
import request from "supertest";
import { billsRouter } from "../src/modules/bills/routes.js";
import { prisma } from "../src/db.js";
import { signToken } from "../src/auth/jwt.js";
import { gstStateCode } from "../src/lib/gst.js";

describe("GST state code", () => {
  afterAll(() => prisma.$disconnect());

  it("resolves by state name, then GSTIN, and never guesses", () => {
    expect(gstStateCode("Karnataka")).toBe("29");
    expect(gstStateCode(" KERALA ")).toBe("32");
    expect(gstStateCode("Tamil Nadu")).toBe("33");
    expect(gstStateCode("Jammu & Kashmir")).toBe("01");
    expect(gstStateCode("Karnatka", "29AAAAA0000A1Z5")).toBe("29");
    expect(gstStateCode("Karnatka", null)).toBe("");
  });

  it("puts the party's own state code on the formal bill", async () => {
    const item = await prisma.item.findFirstOrThrow();
    const party = await prisma.party.create({ data: { name: `State Party ${Date.now()}`, role: "SUPPLIER", state: "Karnataka" } });
    try {
      const lot = await prisma.lot.create({
        data: {
          kind: "PURCHASE", partyId: party.id, itemId: item.id, date: new Date("2026-01-01"), totalKg: 10,
          fixings: { create: { date: new Date("2026-01-02"), kg: 10, rate: 100, billNo: `TEST-${party.id}` } },
        },
        include: { fixings: true },
      });
      const token = signToken({ userId: "test-admin", email: "admin@test.com", role: "ADMIN" });
      const res = await request(express().use("/bills", billsRouter))
        .get(`/bills/formal/${lot.fixings[0].id}`).set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.party).toMatchObject({ state: "Karnataka", stateCode: "29" });
      expect(res.body.company.stateCode).toBe("32");
    } finally {
      await prisma.fixing.deleteMany({ where: { lot: { partyId: party.id } } });
      await prisma.lot.deleteMany({ where: { partyId: party.id } });
      await prisma.party.delete({ where: { id: party.id } });
    }
  });
});
