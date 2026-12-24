import { describe, expect, it } from "vitest";
import { canAct, money, payableOf, premiumTotal, statusTone } from "./types";

describe("money", () => {
  it("formats cents as dollars with two decimals", () => {
    expect(money(0)).toBe("$0.00");
    expect(money(50)).toBe("$0.50");
    expect(money(1_800_000)).toBe("$18,000.00");
    expect(money(3_500_000)).toBe("$35,000.00");
  });

  it("handles negative amounts", () => {
    expect(money(-1250)).toBe("-$12.50");
  });
});

describe("premiumTotal / payableOf", () => {
  it("reads total_cents from a premium breakdown", () => {
    expect(premiumTotal({ total_cents: 2_124_000 })).toBe(2_124_000);
    expect(premiumTotal({})).toBe(0);
    expect(premiumTotal(null)).toBe(0);
  });

  it("reads net_payable_cents from a claim calculation", () => {
    expect(payableOf({ net_payable_cents: 3_500_000 })).toBe(3_500_000);
    expect(payableOf({})).toBe(0);
    expect(payableOf(null)).toBe(0);
  });
});

describe("statusTone", () => {
  it("maps lifecycle states to tones", () => {
    expect(statusTone("active")).toBe("green");
    expect(statusTone("approved")).toBe("green");
    expect(statusTone("settled")).toBe("green");
    expect(statusTone("pending_approval")).toBe("amber");
    expect(statusTone("submitted")).toBe("amber");
    expect(statusTone("rejected")).toBe("red");
    expect(statusTone("declined")).toBe("red");
    expect(statusTone("draft")).toBe("slate");
    expect(statusTone("registered")).toBe("slate");
    expect(statusTone("expired")).toBe("slate");
  });
});

describe("canAct", () => {
  it("allows the next workflow step for the right role", () => {
    expect(canAct("broker", "quote", "draft", "submit")).toBe(true);
    expect(canAct("underwriter", "quote", "submitted", "decide")).toBe(true);
    expect(canAct("ops", "policy", "approved", "issue")).toBe(true);
    expect(canAct("assessor", "claim", "registered", "assess")).toBe(true);
    expect(canAct("approver", "claim", "pending_approval", "approve")).toBe(true);
    expect(canAct("approver", "claim", "approved", "pay")).toBe(true);
  });

  it("blocks wrong roles and wrong states", () => {
    expect(canAct("assessor", "quote", "draft", "submit")).toBe(false);
    expect(canAct("broker", "quote", "submitted", "decide")).toBe(false);
    expect(canAct("approver", "claim", "registered", "approve")).toBe(false);
    expect(canAct("assessor", "claim", "pending_approval", "approve")).toBe(false);
    expect(canAct("admin", "claim", "approved", "pay")).toBe(true);
  });
});
