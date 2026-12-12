# Decisions

decision: ship (r1, HUMAN_REVIEW_REQUIRED for protected paths; stated by the user)
ran_in_app: not-applicable
by: author
evidence: no user-visible app behaviour changes. The tooling was exercised instead: precheck --profile local, update.sh --status clean, and review.sh produced r1 under the new row (scope: full, ordinal 1).
