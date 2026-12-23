# «Состав»: данные и проба вида. План работ (этапы 1–2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** получить проверенные данные о торговле и один непрерывный полёт «предмет → страна → планета» на этих данных, по которому автор решит, дотягивает ли вид до Awwwards.

**Architecture:** Python один раз превращает архив BACI в маленькие двоичные файлы. Браузер рисует предметы инстансингом. Движение предметов и камеры целиком вычисляется из одного числа `u` от 0 до 1, без накопленного состояния: поэтому полёт одинаково идёт вперёд, назад и с любого места.

**Tech Stack:** Python 3.13, uv, DuckDB 2.0, h3 4.5, shapely 2.2, pyshp 3.2, numpy, pytest; Blender 5.3 без окна; TypeScript 7, Vite 8, Three.js 0.188 (`three/webgpu`, TSL), Vitest 5, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-23-sostav-design.md`

**Почему только этапы 1–2:** этап 2 решает, остаётся ли вид. Страны для вступления и часть приёмов станут известны только после этих этапов. Планы этапов 3–7 пишутся после «да» автора.

## Global Constraints

- Источник торговли: CEPII BACI, HS92, версия 202601, 1995–2024, архив 2 417 732 497 байт. Код HS хранится строкой: ведущие нули значимы.
- 22 группы товаров, каждый код HS попадает ровно в одну. Сумма по группам равна сумме BACI с точностью 0,1%.
- Страна в крупном виде состоит ровно из 1 000 предметов, каждый равен 0,1% экспорта.
- Ячейки планеты: H3 уровня 4, без Антарктиды; на телефоне уровень 3.
- Модели: крупный план до 15 000 треугольников, страна до 800, планета до 20. Готовые текстуры только CC0.
- WebGPU и WebGL 2 обязательны оба. Вычислительные шейдеры не используем: на WebGL 2 они поддержаны не полностью.
- 60 кадров/с на дискретной карте, от 45 на встроенной, от 30 на телефоне.
- До первой сцены до 2,5 МБ (телефон 1,8 МБ); вступление и планета целиком до 12 МБ (телефон 7 МБ).
- Дневной студийный свет, без неона и свечения. Океана нет, материки висят в сине-зелёном пространстве.
- Одна камера: без склеек, затемнений, завала горизонта и прохода сквозь предметы.
- Предметы нельзя убирать ради скорости.
- Скачанное лежит в `data/raw/<источник>/`, в git не попадает. Свои скрипты там не держим. Python, читающий эти файлы, запускается с `-I`.
- Git только локальный. Отправка на GitHub и публикация требуют отдельного разрешения.

## Review Focus

1. Код HS вроде `010121` прочитан числом и потерял ноль: зерно и мясо молча уходят не в ту группу. Ожидается строка из 6 знаков (задача 2).
2. У страны нет экспорта за год: ожидается пустой состав, а не `NaN` и не 1 000 случайных предметов (задача 3).
3. Острова и страны через 180-й меридиан (Мальдивы, Фиджи, Россия): ожидается ровно 1 000 мест и нерастянутый контур (задача 5).
4. Нет WebGPU, нет и WebGL 2 или видеокарта сбросилась: ожидается WebGL 2, а в худшем случае понятное сообщение, а не пустой экран (задача 6).
5. Окно изменили или вкладку свернули посреди полёта: ожидается продолжение с того же места без скачка (задача 9).

## Файлы

```
sostav/
  pipeline/                 Python, запускается один раз
    groups.py               22 группы, код HS → группа
    ingest.py               CSV BACI → data/work/flows.parquet
    composition.py          состав стран, раздача предметов
    geo.py                  ячейки планеты и места страны
    pick.py                 выбор стран для сцен, отчёт о сверке
    build.py                запуск всего, запись web/public/data
    tests/
  models/                   build_models.py, check_models.mjs, goods/<id>.py
  web/
    src/engine/renderer.ts  выбор WebGPU / WebGL 2, ошибки
    src/engine/stage.ts     свет, фон, тени
    src/data/load.ts        чтение двоичных файлов
    src/world/goods.ts      инстансинг предметов
    src/world/motion.ts     чистые функции движения
    src/shot/camera.ts      кривая камеры
    src/shot/shot.ts        сборка полёта из u
    src/main.ts
    public/data, public/models
    tests/                  Vitest и Playwright
  data/raw, data/work       не в git
  reports/                  отчёты этапов
