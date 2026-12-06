# Budget — UI design contract

Purpose: a calm, trustworthy family planning and money interface for two people, optimized for narrow phones first and wide desktop screens second. This is a continuation of Budget's established Terra appearance, **not** a visual rebrand.

## Visual direction

Visual thesis: the active financial amount or selected calendar date is the focal point; neighboring controls should be quieter. No decorative hero graphics, fake metrics, glowing borders, excessive gradients or repetitive animated cards.

| Role | Light | Dark |
| --- | --- | --- |
| App canvas | `#F6F1E8` | `#151716` |
| Surface | `#FFFCF7` | `#1D201E` |
| Primary action | `#4A7C59` | existing green-on-dark tokens |
| Main ink | `#1F2A24` | `#F3F1EC` |
| Border | `#E2D8C8` | `#313733` |
| Dangerous action | existing restrained red | existing dark-mode red |

Use existing project font utilities (`font-headline` for main amounts/headings and `font-sans` or `font-body` for UI copy). Limit typography to three useful levels: page heading, section heading, readable 12–14px labels and 14–16px interactive/body content. Avoid tracking-heavy ALL CAPS for recurring navigation and actions.

## Reusable UI primitives

For the primary screen sections, reuse constants in `components/filterUiTokens.ts`: `SURFACE_CARD` for flat cards, `PAGE_HEADING` and `SECTION_HEADING` for hierarchy, and `FILTER_RAIL`/`FILTER_CHIP` for filters and preset actions.

- **One card silhouette:** `rounded-2xl`, a fine outline, consistent warm off-white canvas and compact `p-4 sm:p-5`. Do not mix gratuitous `rounded-[28px]`, oversized drop shadows and floating gradient containers on neighboring pages.
- **One filter behavior:** every chip is `flex-none shrink-0`, 44px tall, text kept on one line; the **rail** scrolls horizontally with `min-w-0` and `overflow-x-auto`. Never distribute full rows of filters into compressed equal-width columns.
- **One navigation hierarchy:** a clear page title and muted secondary date / selection controls; actions are identifiable, never represented by a handful of unrelated ornamental icon buttons.
- **One state language:** restrained dark-green selection, neutral inactive state, meaningful danger red. Do not use glowing gradients or bouncing animations merely to signal an active item.
- **Long real content:** large family names, repeated purchases and finance amounts must retain accessible names, avoid page-wide overflow and remain clickable on 320px phones.
- **Release check:** record actual widths and heights of controls with Chromium; text-based JSX checks alone do not prove a layout works. Keep this check separate from real family-account E2E.

## Layout and behavior

- Mobile: one main content column, horizontal spacing 12–16px, readable dates and amounts, no fixed pixel minimum taller than the viewport. Respect `100dvh` and safe-area bottom padding in sticky controls and modal footers.
- Desktop: visible date navigation with an optional details sidebar; keep the main calendar legible at 1024px without a fixed 380px sidebar consuming the workspace.
- Minimum touch target **44 × 44 CSS px**, with exceptions only where a much larger surrounding clickable target already exists.
- Real `button` elements for dates, cards and toggles. Keyboard focus must be visible. Reflect selected state with `aria-pressed`, not color alone. Label icon-only actions.
- Empty states tell the person what to do next. Display only actual money, chart values and events; never insert illustrative figures into live accounting widgets.
- Personal/family scope and participant ownership must remain explicit. UI polish must not change financial calculations or silently assign records to another person.
- Calendar: plans, tasks and events. Do **not** connect the financial monthly plan or expense forecasts to calendar dates.
- Preserve existing family Firestore APIs, retries, import safety and editing/deletion semantics.

## Motion

Based on Emil Kowalski's interaction guidance: no animation for high-frequency calendar navigation and keyboard input. A subtle 100–160ms press transform is sufficient for touch feedback when desired; transitions should target exact properties, not `transition-all`. Modal entrances may be about 180–220ms ease-out. Always honor `prefers-reduced-motion`. Avoid decorative pulsing, springy overshoot or arbitrary zooms.

