# ADR 0001 — Password policy floor

**Status:** Accepted (2026-08-27)
**Context:** `checkPasswordStrength` required a special character to be "strong", but `passwordSchema` only required upper+lower+digit. Users could register passwords the UI declared weak, and the strength meter disagreed with the gate.
**Decision:** Enforce the **stronger** policy everywhere. Minimum 8, max 128, must contain upper, lower, digit, **and** special character. Both `passwordSchema` and `checkPasswordStrength` derive from one `PASSWORD_POLICY` constant.
**Consequences:** Slightly stricter signup (existing weak passwords still log in; only new ones must comply). Consistent messaging. Easy to relax later via the constant.