```

---

### Task 1: Проект и группы товаров

**Files:** Create `.gitignore`, `pyproject.toml`, `pipeline/groups.py`; Test `pipeline/tests/test_groups.py`

**Interfaces — Produces:** `GROUPS: tuple[Group, ...]` (`Group(id: str, ru: str, en: str)`, порядок ниже и есть номер группы 0–21); `group_of(hs6: str) -> int`, на строке не из 6 цифр бросает `ValueError`.

Таблица. Сначала проверяются первые 4 цифры, потом первые 2:

| № | id | По 2 цифрам | По 4 цифрам | Предмет |
|---|---|---|---|---|
| 0 | cotton | 50–60, 63 | | стянутая кипа хлопка |
| 1 | clothing | 41–43, 61, 62, 64–67 | | кроссовка |
| 2 | oil | 27 | | стальная бочка |
| 3 | gas | | 2705, 2711 | шаровой газгольдер |
| 4 | coal | | 2701–2704, 2706–2708 | колотые куски угля |
| 5 | steel | 72, 73 | 2601, 2602, 2610 | рулон стали |
| 6 | copper | 74 | 2603 | бухта медного провода |
| 7 | metals | 26, 75, 76, 78–83 | | пирамида алюминиевых чушек |
| 8 | gold | 71 | 2616 | слиток |
| 9 | grain | 10–12 | | сноп пшеницы |
| 10 | produce | 06–08 | | ящик фруктов |
| 11 | coffee | 09, 18 | | открытый мешок зёрен |
| 12 | meat | 01–05, 16 | | рыба на льду |
| 13 | food | 13–15, 17, 19–24 | | бутылка масла |
| 14 | wood | 44–49 | | связка брёвен |
| 15 | chemicals | 28, 29, 31–38 | 2503, 2510 | канистра |
| 16 | medicine | 30 | | банка с таблетками |
| 17 | plastics | 39, 40 | | шина |
| 18 | machines | 84, 90, 91 | | редуктор с шестернёй |
| 19 | electronics | 85 | 8471, 8473 | микросхема |
| 20 | transport | 86–89 | | легковая машина |
| 21 | other | 25, 68–70, 92–99 | 2716 | закрытый контейнер |

- [ ] **Step 1:** `git init` в `sostav/`; `.gitignore`: `data/raw/`, `data/work/`, `node_modules/`, `web/dist/`, `.venv/`, `*.blend1`. `uv init --bare`, пакет `pipeline` подключить через hatchling (`[build-system]`, `packages = ["pipeline"]`), чтобы работал запуск `uv run python -I -m pipeline.build`. Затем `uv add duckdb h3 shapely pyshp numpy` и `uv add --dev pytest`.
- [ ] **Step 2: тест**

```python
@pytest.mark.parametrize("hs,gid", [("520100","cotton"),("270900","oil"),("271121","gas"),
    ("270112","coal"),("260300","copper"),("740311","copper"),("260111","steel"),("710812","gold"),
    ("100190","grain"),("010121","meat"),("847130","electronics"),("841112","machines"),
    ("271600","other"),("870323","transport"),("251010","chemicals"),("252329","other")])
def test_known_codes(hs, gid): assert GROUPS[group_of(hs)].id == gid

def test_every_chapter_has_a_group():
    for ch in range(1, 100):
        if ch != 77: assert 0 <= group_of(f"{ch:02d}9999") < 22   # глава 77 зарезервирована

@pytest.mark.parametrize("bad", ["10121", "", "abcdef", "2709"])
def test_rejects_malformed(bad):
    with pytest.raises(ValueError): group_of(bad)