## Review gates

1. Test important date calculations and stable identity/financial behaviors before layout changes.
2. Run Node regression tests, TypeScript check and Vite production build on the exact PR head.
3. Inspect 320px, 375px, 430px mobile widths, tablet width and 1024px+ desktop; check landscape and font scaling.
4. Verify actual add/edit/delete and calendar month/week/list workflows, including repeat events, with real browser interactions. Test Safari/iOS and Android separately.
5. Never mark a draft as deployable until checks run and any cross-PR dependencies are resolved.

References for design approach: Anthropic `frontend-design` and `theme-factory`, pbakaus `impeccable`, Leonxlnx `taste-skill`, emilkowalski `emil-design-eng`. These were consulted as external guidance, not installed as executable Budget skills.

## Dashboard consistency release

Overview cards and charts use DASHBOARD_CARD / CHART_READOUT; chart period filters use FILTER_RAIL / FILTER_CHIP. Exact values are displayed below the plot rather than in a floating overlay; selection highlights the existing bar without changing its geometry. A period without elapsed days has no average, maximum or compliance result. Both chart plots use a fixed-height viewport per breakpoint and no replayed Area animation. Toolbar actions use 44px targets. Mobile navigation keeps minimum 44px width, stable selected background and no decorative blur or hover scaling. Global Framer Motion respects the user's system preference. Scoped CSS motion is loaded through public/terra-ui.css, not the unused legacy index.css; do not enable the legacy fixed body styles as part of visual changes. Browser regression exercises period switching, surface tokens and reduced motion at existing viewport matrix. Finance formulas, access and Firestore are unchanged.

## Unified palette
Semantic colors are defined in public/terra-ui.css for both themes. Core section surfaces use the same canvas, surface, soft, border, ink and muted roles; keep category/status and loyalty-brand colors distinct. Desktop settings is bounded to 1120×780 with independent sidebar/content scrolling. Pointer chart focus is suppressed only inside Recharts; keyboard focus remains visible. No data model or scroll architecture changes.

## Terra v2 pilot

The project-provided Terra_UI_Design_Contract_v2.md (2026-11-26) is the target standard. Current semantic CSS remains authoritative for actual colors; see docs/terra-v2-pilot.md for scoped findings, acceptance criteria and remaining checks. Do not copy demonstration layouts or replace financial APIs.


## Terra v2.1 — обязательная визуальная приёмка (27.11.2026)

Этот раздел дополняет Terra_UI_Design_Contract_v2.md и уточняет предыдущие визуальные рекомендации. Доступность, финансовая корректность и сохранение функций имеют приоритет. Применяется заново ко всему приложению, включая уже выпущенные разделы. Перед каждым новым разделом и ревью заново прочитать этот контракт, актуальный CSS, общие компоненты и навыки design-system, ui-design, reference-review, motion, verification, code-review и release. Не полагаться на память о предыдущем проходе. Использовать принципы Impeccable, Taste, Anthropic frontend-design/theme-factory, Emil Design Engineering, Material, HIG, Carbon и WCAG из исходного контракта; awesome-коллекции — источники поиска паттернов, а не доказательство качества. Не утверждать, что изучены все внешние каталоги.

### VA-01. Геометрия и свободное место
Шкала 4/8/12/16/20/24/32 px; основные поля 12 px mobile, 24 px desktop, интервалы 12/16 px. Проверять bounding boxes, общие оси, базовые линии, высоты, оптический центр и баланс свободного пространства. Измерять реальную доступную ширину, естественные ширины заголовков, кнопок, полей и gap. Если элементы с читаемыми подписями и 44 px целями помещаются, оставить на одной строке; не переносить из-за w-full, завышенных min-width, фиктивных grid spans, flex-basis или неподходящих viewport-breakpoints. Если места действительно нет, осмысленно перестроить группу, сохранить основное действие и доступность вторичных. Не уменьшать читаемость и touch targets. Не заполнять пустоты бессмысленными элементами. Отдельно проверять toolbar, footer, search+actions, chips, даты и заголовки.

