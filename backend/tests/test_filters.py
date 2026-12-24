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
    make_quote,
    submitted_quote,
)
from test_claims import _claim


def test_quotes_status_and_q_filters(client):
    broker = login(client, BROKER)
    underwriter = login(client, UNDERWRITER)
    make_quote(client, broker, customer_name="Meera Nair")
    q2 = submitted_quote(client, broker)
    client.post(
        f"/api/quotes/{q2['id']}/decision",
        json={"decision": "approved", "reason_code": "STANDARD"},
        headers=auth(underwriter),
    )

    r = client.get("/api/quotes?status=draft", headers=auth(broker))
    assert r.status_code == 200
    assert len(r.json()) == 1 and r.json()[0]["status"] == "draft"

    r = client.get("/api/quotes?status=approved", headers=auth(broker))
    assert len(r.json()) == 1 and r.json()[0]["status"] == "approved"

    # q is case-insensitive and matches name / registration / product code.
    r = client.get("/api/quotes?q=ka01ab", headers=auth(broker))
    assert len(r.json()) == 2
    r = client.get("/api/quotes?q=MEERA", headers=auth(broker))
    assert len(r.json()) == 2
    r = client.get("/api/quotes?q=motor-tp", headers=auth(broker))
    assert r.json() == []

    # combined filters intersect
    r = client.get("/api/quotes?status=draft&q=ka01ab", headers=auth(broker))
    assert len(r.json()) == 1
    r = client.get("/api/quotes?status=submitted&q=ka01ab", headers=auth(broker))
    assert r.json() == []


def test_policies_status_and_q_filters(client):
    broker, underwriter, ops = login(client, BROKER), login(client, UNDERWRITER), login(client, OPS)
    p1 = issued_policy(client, broker, underwriter, ops)
    p2 = issued_policy(client, broker, underwriter, ops)
    renewed = client.post(f"/api/policies/{p1['id']}/renew", headers=auth(ops)).json()
    assert renewed["status"] == "active"

    r = client.get("/api/policies?status=expired", headers=auth(ops))
    assert r.status_code == 200
    assert all(p["status"] == "expired" for p in r.json())
    assert any(p["id"] == p1["id"] for p in r.json())

    # q matches policy number, customer name and registration
    r = client.get(f"/api/policies?q={p2['policy_number']}", headers=auth(ops))
    assert len(r.json()) == 1 and r.json()[0]["id"] == p2["id"]
    r = client.get("/api/policies?q=KA01AB1234", headers=auth(ops))
    assert len(r.json()) >= 2
    r = client.get("/api/policies?q=nobody", headers=auth(ops))
    assert r.json() == []


def test_claims_status_and_q_filters(client):
    broker, underwriter, ops = login(client, BROKER), login(client, UNDERWRITER), login(client, OPS)
    policy = issued_policy(client, broker, underwriter, ops)
    intake, assessor = login(client, INTAKE), login(client, ASSESSOR)
    c1 = _claim(client, intake, policy["id"], policy=policy, claimant_name="Asha Verma").json()
    c2 = _claim(client, intake, policy["id"], policy=policy, claimant_name="Ravi Kumar").json()
    client.post(
        f"/api/claims/{c2['id']}/assess",
        json={"assessed_amount_cents": 3_000_000, "recommendation": "approve", "reason_code": "COVERED"},
        headers=auth(assessor),
    )

    r = client.get("/api/claims?status=registered", headers=auth(intake))
    assert len(r.json()) == 1 and r.json()[0]["id"] == c1["id"]
    r = client.get("/api/claims?status=pending_approval", headers=auth(intake))
    assert len(r.json()) == 1 and r.json()[0]["id"] == c2["id"]

    # q matches reference, claimant, location, description
    r = client.get(f"/api/claims?q={c1['reference']}", headers=auth(intake))
    assert len(r.json()) == 1 and r.json()[0]["id"] == c1["id"]
    r = client.get("/api/claims?q=asha", headers=auth(intake))
    assert len(r.json()) == 1
    r = client.get("/api/claims?q=Bengaluru", headers=auth(intake))
    assert len(r.json()) == 2
    r = client.get("/api/claims?q=zzz", headers=auth(intake))
    assert r.json() == []
