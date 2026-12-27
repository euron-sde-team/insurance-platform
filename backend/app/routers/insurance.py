import json
import secrets
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..database import SESSIONS, hash_password, verify_password
from ..domain.rating import PolicyTerm, RatingInputs, rate, settle
from ..models import AuditEvent, Claim, Payment, Policy, ProductVersion, Quote, User

REASON_CODES = {
    "approve": {"STANDARD", "LOW_RISK", "VERIFIED", "COVERED"},
    "partial": {"PARTIAL_DAMAGE", "LIMIT_APPLIED", "EXCESS"},
    "reject": {"NOT_COVERED", "EXCLUSION", "OUTSIDE_TERM", "INSUFFICIENT_EVIDENCE", "FRAUD_SUSPECTED"},
    "declined": {"HIGH_RISK", "UNINSURABLE", "DOCUMENTS_MISSING", "EXCLUSION"},
    "approved": {"STANDARD", "LOW_RISK", "ACCEPTABLE"},
    "referred": {"NEEDS_SPECIALIST", "HIGH_VALUE", "INCONSISTENT_ANSWERS"},
}


def audit(session: Session, entity_type: str, entity_id: int, from_status: str, to_status: str,
          actor_id: int, reason_code: str = "", detail: str = "") -> None:
    session.add(AuditEvent(
        entity_type=entity_type, entity_id=entity_id, from_status=from_status,
        to_status=to_status, actor_id=actor_id, reason_code=reason_code, detail=detail,
    ))


def _product_out(p: ProductVersion) -> dict:
    return {
        "id": p.id, "version_code": p.version_code, "name": p.name, "line": p.line,
        "base_premium_cents": p.base_premium_cents, "od_limit_cents": p.od_limit_cents,
        "tp_limit_cents": p.tp_limit_cents, "deductible_cents": p.deductible_cents,
        "tax_rate_bps": p.tax_rate_bps, "exclusions": json.loads(p.exclusions),
        "effective_from": p.effective_from, "active": p.active,
    }


def _quote_out(q: Quote) -> dict:
    return {
        "id": q.id, "product_version_id": q.product_version_id,
        "product_version_code": q.product_version_code, "customer_name": q.customer_name,
        "customer_email": q.customer_email, "asset_make": q.asset_make,
        "asset_registration": q.asset_registration, "asset_age_years": q.asset_age_years,
        "claims_last_3_years": q.claims_last_3_years,
        "premium": json.loads(q.premium_json), "coverage_snapshot": json.loads(q.coverage_json),
        "status": q.status, "decision_reason_code": q.decision_reason_code,
        "created_by": q.created_by, "created_at": q.created_at.isoformat(),
    }


def _policy_out(p: Policy) -> dict:
    return {
        "id": p.id, "policy_number": p.policy_number, "quote_id": p.quote_id,
        "product_version_code": p.product_version_code, "customer_name": p.customer_name,
        "asset_make": p.asset_make, "asset_registration": p.asset_registration,
        "start_date": p.start_date, "end_date": p.end_date,
        "coverage_snapshot": json.loads(p.coverage_json), "premium": json.loads(p.premium_json),
        "status": p.status, "created_at": p.created_at.isoformat(),
    }


def _claim_out(c: Claim, paid_cents: int = 0) -> dict:
    return {
        "id": c.id, "reference": c.reference, "policy_id": c.policy_id,
        "incident_date": c.incident_date, "incident_location": c.incident_location,
        "description": c.description, "claimant_name": c.claimant_name,
        "claimed_amount_cents": c.claimed_amount_cents,
        "assessed_amount_cents": c.assessed_amount_cents,
        "recommendation": c.recommendation, "reason_code": c.reason_code,
        "status": c.status, "flags": json.loads(c.flags),
        "calculation": json.loads(c.calculation_json),
        "assessed_by": c.assessed_by, "approved_by": c.approved_by,
        "paid_cents": paid_cents, "created_at": c.created_at.isoformat(),
    }