### VA-02. Сдержанная палитра и визуальный вес
Нейтральные тёплые поверхности, спокойный мшистый зелёный, приглушённый кирпично-пыльный красный. В dark mode исключить неоновые emerald/lime, кричащий алый и яркие большие заливки, случайные Tailwind red/rose/green/emerald оттенки и локальные hex для общих ролей. Цвета управляются семантическими токенами, включая модалки/порталы, toast, графики и состояния. Пользовательские цвета категорий, участников и брендов не перекрашивать вслепую. Развести primary action, selected state, income, expense, warning, danger; обычный расход не ошибка. Деструктивное действие в спокойном состоянии — нейтральная кнопка с danger-text/иконкой, при подтверждении допускается сдержанная danger-solid; не окрашивать весь диалог красным. Акцентная заливка выделяет одно главное действие, остальное тише. В обеих темах обычный текст >=4.5:1, крупный >=3:1, существенные графические объекты и границы >=3:1. При недостаточном контрасте добавить ясную границу/иконку. Проверять действительные computed styles, включая hover, selected, focus, loading, ошибки и disabled; визуально сравнить соседние блоки. Оттенки кандидаты до просмотра реального рендера, не окончательная палитра по одному числу.

### VA-03. Типографика и композиция
Ограниченная шкала размеров и веса, согласованный line-height, читаемые русские названия, суммы и подписи. Оптическое выравнивание иконок, чисел, единиц, заголовков и действий. Сравнить плотность, контраст, визуальный вес, композицию соседних экранов. Убрать нейрослоп, повторяющиеся подписи, вложенные карточки, лишние бейджи, свечения, тени и градиенты.

### VA-04. Адаптивность
Проверка 320/375/390/430/768/1024/1440/1920 CSS px, обе темы, обе ориентации где применимо, длинные значения, пустые/ошибочные/загруженные состояния. Сетка и переносы зависят от доступной ширины контента (container queries), а не только окна. Проверить scroll, tabbar, sticky, safe-area, редакторы, клавиатуру и доступность всех действий. Семь календарных дней на очень узком экране требуют явного безопасного решения, а не скрытого ослабления общего правила touch targets.

### VA-05. Сценарии, окна, переходы и motion
Единица аудита — целый пользовательский сценарий, не страница. Для каждого раздела составить инвентарь всех достижимых экранов и состояний: основной/детальный экран, модалки, sheets, вложенные диалоги, редакторы создания/изменения, подтверждения удаления, выбор категории/даты/участника, фильтры, popover/menu, подсказки, toast, ошибки/загрузка/пустой результат, успешное сохранение, навигация и возврат. Проверить переход от входа к действию и обратно, фактическое изменение данных только в изолированном тесте, отмену, Escape/Back, возврат фокуса и сохранение контекста/прокрутки. Проверить порталы, z-index, отсутствие мерцания и скачка размеров, блокировку фона, safe-area и видимость footer при клавиатуре. Проверить цвета, выравнивание и переносы ВНУТРИ каждого окна, включая длинные сообщения и два действия в подтверждении. Анимация функциональна, прерываема, с prefers-reduced-motion; никаких эффектов ради эффектов. Не менять бизнес-поведение ради визуального сходства. Если какое-либо состояние не удалось открыть, явно записать причину, а не считать его принятым.

### VA-06. Реальные изображения и измерения
Получить скриншоты до/после на фактическом приложении с синтетическими данными. Просмотреть визуально, а не только сгенерировать архив. Для всех изменённых экранов/окон/состояний записать viewport, тему, SHA, артефакт, конкретную проблему и результат. Добавить браузерные регрессии по измеренным переносам, ширинам, высотам, отступам, контрасту и взаимодействиям. Зелёная сборка, snapshot или отсутствие overflow не доказывают качество композиции. Пропущенные скриншоты и устройства отмечать отдельно.

