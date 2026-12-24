from conftest import ADMIN, BROKER, COMPREHENSIVE, auth, login, make_quote


def test_health_and_seed_product_visible(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    r = client.get("/api/products")
    assert r.status_code == 200
    codes = [p["version_code"] for p in r.json()]
    assert "MOTOR-COMP-V1" in codes
    assert "MOTOR-TP-V1" in codes


def test_login_rejects_bad_password(client):
    r = client.post("/api/auth/login", json={"email": "admin@demo.test", "password": "wrong"})
    assert r.status_code == 401


def test_list_quotes_returns_created_quotes(client):
    token = login(client, BROKER)
    assert make_quote(client, token).status_code == 201
    assert make_quote(client, token, asset_age_years=4).status_code == 201
    r = client.get("/api/quotes", headers=auth(token))
    assert r.status_code == 200
    assert len(r.json()) == 2
    assert r.json()[0]["status"] == "draft"


def test_list_quotes_requires_auth(client):
    assert client.get("/api/quotes").status_code == 401


def test_quote_rating_is_deterministic_and_explainable(client):
    token = login(client, BROKER)
    r = make_quote(client, token)
    assert r.status_code == 201, r.text
    q = r.json()
    # Base 18000, age 1 -> x1.0, 0 claims -> x0.9, GST 18% on total.
    assert q["premium"]["base_cents"] == 1_800_000
    assert q["premium"]["gross_cents"] == 1_620_000
    assert q["premium"]["tax_cents"] == 291_600
    assert q["premium"]["total_cents"] == 1_911_600
    assert q["premium"]["breakdown"]
    assert q["product_version_code"] == COMPREHENSIVE
    assert q["status"] == "draft"


def test_quote_rating_scales_with_age_and_claims(client):
    token = login(client, BROKER)
    r = make_quote(client, token, asset_age_years=7, claims_last_3_years=2)
    q = r.json()
    # base 18000 x1.35 (age>=5) x1.20 (2 claims) = 29160; tax 18%.
    assert q["premium"]["gross_cents"] == 2_916_000
    assert q["premium"]["total_cents"] == 3_440_880


def test_third_party_has_no_od_limit_and_lower_premium(client):
    token = login(client, BROKER)
    r = make_quote(client, token, product_version_code="MOTOR-TP-V1")
    q = r.json()
    assert q["coverage_snapshot"]["od_limit_cents"] == 0
    assert q["coverage_snapshot"]["deductible_cents"] == 0
    assert q["premium"]["base_cents"] == 4_500_00


def test_only_broker_or_admin_may_create_quotes(client):
    token = login(client, "ops@demo.test")
    r = make_quote(client, token)
    assert r.status_code == 403


def test_quote_for_unknown_product_version_404s(client):
    token = login(client, BROKER)
    r = make_quote(client, token, product_version_code="NOPE-V9")
    assert r.status_code == 404


def test_admin_can_create_product_version(client):
    token = login(client, ADMIN)
    r = client.post(
        "/api/products",
        json={
            "version_code": "MOTOR-COMP-V2",
            "name": "Motor Comprehensive",
            "line": "motor",
            "base_premium_cents": 1_900_000,
            "od_limit_cents": 15_000_000,
            "tp_limit_cents": 7_500_000,
            "deductible_cents": 10_000_00,
            "tax_rate_bps": 1800,
            "exclusions": ["Flood damage", "Driving under influence"],
            "effective_from": "2026-01-01",
        },
        headers=auth(token),
    )
    assert r.status_code == 201, r.text
    assert r.json()["version_code"] == "MOTOR-COMP-V2"
