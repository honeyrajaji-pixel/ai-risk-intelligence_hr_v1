"""Prism — agreement-bucket calculator.

Pure function (no I/O, no DB) that takes the three layer projections —
structural (S), analog (A), human (H) — and assigns one of five
agreement buckets, each carrying a specific (w_S, w_A, w_H) tuple.

The bucket is the meta-signal that drives both the FE chip and the
combine equation. See §11 of CLUSTERING_AND_PRISM_METHODOLOGY.md for
the full rationale.

Bucket semantics:
    5 — all three same direction, sizes within ±50% of |H|
    4 — all three same direction, sizes diverge
    3 — exactly one of (S, A) agrees with H
    2 — S and A agree, H disagrees    (analyst overrides)
    1 — three different directions    (only possible if one is "flat")
                                       → send to review, NO auto-score

Edge cases:
    • No human view at all
          → bucket = None, weights = (0.5, 0.5, 0.0), evidence_only=True
    • A layer "didn't fire" (|projection| below the unit-specific epsilon)
          → that layer's sign treated as 0; redistribute its weight
            proportionally to the others within the bucket weights.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Optional, TYPE_CHECKING

if TYPE_CHECKING:
    from app.services.macro.human_views import HumanView

# Conviction multiplier already applied to H.signed_magnitude when the
# HumanView is built — see human_views.HumanView.effective_h. We
# consume that here, no further conviction math is done in this file.


# Epsilon below which a layer's projection is treated as "not fired"
# (sign = 0). Unit-aware:
#   absolute-pp drivers (sarb_repo, sa_unemployment) — 0.05 = 5 bps
#   % drivers                                        — 0.5  = 0.5 %
def _fired_eps(is_absolute_pp: bool) -> float:
    return 0.05 if is_absolute_pp else 0.5


# Magnitude-divergence threshold for bucket 5 vs 4. Per §10 of the
# proposal: "magnitudes within ±50% of H". With a small-|H| floor so
# a near-zero H doesn't make the test undefined.
_DIVERGE_RATIO = 0.50          # ±50% of |H|
_DIVERGE_ABS_FLOOR_PP = 0.1    # 10 bps absolute floor for rate drivers
_DIVERGE_ABS_FLOOR_PCT = 1.0   # 1.0% absolute floor for % drivers


@dataclass
class BucketResult:
    """The bucket function's output. Carries everything the combine and
    the FE need; nothing else is computed downstream."""

    bucket: int | None              # 1..5, or None when no human view
    needs_review: bool              # True iff bucket == 1
    w_s: float                      # structural weight (0..1)
    w_a: float                      # analog weight     (0..1)
    w_h: float                      # human weight      (0..1)
    chip: str                       # "green" | "amber" | "red"
    flags: list[str] = field(default_factory=list)
    reasoning: list[str] = field(default_factory=list)
    # Sub-signals that fed into the bucket — kept for audit/UI rendering.
    sign_s: int = 0
    sign_a: int = 0
    sign_h: int = 0
    fired_s: bool = False
    fired_a: bool = False
    fired_h: bool = False

    def to_dict(self) -> dict:
        return {
            "bucket": self.bucket,
            "needs_review": self.needs_review,
            "w_s": round(self.w_s, 3),
            "w_a": round(self.w_a, 3),
            "w_h": round(self.w_h, 3),
            "chip": self.chip,
            "flags": list(self.flags),
            "reasoning": list(self.reasoning),
            "sign_s": self.sign_s,
            "sign_a": self.sign_a,
            "sign_h": self.sign_h,
            "fired_s": self.fired_s,
            "fired_a": self.fired_a,
            "fired_h": self.fired_h,
        }


def _sign_of(value: float | None, eps: float) -> tuple[int, bool]:
    """Return (sign, fired). Below-epsilon counts as not_fired (sign=0)."""
    if value is None:
        return 0, False
    if abs(value) < eps:
        return 0, False
    return (1 if value > 0 else -1), True


def _redistribute(w_s: float, w_a: float, w_h: float,
                  fired_s: bool, fired_a: bool, fired_h: bool) -> tuple[float, float, float]:
    """If a layer didn't fire, transfer its weight to the surviving
    layers proportionally. Keeps the weight sum at 1.0."""
    drops = []
    keeps = []
    for w, fired, idx in ((w_s, fired_s, 0), (w_a, fired_a, 1), (w_h, fired_h, 2)):
        (keeps if fired else drops).append((w, idx))
    if not drops:
        return w_s, w_a, w_h
    transfer = sum(w for w, _ in drops)
    surviving_sum = sum(w for w, _ in keeps)
    if surviving_sum <= 0:
        # Nothing fired — return all zeros. Caller decides.
        return 0.0, 0.0, 0.0
    out = [0.0, 0.0, 0.0]
    for w, idx in keeps:
        out[idx] = w + (w / surviving_sum) * transfer
    return out[0], out[1], out[2]


def compute_bucket(
    *,
    structural_pct: float | None,
    analog_pct: float | None,
    human_view: Optional["HumanView"],
    is_absolute_pp: bool,
) -> BucketResult:
    """Score the agreement bucket for one (cluster, driver) pair.

    Pure: no DB, no logging, no clock reads. Caller is responsible for
    passing a staleness-resolved `HumanView` (or None if absent / fully
    stale).
    """
    eps = _fired_eps(is_absolute_pp)

    sign_s, fired_s = _sign_of(structural_pct, eps)
    sign_a, fired_a = _sign_of(analog_pct, eps)

    # ── Human view absent: bucket layer does not apply ──
    if human_view is None:
        # Keep behaviour identical to the old α=0.5 blend. The FE will
        # show no agreement chip; the existing evidence-based chip is
        # the source of truth.
        return BucketResult(
            bucket=None,
            needs_review=False,
            w_s=0.5, w_a=0.5, w_h=0.0,
            chip="amber",  # neutral default; Phase 4 overrides via evidence_chip min
            flags=["no_human_view"],
            reasoning=["No analyst view loaded — falling back to α=0.5 structural × analog blend."],
            sign_s=sign_s, sign_a=sign_a, sign_h=0,
            fired_s=fired_s, fired_a=fired_a, fired_h=False,
        )

    h_eff = human_view.effective_h
    sign_h, fired_h = _sign_of(h_eff, eps)
    abs_h = abs(h_eff)

    # ── Pairwise alignment ──
    align_sh = fired_s and fired_h and sign_s == sign_h
    align_ah = fired_a and fired_h and sign_a == sign_h
    align_sa = fired_s and fired_a and sign_s == sign_a

    # Three-way direction count, treating any layer that didn't fire as
    # neither + nor − for bucket-selection purposes.
    three_way = (fired_s and fired_a and fired_h
                 and sign_s == sign_a == sign_h)

    # ── Bucket 5 vs 4 — magnitude divergence test ──
    diverge_floor = (_DIVERGE_ABS_FLOOR_PP if is_absolute_pp
                     else _DIVERGE_ABS_FLOOR_PCT)
    band = max(_DIVERGE_RATIO * abs_h, diverge_floor)

    def _within(x: float | None) -> bool:
        if x is None:
            return False
        return abs(abs(x) - abs_h) <= band

    # ── Pick the bucket ──
    reasoning: list[str] = []
    flags: list[str] = []

    if three_way and _within(structural_pct) and _within(analog_pct):
        bucket = 5
        chip = "green"
        w_s, w_a, w_h = 0.40, 0.30, 0.30
        reasoning.append(
            f"All three layers point {'up' if sign_h > 0 else 'down'} "
            f"and sizes are within ±{int(_DIVERGE_RATIO*100)}% of |H|"
            f" (band ±{band:.2f})."
        )
    elif three_way:
        bucket = 4
        chip = "green"
        # NB: rebalanced from the proposal's (0.30, 0.25, 0.45) — when
        # all three agree on direction, the *models* should hold the
        # magnitude because that's the quantitative side. Human keeps
        # an equal share to the structural for direction conviction.
        w_s, w_a, w_h = 0.35, 0.30, 0.35
        flags.append("size_dispute")
        reasoning.append(
            f"Three-way direction agreement ({'up' if sign_h > 0 else 'down'}) "
            f"but magnitudes diverge beyond ±{int(_DIVERGE_RATIO*100)}% of |H| "
            f"(|H|={abs_h:.2f})."
        )
    elif align_sa and not align_sh and not align_ah and fired_s and fired_a and fired_h:
        # Models agree with each other; human disagrees.
        bucket = 2
        chip = "red"
        w_s, w_a, w_h = 0.10, 0.10, 0.80
        flags.append("analyst_overrides_models")
        reasoning.append(
            f"Structural ({sign_s:+d}) and analog ({sign_a:+d}) agree "
            f"but analyst points {'up' if sign_h > 0 else 'down'} — "
            f"analyst overrides models."
        )
    elif align_sh != align_ah and fired_h:
        # Exactly one model agrees with the human.
        bucket = 3
        chip = "amber"
        if align_sh:
            w_s, w_a, w_h = 0.30, 0.20, 0.50
            a_repr = sign_a if fired_a else 0
            reasoning.append(
                f"Structural ({sign_s:+d}) agrees with analyst ({sign_h:+d}); "
                f"analog ({a_repr:+d}) disagrees."
            )
        else:  # align_ah
            w_s, w_a, w_h = 0.20, 0.30, 0.50
            s_repr = sign_s if fired_s else 0
            reasoning.append(
                f"Analog ({sign_a:+d}) agrees with analyst ({sign_h:+d}); "
                f"structural ({s_repr:+d}) disagrees."
            )
    else:
        # Bucket 1 — three different directions OR no two-way alignment
        # AND human fired. Per §10 #4 we suppress the auto-score.
        bucket = 1
        chip = "red"
        w_s, w_a, w_h = 0.0, 0.0, 0.0   # caller checks needs_review
        flags.append("send_to_review")
        reasoning.append(
            "No two layers agree with the analyst — sending to review. "
            f"S={sign_s:+d} (fired={fired_s}), A={sign_a:+d} (fired={fired_a}), "
            f"H={sign_h:+d}."
        )
        return BucketResult(
            bucket=bucket,
            needs_review=True,
            w_s=w_s, w_a=w_a, w_h=w_h,
            chip=chip,
            flags=flags,
            reasoning=reasoning,
            sign_s=sign_s, sign_a=sign_a, sign_h=sign_h,
            fired_s=fired_s, fired_a=fired_a, fired_h=fired_h,
        )

    # ── Redistribute weight if any non-human layer didn't fire ──
    # Bucket 1 has already returned above. The human layer is always
    # fired here (we got past the human_view-None guard) so we only
    # redistribute when S or A didn't fire.
    if not fired_s or not fired_a:
        w_s, w_a, w_h = _redistribute(
            w_s, w_a, w_h,
            fired_s=fired_s, fired_a=fired_a, fired_h=True,
        )
        if not fired_s:
            reasoning.append("Structural layer below firing threshold — its weight redistributed.")
        if not fired_a:
            reasoning.append("Analog layer below firing threshold — its weight redistributed.")

    return BucketResult(
        bucket=bucket,
        needs_review=False,
        w_s=w_s, w_a=w_a, w_h=w_h,
        chip=chip,
        flags=flags,
        reasoning=reasoning,
        sign_s=sign_s, sign_a=sign_a, sign_h=sign_h,
        fired_s=fired_s, fired_a=fired_a, fired_h=fired_h,
    )


# ──────────────────────────────────────────────────────────────────────
# Bucket chip vs evidence chip — applied at the combine step.
# ──────────────────────────────────────────────────────────────────────
# The existing _classify_confidence in implications.py emits a chip
# based on evidence quality (n_strong_analogs, structural component
# count, layer agreement). The bucket function emits a chip based on
# direction alignment with the human view. The final chip is the MIN
# of the two so e.g. "three-way agreement on no real evidence" still
# surfaces as MED rather than HIGH.

_CHIP_RANK: dict[str, int] = {"red": 0, "amber": 1, "green": 2}


def min_chip(*chips: str) -> str:
    """Return the lowest-ranked chip among the inputs."""
    if not chips:
        return "amber"
    ranked = [(_CHIP_RANK.get(c, 1), c) for c in chips if c]
    if not ranked:
        return "amber"
    return min(ranked, key=lambda t: t[0])[1]