```

- [ ] **Step 3:** `uv run pytest pipeline/tests/test_groups.py` → FAIL. Реализовать по таблице. Повторить → PASS.
- [ ] **Step 4:** Commit `add goods groups`.

### Task 2: Загрузка BACI

**Files:** Create `pipeline/ingest.py`; Test `pipeline/tests/test_ingest.py`, `pipeline/tests/fixtures/baci/` (3 маленьких CSV в формате BACI)

**Interfaces — Consumes:** `group_of`. **Produces:** `ingest(raw_dir: Path, out: Path) -> None`, пишет Parquet `flows(year int, i int, j int, hs4 varchar, grp int, v double)`, `v` в тысячах долларов; `countries(raw_dir) -> dict[int, tuple[str, str]]`: код BACI → (iso3, имя).

- [ ] **Step 1: скачать** после разрешения автора, каждый источник в свою новую папку: `https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS92_V202601.zip`; `WPP2024_TotalPopulationBySex.csv.gz` (17 МБ, population.un.org); `ne_50m_admin_0_countries.zip` и `ne_10m_admin_0_disputed_areas.zip` (1 МБ, naciscdn.org). Проверить: размер архива BACI ровно 2 417 732 497 байт, `unzip -t` без ошибок. Прочитать readme и условия WPP, записать лицензии в `reports/sources.md`. Нет Тайваня в WPP → остановиться и сообщить автору.
- [ ] **Step 2: тест** на фикстуре: два года, коды `010121`, `270900`, `847130`, страна 490

```python
def test_leading_zero_survives(flows): assert ("0101",) in flows.query("select distinct hs4 from flows").fetchall()
def test_totals_preserved(flows, raw_total): assert flows.query("select sum(v) from flows").fetchone()[0] == pytest.approx(raw_total)
def test_code_490_is_kept(flows): assert flows.query("select count(*) from flows where i=490").fetchone()[0] > 0
```

- [ ] **Step 3:** FAIL → реализовать через DuckDB: `read_csv` с явным `types={'k':'VARCHAR'}`, код группы через временную таблицу всех встреченных `k`. Один год за раз, чтобы не занимать память. → PASS.
- [ ] **Step 4:** запустить на полном архиве в фоне. Сверить: 30 лет; по каждому году сумма `v` в Parquet и в CSV расходится меньше чем на 0,1%.
- [ ] **Step 5:** Commit `ingest BACI trade flows`.

### Task 3: Состав стран

**Files:** Create `pipeline/composition.py`; Test `pipeline/tests/test_composition.py`

**Interfaces — Produces:** `allocate(values: Sequence[float], n: int) -> list[int]` (метод наибольшего остатка, ничья решается меньшим номером); `composition(flows: Path) -> np.ndarray` формы `[2, 30, N, 22]`, млн долларов, ось 0: 0 = продаёт, 1 = покупает; `country_index(flows: Path) -> list[int]` возвращает коды BACI по возрастанию и задаёт порядок N.

- [ ] **Step 1: тест**

```python
def test_exact_sum(): assert sum(allocate([1,1,1], 1000)) == 1000
def test_largest_remainder(): assert allocate([50,30,20], 10) == [5,3,2]
def test_tie_prefers_first(): assert allocate([1,1], 1) == [1,0]
def test_no_exports_is_empty(): assert allocate([0,0,0], 1000) == [0,0,0]
def test_world_sells_what_it_buys(comp): assert np.allclose(comp[0].sum((1,2)), comp[1].sum((1,2)), rtol=1e-6)
def test_no_nan(comp): assert np.isfinite(comp).all()
```

- [ ] **Step 2:** FAIL → реализовать → PASS.
- [ ] **Step 3:** Commit `compute country composition`.

### Task 4: Сверка и выбор стран

**Files:** Create `pipeline/pick.py`, `reports/stage-1.md`; Test `pipeline/tests/test_pick.py`

**Interfaces — Produces:** `single_good(comp, year, min_share=0.7) -> list[(country, group, share)]` по убыванию доли; `biggest_shift(comp, population, min_pop=10_000_000, top=5)`, где сдвиг равен половине суммы модулей изменений долей 1995 → 2024.

- [ ] **Step 1: тест** на составленной вручную матрице: страна с долей 0,69 не попадает, с 0,70 попадает; сдвиг от `[1,0]` к `[0,1]` равен 1,0; страна с населением 9,9 млн не попадает.
- [ ] **Step 2:** FAIL → реализовать → PASS.
- [ ] **Step 3:** записать `reports/stage-1.md`: суммы по годам; 10 стран (Узбекистан, Казахстан, Россия, Китай, Германия, США, Саудовская Аравия, Чили, Вьетнам, Бангладеш) с тремя главными группами; рядом данные OEC или Atlas of Economic Complexity, прочитанные на их сайте, с объяснением каждого расхождения больше 5 процентных пунктов; кандидаты в сцены 1–2 и 4; список объединённых в базе стран.
- [ ] **Step 4:** выбрать страну для пробы: доля одной группы от 70%, нет войны, товар хорош вблизи (блеск, фактура, узнаваемый силуэт). Записать причину.
- [ ] **Step 5:** Commit `verify data and pick intro countries`. **Показать отчёт автору.**

### Task 5: География и файлы для браузера

**Files:** Create `pipeline/geo.py`, `pipeline/build.py`; Test `pipeline/tests/test_geo.py`, `pipeline/tests/test_build.py`

**Interfaces — Produces:**
- `land_cells(res: int) -> list[Cell]`, `Cell(lat, lon, country: int, status)`; status: 0 = данные есть, 1 = нет данных, 2 = спорная территория. Внутри страны ячейки идут вдоль кривой Гильберта: подряд идущие группы образуют пятна.
- `slots(shape, n=1000) -> np.ndarray [n, 2]`: равновеликая проекция Ламберта с центром в стране, шестиугольная сетка, наибольшая сторона приведена к диапазону −1…1. Шаг сетки ищется делением пополам до первого числа мест ≥ n, лишние убираются с самого края. Порядок тоже по Гильберту.
- `write_cells(path, cells)`, `read_cells(path) -> list[Cell]`, `shape(iso3)` (контур из Natural Earth).
- Файлы в `web/public/data/`: `meta.json` (страны: индекс, iso3, ru, en, население, статус; группы; годы); `comp.bin` Float32 в порядке осей из задачи 3; `cells-4.bin` и `cells-3.bin`, по 6 байт на ячейку: `int16 lat*32767/90`, `int16 lon*32767/180`, `uint16 страна | статус<<14`; `slots/<iso3>.bin` Int16 ×2 ×1000. Порядок байтов little-endian.

- [ ] **Step 1: тест**

```python
@pytest.mark.parametrize("iso", ["UZB","SGP","MDV","FJI","RUS","CHL"])
def test_exactly_1000_slots(iso): assert slots(shape(iso)).shape == (1000, 2)
def test_antimeridian_not_stretched():
    s = slots(shape("FJI")); assert np.ptp(s[:,0]) / np.ptp(s[:,1]) < 3
