"""Deterministic, explainable rating and settlement maths.

Money is integer cents throughout. Tax is computed with integer
arithmetic (round-half-up) so a stored quote always reproduces exactly
from its stored inputs and product version.
"""
from dataclasses import dataclass, field


@dataclass(frozen=True)
class RatingInputs:
    base_premium_cents: int
    tax_rate_bps: int  # e.g. 1800 = 18%
    asset_age_years: int
    claims_last_3_years: int


def _age_factor(age: int) -> tuple[float, str]:
    if age <= 1:
        return 1.0, "Age <= 1: no loading"
    if age <= 3:
        return 1.1, "Age 2-3: +10% loading"
    if age <= 5:
        return 1.25, "Age 4-5: +25% loading"
    return 1.35, "Age 6+: +35% loading"


def _claims_factor(claims: int) -> tuple[float, str]:
    if claims <= 0:
        return 0.9, "No claims in 3 years: 10% no-claims discount"
    if claims == 1:
        return 1.1, "1 claim in 3 years: +10% loading"
    return 1.2, "2+ claims in 3 years: +20% loading"


def rate(inputs: RatingInputs) -> dict:
    """Return the premium breakdown: base -> gross -> tax -> total."""
    age_factor, age_note = _age_factor(inputs.asset_age_years)
    claims_factor, claims_note = _claims_factor(inputs.claims_last_3_years)
    gross = round(inputs.base_premium_cents * age_factor * claims_factor)
    # Round-half-up on the tax so total == gross + tax exactly.
    tax = (gross * inputs.tax_rate_bps + 5000) // 10000
    return {
        "base_cents": inputs.base_premium_cents,
        "age_factor": age_factor,
        "claims_factor": claims_factor,
        "gross_cents": gross,
        "tax_cents": tax,
        "total_cents": gross + tax,
        "breakdown": [
            f"Base premium: {inputs.base_premium_cents}",
            age_note,
            claims_note,
            f"Gross premium: {gross} cents",
            f"Tax at {inputs.tax_rate_bps / 100:.2f}%: {tax} cents",
            f"Total: {gross + tax} cents",
        ],
    }


def settle(assessed_cents: int, deductible_cents: int, od_limit_cents: int) -> dict:
    """Settlement waterfall: assessed -> capped at OD limit -> minus deductible.

    Order matters and is recorded in the breakdown so the result is
    explainable: the deductible is taken from the amount within the limit.
    """
    eligible = min(assessed_cents, od_limit_cents)
    net = max(eligible - deductible_cents, 0)
    capped = assessed_cents > od_limit_cents
    return {
        "assessed_cents": assessed_cents,
        "eligible_cents": eligible,
        "od_limit_cents": od_limit_cents,
        "deductible_cents": deductible_cents,
        "net_payable_cents": net,
        "breakdown": [
            f"Assessed value: {assessed_cents} cents",
            f"OD limit: {od_limit_cents} cents" + (" — amount capped at limit" if capped else ""),
            f"Deductible: {deductible_cents} cents",
            f"Net payable: {net} cents",
        ],
    }


@dataclass
class PolicyTerm:
    start: str  # ISO date
    end: str  # ISO date

    def covers(self, incident_date: str) -> bool:
        return self.start <= incident_date <= self.end
