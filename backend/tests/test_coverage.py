"""Coverage completion: error paths and branches the happy-path suites miss."""
import os
import sys

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.database import get_session, hash_password, verify_password  # noqa: E402
from app.domain.rating import RatingInputs, rate  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import User  # noqa: E402

from conftest import (  # noqa: E402
    ADMIN,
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
from test_claims import _assessed_claim, _claim


# --- auth -------------------------------------------------------------------

def test_login_unknown_email_401(client):
    r = client.post("/api/auth/login", json={"email": "ghost@demo.test", "password": "secret123"})
    assert r.status_code == 401


def test_me_returns_current_user(client):
    token = login(client, BROKER)
    r = client.get("/api/auth/me", headers=auth(token))
    assert r.status_code == 200
    assert r.json()["email"] == BROKER
    assert r.json()["role"] == "broker"


def test_bogus_token_is_rejected(client):
    r = client.get("/api/auth/me", headers=auth("not-a-real-token"))
    assert r.status_code == 401


def test_inactive_user_is_rejected(tmp_path):
    from app.database import session_factory

    db_path = tmp_path / "inactive.db"
    url = f"sqlite:///{db_path}"
    with TestClient(create_app(database_url=url)) as c:
        token = login(c, BROKER)
        with session_factory(url)() as session:
            user = session.scalar(select(User).where(User.email == BROKER))
            user.active = False
            session.commit()
        assert c.get("/api/auth/me", headers=auth(token)).status_code == 401


# --- products -----------------------------------------------------------------

def test_create_duplicate_product_version_409(client):
    token = login(client, ADMIN)
    r = client.post(
        "/api/products",
        json={
            "version_code": "MOTOR-COMP-V1", "name": "Duplicate", "line": "motor",
            "base_premium_cents": 1_000_000, "od_limit_cents": 1_000_000,
            "tp_limit_cents": 1_000_000, "deductible_cents": 0,
            "tax_rate_bps": 1800, "exclusions": [], "effective_from": "2026-01-01",
        },
        headers=auth(token),
    )
    assert r.status_code == 409


def test_patch_unknown_product_version_404(client):
    token = login(client, ADMIN)
    r = client.patch("/api/products/NOPE-V9", json={"deductible_cents": 100}, headers=auth(token))
    assert r.status_code == 404


# --- quotes -------------------------------------------------------------------

def test_submit_unknown_quote_404(client):
    token = login(client, BROKER)
    assert client.post("/api/quotes/9999/submit", headers=auth(token)).status_code == 404


def test_submit_already_submitted_quote_409(client):
    token = login(client, BROKER)
    q = submitted_quote(client, token)
    assert client.post(f"/api/quotes/{q['id']}/submit", headers=auth(token)).status_code == 409


def test_decide_unknown_quote_404(client):
    token = login(client, UNDERWRITER)
    r = client.post(
        "/api/quotes/9999/decision",
        json={"decision": "approved", "reason_code": "STANDARD"},
        headers=auth(token),
    )
    assert r.status_code == 404


def test_decide_draft_quote_409(client):
    broker, underwriter = login(client, BROKER), login(client, UNDERWRITER)
    q = make_quote(client, broker).json()
    r = client.post(
        f"/api/quotes/{q['id']}/decision",
        json={"decision": "approved", "reason_code": "STANDARD"},
        headers=auth(underwriter),
    )
    assert r.status_code == 409


# --- policies -----------------------------------------------------------------

def test_issue_unknown_quote_404(client):
    ops = login(client, OPS)
    r = client.post("/api/policies/issue", json={"quote_id": 9999}, headers=auth(ops))
    assert r.status_code == 404


def test_get_unknown_policy_404(client):
    broker = login(client, BROKER)
    assert client.get("/api/policies/9999", headers=auth(broker)).status_code == 404


def test_renew_unknown_policy_404(client):
    ops = login(client, OPS)
    assert client.post("/api/policies/9999/renew", headers=auth(ops)).status_code == 404


def test_dashboard_counts(client):
    broker, underwriter, ops = login(client, BROKER), login(client, UNDERWRITER), login(client, OPS)
    issued_policy(client, broker, underwriter, ops)
    r = client.get("/api/dashboard", headers=auth(broker))
    assert r.status_code == 200
    assert r.json()["policies_active"] == 1
    assert r.json()["quotes_submitted"] == 0


# --- claims -------------------------------------------------------------------

def test_claim_idempotency_key_replays_existing_claim(client):
    broker, underwriter, ops = login(client, BROKER), login(client, UNDERWRITER), login(client, OPS)
    policy = issued_policy(client, broker, underwriter, ops)
    intake = login(client, INTAKE)
    first = _claim(client, intake, policy["id"], policy=policy, idempotency_key="idem-42")
    assert first.status_code == 201, first.text
    second = _claim(client, intake, policy["id"], policy=policy, idempotency_key="idem-42")
    assert second.status_code == 201
    assert second.json()["id"] == first.json()["id"]


def test_claim_against_unknown_policy_404(client):
    intake = login(client, INTAKE)
    assert _claim(client, intake, 9999).status_code == 404


def test_get_unknown_claim_404(client):
    intake = login(client, INTAKE)
    assert client.get("/api/claims/9999", headers=auth(intake)).status_code == 404


def test_get_claim_detail_reports_paid_total(client):
    _, _, assessor, approver, claim = _assessed_claim(client)
    client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 2_000_000, "recommendation": "partial", "reason_code": "PARTIAL_DAMAGE"},
        headers=auth(assessor),
    )
    client.post(f"/api/claims/{claim['id']}/approve", headers=auth(approver))
    client.post(
        f"/api/claims/{claim['id']}/payments",
        json={"amount_cents": 1_500_000, "reference": "UTR-DETAIL"},
        headers=auth(approver),
    )
    r = client.get(f"/api/claims/{claim['id']}", headers=auth(approver))
    assert r.status_code == 200
    assert r.json()["paid_cents"] == 1_500_000
    assert r.json()["status"] == "settled"