def test_slots_are_evenly_spaced():
    d = nearest_distances(slots(shape("UZB"))); assert d.min() > 0.98 * np.median(d)
def test_every_country_has_a_cell(cells, meta): assert {c.country for c in cells if c.status == 0} == set(meta.with_data)
def test_no_antarctica(cells): assert min(c.lat for c in cells) > -60
def test_disputed_is_unassigned(cells): assert all(c.country == NO_COUNTRY for c in cells if c.status == 2)
def test_round_trip(tmp_path):
    write_cells(tmp_path / "c.bin", CELLS_3); got = read_cells(tmp_path / "c.bin")
    assert [(c.country, c.status) for c in got] == [(c.country, c.status) for c in CELLS_3]
    assert max(abs(a.lat - b.lat) + abs(a.lon - b.lon) for a, b in zip(got, CELLS_3)) < 0.01
```

- [ ] **Step 2:** FAIL → реализовать → PASS. `uv run python -I -m pipeline.build` создаёт все файлы.
- [ ] **Step 3:** проверить: `cells-4.bin` содержит 70 000–82 000 ячеек; сумма размеров `meta.json`, `cells-4.bin`, `comp.bin` до 2 МБ. Нарисовать ячейки и 6 стран в PNG в `reports/`, посмотреть глазами.
- [ ] **Step 4:** Commit `build cells, slots and web data`.

### Task 6: Сцена на двух видеодвижках

**Files:** Create `web/` (Vite, шаблон vanilla-ts), `web/src/engine/renderer.ts`, `web/src/engine/stage.ts`, `web/src/data/load.ts`; Test `web/tests/load.test.ts`, `web/tests/render.spec.ts`

**Interfaces — Produces:**
- `createRenderer(canvas, opts: {forceWebGL?: boolean}): Promise<{renderer: WebGPURenderer, backend: 'webgpu' | 'webgl2'}>`; при неудаче бросает `NoGraphicsError`. Параметр адреса `?gl=webgl` включает `forceWebGL`.
- `createStage(renderer): {scene, setQuality(q: 0 | 1 | 2)}`: один направленный источник с мягкой тенью, карта окружения CC0, фон `#0E5A5E` как отправная точка.
- `loadMeta()`, `loadComp()`, `loadCells(res: 3 | 4)`, `loadSlots(iso3)`.

- [ ] **Step 1: тест** `load.test.ts` читает настоящие файлы задачи 5: число стран совпадает с `meta.json`, у выбранной страны сумма групп больше нуля, координаты в допустимых пределах.
- [ ] **Step 2: тест** `render.spec.ts` в Chrome: с `?gl=webgl` и без него в кадре больше 50 разных цветов и нет ошибок в консоли; при отключённых обоих движках (подмена `navigator.gpu` и `getContext`) виден текст «Этому браузеру не хватает 3D»; после вызова `forceContextLoss` сцена через 3 с снова рисуется.
- [ ] **Step 3:** FAIL → реализовать → `npx vitest run` и `npx playwright test` → PASS.
- [ ] **Step 4:** Commit `add renderer with WebGL 2 fallback`.

