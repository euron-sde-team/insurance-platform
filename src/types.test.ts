import { describe, expect, it, vi } from "vitest";
import {
  byNewest,
  canAct,
  csvCell,
  downloadCsv,
  filterClaims,
  filterPolicies,
  filterProducts,
  filterQuotes,
  formatDate,
  money,
  nextAction,
  payableOf,
  premiumTotal,
  prettyStatus,
  statusTone,
  toCsv,
} from "./types";
import { makeClaim, makePolicy, makeProduct, makeQuote } from "./test-utils";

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
    expect(premiumTotal(undefined)).toBe(0);
  });

  it("reads net_payable_cents from a claim calculation", () => {
    expect(payableOf({ net_payable_cents: 3_500_000 })).toBe(3_500_000);
    expect(payableOf({})).toBe(0);
    expect(payableOf(null)).toBe(0);
    expect(payableOf(undefined)).toBe(0);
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

  it("uses blue for any other status", () => {
    expect(statusTone("paid")).toBe("blue");
    expect(statusTone("partially_paid")).toBe("blue");
    expect(statusTone("referred")).toBe("blue");
  });
});

describe("canAct", () => {
  it("allows the next workflow step for the right role", () => {
    expect(canAct("broker", "quote", "draft", "submit")).toBe(true);
    expect(canAct("admin", "quote", "draft", "submit")).toBe(true);
    expect(canAct("underwriter", "quote", "submitted", "decide")).toBe(true);
    expect(canAct("admin", "quote", "submitted", "decide")).toBe(true);
    expect(canAct("ops", "policy", "approved", "issue")).toBe(true);
    expect(canAct("admin", "policy", "approved", "issue")).toBe(true);
    expect(canAct("assessor", "claim", "registered", "assess")).toBe(true);
    expect(canAct("approver", "claim", "pending_approval", "approve")).toBe(true);
    expect(canAct("approver", "claim", "approved", "pay")).toBe(true);
    expect(canAct("admin", "claim", "settled", "pay")).toBe(true);
  });

  it("blocks wrong roles, wrong states and unknown actions", () => {
    expect(canAct("assessor", "quote", "draft", "submit")).toBe(false);
    expect(canAct("broker", "quote", "submitted", "decide")).toBe(false);
    expect(canAct("approver", "claim", "registered", "approve")).toBe(false);
    expect(canAct("assessor", "claim", "pending_approval", "approve")).toBe(false);
    expect(canAct("ops", "policy", "draft", "issue")).toBe(false);
    expect(canAct("ops", "policy", "approved", "renew")).toBe(false);
    expect(canAct("assessor", "claim", "registered", "pay")).toBe(false);
    expect(canAct("broker", "quote", "draft", "unknown")).toBe(false);
    expect(canAct("broker", "policy", "approved", "unknown")).toBe(false);
    expect(canAct("assessor", "claim", "registered", "unknown")).toBe(false);
    expect(canAct("approver", "claim", "pending_approval", "unknown")).toBe(false);
  });
});

describe("nextAction", () => {
  it("returns the next verb for each workflow step", () => {
    expect(nextAction("broker", "quote", "draft")).toBe("Submit for underwriting");
    expect(nextAction("underwriter", "quote", "submitted")).toBe("Record decision");
    expect(nextAction("ops", "policy", "approved")).toBe("Issue policy");
    expect(nextAction("admin", "policy", "approved")).toBe("Issue policy");
    expect(nextAction("assessor", "claim", "registered")).toBe("Assess claim");
    expect(nextAction("approver", "claim", "pending_approval")).toBe("Approve settlement");
    expect(nextAction("approver", "claim", "approved")).toBe("Record payment");
    expect(nextAction("approver", "claim", "settled")).toBe("Record payment");
  });

  it("returns null when there is nothing to do", () => {
    expect(nextAction("assessor", "quote", "draft")).toBeNull();
    expect(nextAction("broker", "quote", "approved")).toBeNull();
    expect(nextAction("auditor", "claim", "registered")).toBeNull();
    expect(nextAction("broker", "claim", "approved")).toBeNull();
    expect(nextAction("broker", "policy", "approved")).toBeNull();
    expect(nextAction("ops", "policy", "submitted")).toBeNull();
  });

  it("covers the policy branch for non-issue roles and statuses", () => {
    expect(nextAction("auditor", "policy", "approved")).toBeNull();
    expect(nextAction("ops", "policy", "expired")).toBeNull();
    expect(nextAction("ops", "claim", "registered")).toBeNull();
  });
});

