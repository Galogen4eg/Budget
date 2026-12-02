"""DEV-08: explicit synthetic-only live transport with the shared scenario gate."""
from budget_engine import BudgetEngine, BudgetSite, require_emulators
from engine import Rejected
from mailbox import main
from scenario_dispatcher import authorize_live, modal_open
from scenario_policy import ALLOWED_INPUTS, authorize

PUBLIC_INPUTS = frozenset(text for values in ALLOWED_INPUTS.values() for text in values)
IDLE_SECONDS = 600
LIFETIME_SECONDS = 900


class ScenarioTransportEngine(BudgetEngine):
    session_idle_seconds = IDLE_SECONDS

    def health(self):
        return {**super().health(), "policy": "DEV-08"}

    def start(self, task, mode="TEST"):
        if task != "budget-pilot" or mode != "TEST":
            raise Rejected("PILOT_TASK_DENIED")
        return super().start(task, mode)

    def _state(self, session):
        state = super()._state(session)
        session.scenario_modal = modal_open(session)
        return {**state, "modal_open": session.scenario_modal}

    def _validate_args(self, session, op, args):
        # Keep the existing sequence ledger, full DOM digest, handle identity
        # and authenticated loopback check. Never expose the CRUD engine.
        state = {"revision": session.revision, "elements": session.elements,
                 "modal_open": getattr(session, "scenario_modal", None)}
        authorize(op, args, state)
        if op in {"browser_click", "browser_input"} and session.snapshot is None:
            raise Rejected("SCENARIO_OBSERVATION_REQUIRED")
        super()._validate_args(session, op, args)
        authorize_live(session, op, args, state)


if __name__ == "__main__":
    require_emulators()
    main(BudgetSite, ScenarioTransportEngine, "BUDGET_EMULATOR",
         chunk_png=True, idle_seconds=IDLE_SECONDS, lifetime_seconds=LIFETIME_SECONDS,
         public_inputs=PUBLIC_INPUTS)