### Task 7: Четыре модели

**Files:** Create `models/build_models.py`, `models/goods/<id>.py` ×4, `models/check_models.mjs`; Output `web/public/models/<id>.glb`

**Какие четыре:** товар выбранной страны, главные товары двух её соседей по кадру и `other` (контейнер). Если соседи дают ту же группу, взять следующую по доле.

**Interfaces — Produces:** в каждом GLB узлы `lod0`, `lod1`, `lod2` (до 15 000, 800, 20 треугольников). Начало координат в центре основания, ось Y вверх, предмет помещается в шестиугольник радиуса 1, высота до 1,2. Каждый `goods/<id>.py` даёт `build() -> dict[str, bpy.types.Object]`.

- [ ] **Step 1:** написать `check_models.mjs`: через `@gltf-transform/core` проверить имена узлов, пределы треугольников, габариты, наличие нормалей и UV, размер файла до 600 КБ. Запуск без моделей → FAIL.
- [ ] **Step 2:** построить модели: `"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P models/build_models.py`. Перед работой загрузить навыки `blender-hardsurface-modeling`, `blender-pbr-materials`, `blender-export-pipelines`. Фаски настоящего размера; следы использования там, где предмет трут и бьют; у `lod2` цвет и затенение запечены в вершины.
- [ ] **Step 3:** сжать `gltf-transform optimize` (Meshopt, KTX2). `check_models.mjs` → PASS.
- [ ] **Step 4:** для каждой модели снять 3 кадра: крупно, под углом, чёрный силуэт. Сравнить с фотографиями настоящего предмета. Не узнаётся по силуэту → переделать.
- [ ] **Step 5:** Commit `add first four goods models`.

### Task 8: Поле предметов

**Files:** Create `web/src/world/motion.ts`, `web/src/world/goods.ts`; Test `web/tests/motion.test.ts`

**Interfaces — Produces:**
- `waveDelay(distance: number, maxDistance: number, spread: number): number`
- `itemProgress(t: number, delay: number, duration: number): number`: 0…1, плавный разгон короче торможения.
- `class GoodsField { constructor(models, capacity); setStates(from: ItemState, to: ItemState); uniforms: {t, origin} }`; `ItemState = {position: Float32Array, normal: Float32Array, scale: Float32Array, group: Uint8Array}`.

Те же формулы повторены в TSL. Данные предмета лежат в `instancedBufferAttribute`, вычислительных шейдеров нет. На каждую группу один вызов отрисовки на уровень детализации. Поворот и износ берутся из хеша номера предмета, поэтому не мигают.

- [ ] **Step 1: тест**

```ts
test('ends exactly at target', () => { expect(itemProgress(1.8, 0.6, 1.2)).toBe(1); expect(itemProgress(0, 0, 1.2)).toBe(0) })
test('never overshoots or reverses', () => { let p = 0; for (let t = 0; t <= 2; t += 0.01) { const v = itemProgress(t, 0.3, 1.2); expect(v).toBeGreaterThanOrEqual(p); expect(v).toBeLessThanOrEqual(1); p = v } })
test('whole wave fits 1.8 s', () => expect(waveDelay(1, 1, 0.6) + 1.2).toBeLessThanOrEqual(1.8))
```

- [ ] **Step 2:** FAIL → реализовать → PASS.
- [ ] **Step 3:** страница `?view=country`: 1 000 предметов выбранной страны. Снимки WebGPU и WebGL 2 при `t` = 0; 0,5; 1 отличаются в среднем меньше чем на 3% яркости.
- [ ] **Step 4:** Commit `render instanced goods with stateless motion`.

### Task 9: Полёт

**Files:** Create `web/src/shot/camera.ts`, `web/src/shot/shot.ts`, `web/scripts/capture.mjs`; Test `web/tests/camera.test.ts`, `web/tests/shot.spec.ts`

**Interfaces — Produces:** `cameraAt(u: number, aspect: number): {position, target, fov, focus}`; `class Shot { seek(u: number): void }`. Адрес `?u=0.42` ставит неподвижный кадр. Прокрутка задаёт `u`, на экране он догоняет цель с затуханием, не зависящим от частоты кадров.