describe("formatDate / prettyStatus", () => {
  it("formats ISO dates human-readably and handles empty or invalid input", () => {
    expect(formatDate("2026-01-05")).toBe("5 Jan 2026");
    expect(formatDate("2026-01-05T10:30:00")).toBe("5 Jan 2026");
    expect(formatDate("")).toBe("");
    expect(formatDate("not-a-date")).toBe("");
  });

  it("capitalises snake_case statuses", () => {
    expect(prettyStatus("pending_approval")).toBe("Pending approval");
    expect(prettyStatus("active")).toBe("Active");
    expect(prettyStatus("")).toBe("");
  });
});

describe("filters", () => {
  it("filterQuotes matches status and search fields case-insensitively", () => {
    const items = [makeQuote(), makeQuote({ id: 2, customer_name: "Arjun Kapoor", asset_registration: "MH12CD9999", status: "submitted" })];
    expect(filterQuotes(items, { status: "all", q: "" })).toHaveLength(2);
    expect(filterQuotes(items, { status: "draft", q: "" })).toHaveLength(1);
    expect(filterQuotes(items, { status: "all", q: "ARJUN" })).toHaveLength(1);
    expect(filterQuotes(items, { status: "all", q: "ka01ab1234" })).toHaveLength(1);
    expect(filterQuotes(items, { status: "all", q: "zzz" })).toHaveLength(0);
  });

  it("filterPolicies matches policy number, customer and asset fields", () => {
    const items = [makePolicy(), makePolicy({ id: 2, policy_number: "MP-000002", status: "expired" })];
    expect(filterPolicies(items, { status: "all", q: "mp-000002" })).toHaveLength(1);
    expect(filterPolicies(items, { status: "active", q: "" })).toHaveLength(1);
    expect(filterPolicies(items, { status: "all", q: "swift" })).toHaveLength(2);
  });

  it("filterClaims matches reference, claimant, location and description", () => {
    const items = [makeClaim(), makeClaim({ id: 2, reference: "CLM-0002", incident_location: "Airport Road", description: "Bumper scratch in a parking lot." })];
    expect(filterClaims(items, { status: "all", q: "clm-0002" })).toHaveLength(1);
    expect(filterClaims(items, { status: "all", q: "airport" })).toHaveLength(1);
    expect(filterClaims(items, { status: "all", q: "collision" })).toHaveLength(1);
    expect(filterClaims(items, { status: "settled", q: "" })).toHaveLength(0);
  });

  it("filterProducts matches version code, name and exclusions", () => {
    const items = [makeProduct(), makeProduct({ id: 2, version_code: "TP-ONLY-V1", name: "Third Party Only" })];
    expect(filterProducts(items, { q: "flood" })).toHaveLength(2);
    expect(filterProducts(items, { q: "third party" })).toHaveLength(1);
    expect(filterProducts(items, { q: "tp-only" })).toHaveLength(1);
    expect(filterProducts(items, { q: "" })).toHaveLength(2);
  });

  it("byNewest sorts by descending id without mutating the input", () => {
    const items = [makeQuote({ id: 1 }), makeQuote({ id: 3 }), makeQuote({ id: 2 })];
    expect(byNewest(items).map((q) => q.id)).toEqual([3, 2, 1]);
    expect(items.map((q) => q.id)).toEqual([1, 3, 2]);
  });
});

describe("CSV helpers", () => {
  it("csvCell quotes only when needed and escapes embedded quotes", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell(42)).toBe("42");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("builds a header row plus data rows", () => {
    expect(toCsv(["id", "name"], [[1, "Meera"], [2, "Kapoor, A."]])).toBe('id,name\n1,Meera\n2,"Kapoor, A."');
  });
});

describe("downloadCsv", () => {
  it("creates a blob URL, clicks a temporary anchor and revokes the URL", () => {
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    const click = vi.fn();
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = originalCreateElement(tag);
      if (tag === "a") el.click = click;
      return el;
    });
    downloadCsv("out.csv", "a,b\n1,2");
    expect(create).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });
});
