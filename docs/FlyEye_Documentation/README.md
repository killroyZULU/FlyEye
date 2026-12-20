# FlyEye Aviation Training Operations Platform

FlyEye is a responsive PWA for one Philippine flight school per isolated deployment. It supports controlled operations and training records while keeping dispatch, airworthiness, instruction, assessment, and competency decisions with authorized people.

This repository describes a product under development. It does not claim CAAP certification, regulatory approval, customer acceptance, deployment, or production readiness.

## Start here

[Run the full app locally with a synthetic login](10_DEVSECOPS_GUIDE.md#local-browser-demo).

AI contributors start at [AGENTS.md](../../AGENTS.md). For orientation, read [Current State](CURRENT_STATE.md) and [Master Handoff](01_MASTER_HANDOFF.md). For a specific task, start below.

## Task routing

Combine applicable rows. For questions, cite the relevant sources and governing constraints. The wider map is optional background.

| Task                          | Required sources                                                                                                                                                                                                                                                                                   | Evidence                                                                                                                                                                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Feature scope or behavior     | Approved [feature](features/) requirements, technical decisions and delivery row. For Credential Tracker start at [delivery slices](features/FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#delivery-slices).                                                                                             | Matching traceability rows and limits, e.g. [FEAT-009 acceptance](features/FEAT-009_TRACEABILITY.md#acceptance-and-planned-evidence) and [owner checkpoint](features/FEAT-009_TRACEABILITY.md#s2-owner-acceptance-checkpoint) |
| UI action                     | Feature states and permissions, [visual tokens](DESIGN.md#5-foundations), [target sizes](DESIGN.md#53-spacing-and-layout), [controls](DESIGN.md#8-reusable-components), [interaction and errors](07_UI_UX_GUIDELINES.md#5-form-behavior), [accessibility](07_UI_UX_GUIDELINES.md#10-accessibility) | Feature traceability and PR for state, viewport, keyboard and screen-reader results                                                                                                                                           |
| Fix                           | Affected contract and traceability, defect, implementation and regression tests                                                                                                                                                                                                                    | Reproduction and regression in the issue/PR, affected traceability                                                                                                                                                            |
| Security, data, auth or files | [Security](08_SECURITY_REQUIREMENTS.md), applicable [database](05_DATABASE_DESIGN.md), [API](06_API_SPECIFICATION.md), [privacy](12_PRIVACY_DATA_PROTECTION.md) and feature controls                                                                                                               | Authorization, isolation, audit and recovery results in traceability and PR                                                                                                                                                   |
| Staging or release            | [Execution gates](features/FEAT-003_SYNTHETIC_STAGING_BASELINE.md#execution-gates), [hosting decisions](17_PRODUCT_AND_GOVERNANCE_DECISIONS.md#hosting-and-environments), [release process](10_DEVSECOPS_GUIDE.md#9-release-process) as applicable                                                 | Redacted [staging evidence](features/FEAT-003_STAGING_TRACEABILITY.md), feature acceptance or release record                                                                                                                  |
| Docs, policy or tooling       | [Canonical owner](DOCUMENTATION_STANDARD.md#canonical-homes), affected guides, templates, scripts, configuration and tests                                                                                                                                                                         | Rule, link and regression checks in PR                                                                                                                                                                                        |

Before changes, check [current evidence](CURRENT_STATE.md), the applicable [SRS](03_PRODUCT_REQUIREMENTS_SRS.md), [architecture](04_SYSTEM_ARCHITECTURE.md), [accepted ADRs](adr/README.md), security and [governance](17_PRODUCT_AND_GOVERNANCE_DECISIONS.md) sections, affected implementation and tests. Follow the [Documentation Standard](DOCUMENTATION_STANDARD.md) for Markdown.

Use [planning](09_AI_DEVELOPMENT_GUIDE.md#planning-and-tracking), [QA risk and checks](11_QA_TEST_PLAN.md#verification-applicability) and [safe setup](10_DEVSECOPS_GUIDE.md#local-setup-and-database-safety) for execution. Keep local-only results in the task handoff. Templates defer to active guides.

## Documentation map

| Area             | Documents                                                                                                                                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product          | [Overview](00_PROJECT_OVERVIEW.md), [Charter](02_PROJECT_CHARTER.md), [SRS](03_PRODUCT_REQUIREMENTS_SRS.md), [Roadmap](14_PRODUCT_ROADMAP.md)                                                                                                      |
| Technical design | [Architecture](04_SYSTEM_ARCHITECTURE.md), [Database](05_DATABASE_DESIGN.md), [API](06_API_SPECIFICATION.md), [ADRs](adr/README.md)                                                                                                                |
| Quality and risk | [UI/UX](07_UI_UX_GUIDELINES.md), [Visual design](DESIGN.md), [Security](08_SECURITY_REQUIREMENTS.md), [DevSecOps](10_DEVSECOPS_GUIDE.md), [QA](11_QA_TEST_PLAN.md), [Privacy](12_PRIVACY_DATA_PROTECTION.md), [Risk Register](15_RISK_REGISTER.md) |
| Delivery         | [AI Development Guide](09_AI_DEVELOPMENT_GUIDE.md), [Pilot Plan](13_PILOT_IMPLEMENTATION_PLAN.md), [Change Log](16_CHANGE_LOG.md), [Current State](CURRENT_STATE.md)                                                                               |
| Governance       | [Product and Governance Decisions](17_PRODUCT_AND_GOVERNANCE_DECISIONS.md), [Documentation Standard](DOCUMENTATION_STANDARD.md)                                                                                                                    |
| Features         | [`features/`](features/) specifications, traceability, and feature-specific evidence                                                                                                                                                               |
| Templates        | [`templates/`](templates/) for feature specifications, traceability, risk-triggered review, and production release                                                                                                                                 |

## Canonical architecture

See [system boundaries](04_SYSTEM_ARCHITECTURE.md), [ADR-0005](adr/ADR-0005-LEAN-SUPABASE-STACK.md) for the MVP stack and [ADR-0006](adr/ADR-0006-SINGLE-SCHOOL-ISOLATED-DEPLOYMENTS.md) for deployment isolation.

## Document authority

When documents conflict, use this order:

1. Approved legal, regulatory, aircraft, and flight-school source material
2. Accepted ADRs
3. SRS and Security Requirements
4. System Architecture and Database/API specifications
5. Active Product and Governance Decisions
6. Approved feature specification
7. Current State, roadmap, and handoff narrative
8. Chat history or AI-generated suggestions

Report conflicts instead of silently selecting weaker behavior. Unverified aviation rules remain unresolved until a qualified source owner validates them.

## Documentation rule

Follow [canonical homes and publication checks](DOCUMENTATION_STANDARD.md).
