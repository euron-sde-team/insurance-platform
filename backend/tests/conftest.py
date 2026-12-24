import os
import sys

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.main import create_app  # noqa: E402


@pytest.fixture()
def client(tmp_path):
    db_path = tmp_path / "test.db"
    app = create_app(database_url=f"sqlite:///{db_path}")
    with TestClient(app) as c:
        yield c


def login(client, email, password="secret123"):
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["token"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


# Demo accounts seeded by the app (see seed.py)
ADMIN = "admin@demo.test"
UNDERWRITER = "underwriter@demo.test"
BROKER = "broker@demo.test"
OPS = "ops@demo.test"
INTAKE = "intake@demo.test"
ASSESSOR = "assessor@demo.test"
APPROVER = "approver@demo.test"
AUDITOR = "auditor@demo.test"

COMPREHENSIVE = "MOTOR-COMP-V1"
THIRD_PARTY = "MOTOR-TP-V1"


def make_quote(client, token, **overrides):
    body = {
        "product_version_code": COMPREHENSIVE,
        "customer_name": "Meera Nair",
        "customer_email": "meera@example.test",
        "asset_make": "Maruti Swift",
        "asset_registration": "KA01AB1234",
        "asset_age_years": 1,
        "claims_last_3_years": 0,
    }
    body.update(overrides)
    return client.post("/api/quotes", json=body, headers=auth(token))


def submitted_quote(client, broker_token):
    r = make_quote(client, broker_token)
    assert r.status_code == 201, r.text
    quote = r.json()
    r = client.post(f"/api/quotes/{quote['id']}/submit", headers=auth(broker_token))
    assert r.status_code == 200, r.text
    return r.json()


def issued_policy(client, broker_token, underwriter_token, ops_token):
    quote = submitted_quote(client, broker_token)
    r = client.post(
        f"/api/quotes/{quote['id']}/decision",
        json={"decision": "approved", "reason_code": "STANDARD"},
        headers=auth(underwriter_token),
    )
    assert r.status_code == 200, r.text
    r = client.post(f"/api/policies/issue", json={"quote_id": quote["id"]}, headers=auth(ops_token))
    assert r.status_code == 201, r.text
    return r.json()
