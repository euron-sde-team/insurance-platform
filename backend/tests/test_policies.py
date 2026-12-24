from conftest import (
    APPROVER,
    ASSESSOR,
    BROKER,
    OPS,
    UNDERWRITER,
    auth,
    issued_policy,
    login,
    make_quote,
    submitted_quote,
)


def test_underwriting_decision_requires_reason_code(client):
    token = login(client, BROKER)
    underwriter = login(client, UNDERWRITER)
    q = submitted_quote(client, token)
    r = client.post(
        f"/api/quotes/{q['id']}/decision",
        json={"decision": "declined", "reason_code": ""},
        headers=auth(underwriter),
    )
    assert r.status_code == 422


def test_issue_freezes_snapshot_against_later_product_edits(client):
    broker = login(client, BROKER)
    underwriter = login(client, UNDERWRITER)
    admin = login(client, "admin@demo.test")
    ops = login(client, OPS)
    policy = issued_policy(client, broker, underwriter, ops)
    assert policy["policy_number"].startswith("MP-")
    assert policy["status"] == "active"
    assert policy["coverage_snapshot"]["od_limit_cents"] == 10_000_000

    # Edit the master product version's deductible afterwards.
    r = client.patch(
        "/api/products/MOTOR-COMP-V1",
        json={"deductible_cents": 99_900_00},
        headers=auth(admin),
    )
    assert r.status_code == 200, r.text

    r = client.get(f"/api/policies/{policy['id']}", headers=auth(broker))
    assert r.json()["coverage_snapshot"]["deductible_cents"] == 5_000_00


def test_only_ops_can_issue(client):
    broker = login(client, BROKER)
    underwriter = login(client, UNDERWRITER)
    q = submitted_quote(client, broker)
    client.post(
        f"/api/quotes/{q['id']}/decision",
        json={"decision": "approved", "reason_code": "STANDARD"},
        headers=auth(underwriter),
    )
    r = client.post(
        f"/api/policies/issue", json={"quote_id": q["id"]}, headers=auth(broker)
    )
    assert r.status_code == 403


def test_issue_requires_approval_first(client):
    broker = login(client, BROKER)
    ops = login(client, OPS)
    q = submitted_quote(client, broker)
    r = client.post(f"/api/policies/issue", json={"quote_id": q["id"]}, headers=auth(ops))
    assert r.status_code == 409


def test_policy_number_is_unique(client):
    broker = login(client, BROKER)
    underwriter = login(client, UNDERWRITER)
    ops = login(client, OPS)
    p1 = issued_policy(client, broker, underwriter, ops)
    p2 = issued_policy(client, broker, underwriter, ops)
    assert p1["policy_number"] != p2["policy_number"]


def test_renewal_creates_new_term_with_new_snapshot(client):
    broker = login(client, BROKER)
    underwriter = login(client, UNDERWRITER)
    ops = login(client, OPS)
    policy = issued_policy(client, broker, underwriter, ops)
    r = client.post(f"/api/policies/{policy['id']}/renew", headers=auth(ops))
    assert r.status_code == 201, r.text
    renewal = r.json()
    assert renewal["status"] == "active"
    assert renewal["start_date"] > policy["start_date"]
    assert renewal["coverage_snapshot"]["od_limit_cents"] == policy["coverage_snapshot"]["od_limit_cents"]