### VA-07. Обязательный контроль перед merge
Отдельно выполнить visual review (VA-01–VA-06), code review, реальные регрессионные тесты, typecheck, build, browser smoke, Firestore rules и two-account emulator. Не сливать UI PR при красном/неизвестном обязательном CI или непринятой визуальной части. Проверять точный SHA, артефакты и сравнение с соседними разделами. Для утверждения production проверить READY и alias; реальные Android/iOS/PWA и live smoke отмечать по факту. Не использовать production-данные при QA.

### VA-08. Повторный аудит по очереди
0 — общие токены/палитра, shell, шапки/панели действий, кнопки/поля/модалки; 1 — обзор; 2 — бюджет/операции/импорт; 3 — аналитика/графики; 4 — планы/календарь; 5 — покупки/кладовая; 6 — семейный чат; 7 — сервисы/долги/карты; 8 — настройки/интеграции; 9 — сравнительная приёмка всего приложения. В каждой итерации отдельно учитывать все достижимые окна и переходы по VA-05. Вести статусы: найдено, исправлено, визуально проверено, функционально проверено, опубликовано, заблокировано. Перед переходом к следующему разделу перечитать VA-01–VA-16. Предыдущий релиз не отменяет необходимость повторной проверки.


### VA-09. Разнообразие данных — обязательный вход визуальной приёмки
Один заполненный набор, даже с сотнями записей, не подтверждает корректность интерфейса. Для каждого раздела до реализации составлять классы эквивалентности, граничные значения и негативные состояния; выбирать представительные попарные комбинации темы, viewport, режима и данных. Обязательно проверять пустой, единичный, обычный, плотный, неравномерный, длинный и предельный наборы; не заменять их копиями одного сценария. Финансовые экраны: копейки, доход без расхода, расход без дохода, отрицательный результат, крупные суммы, доли около 0/100%, 16+ категорий, неконтрастные пользовательские цвета, удалённая категория, границы месяца/года, один и два участника, личный/семейный режим, лимит не задан/исчерпан/превышен. Импорт: пустая, повторная, смешанная, некорректная выписка и нераспознанные строки. Другие разделы — собственные профили пустого/единичного/массового состояния, длинных названий, завершённого/просроченного, ошибок и возвратов, где применимо. Проверять данные независимо от логики приложения, а не только наличие элементов.
Базовая реализация: tests/fixtures/visualDataProfiles.mjs и tests/visualDataProfilesBrowser.mjs; шесть синтетических профилей Обзора/Бюджета в обеих темах на 320/390/1440 плюс прежняя полная матрица ширин и плотный набор 500 операций. Дополнять матрицу целевыми сценариями; это не полный декартов продукт и не замена проверке на устройстве. Включать в приёмку скриншоты каждого применимого класса, сравнивать реальные переносы, контраст и композицию, отдельно отмечать неисполненные сценарии. Данные пользователя из скриншотов использовать только как образец классов проблем, не копировать личные сведения/реальные суммы в фикстуры. Запись только в изолированном emulator.


### VA-10. Матрица тестирования каждого экрана и окна
Одинаковый стандарт распространяется на любую страницу, карточку, sheet, modal, drawer, popover, tooltip, меню, форму, диалог подтверждения и каждый вложенный шаг. Для каждого достижимого состояния веди строку матрицы: экран/окно → вход и действие → профиль данных и ожидаемый результат → viewport/тема/масштаб → способ проверки → свидетельство SHA/скриншот/лог → фактический статус. Обязательны применимые классы эквивалентности, границы (минимум/максимум и соседние значения), позитивные/негативные проверки, таблицы решений (права, режим, состояние, разрешённость кнопки), переходы состояний (открыть, изменить, отменить, сохранить, удалить, повторить, вернуться), попарные комбинации и исследовательская проверка. Отдельно проверяй ошибки, ожидание, частичную загрузку, отсутствие сети, повторные действия, устаревшие/отсутствующие данные, пустые списки и длинные названия. Не выдумывай состояния, которых нет в продукте: пометь N/A с причиной. Для высокой цены ошибки, например запись денег, выбери все критические комбинации, а не только pairwise. Непроверенное состояние нельзя автоматически считать принятым.

