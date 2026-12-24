import json

from sqlalchemy.orm import Session

from .database import hash_password
from .models import ProductVersion, User

DEMO_PASSWORD = "secret123"

DEMO_USERS = [
    ("Admin", "admin@demo.test", "admin", 0),
    ("Uma Underwriter", "underwriter@demo.test", "underwriter", 0),
    ("Bala Broker", "broker@demo.test", "broker", 0),
    ("Ops Officer", "ops@demo.test", "ops", 0),
    ("Ina Intake", "intake@demo.test", "intake", 0),
    ("Ash Assessor", "assessor@demo.test", "assessor", 0),
    ("Priya Approver", "approver@demo.test", "approver", 5_000_000),  # delegated ceiling: 50,000.00
    ("Audra Auditor", "auditor@demo.test", "auditor", 0),
]

DEMO_PRODUCTS = [
    {
        "version_code": "MOTOR-COMP-V1", "name": "Motor Comprehensive", "line": "motor",
        "base_premium_cents": 1_800_000, "od_limit_cents": 10_000_000,
        "tp_limit_cents": 7_500_000, "deductible_cents": 500_000,
        "tax_rate_bps": 1800, "effective_from": "2025-01-01",
        "exclusions": ["Flood damage", "Driving under influence", "Commercial use"],
    },
    {
        "version_code": "MOTOR-TP-V1", "name": "Motor Third Party", "line": "motor",
        "base_premium_cents": 450_000, "od_limit_cents": 0,
        "tp_limit_cents": 7_500_000, "deductible_cents": 0,
        "tax_rate_bps": 1800, "effective_from": "2025-01-01",
        "exclusions": ["Own vehicle damage", "Commercial use"],
    },
]


def seed(session: Session) -> None:
    for name, email, role, limit in DEMO_USERS:
        if not session.query(User).filter_by(email=email).first():
            session.add(User(
                name=name, email=email, role=role,
                password_hash=hash_password(DEMO_PASSWORD),
                approval_limit_cents=limit,
            ))
    for spec in DEMO_PRODUCTS:
        if not session.query(ProductVersion).filter_by(version_code=spec["version_code"]).first():
            session.add(ProductVersion(**{**spec, "exclusions": json.dumps(spec["exclusions"])}))
    session.commit()