Масштаб: радиус планеты 100, поднятая страна около 60, предмет страны около 1,7, предмет планеты около 0,7. Расстояние камеры меняется по логарифму, поэтому отъезд кажется равномерным.

| u | Что происходит |
|---|---|
| 0,00–0,15 | один предмет на весь экран, медленный дрейф, малая глубина резкости |
| 0,15–0,50 | отъезд, открывается 1 000 предметов, фокус уходит на контур |
| 0,50–0,70 | страна опускается на своё место, предметы делятся на ячейки планеты |
| 0,70–1,00 | планета входит сбоку, крупно «Из чего сделаны страны» |

- [ ] **Step 1: тест** `camera.test.ts`, 2 000 точек по `u`, соотношения 16:9 и 9:19: нет `NaN`; горизонт ровный (крен < 0,01°); расстояние не убывает при `u` > 0,15; скачок направления между соседними точками < 0,5°; камера выше верха предметов.
- [ ] **Step 2: тест** `shot.spec.ts`: кадр `u=0.42` при приходе спереди и сзади совпадает; изменение окна на `u=0.5` не меняет `u`; после 5 с в скрытой вкладке первый кадр сдвигает `u` не больше чем на 0,02.
- [ ] **Step 3:** FAIL → реализовать → PASS.
- [ ] **Step 4:** заполнить планету: уровень 4, предметы `lod2`. Группы, для которых ещё нет модели, показать простой призмой **цвета их материала** и подписать это в отчёте. Высота: логарифм экспорта на жителя.
- [ ] **Step 5:** заголовок в HTML, шрифт Sofia Sans Extra Condensed из репозитория `google/fonts` (345 КБ, вырезать нужные знаки, WOFF2; проверить кириллицу, положить лицензию OFL рядом).
- [ ] **Step 6:** `capture.mjs` снимает 24 кадра и видео 60 кадров/с в `reports/shot/`. Просмотреть все кадры. Искать: проход сквозь предметы, мигание, пустые кадры, заметную подмену моделей, повторяющийся узор.
- [ ] **Step 7:** Commit `add continuous object-to-planet shot`.

### Task 10: Скорость

**Files:** Create `web/src/bench.ts`, `web/scripts/bench.mjs`, `reports/stage-2-perf.md`

- [ ] **Step 1:** страница `?bench=1` проходит полёт за 20 с и пишет в JSON видеокарту, движок, медиану и 95-й процентиль времени кадра.
- [ ] **Step 2:** замерить 1920×1080 на RX 9070 XT и на встроенной AMD Radeon, оба движка. **Проверить по названию карты в результате, что считала нужная.** Если браузер не переключается на встроенную, попросить автора выбрать её для Chrome в настройках графики Windows.
- [ ] **Step 3:** телефон автора: `npx vite --host`, открыть адрес с телефона в той же сети. По обычному `http` WebGPU недоступен, поэтому измеряется путь WebGL 2, то есть худший случай.
- [ ] **Step 4:** ниже предела → уступать строго в порядке проекта: тени на планете, затем сетка уровня 3. Повторить замер.
- [ ] **Step 5:** проверить размер загрузки по Global Constraints. Commit `measure look-test performance`.

### Task 11: Решение по виду

- [ ] **Step 1:** посмотреть кадры `u` = 0; 0,3; 0,6; 1 рядом с тремя свежими победителями Awwwards с 3D. Записать в `reports/stage-2.md`, где наш кадр слабее: свет, материалы, композиция, типографика, движение.
- [ ] **Step 2:** исправить всё найденное, переснять. Не больше трёх кругов. Осталась слабость → написать о ней прямо.
- [ ] **Step 3:** показать автору видео, живую страницу и отчёт. Вопрос один: вид остаётся или меняем. **Без «да» этап 3 не начинается.**

---

## Что закрыто этим планом, а что позже

| Раздел проекта | Где |
|---|---|
| Источники, группы, состав, сверка (5, 9, 10) | задачи 1–5 |
| Вид, модели, непрерывная камера (4, 6) | задачи 6–9, 11 |
| Скорость, телефон (9) | задача 10 |
| Остальные 18 моделей, выбор страны, время, «Покупает», потоки | план этапа 3 |
| Срезы HS4, «Что если», сравнение | план этапа 4 |
| Семь сцен вступления | план этапа 5 |
| Английский язык, доступность, таблица, «меньше движения» | план этапа 6 |
| Публикация | план этапа 7 |

При смене года переворачиваются только изменившиеся предметы: раскладка задачи 5 этого ещё не даёт, алгоритм входит в план этапа 3.