### VA-11. Оптическая геометрия, плотность и UX
До релиза сравни все соседние блоки по общим осям и ритму: внешние поля, внутренние отступы, одинаковые интервалы, baseline чисел/подписей, края сумм, размеры и центры иконок, толщина рамок, радиусы. У однотипных контролов одна высота; номинальный touch target 44×44 CSS px, не сжимать текст или кнопки ради одной строки. Проверяй фактические границы видимого текста и элементов, отсутствие наложений и обрезания значимых цифр, логичные переносы заголовков, отсутствие лишних пустот. Для сопоставимых осей/интервалов измерять DOMRect (целевое расхождение ≤1 CSS px, если нет обоснованного оптического исключения); декоративную геометрию оценивай также визуально. Ровные края не означают принудительно одинаковую высоту несвязанных карточек. Главная информация и основное действие считываются сразу; второстепенные действия не конкурируют; нет повторных заголовков и бейджей ради заполнения места. По возможности избегай двух вертикальных скроллов, промежуточных окон и повторного ввода. Проверяй доступность последнего элемента и действия сохранения с клавиатурой, sticky header/tabbar, safe-area, возврат фокуса, сохранение контекста и прокрутки, long press/tap и Back/Escape. Проверяй увеличенный текст, 200% zoom в браузере (reflow там, где применимо), landscape, короткий viewport, 320px и 390px. Не считать эмуляцию реальным устройством. Перед приёмкой сравнить с контрольными скриншотами соседних разделов; отдельно записать субъективные замечания и решение. 

### VA-12. Честность представления данных, доступность и регрессии
Проверяй не только наличие компонента, но и смысл: единицы, диапазон дат, режим личный/семейный, источник значения, различие плана/факта/ориентира, корректные подписи отсутствующих данных, корректность точности копеек. График и списки не должны изображать ненулевую долю как 0%, обещать заданный лимит, если это расчётный ориентир, или показывать будущие даты как фактические операции. Пропорции графиков проверять по независимому oracle; подсветка не меняет геометрию, после прокрутки и смены периода нет залипания/перекрытия. Измерять реальный контраст текста (4.5:1 обычный, 3:1 крупный) и существенных графических элементов/контролов (3:1), в том числе пользовательские цвета на обеих темах. Не менять сохранённые цвета/бренды вслепую: адаптация при отрисовке или нейтральная граница. Состояние понятно без цвета. Фокус виден, порядок обхода соответствует смыслу, ошибки ввода сообщают конкретную причину, а данные сохраняются при исправлении. Проверять переходы Motion в начале/середине/конце, повтор/прерывание, reduced motion; после settling делать снимок, не скрывать проблемы анимации только статическим screenshot. При найденном дефекте сохранять воспроизводящий тест, где это возможно. CI без визуальной проверки не подтверждает UX; скриншоты без реальных действий не подтверждают функциональность. Стоп-релиз: P0/P1, существенная визуальная регрессия, нарушение обязательных правил или неизвестный результат нужной проверки. Решение о допустимом P2/P3 фиксировать с обоснованием и остаточным риском.


