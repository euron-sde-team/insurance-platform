"""The global audit trail: every material transition, newest first.

This is the auditor's window into the whole system — quote decisions,
issuance, renewals, assessments, approvals and payments — including which
user did it. Tests pin ordering, entity filtering, actor resolution, and
the unauthenticated 401.
"""
from conftest import BROKER, OPS, UNDERWRITER, auth, login, make_quote


def test_audit_lists_transitions_newest_first_with_actor(client):
    broker = login(client, BROKER)
    underwriter = login(client, UNDERWRITER)
    ops = login(client, OPS)
    q = make_quote(client, broker).json()
    client.post(f"/api/quotes/{q['id']}/submit", headers=auth(broker))
    client.post(f"/api/quotes/{q['id']}/decision", headers=auth(underwriter),
                json={"decision": "approved", "reason_code": "STANDARD"})
    policy = client.post("/api/policies/issue", headers=auth(ops), json={"quote_id": q["id"]}).json()

    events = client.get("/api/audit", headers=auth(broker)).json()

    assert len(events) == 3
    assert [e["to_status"] for e in events] == ["active", "approved", "submitted"]
    assert events[0]["entity_type"] == "policy"
    assert events[0]["entity_id"] == policy["id"]
    assert events[0]["actor"] == "Ops Officer"
    assert events[0]["detail"] == "Issued from approved quote"
    assert events[1]["reason_code"] == "STANDARD"
    assert events[1]["actor"] == "Uma Underwriter"
    assert events[1]["from_status"] == "submitted"
    assert all(e["timestamp"] for e in events)


def test_audit_entity_filter(client):
    broker = login(client, BROKER)
    q = make_quote(client, broker).json()
    client.post(f"/api/quotes/{q['id']}/submit", headers=auth(broker))

    quotes_only = client.get("/api/audit?entity_type=quote", headers=auth(broker)).json()
    claims_only = client.get("/api/audit?entity_type=claim", headers=auth(broker)).json()

    assert len(quotes_only) == 1
    assert quotes_only[0]["entity_type"] == "quote"
    assert claims_only == []


def test_audit_limit_caps_results(client):
    broker = login(client, BROKER)
    for _ in range(3):
        q = make_quote(client, broker).json()
        client.post(f"/api/quotes/{q['id']}/submit", headers=auth(broker))

    events = client.get(f"/api/audit?limit=2", headers=auth(broker)).json()
    assert len(events) == 2


def test_audit_requires_authentication(client):
    assert client.get("/api/audit").status_code == 401


def test_audit_unknown_entity_type_returns_empty(client):
    broker = login(client, BROKER)
    make_quote(client, broker)
    assert client.get("/api/audit?entity_type=bogus", headers=auth(broker)).json() == []
