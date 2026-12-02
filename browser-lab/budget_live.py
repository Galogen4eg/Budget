"""DEV-07 public pilot: only disposable emulator accounts and bounded UI actions."""
import re
from budget_engine import BudgetEngine, BudgetSite, require_emulators
from engine import Rejected
from mailbox import main

PILOT_IDLE_SECONDS = 600
PILOT_LIFETIME_SECONDS = 900

class BudgetPilotEngine(BudgetEngine):
    session_idle_seconds = PILOT_IDLE_SECONDS
    def start(self,task,mode="TEST"):
        if task!="budget-pilot" or mode!="TEST":
            raise Rejected("PILOT_TASK_DENIED")
        return super().start(task,mode)
    def _validate_args(self,s,op,args):
        if op not in {"browser_state","browser_click","browser_screenshot",
                      "browser_viewport","browser_scroll","browser_theme",
                      "browser_close","browser_cancel"}:
            raise Rejected("PILOT_OP_DENIED")
        super()._validate_args(s,op,args)
        if op=="browser_click":
            row=s.elements[args["element"]]
            if row["kind"]!="button" or row["name"] not in {"Бюджет","Обзор","Добавить операцию","Закрыть модальное окно"}:
                raise Rejected("PILOT_ACTION_DENIED")
            handle=s.handles[args["element"]]
            in_dialog=handle.evaluate("el=>Boolean(el.closest('dialog,[role=dialog]'))")
            if row["name"]=="Добавить операцию" and in_dialog:
                raise Rejected("PILOT_ACTION_DENIED")

if __name__=="__main__":
    require_emulators()
    main(BudgetSite,BudgetPilotEngine,"BUDGET_EMULATOR",chunk_png=True,
         idle_seconds=PILOT_IDLE_SECONDS,lifetime_seconds=PILOT_LIFETIME_SECONDS)
