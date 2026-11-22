import { describe, it, expect, afterAll } from "vitest";
import express from "express";
import request from "supertest";
import { partiesRouter } from "../src/modules/parties/routes.js";
import { fundsRouter } from "../src/modules/funds/routes.js";
import { settingsRouter } from "../src/modules/settings/routes.js";
import { errorHandler } from "../src/lib/errorHandler.js";
import { prisma } from "../src/db.js";
import { signToken } from "../src/auth/jwt.js";
import { doubleVerifyModalForm } from "../client/src/components/modal.js";

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/parties", partiesRouter);
  app.use("/api/v1/funds", fundsRouter);
  app.use("/api/v1/settings", settingsRouter);
  app.use(errorHandler);
  return app;
}

describe("Party and Fund / Bank Account Deletion", () => {
  const app = createApp();
  const token = signToken({ userId: "test-admin", email: "admin@test.com", role: "ADMIN" });
  const authHeader = `Bearer ${token}`;

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe("Party Deletion", () => {
    it("successfully deletes a party with no transactions", async () => {
      // 1. Create a temporary party
      const createRes = await request(app)
        .post("/api/v1/parties")
        .set("Authorization", authHeader)
        .send({
          name: `Temp Party ${Date.now()}`,
          role: "SUPPLIER",
          place: "Wayanad",
        });

      expect(createRes.status).toBe(201);
      const partyId = createRes.body.id;

      // 2. Delete the party
      const delRes = await request(app)
        .delete(`/api/v1/parties/${partyId}`)
        .set("Authorization", authHeader);

      expect(delRes.status).toBe(204);

      // 3. Verify it no longer exists
      const getRes = await request(app)
        .get(`/api/v1/parties/${partyId}`)
        .set("Authorization", authHeader);

      expect(getRes.status).toBe(404);
    });

    it("returns 404 when trying to delete a non-existent party", async () => {
      const res = await request(app)
        .delete("/api/v1/parties/non-existent-id")
        .set("Authorization", authHeader);

      expect(res.status).toBe(404);
      expect(res.body.error).toContain("Party not found");
    });

    it("prevents deleting a party with existing lots/transactions", async () => {
      // Find an item to associate with lot
      const item = await prisma.item.findFirst();
      if (!item) return;

      // Create party and an associated lot
      const party = await prisma.party.create({
        data: {
          name: `Active Supplier ${Date.now()}`,
          role: "SUPPLIER",
        },
      });

      const lot = await prisma.lot.create({
        data: {
          kind: "PURCHASE",
          partyId: party.id,
          itemId: item.id,
          date: new Date(),
          totalKg: 100,
        },
      });

      // Try to delete party - should fail with 400
      const res = await request(app)
        .delete(`/api/v1/parties/${party.id}`)
        .set("Authorization", authHeader);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("associated with existing records");
      expect(res.body.error).toContain("lot(s)");

      // Clean up test data
      await prisma.lot.delete({ where: { id: lot.id } });
      await prisma.party.delete({ where: { id: party.id } });
    });
  });

  describe("Fund / Bank Account Deletion", () => {
    it("successfully deletes a fund account with no transactions", async () => {
      // 1. Create a temporary fund
      const createRes = await request(app)
        .post("/api/v1/funds")
        .set("Authorization", authHeader)
        .send({
          name: `Temp Bank ${Date.now()}`,
          type: "CURRENT",
          bankName: "State Bank of India",
          opening: 0,
        });

      expect(createRes.status).toBe(201);
      const fundId = createRes.body.id;

      // 2. Delete the fund
      const delRes = await request(app)
        .delete(`/api/v1/funds/${fundId}`)
        .set("Authorization", authHeader);

      expect(delRes.status).toBe(204);

      // 3. Verify it is removed
      const listRes = await request(app)
        .get("/api/v1/funds")
        .set("Authorization", authHeader);

      expect(listRes.status).toBe(200);
      expect(listRes.body.some((f: any) => f.id === fundId)).toBe(false);
    });

    it("returns 404 when trying to delete a non-existent fund", async () => {
      const res = await request(app)
        .delete("/api/v1/funds/non-existent-fund")
        .set("Authorization", authHeader);

      expect(res.status).toBe(404);
      expect(res.body.error).toContain("Account not found");
    });

    it("prevents deleting a fund account with existing transactions", async () => {
      // Create party and fund
      const party = await prisma.party.create({
        data: { name: `Fund Test Party ${Date.now()}`, role: "SUPPLIER" },
      });
      const fund = await prisma.fund.create({
        data: { name: `Active Bank ${Date.now()}`, type: "CURRENT", opening: 1000 },
      });

      // Create payment linked to this fund
      const payment = await prisma.payment.create({
        data: {
          partyId: party.id,
          fundId: fund.id,
          date: new Date(),
          amount: 500,
          direction: "PAY",
          tradeType: "PURCHASE",
          billNo: `TEST-BILL-${Date.now()}`,
        },
      });

      // Try to delete fund - should fail with 400
      const res = await request(app)
        .delete(`/api/v1/funds/${fund.id}`)
        .set("Authorization", authHeader);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("associated with existing records");
      expect(res.body.error).toContain("payment(s)");

      // Clean up test records
      await prisma.payment.delete({ where: { id: payment.id } });
      await prisma.fund.delete({ where: { id: fund.id } });
      await prisma.party.delete({ where: { id: party.id } });
    });
  });

  describe("Company Bank Details Removal", () => {
    it("allows setting and then cleanly removing company bank details", async () => {
      // 1. Set bank details
      const updateRes = await request(app)
        .put("/api/v1/settings/company")
        .set("Authorization", authHeader)
        .send({
          name: "Uzhunnungal Traders",
          tagline: "Wholesale Dealers in Coffee & Pepper",
          address: "Main Bazaar",
          state: "Kerala",
          pincode: "673591",
          phone: "9876543210",
          gstin: "",
          bankName: "Canara Bank",
          bankAccount: "123456789012",
          bankIfsc: "CNRB0001234",
        });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.bankName).toBe("Canara Bank");
      expect(updateRes.body.bankAccount).toBe("123456789012");
      expect(updateRes.body.bankIfsc).toBe("CNRB0001234");

      // 2. Remove bank details
      const removeRes = await request(app)
        .put("/api/v1/settings/company")
        .set("Authorization", authHeader)
        .send({
          name: "Uzhunnungal Traders",
          tagline: "Wholesale Dealers in Coffee & Pepper",
          address: "Main Bazaar",
          state: "Kerala",
          pincode: "673591",
          phone: "9876543210",
          gstin: "",
          bankName: null,
          bankAccount: null,
          bankIfsc: null,
        });

      expect(removeRes.status).toBe(200);
      expect(removeRes.body.bankName).toBeNull();
      expect(removeRes.body.bankAccount).toBeNull();
      expect(removeRes.body.bankIfsc).toBeNull();

      // 3. Verify get returns null bank details
      const getRes = await request(app)
        .get("/api/v1/settings/company")
        .set("Authorization", authHeader);

      expect(getRes.status).toBe(200);
      expect(getRes.body.bankName).toBeNull();
      expect(getRes.body.bankAccount).toBeNull();
      expect(getRes.body.bankIfsc).toBeNull();
    });
  });

  describe("Double Verification Modal Safeguards", () => {
    it("generates proper double verification structure with required word and disabled button", () => {
      const modalHtml = doubleVerifyModalForm(
        "Delete Party",
        "<p>Are you sure?</p>",
        "DELETE",
        "Delete Party"
      );

      // Check for title
      expect(modalHtml).toContain("Delete Party");
      // Check for double verification section
      expect(modalHtml).toContain("Double verification required");
      // Check for confirmation checkbox
      expect(modalHtml).toContain('id="modal-verify-check"');
      // Check for confirmation input field
      expect(modalHtml).toContain('id="modal-verify-text"');
      expect(modalHtml).toContain('placeholder="Type DELETE"');
      // Check for danger submit button disabled by default
      expect(modalHtml).toContain('class="btn danger" type="submit" id="modal-submit-btn" disabled');
    });

    it("supports custom confirmation words like REMOVE", () => {
      const modalHtml = doubleVerifyModalForm(
        "Remove Bank Details",
        "<p>Are you sure?</p>",
        "REMOVE",
        "Remove Details"
      );

      expect(modalHtml).toContain("Remove Bank Details");
      expect(modalHtml).toContain('placeholder="Type REMOVE"');
      expect(modalHtml).toContain("REMOVE</strong> below to confirm");
      expect(modalHtml).toContain("disabled>Remove Details</button>");
    });
  });
});

