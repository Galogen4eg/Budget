"""DEV-08 trusted scenario dispatcher for an isolated BudgetEngine.

Not exposed as a generic GitHub command. Existing CRUD engine remains unchanged.
"""
from budget_engine import BudgetEngine, ORIGIN
from engine import Rejected
from scenario_policy import authorize

MODAL_SELECTOR = 'dialog[open],dialog:modal,[role="dialog"][aria-modal="true"]'


class ScenarioDispatcher:
    def __init__(self, engine, session_id):
        if type(engine) is not BudgetEngine or type(session_id) is not str:
            raise Rejected("SCENARIO_ENGINE_DENIED")
        self.engine = engine
        self.session_id = session_id

    def _session(self):
        session = self.engine.sessions.get(self.session_id)
        if session is None or session.status != "READY":
            raise Rejected("SCENARIO_SESSION_UNAVAILABLE")
        if session.page.is_closed() or session.page.url != ORIGIN + "/":
            raise Rejected("SCENARIO_ORIGIN_DENIED")
        return session

    def observe(self):
        session = self._session()
        result = self.engine.execute({
            "task": session.task, "session": session.sid, "seq": session.next_seq,
            "op": "browser_state", "args": {},
        })
        if result.get("status") != "OK":
            raise Rejected("SCENARIO_OBSERVATION_FAILED")
        state = result["data"]
        # Fixed, trusted locator. Do not accept selectors or JS from the channel.
        # Fail closed when visibility cannot be established.
        try:
            modals = session.page.locator(MODAL_SELECTOR)
            state["modal_open"] = any(modals.nth(i).is_visible() for i in range(modals.count()))
        except Exception:
            raise Rejected("SCENARIO_MODAL_UNVERIFIED") from None
        self._last_state = state
        return state

    def dispatch(self, op, args, expected=None):
        """One bounded action; expected checks only fixed observation fields.

        No automatic retry of mutations; a stale state must be observed again.
        """
        session = self._session()
        state = getattr(self, "_last_state", None)
        if state is None:
            raise Rejected("SCENARIO_OBSERVATION_REQUIRED")
        try:
            modals = session.page.locator(MODAL_SELECTOR)
            modal_now = any(modals.nth(i).is_visible() for i in range(modals.count()))
        except Exception:
            raise Rejected("SCENARIO_MODAL_UNVERIFIED") from None
        if modal_now != state["modal_open"]:
            self._last_state = None
            raise Rejected("SCENARIO_STALE_STATE")
        authorize(op, args, state)
        if expected is not None:
            if type(expected) is not dict or set(expected) - {"url", "modal_open"}:
                raise Rejected("SCENARIO_EXPECTATION_DENIED")
            if any(state.get(key) != value for key, value in expected.items()):
                raise Rejected("SCENARIO_PRECONDITION_FAILED")
        # A fresh state is authoritative; caller must use its revision.
        if op in {"browser_click", "browser_input"} and args["revision"] != state["revision"]:
            raise Rejected("SCENARIO_STALE_STATE")
        self._last_state = None
        result = self.engine.execute({
            "task": session.task, "session": session.sid, "seq": session.next_seq,
            "op": op, "args": args,
        })
        if result.get("status") == "REJECTED":
            # Rejected means the engine did not execute the action. Preserve
            # its bounded error code for diagnosis, never auto-retry.
            raise Rejected("SCENARIO_ENGINE_REJECTED:" + str(result.get("error", "UNKNOWN")))
        if result.get("status") != "OK":
            # UNCERTAIN may have had effects; do not reveal it as retryable.
            raise Rejected("SCENARIO_ACTION_UNVERIFIED")
        return result
