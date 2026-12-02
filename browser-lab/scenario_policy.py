"""DEV-08: fail-closed policy for read-only/synthetic draft scenarios.

This policy is for the NEW scenario runner only. It does not change the
existing, isolated Budget CRUD acceptance tests.
"""
from engine import Rejected

ALLOWED_CLICKS = frozenset({
    ("button", "Бюджет"),
    ("button", "Добавить операцию"),
})
ALLOWED_INPUTS = {
    "Название в истории": frozenset({"", "QA Browser Lab", "QA Browser Lab edited"}),
    "Сумма операции": frozenset({"", "45,67", "56.78"}),
}
ALLOWED_VIEWPORTS = frozenset({(390, 844), (1440, 900)})
READ_ONLY_OPS = frozenset({"browser_state", "browser_screenshot", "browser_close", "browser_cancel"})


def authorize(op, args, state):
    """Check a scenario action against a fresh observed state, before dispatch.

    Never use a caller-provided selector or executable script. An element id
    must resolve to one enabled element in the exact observed revision.
    """
    if type(op) is not str or type(args) is not dict or type(state) is not dict:
        raise Rejected("SCENARIO_INVALID")
    if op in READ_ONLY_OPS:
        if args:
            raise Rejected("SCENARIO_ARGS_DENIED")
        return
    if op == "browser_viewport":
        if set(args) != {"width", "height"} or type(args["width"]) is not int or type(args["height"]) is not int or (args["width"], args["height"]) not in ALLOWED_VIEWPORTS:
            raise Rejected("SCENARIO_VIEWPORT_DENIED")
        return
    if op not in {"browser_click", "browser_input"}:
        raise Rejected("SCENARIO_OP_DENIED")
    if set(args) != ({"element", "revision"} if op == "browser_click" else {"element", "revision", "text"}):
        raise Rejected("SCENARIO_ARGS_DENIED")
    if type(args["element"]) is not str or type(args["revision"]) is not int or type(state.get("revision")) is not int or args["revision"] != state["revision"]:
        raise Rejected("SCENARIO_STALE_STATE")
    elements = state.get("elements")
    if type(elements) is not dict:
        raise Rejected("SCENARIO_INVALID_STATE")
    row = elements.get(args["element"])
    if type(row) is not dict or row.get("enabled") is not True:
        raise Rejected("SCENARIO_ELEMENT_DENIED")
    if op == "browser_click":
        if (row.get("kind"), row.get("name")) not in ALLOWED_CLICKS:
            raise Rejected("SCENARIO_CLICK_DENIED")
        # A modal submit may have the same visible name as an allowed open
        # button. Fail closed if there is any active dialog or form ancestry.
        if state.get("modal_open") is not False:
            raise Rejected("SCENARIO_MODAL_UNVERIFIED")
    else:
        text = args["text"]
        if row.get("kind") != "input" or type(text) is not str or text not in ALLOWED_INPUTS.get(row.get("name"), ()):
            raise Rejected("SCENARIO_INPUT_DENIED")
        if state.get("modal_open") is not True:
            raise Rejected("SCENARIO_MODAL_UNVERIFIED")