def test_claim_history_unknown_claim_404(client):
    intake = login(client, INTAKE)
    assert client.get("/api/claims/9999/history", headers=auth(intake)).status_code == 404


def test_assess_unknown_claim_404(client):
    assessor = login(client, ASSESSOR)
    r = client.post(
        "/api/claims/9999/assess",
        json={"assessed_amount_cents": 100, "recommendation": "approve", "reason_code": "COVERED"},
        headers=auth(assessor),
    )
    assert r.status_code == 404


def test_assess_already_assessed_claim_409(client):
    _, _, assessor, _, claim = _assessed_claim(client)
    body = {"assessed_amount_cents": 1_000_000, "recommendation": "approve", "reason_code": "COVERED"}
    assert client.post(f"/api/claims/{claim['id']}/assess", json=body, headers=auth(assessor)).status_code == 200
    assert client.post(f"/api/claims/{claim['id']}/assess", json=body, headers=auth(assessor)).status_code == 409


def test_assess_reject_marks_claim_rejected(client):
    _, _, assessor, _, claim = _assessed_claim(client)
    r = client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 0, "recommendation": "reject", "reason_code": "NOT_COVERED"},
        headers=auth(assessor),
    )
    assert r.status_code == 200
    assert r.json()["status"] == "rejected"


def test_approve_unknown_claim_404(client):
    approver = login(client, APPROVER)
    assert client.post("/api/claims/9999/approve", headers=auth(approver)).status_code == 404


def test_approve_unassessed_claim_409(client):
    _, _, _, approver, claim = _assessed_claim(client)
    assert client.post(f"/api/claims/{claim['id']}/approve", headers=auth(approver)).status_code == 409


def test_admin_cannot_approve_own_assessment(client):
    _, _, _, _, claim = _assessed_claim(client)
    admin = login(client, ADMIN)
    # Admin holds both the assessor and approver roles, so this reaches the
    # separation-of-duties guard instead of the role gate.
    r = client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 1_000_000, "recommendation": "approve", "reason_code": "COVERED"},
        headers=auth(admin),
    )
    assert r.status_code == 200
    assert client.post(f"/api/claims/{claim['id']}/approve", headers=auth(admin)).status_code == 403


def test_pay_unknown_claim_404(client):
    approver = login(client, APPROVER)
    r = client.post(
        "/api/claims/9999/payments",
        json={"amount_cents": 100, "reference": "UTR-X"},
        headers=auth(approver),
    )
    assert r.status_code == 404


def test_pay_unapproved_claim_409(client):
    _, _, _, approver, claim = _assessed_claim(client)
    r = client.post(
        f"/api/claims/{claim['id']}/payments",
        json={"amount_cents": 100, "reference": "UTR-X"},
        headers=auth(approver),
    )
    assert r.status_code == 409


def test_partial_then_final_payment_settles(client):
    _, _, assessor, approver, claim = _assessed_claim(client)
    client.post(
        f"/api/claims/{claim['id']}/assess",
        json={"assessed_amount_cents": 2_000_000, "recommendation": "partial", "reason_code": "PARTIAL_DAMAGE"},
        headers=auth(assessor),
    )
    assert client.post(f"/api/claims/{claim['id']}/approve", headers=auth(approver)).status_code == 200

    # First instalment: claim stays approved, audit records a partial payment.
    r = client.post(
        f"/api/claims/{claim['id']}/payments",
        json={"amount_cents": 500_000, "reference": "UTR-P1"},
        headers=auth(approver),
    )
    assert r.status_code == 201
    assert r.json()["status"] == "approved"
    assert r.json()["paid_cents"] == 500_000

    # Reusing a payment reference is refused.
    r = client.post(
        f"/api/claims/{claim['id']}/payments",
        json={"amount_cents": 100, "reference": "UTR-P1"},
        headers=auth(approver),
    )
    assert r.status_code == 409

    # Final instalment settles the claim.
    r = client.post(
        f"/api/claims/{claim['id']}/payments",
        json={"amount_cents": 1_000_000, "reference": "UTR-P2"},
        headers=auth(approver),
    )
    assert r.status_code == 201
    assert r.json()["status"] == "settled"
    assert r.json()["paid_cents"] == 1_500_000


# --- rating / database units ----------------------------------------------------

def test_rating_age_2_to_3_and_single_claim_loadings():
    premium = rate(RatingInputs(base_premium_cents=1_000_000, tax_rate_bps=1800,
                                asset_age_years=2, claims_last_3_years=1))
    assert premium["age_factor"] == 1.1
    assert premium["claims_factor"] == 1.1
    assert premium["gross_cents"] == 1_210_000


def test_password_roundtrip_and_malformed_stored_hash():
    stored = hash_password("secret123")
    assert verify_password("secret123", stored) is True
    assert verify_password("wrong", stored) is False
    assert verify_password("secret123", "not-a-valid-hash") is False


def test_get_session_yields_a_usable_session(tmp_path):
    gen = get_session(f"sqlite:///{tmp_path}/session.db")
    session = next(gen)
    assert session is not None
    session.close()
    gen.close()


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
