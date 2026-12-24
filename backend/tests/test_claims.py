from conftest import (
    APPROVER,
    ASSESSOR,
    BROKER,
    INTAKE,
    OPS,
    UNDERWRITER,
    auth,
    issued_policy,
    login,
)


def _claim(client, intake, policy_id, policy=None, **overrides):
    body = {
        "policy_id": policy_id,
        # Mid-term incident: inside any freshly issued 365-day term.
        "incident_date": overrides.pop("incident_date", None) or _mid_term(policy) if policy else "2020-01-01",
        "incident_location": "MG Road, Bengaluru",
        "description": "Rear-end collision; bumper and tail-light damaged.",
        "claimant_name": "Meera Nair",
        "claimed_amount_cents": 4_000_000,
    }
    body.update(overrides)
    return client.post("/api/claims", json=body, headers=auth(intake))


def _mid_term(policy):
    from datetime import date, timedelta

    start = date.fromisoformat(policy["start_date"])
    return (start + timedelta(days=30)).isoformat()


def _assessed_claim(client):
    broker, underwriter, ops = login(client, BROKER), login(client, UNDERWRITER), login(client, OPS)
    policy = issued_policy(client, broker, underwriter, ops)
    intake, assessor, approver = login(client, INTAKE), login(client, ASSESSOR), login(client, APPROVER)
    r = _claim(client, intake, policy["id"], policy=policy)
    assert r.status_code == 201, r.text
    claim = r.json()
    return policy, intake, assessor, approver, claim


def test_claim_against_unstarted_policy_is_rejected(client):
    broker, underwriter, ops = login(client, BROKER), login(client, UNDERWRITER), login(client, OPS)
    policy = issued_policy(client, broker, underwriter, ops)
    intake = login(client, INTAKE)
    r = _claim(client, intake, policy["id"], incident_date="2020-01-01")
    assert r.status_code == 422


def test_claim_on_expired_policy_is_rejected(client):
    broker, underwriter, ops = login(client, BROKER), login(client, UNDERWRITER), login(client, OPS)
    policy = issued_policy(client, broker, underwriter, ops)
    intake = login(client, INTAKE)
    r = _claim(client, intake, policy["id"], incident_date="2031-01-01")
    assert r.status_code == 422


def test_settlement_applies_deductible_and_explains_breakdown(client):
    _, _, assessor, approver, claim = _assessed_claim(client)
    # Claimed 40000.00; deductible 5000.00; assessed value 40000 -> payable 35000.00.
    r = client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 4_000_000, "recommendation": "approve", "reason_code": "COVERED"},
        headers=auth(assessor),
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["calculation"]["eligible_cents"] == 4_000_000
    assert body["calculation"]["deductible_cents"] == 500_000
    assert body["calculation"]["net_payable_cents"] == 3_500_000
    assert body["status"] == "pending_approval"


def test_settlement_caps_at_od_limit(client):
    _, _, assessor, _, claim = _assessed_claim(client)
    r = client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 25_000_000, "recommendation": "approve", "reason_code": "COVERED"},
        headers=auth(assessor),
    )
    assert r.json()["calculation"]["net_payable_cents"] == 10_000_000 - 500_000


def test_partial_settlement_uses_assessed_amount(client):
    _, _, assessor, _, claim = _assessed_claim(client)
    r = client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 2_000_000, "recommendation": "partial", "reason_code": "PARTIAL_DAMAGE"},
        headers=auth(assessor),
    )
    assert r.json()["calculation"]["net_payable_cents"] == 2_000_000 - 500_000


def test_reject_requires_reason_code(client):
    _, _, assessor, _, claim = _assessed_claim(client)
    r = client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 0, "recommendation": "reject", "reason_code": ""},
        headers=auth(assessor),
    )
    assert r.status_code == 422


def test_approver_cannot_approve_above_delegated_limit(client):
    _, _, assessor, approver, claim = _assessed_claim(client)
    # Assess at the OD limit: payable 9,500,000 cents. Approver limit is 5,000,000.
    client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 25_000_000, "recommendation": "approve", "reason_code": "COVERED"},
        headers=auth(assessor),
    )
    r = client.post(f"/api/claims/{claim['id']}/approve", headers=auth(approver))
    assert r.status_code == 403


def test_payment_cannot_exceed_approved_amount(client):
    _, _, assessor, approver, claim = _assessed_claim(client)
    client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 2_000_000, "recommendation": "partial", "reason_code": "PARTIAL_DAMAGE"},
        headers=auth(assessor),
    )
    assert client.post(f"/api/claims/{claim['id']}/approve", headers=auth(approver)).status_code == 200
    r = client.post(
        f"/api/claims/{claim['id']}/payments",
        json={"amount_cents": 1_500_001, "reference": "UTR-1"},
        headers=auth(approver),
    )
    assert r.status_code == 422
    r = client.post(
        f"/api/claims/{claim['id']}/payments",
        json={"amount_cents": 1_500_000, "reference": "UTR-1"},
        headers=auth(approver),
    )
    assert r.status_code == 201, r.text
    assert r.json()["paid_cents"] == 1_500_000
    assert r.json()["status"] == "settled"


def test_duplicate_claim_is_flagged_not_auto_rejected(client):
    policy, intake, assessor, _, claim = _assessed_claim(client)
    r = _claim(client, intake, policy["id"], policy=policy, incident_date=claim["incident_date"])
    assert r.status_code == 201, r.text
    assert "duplicate_suspected" in r.json()["flags"]


def test_audit_trail_records_actor_and_state_changes(client):
    _, _, assessor, approver, claim = _assessed_claim(client)
    client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 2_000_000, "recommendation": "partial", "reason_code": "PARTIAL_DAMAGE"},
        headers=auth(assessor),
    )
    client.post(f"/api/claims/{claim['id']}/approve", headers=auth(approver))
    r = client.get(f"/api/claims/{claim['id']}/history", headers=auth(approver))
    assert r.status_code == 200
    events = r.json()
    assert len(events) >= 3  # registered, assessed, approved
    assert all("actor" in e and "timestamp" in e and "from_status" in e for e in events)
    assert events[-1]["to_status"] == "approved"


def test_assessor_cannot_approve_own_recommendation(client):
    _, _, assessor, _, claim = _assessed_claim(client)
    client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 1_000_000, "recommendation": "approve", "reason_code": "COVERED"},
        headers=auth(assessor),
    )
    r = client.post(f"/api/claims/{claim['id']}/approve", headers=auth(assessor))
    assert r.status_code == 403
