# Terra Heritage 1.0 — implementation manifest
Base: c992a15c9c2ae5b5f712a30afbe73e07dd85c2c2; target: existing PR 253. Preview only. Financial/import logic locked.

| Route / surface | Component owner | Regression evidence required |
|---|---|---|
| Overview / journal / accounts / goals / debts | MoneyPilot, DebtSnowball | moneyPilotBrowser, transactionCrudBrowser |
| Plan / calendar / obligations / reports | TerraBudget, DayDetailModal, MandatoryExpenseModal, DrillDownModal, DrillDownMobile, OverviewCategoriesModal | Money pilot and full modules |
| Transaction editor / category pickers | AddTransactionModal, DesktopCategoryPickerModal, MobileCategoryPickerModal, CategoriesModal | CRUD and money pilot |
| Plans / event editor | FamilyPlans, EventModal | Money pilot, full modules |
| Shopping / quick lists / pantry | ShoppingList, ShoppingListMobile, ShoppingQuickListsPanel | Money pilot, full modules |
| Wallet / services | Wallet, ServicesHub | Money pilot, full modules |
| Family chat / assistant | FamilyChat, AIChatModal | Money pilot, history persistence |
| Settings / notifications | SettingsModal, NotificationsModal | Money pilot, navigation and persistence |
| Import / review / duplicate resolution / sync | App existing callbacks and existing protected components | unchanged callbacks, emulator import replay / cancel / review |
| Auth / startup | existing AuthContext, TerraSplash | full modules startup regression |

States required per owner: ready, loading, empty, stale/error/retry, pending, disabled, permissions, privacy where applicable. Existing behavior and accessibility checks are retained; design evidence from the new revision is required before acceptance.