def _paid_total(session: Session, claim_id: int) -> int:
    return sum(p.amount_cents for p in session.scalars(select(Payment).where(Payment.claim_id == claim_id)))


def _coverage_snapshot(p: ProductVersion) -> dict:
    return {
        "product_version_code": p.version_code,
        "od_limit_cents": p.od_limit_cents,
        "tp_limit_cents": p.tp_limit_cents,
        "deductible_cents": p.deductible_cents,
        "exclusions": json.loads(p.exclusions),
        "tax_rate_bps": p.tax_rate_bps,
    }


def register(router: APIRouter, get_session, bearer, current_user, role) -> None:
    # --- Auth ---------------------------------------------------------------
    class LoginBody(BaseModel):
        email: str
        password: str

    @router.post("/api/auth/login")
    def login(body: LoginBody, session: Session = Depends(get_session)):
        user = session.scalar(select(User).where(User.email == body.email))
        if not user or not verify_password(body.password, user.password_hash):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid credentials")
        token = secrets.token_urlsafe(32)
        SESSIONS[token] = user.id
        return {"token": token, "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role}}

    @router.get("/api/auth/me")
    def me(user: User = Depends(current_user)):
        return {"id": user.id, "name": user.name, "email": user.email, "role": user.role}

    # --- Products -----------------------------------------------------------
    class ProductBody(BaseModel):
        version_code: str = Field(min_length=3, max_length=40)
        name: str
        line: str = "motor"
        base_premium_cents: int = Field(gt=0)
        od_limit_cents: int = Field(ge=0)
        tp_limit_cents: int = Field(ge=0)
        deductible_cents: int = Field(ge=0)
        tax_rate_bps: int = 1800
        exclusions: list[str] = []
        effective_from: str

    @router.get("/api/products")
    def list_products(session: Session = Depends(get_session)):
        return [_product_out(p) for p in session.scalars(select(ProductVersion).order_by(ProductVersion.version_code))]

    @router.post("/api/products", status_code=status.HTTP_201_CREATED)
    def create_product(body: ProductBody, user: User = Depends(role("admin")),
                       session: Session = Depends(get_session)):
        if session.scalar(select(ProductVersion).where(ProductVersion.version_code == body.version_code)):
            raise HTTPException(status.HTTP_409_CONFLICT, "version_code already exists")
        p = ProductVersion(**body.model_dump(exclude={"exclusions"}), exclusions=json.dumps(body.exclusions))
        session.add(p)
        session.commit()
        session.refresh(p)
        return _product_out(p)

    class ProductPatch(BaseModel):
        deductible_cents: int | None = Field(default=None, ge=0)
        base_premium_cents: int | None = Field(default=None, gt=0)
        od_limit_cents: int | None = Field(default=None, ge=0)

    @router.patch("/api/products/{version_code}")
    def patch_product(version_code: str, body: ProductPatch, user: User = Depends(role("admin")),
                      session: Session = Depends(get_session)):
        p = session.scalar(select(ProductVersion).where(ProductVersion.version_code == version_code))
        if not p:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "product version not found")
        for field, value in body.model_dump(exclude_none=True).items():
            setattr(p, field, value)
        session.commit()
        return _product_out(p)

    # --- Quotes -------------------------------------------------------------
    class QuoteBody(BaseModel):
        product_version_code: str
        customer_name: str
        customer_email: str
        asset_make: str
        asset_registration: str
        asset_age_years: int = Field(ge=0, le=40)
        claims_last_3_years: int = Field(ge=0, le=10)

    @router.get("/api/quotes")
    def list_quotes(session: Session = Depends(get_session), user: User = Depends(current_user),
                    limit: int = Query(default=100, le=200), status: str | None = None, q: str | None = None):
        stmt = select(Quote)
        if status:
            stmt = stmt.where(Quote.status == status)
        if q:
            needle = f"%{q}%"
            stmt = stmt.where(or_(
                func.lower(Quote.customer_name).like(func.lower(needle)),
                func.lower(Quote.asset_registration).like(func.lower(needle)),
                func.lower(Quote.product_version_code).like(func.lower(needle)),
            ))
        return [_quote_out(x) for x in session.scalars(stmt.order_by(Quote.id.desc()).limit(limit))]

    @router.post("/api/quotes", status_code=status.HTTP_201_CREATED)
    def create_quote(body: QuoteBody, user: User = Depends(role("broker", "admin")),
                     session: Session = Depends(get_session)):
        product = session.scalar(select(ProductVersion).where(ProductVersion.version_code == body.product_version_code))
        if not product:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "product version not found")
        premium = rate(RatingInputs(
            base_premium_cents=product.base_premium_cents, tax_rate_bps=product.tax_rate_bps,
            asset_age_years=body.asset_age_years, claims_last_3_years=body.claims_last_3_years,
        ))
        q = Quote(
            product_version_id=product.id, product_version_code=product.version_code,
            customer_name=body.customer_name, customer_email=body.customer_email,
            asset_make=body.asset_make, asset_registration=body.asset_registration,
            asset_age_years=body.asset_age_years, claims_last_3_years=body.claims_last_3_years,
            premium_json=json.dumps(premium), coverage_json=json.dumps(_coverage_snapshot(product)),
            created_by=user.id,
        )
        session.add(q)
        session.commit()
        session.refresh(q)
        return _quote_out(q)

    @router.post("/api/quotes/{quote_id}/submit")
    def submit_quote(quote_id: int, user: User = Depends(role("broker", "admin")),
                     session: Session = Depends(get_session)):
        q = session.get(Quote, quote_id)
        if not q:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "quote not found")
        if q.status != "draft":
            raise HTTPException(status.HTTP_409_CONFLICT, f"quote is {q.status}, cannot submit")
        q.status = "submitted"
        audit(session, "quote", q.id, "draft", "submitted", user.id)
        session.commit()
        return _quote_out(q)

    class DecisionBody(BaseModel):
        decision: str
        reason_code: str

    @router.post("/api/quotes/{quote_id}/decision")
    def decide_quote(quote_id: int, body: DecisionBody, user: User = Depends(role("underwriter", "admin")),
                     session: Session = Depends(get_session)):
        if body.decision not in REASON_CODES or body.reason_code not in REASON_CODES[body.decision]:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                                f"invalid decision/reason pair: {body.decision}/{body.reason_code}")
        q = session.get(Quote, quote_id)
        if not q:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "quote not found")
        if q.status != "submitted":
            raise HTTPException(status.HTTP_409_CONFLICT, f"quote is {q.status}, cannot decide")
        q.status = body.decision
        q.decision_reason_code = body.reason_code
        q.decided_by = user.id
        audit(session, "quote", q.id, "submitted", body.decision, user.id, body.reason_code)
        session.commit()
        return _quote_out(q)

    # --- Policies -----------------------------------------------------------
    class IssueBody(BaseModel):
        quote_id: int

    @router.post("/api/policies/issue", status_code=status.HTTP_201_CREATED)
    def issue_policy(body: IssueBody, user: User = Depends(role("ops", "admin")),
                     session: Session = Depends(get_session)):
        q = session.get(Quote, body.quote_id)
        if not q:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "quote not found")
        if q.status != "approved":
            raise HTTPException(status.HTTP_409_CONFLICT, f"quote is {q.status}; only approved quotes can be issued")
        start = date.today()
        seq = 1 + session.query(Policy).count()
        policy = Policy(
            policy_number=f"MP-{start.year}-{seq:05d}", quote_id=q.id,
            product_version_code=q.product_version_code, customer_name=q.customer_name,
            asset_make=q.asset_make, asset_registration=q.asset_registration,
            start_date=start.isoformat(), end_date=(start + timedelta(days=365)).isoformat(),
            coverage_json=q.coverage_json, premium_json=q.premium_json,
            issued_by=user.id,
        )
        session.add(policy)
        session.flush()
        audit(session, "policy", policy.id, "", "active", user.id, detail="Issued from approved quote")
        session.commit()
        session.refresh(policy)
        return _policy_out(policy)

    @router.get("/api/policies")
    def list_policies(session: Session = Depends(get_session), user: User = Depends(current_user),
                      limit: int = Query(default=100, le=200), status: str | None = None, q: str | None = None):
        stmt = select(Policy)
        if status:
            stmt = stmt.where(Policy.status == status)
        if q:
            needle = f"%{q}%"
            stmt = stmt.where(or_(
                func.lower(Policy.policy_number).like(func.lower(needle)),
                func.lower(Policy.customer_name).like(func.lower(needle)),
                func.lower(Policy.asset_registration).like(func.lower(needle)),
            ))
        return [_policy_out(x) for x in session.scalars(stmt.order_by(Policy.id.desc()).limit(limit))]

    @router.get("/api/policies/{policy_id}")
    def get_policy(policy_id: int, user: User = Depends(current_user), session: Session = Depends(get_session)):
        p = session.get(Policy, policy_id)
        if not p:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "policy not found")
        return _policy_out(p)

    @router.post("/api/policies/{policy_id}/renew", status_code=status.HTTP_201_CREATED)
    def renew_policy(policy_id: int, user: User = Depends(role("ops", "admin")),
                     session: Session = Depends(get_session)):
        old = session.get(Policy, policy_id)
        if not old:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "policy not found")
        start = date.fromisoformat(old.end_date)
        seq = 1 + session.query(Policy).count()
        renewal = Policy(
            policy_number=f"MP-{start.year}-{seq:05d}", quote_id=old.quote_id,
            product_version_code=old.product_version_code, customer_name=old.customer_name,
            asset_make=old.asset_make, asset_registration=old.asset_registration,
            start_date=start.isoformat(), end_date=(start + timedelta(days=365)).isoformat(),
            coverage_json=old.coverage_json, premium_json=old.premium_json,
            issued_by=user.id,
        )
        session.add(renewal)
        session.flush()
        audit(session, "policy", renewal.id, "", "active", user.id, detail=f"Renewal of policy #{old.id}")
        old.status = "expired"
        audit(session, "policy", old.id, "active", "expired", user.id, detail="Superseded by renewal")
        session.commit()
        session.refresh(renewal)
        return _policy_out(renewal)

    # --- Claims -------------------------------------------------------------
    class ClaimBody(BaseModel):
        policy_id: int
        incident_date: str
        incident_location: str
        description: str = Field(min_length=10)
        claimant_name: str
        claimed_amount_cents: int = Field(gt=0)
        idempotency_key: str = ""

    @router.post("/api/claims", status_code=status.HTTP_201_CREATED)
    def create_claim(body: ClaimBody, user: User = Depends(role("intake", "broker", "admin")),
                     session: Session = Depends(get_session)):
        if body.idempotency_key:
            existing = session.scalar(select(Claim).where(Claim.idempotency_key == body.idempotency_key))
            if existing:
                return _claim_out(existing, _paid_total(session, existing.id))
        policy = session.get(Policy, body.policy_id)
        if not policy:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "policy not found")
        if not PolicyTerm(policy.start_date, policy.end_date).covers(body.incident_date):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                                "incident date is outside the policy term")
        flags = []
        dup = session.scalar(select(Claim).where(
            Claim.policy_id == policy.id, Claim.incident_date == body.incident_date))
        if dup:
            flags.append("duplicate_suspected")
        seq = 1 + session.query(Claim).count()
        claim = Claim(
            reference=f"CLM-{date.today().year}-{seq:05d}", policy_id=policy.id,
            incident_date=body.incident_date, incident_location=body.incident_location,
            description=body.description, claimant_name=body.claimant_name,
            claimed_amount_cents=body.claimed_amount_cents,
            flags=json.dumps(flags), idempotency_key=body.idempotency_key or "",
            created_by=user.id,
        )
        session.add(claim)
        session.flush()
        audit(session, "claim", claim.id, "", "registered", user.id)
        session.commit()
        session.refresh(claim)
        return _claim_out(claim)

    @router.get("/api/claims")
    def list_claims(session: Session = Depends(get_session), user: User = Depends(current_user),
                    limit: int = Query(default=100, le=200), status: str | None = None, q: str | None = None):
        stmt = select(Claim)
        if status:
            stmt = stmt.where(Claim.status == status)
        if q:
            needle = f"%{q}%"
            stmt = stmt.where(or_(
                func.lower(Claim.reference).like(func.lower(needle)),
                func.lower(Claim.claimant_name).like(func.lower(needle)),
                func.lower(Claim.incident_location).like(func.lower(needle)),
                func.lower(Claim.description).like(func.lower(needle)),
            ))
        return [_claim_out(c, _paid_total(session, c.id))
                for c in session.scalars(stmt.order_by(Claim.id.desc()).limit(limit))]

    @router.get("/api/claims/{claim_id}")
    def get_claim(claim_id: int, user: User = Depends(current_user), session: Session = Depends(get_session)):
        c = session.get(Claim, claim_id)
        if not c:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "claim not found")
        return _claim_out(c, _paid_total(session, c.id))

    class AssessBody(BaseModel):
        assessed_amount_cents: int = Field(ge=0)
        recommendation: str
        reason_code: str

    @router.post("/api/claims/{claim_id}/assess")
    def assess_claim(claim_id: int, body: AssessBody, user: User = Depends(role("assessor", "admin")),
                     session: Session = Depends(get_session)):
        if body.recommendation not in ("approve", "partial", "reject") \
                or body.reason_code not in REASON_CODES[body.recommendation]:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                                f"invalid recommendation/reason pair: {body.recommendation}/{body.reason_code}")
        c = session.get(Claim, claim_id)
        if not c:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "claim not found")
        if c.status != "registered":
            raise HTTPException(status.HTTP_409_CONFLICT, f"claim is {c.status}, cannot assess")
        policy = session.get(Policy, c.policy_id)
        coverage = json.loads(policy.coverage_json)
        calc = settle(body.assessed_amount_cents, coverage["deductible_cents"], coverage["od_limit_cents"])
        c.assessed_amount_cents = body.assessed_amount_cents
        c.recommendation = body.recommendation
        c.reason_code = body.reason_code
        c.assessed_by = user.id
        c.calculation_json = json.dumps(calc)
        if body.recommendation == "reject":
            c.status = "rejected"
            audit(session, "claim", c.id, "registered", "rejected", user.id, body.reason_code)
        else:
            c.status = "pending_approval"
            audit(session, "claim", c.id, "registered", "pending_approval", user.id, body.reason_code)
        session.commit()
        session.refresh(c)
        return _claim_out(c)

    @router.post("/api/claims/{claim_id}/approve")
    def approve_claim(claim_id: int, user: User = Depends(role("approver", "admin")),
                      session: Session = Depends(get_session)):
        c = session.get(Claim, claim_id)
        if not c:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "claim not found")
        if c.status != "pending_approval":
            raise HTTPException(status.HTTP_409_CONFLICT, f"claim is {c.status}, cannot approve")
        payable = json.loads(c.calculation_json)["net_payable_cents"]
        if user.approval_limit_cents and payable > user.approval_limit_cents:
            raise HTTPException(status.HTTP_403_FORBIDDEN,
                                f"payable {payable} exceeds delegated limit {user.approval_limit_cents}")
        if c.assessed_by == user.id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "assessor cannot approve their own recommendation")
        c.status = "approved"
        c.approved_by = user.id
        audit(session, "claim", c.id, "pending_approval", "approved", user.id)
        session.commit()
        session.refresh(c)
        return _claim_out(c, _paid_total(session, c.id))

    class PaymentBody(BaseModel):
        amount_cents: int = Field(gt=0)
        reference: str

    @router.post("/api/claims/{claim_id}/payments", status_code=status.HTTP_201_CREATED)
    def pay_claim(claim_id: int, body: PaymentBody, user: User = Depends(role("approver", "admin")),
                  session: Session = Depends(get_session)):
        if session.scalar(select(Payment).where(Payment.reference == body.reference)):
            raise HTTPException(status.HTTP_409_CONFLICT, "payment reference already used")
        c = session.get(Claim, claim_id)
        if not c:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "claim not found")
        if c.status not in ("approved", "settled"):
            raise HTTPException(status.HTTP_409_CONFLICT, f"claim is {c.status}, cannot pay")
        payable = json.loads(c.calculation_json)["net_payable_cents"]
        already = _paid_total(session, c.id)
        if already + body.amount_cents > payable:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                                f"payment would exceed approved payable {payable} (already paid {already})")
        payment = Payment(claim_id=c.id, amount_cents=body.amount_cents, reference=body.reference, paid_by=user.id)
        session.add(payment)
        if already + body.amount_cents == payable:
            c.status = "settled"
            audit(session, "claim", c.id, "approved", "settled", user.id, detail=body.reference)
        else:
            audit(session, "claim", c.id, c.status, c.status, user.id, detail=f"Partial payment {body.reference}")
        session.commit()
        session.refresh(c)
        return _claim_out(c, already + body.amount_cents)

    @router.get("/api/claims/{claim_id}/history")
    def claim_history(claim_id: int, user: User = Depends(current_user), session: Session = Depends(get_session)):
        events = session.scalars(select(AuditEvent).where(
            AuditEvent.entity_type == "claim", AuditEvent.entity_id == claim_id)
            .order_by(AuditEvent.id)).all()
        if not events and not session.get(Claim, claim_id):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "claim not found")
        return [{
            "id": e.id, "from_status": e.from_status, "to_status": e.to_status,
            "actor": e.actor_id, "reason_code": e.reason_code, "detail": e.detail,
            "timestamp": e.timestamp.isoformat(),
        } for e in events]

    @router.get("/api/audit")
    def list_audit(entity_type: str | None = None, limit: int = 50,
                   user: User = Depends(current_user), session: Session = Depends(get_session)):
        query = select(AuditEvent).order_by(AuditEvent.id.desc()).limit(max(1, min(limit, 500)))
        if entity_type:
            query = query.where(AuditEvent.entity_type == entity_type)
        events = session.scalars(query).all()
        actors = {u.id: u for u in session.scalars(
            select(User).where(User.id.in_({e.actor_id for e in events}))).all()} if events else {}
        return [{
            "id": e.id, "entity_type": e.entity_type, "entity_id": e.entity_id,
            "from_status": e.from_status, "to_status": e.to_status,
            "actor": actors.get(e.actor_id).name if actors.get(e.actor_id) else f"User #{e.actor_id}",
            "reason_code": e.reason_code, "detail": e.detail,
            "timestamp": e.timestamp.isoformat(),
        } for e in events]

    @router.get("/api/dashboard")
    def dashboard(user: User = Depends(current_user), session: Session = Depends(get_session)):
        return {
            "quotes_draft": session.query(Quote).filter_by(status="draft").count(),
            "quotes_submitted": session.query(Quote).filter_by(status="submitted").count(),
            "policies_active": session.query(Policy).filter_by(status="active").count(),
            "claims_registered": session.query(Claim).filter_by(status="registered").count(),
            "claims_pending_approval": session.query(Claim).filter_by(status="pending_approval").count(),
            "claims_approved_unpaid": session.query(Claim).filter_by(status="approved").count(),
            "claims_settled": session.query(Claim).filter_by(status="settled").count(),
        }