### VA-13. Полезная информационная плотность
Оцени первый реально доступный экран с учётом шапки, нижнего таббара, safe-area и короткого viewport. Фиксируй видимые ключевые данные и действия, высоту карточек и пустых состояний, лишние ряды подписей, промежутки между соседними блоками. Не добивайся плотности уменьшением читаемого шрифта, разрывом денежных сумм или уменьшением touch target. Для Обзора на 390×844 при обычном/неравномерном наполнении первая операция должна быть видна без прокрутки, если финансовое состояние не требует дополнительных предупреждений или увеличенного текста. Проверяй крайние случаи без жёсткого ограничения высоты, которое обрезает данные.

### VA-14. Приоритет информации и действий
Расположение определяется частотой и задачей пользователя. На мобильном Обзоре: период/область → баланс, доходы/расходы, дневной ориентир и резерв → последние операции → график → категории → покупки → события. На ПК сохранять независимые колонки с общими осями, не растягивать короткие блоки искусственно. Второстепенная аналитическая статистика доступна через существующее раскрытие значений графика; сохранить точные суммы, подписи, период и текстовую альтернативу. Порядок DOM, клавиатуры и чтения должен соответствовать видимой последовательности. Не прятать обязательные предупреждения или критические действия в деталях.

### VA-15. Визуальный вес и размер элементов
Различать область нажатия (Terra 44×44 CSS px) и видимую оболочку. Для второстепенных иконок допустим прозрачный фон или компактная заливка 32–36px внутри полноценной зоны. Избегать нескольких конкурирующих заливок, тяжёлых рамок и повторных акцентов. Проверять максимальный размер, расстояние, плотность и равномерность кнопок на реальном скриншоте, а не только минимальный hit target. Не ослаблять контраст, доступный фокус, видимость disabled и selected. Состояния hover/pressed/reduced motion проверять отдельно.

### VA-16. Адаптивная композиция по содержимому
Проверяй пустое, единичное, обычное, длинное и плотное наполнение, предельные суммы, личный/семейный режим, приватность и смену периода. Пустое состояние должно занимать разумную естественную высоту; не дублировать нулевые значения и не сохранять пустые зоны вместо скрытых показателей. Не выравнивать нижние границы независимых колонок ценой бессмысленной пустоты. На достаточной ширине размещать связанные значения на одной строке; при нехватке места переходить на stacked-layout без потери точности. В каждом окне использовать эту же оценку плотности, приоритета, визуального веса и адаптации, с доступными действиями и проверенными границами.


## Terra Editorial — Overview and Budget (implementation candidate, December 2026)

Keep Terra tokens, fonts and financial logic. Prefer open sections over repeated framed cards; use a tinted focal balance/daily guide, quiet controls and functional borders on inputs, dialogs, menus. Preserve 44 × 44 CSS px hit areas, not necessarily 44px painted buttons. One label/amount alignment for financial indicators. Center transaction icons on the entire text block; align the amount to the title. Preserve user-defined widget ordering and visibility, participant/scope semantics, ledger and category calculations, actual date interactions, empty states and privacy. The Budget participant selector is conditional (more than one member and not personal-only). No Budget section shortcut rail or week calendar; select the date to filter history, with whole-month reset. Overview chart/table share the same actual data and existing day/week/month semantics. Check both themes, large/negative sums, long labels, and narrow/tablet/desktop widths, including transition widths. Full live UI review and notification-centre integration remain release gates. This candidate does not change calculation functions or persistent data schema.


## Terra v2.2 — межраздельная согласованность и проверяемые UX-инварианты (2026-12-06)

Дополняет VA-01–VA-16, не отменяет их. Один смысл — одна каноническая реализация UI; разделы передают свои данные и обработчики. Нельзя считать визуально одинаковые копии общим компонентом. Не объединять различную финансовую семантику и не менять схему данных ради внешнего вида.

