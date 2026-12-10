-- A notice about Fund step fundings (docs/decisions/2026-12-10-fund-step-
-- and-delora.md): one sent and not seen arriving past the reconciler's
-- threshold, or a quote whose Delora response said the integrator fee was
-- skipped, which means the integration's fee wallet is not configured.

-- +goose Up
ALTER TABLE alert.notices
    DROP CONSTRAINT notices_kind_check,
    ADD CONSTRAINT notices_kind_check CHECK (kind IN ('settlements', 'fundings'));

-- +goose Down
DELETE FROM alert.notices WHERE kind = 'fundings';
ALTER TABLE alert.notices
    DROP CONSTRAINT notices_kind_check,
    ADD CONSTRAINT notices_kind_check CHECK (kind IN ('settlements'));