| ID | Правило | Проверяемый критерий |
|---|---|---|
| VA-17 | Связанные данные в одной строке | Название/иконка и сумма сверху; полоса доли и её процент на одной горизонтали, процент справа. Центры полосы/подписи ≤1 CSS px, нет перекрытий/обрезания. Не добавлять отдельный ряд там, где помещается общий. Длинное название переносится, сумма и процент сохраняют читаемость. |
| VA-18 | Общий компонент, а не копия разметки | Один владелец повторяющегося паттерна (реестр ниже); изменения визуальной анатомии выполняются у владельца, варианты через props/семантические токены. Сверить всех потребителей и проверять реально затронутые варианты. Исключения с причиной, а не произвольная локальная копия. |
| VA-19 | Одна естественная вертикальная прокрутка | На смартфоне экран прокручивается через основной контейнер. Вложенный вертикальный скролл обычного списка/карточки — кандидат на дефект; допустимы самостоятельный модальный список, чат, редактор, виртуализированная большая таблица с обоснованием. Проверять жест внутри списка, доступность последней строки и передачу прокрутки родителю; горизонтальная прокрутка календаря/графика отдельно. |
| VA-20 | Неподвижный контекст | Смена даты/фильтра, раскрытие и загрузка сохраняют выбранное состояние и положение взаимодействия; изменение viewport-координаты выбранного контрола после обновления ≤2 CSS px там, где он остаётся на экране и нет явной навигации. Не сбрасывать скролл/фокус при обычном редактировании или возвращении. |
| VA-21 | Одинаковые действия и состояния | Одинаковая роль действия = одинаковые размеры, семантический цвет, иконка, понятное имя, focus/pressed/disabled/loading; в header одинаковые действия имеют единый размер hit target. Hover только для устройства с hover, не оставлять ложную подсветку после тапа. Выбор отличается не одним цветом. |
| VA-22 | Доступность без угадывания | Иконка без текста имеет доступное имя; кнопки/поля не перекрываются, обычные управляющие цели 44×44 CSS px (документированные исключения прежнего контракта допустимы). Первое полезное действие видно без лишних шагов, при клавиатуре и sticky панелях доступны последний элемент и сохранение. |
| VA-23 | Формат и честность финансовых данных | Единый формат суммы/единицы/даты и доли, табличные цифры, точные копейки, не выдумывать 00:00 у даты без времени. Доля и лимит не взаимозаменяемы: доля 0–100%, лимит может превысить 100%, заполнение ограничено 100%. Приватность скрывает и сумму, и производные визуальные показатели. |
| VA-24 | Полезные состояния вместо лишних строк | Не выводить бессмысленные заглушки, повтор заголовка или статус, если он не помогает действию; не показывать будущие даты как историю. Пустое/ошибка/ожидание/офлайн различимы, с конкретным следующим действием; не выдавать локально неподтверждённую запись за синхронизированную. Не реализовывать офлайн в рамках косметического аудита. |
| VA-25 | Варианты по содержимому, а не дубликаты экранов | Согласованный компонент на mobile/desktop сохраняет данные и порядок чтения; адаптация контейнером и естественными переносами. Не фиксировать высоту за счёт клиппинга. Проверять 320/360/390/430 и desktop, обе темы, короткий viewport, длинные значения, увеличенный шрифт и reduced motion по применимости. |

### Реестр владельцев повторяемых UI-паттернов

Наличие владельца не доказывает миграцию всех экранов. Источник реализации и фактические потребители проверяются при каждой затронутой правке.

| Паттерн | Текущий/целевой владелец | Требование |
|---|---|---|
| Цвет, типографика, размеры, focus, поверхности | public/terra-ui.css + components/filterUiTokens.ts | Не дублировать значения в разделах; локальная раскладка не переопределяет общие токены. |
| Мобильная шапка | components/TerraMobileHeader.tsx | Все шесть основных разделов; общий размер и поведение кнопок. |
| Кнопки-иконки, уведомления, настройки и закрытие | components/TerraIconButton.tsx | TerraIconButton / TerraNotificationButton / TerraSettingsButton / TerraCloseButton. Сохранять ref, доступное имя, состояние disabled и обработчик. Чат использует общие действия в обоих заголовках; собственная раскладка нужна для списка бесед и поиска. |
| Переключение периода, компактный выбор месяца | components/TerraPeriodControls.tsx | Общие стрелки дня/недели/месяца; один мобильный выбор месяца Обзора и Бюджета. Сохранять независимые данные и callbacks планов, финансового календаря и финансовых периодов, доступные подписи, Escape и возврат фокуса. |
| Поля и поиск | components/TerraFields.tsx + FIELD_CONTROL в components/filterUiTokens.ts | TerraInput, TerraSelect, TerraSearchField: одна геометрия, граница, фокус и кнопка очистки. Введённый запрос и фильтры принадлежат разделу; очистка возвращает фокус и не сбрасывает другие фильтры. Голосовой ввод — опциональный callback. Подключены основные поиски; остальные формы мигрировать поэтапно. |
| Строка финансовой операции | components/TerraTransactionRow.tsx | Один визуальный ряд, кнопка редактирования, точный formatBudgetMoney, знаки дохода/расхода, маска приватности. Раздел передаёт название, категорию и разрешённые метаданные. Иконка, группа текста и сумма центрированы; дата задаётся группой, искусственное время не выводится. Редактор категории — отдельный контрол вне кнопки операции. |
| Структура диалогов | components/TerraDialogParts.tsx | TerraDialogHeader, TerraDialogBody, TerraDialogFooter; единые границы, отступы, прокрутка и нижние действия. Подключены редактор операции, детали дня, резерв, полный список категорий, уведомления. Существующие useDialogFocus/useModalSurface, useMobileViewport, порталы, motion и обработчики сохранения/отмены остаются у диалога. Другие редакторы мигрировать поэтапно; реальная клавиатура и физическое устройство требуют отдельной проверки. |
| Полоса доли / лимита с процентом | components/CategoryShareRail.tsx | Обзор, Бюджет, полные списки, лимиты; отдельная семантика прогресса через props, приватность у потребителя. |
| Полный список категорий | components/overview/OverviewCategoriesModal.tsx | Один диалог для Обзора и Бюджета. |
| Строки операций, поиск/фильтры, общие кнопки и поля, диалоги, пустые состояния, прокрутка, статусы | Инвентаризировать действующих владельцев через source audit; использовать существующих, выделять отсутствующих постепенно | Не создавать новый параллельный UI-kit и не переписывать приложение. Сначала подтвердить различие/дубликат, затем мигрировать одну семантическую группу с регрессией всех потребителей. |

### Проверка

`Budget UX system audit` — диагностический инструмент: инвентарь источников (одинаковые литералы и повторные реализации — кандидаты, не автоматический вердикт), реальные экраны с синтетической семьёй в Chromium, размеры/переполнение/доступные имена, общие шапки, геометрия процентов, вложенные скроллы, снимки. В отчёте отделять измеренное нарушение, кандидат на ручную оценку, PASS конкретного критерия и NOT RUN (жесты, физические устройства, все состояния, контраст, клавиатура и семантические решения, если не проверялись). Не считать зелёный запуск диагностического workflow отсутствием дефектов. Запускать по требованию и на изменениях самого аудита, не повторять тотальный аудит при каждой локальной правке. Общие релизные ворота остаются действующими до отдельной реализации Adaptive CI. Для дефекта в затронутой области или P0/P1 применять существующий стоп-релиз; для прочих findings фиксировать backlog, не раздувать локальный релиз.

**Календарь планов на узкой ширине:** семь колонок с минимальными целями 44px и промежутками 2px требуют 320px полезной ширины. Если карточка уже, заголовок дней и сетка прокручиваются горизонтально вместе в подписанной области; основной экран сохраняет вертикальную прокрутку. Визуальный размер нативного checkbox не равен размеру цели: при измерении допускается только фактически связанный label без конкурирующих интерактивных потомков, с отдельной фиксацией его геометрии. Физические жесты остаются отдельной проверкой.
