import { useEffect, useMemo, useState } from "react";

type Tab = "cronograma" | "alimentacion" | "registro" | "resumen";

type WorkoutType =
  | "Funcional (fuerza)"
  | "Running suave"
  | "Funcional (metabólico)"
  | "Movilidad / caminata"
  | "Descanso";

type DayLog = {
  dateISO: string;
  workout: WorkoutType;
  workoutDone: boolean;

  nutrition: {
    desayuno: boolean;
    post: boolean;
    almuerzo: boolean;
    tarde: boolean;
    cena: boolean;
  };
  nutritionNote: string;

  waterMl: number;
  km: number | null;
  activeKcal: number | null;

  sleepHours: number | null;   // horas
  energy: number | null;       // 1-10
  effort: number | null;       // 1-10
  recovery: number | null;     // 1-10
  trainingLoad: number | null; // número

  notes: string;
};

const STORAGE_KEY = "fitness30d_app_v1";

const WEEK_TEMPLATE: WorkoutType[] = [
  "Funcional (fuerza)",
  "Running suave",
  "Funcional (metabólico)",
  "Movilidad / caminata",
  "Funcional (fuerza)",
  "Running suave",
  "Descanso",
];

function pad2(n: number) {
  return String(n).padStart(2, "0");
}
function toISODate(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function addDays(base: Date, days: number) {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}
function fmtHuman(iso: string) {
  const [y, m, dd] = iso.split("-").map(Number);
  const d = new Date(y, m - 1, dd);
  return new Intl.DateTimeFormat("es-CO", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(d);
}
function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function buildPlan(start: Date): DayLog[] {
  const out: DayLog[] = [];
  for (let i = 0; i < 30; i++) {
    const day = addDays(start, i);
    out.push({
      dateISO: toISODate(day),
      workout: WEEK_TEMPLATE[i % WEEK_TEMPLATE.length],
      workoutDone: false,
      nutrition: { desayuno: false, post: false, almuerzo: false, tarde: false, cena: false },
      nutritionNote: "",
      waterMl: 0,
      km: null,
      activeKcal: null,
      sleepHours: null,
      energy: null,
      effort: null,
      recovery: null,
      trainingLoad: null,
      notes: "",
    });
  }
  return out;
}

function loadState(): DayLog[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DayLog[];
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}
function saveState(days: DayLog[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(days));
}

function todayISO() {
  return toISODate(new Date());
}

function scoreSleep(hours: number | null) {
  if (hours === null) return null;
  if (hours >= 8) return 10;
  if (hours >= 7) return 8;
  if (hours >= 6) return 6;
  if (hours >= 5) return 4;
  return 2;
}

function computeFlags(d: DayLog) {
  const flags: { label: string; kind: "ok" | "warn" }[] = [];
  const sleepScore = scoreSleep(d.sleepHours);

  if (sleepScore !== null && sleepScore <= 4) flags.push({ label: "Sueño bajo", kind: "warn" });
  if (d.effort !== null && d.recovery !== null && d.effort >= 8 && d.recovery <= 4)
    flags.push({ label: "Duro + poco recuperado", kind: "warn" });
  if (d.energy !== null && d.energy <= 4) flags.push({ label: "Energía baja", kind: "warn" });
  if (d.workoutDone && d.waterMl < 1200) flags.push({ label: "Poca hidratación", kind: "warn" });

  if (flags.length === 0) flags.push({ label: "Buen balance", kind: "ok" });
  return flags;
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button className={"tab " + (active ? "active" : "")} onClick={onClick}>
      {children}
    </button>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>("cronograma");
  const [days, setDays] = useState<DayLog[]>(() => loadState() ?? buildPlan(new Date()));

  useEffect(() => saveState(days), [days]);

  const tISO = todayISO();
  const todayIdx = useMemo(() => days.findIndex((d) => d.dateISO === tISO), [days, tISO]);
  const [activeIdx, setActiveIdx] = useState<number>(() => (todayIdx >= 0 ? todayIdx : 0));

  useEffect(() => {
    if (todayIdx >= 0) setActiveIdx(todayIdx);
  }, [todayIdx]);

  const day = days[activeIdx];
  const waterGoal = 2500;
  const waterPct = clamp((day.waterMl / waterGoal) * 100, 0, 140);
  const flags = computeFlags(day);

  function updateDay(patch: Partial<DayLog>) {
    setDays((prev) => {
      const copy = [...prev];
      copy[activeIdx] = { ...copy[activeIdx], ...patch };
      return copy;
    });
  }

  function updateNutrition(key: keyof DayLog["nutrition"], val: boolean) {
    updateDay({ nutrition: { ...day.nutrition, [key]: val } });
  }

  function resetPlan() {
    const fresh = buildPlan(new Date());
    setDays(fresh);
    setTab("cronograma");
    setActiveIdx(0);
  }

  const summary = useMemo(() => {
    const done = days.filter((d) => d.workoutDone).length;
    const totalWater = days.reduce((a, d) => a + (d.waterMl || 0), 0);
    const totalKm = days.reduce((a, d) => a + (d.km || 0), 0);
    const totalKcal = days.reduce((a, d) => a + (d.activeKcal || 0), 0);

    const avg = (arr: (number | null)[]) => {
      const vals = arr.filter((v): v is number => typeof v === "number");
      if (!vals.length) return null;
      return vals.reduce((a, b) => a + b, 0) / vals.length;
    };

    return {
      done,
      totalWater,
      totalKm,
      totalKcal,
      avgSleep: avg(days.map((d) => d.sleepHours)),
      avgEnergy: avg(days.map((d) => d.energy)),
      avgEffort: avg(days.map((d) => d.effort)),
      avgRecovery: avg(days.map((d) => d.recovery)),
      avgLoad: avg(days.map((d) => d.trainingLoad)),
    };
  }, [days]);

  const insight = useMemo(() => {
    const lines: { label: string; kind: "ok" | "warn" }[] = [];

    if (summary.avgSleep !== null && summary.avgSleep < 6.5) {
      lines.push({ label: "Sueño promedio bajo: puede frenar recuperación.", kind: "warn" });
    } else if (summary.avgSleep !== null) {
      lines.push({ label: "Sueño promedio decente: buena base.", kind: "ok" });
    }

    if (summary.avgEffort !== null && summary.avgRecovery !== null) {
      if (summary.avgEffort >= 7 && summary.avgRecovery <= 5) {
        lines.push({ label: "Esfuerzo alto con recuperación baja: mete 1 día más suave.", kind: "warn" });
      } else {
        lines.push({ label: "Esfuerzo/recuperación razonable: sostenible.", kind: "ok" });
      }
    }

    const avgDailyWater = summary.totalWater / 30;
    if (avgDailyWater > 0 && avgDailyWater < 1500) {
      lines.push({ label: "Hidratación promedio baja: apunta a 2.0–2.5 L/día.", kind: "warn" });
    } else if (avgDailyWater >= 1500) {
      lines.push({ label: "Hidratación promedio OK.", kind: "ok" });
    }

    if (!lines.length) lines.push({ label: "Registra varios días para mejores conclusiones.", kind: "warn" });
    return lines;
  }, [summary]);

  return (
    <div className="container">
      <div className="topbar">
        <div className="brand">
          <div className="logo">30</div>
          <div>
            <h1 className="title">Fitness 30D</h1>
            <p className="subtitle">Cronograma • alimentación • registro Apple Watch • resumen</p>
          </div>
        </div>
        <div className="actions">
          <button className="btn ghost" onClick={resetPlan}>Reiniciar 30 días</button>
        </div>
      </div>

      <div className="tabs">
        <TabButton active={tab === "cronograma"} onClick={() => setTab("cronograma")}>🗓️ Cronograma</TabButton>
        <TabButton active={tab === "alimentacion"} onClick={() => setTab("alimentacion")}>🥗 Alimentación</TabButton>
        <TabButton active={tab === "registro"} onClick={() => setTab("registro")}>🧾 Registro</TabButton>
        <TabButton active={tab === "resumen"} onClick={() => setTab("resumen")}>📊 Resumen</TabButton>
      </div>

      <div className="grid">
        <div className="card">
          <div className="row space">
            <div>
              <div className="kicker">Día seleccionado</div>
              <h2 className="h2">
                Día {activeIdx + 1} · {fmtHuman(day.dateISO)}{" "}
                {day.dateISO === tISO ? <span className="badge primary">HOY</span> : null}
              </h2>
            </div>
            <span className="badge">{day.workout}</span>
          </div>

          <div className="row" style={{ marginTop: 10 }}>
            <button
              className={"btn " + (day.workoutDone ? "ok" : "primary")}
              onClick={() => updateDay({ workoutDone: !day.workoutDone })}
            >
              {day.workoutDone ? "✅ Entreno hecho" : "Marcar entreno como hecho"}
            </button>

            {flags.map((f, i) => (
              <span key={i} className={"badge " + (f.kind === "warn" ? "warn" : "ok")}>
                {f.label}
              </span>
            ))}
          </div>

          <div className="divider" />

          <div className="kicker">Selecciona otro día</div>
          <div className="list">
            {days.map((d, i) => (
              <div key={d.dateISO} className="item" onClick={() => setActiveIdx(i)}>
                <div className="meta">
                  <div className="title">
                    Día {i + 1} · {fmtHuman(d.dateISO)} {d.dateISO === tISO ? "· HOY" : ""}
                  </div>
                  <div className="sub">{d.workout}</div>
                </div>
                <div className="row">
                  {d.workoutDone ? <span className="badge ok">Hecho</span> : <span className="badge">Pendiente</span>}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          {tab === "cronograma" && (
            <>
              <div className="row space">
                <div>
                  <div className="kicker">Progreso</div>
                  <h2 className="h2">{summary.done}/30 entrenos marcados</h2>
                </div>
                <span className="badge primary">Sostenible</span>
              </div>

              <div className="divider" />

              <div className="kicker">Idea para hoy</div>
              <div className="item" style={{ cursor: "default" }}>
                <div className="meta">
                  <div className="title">{day.workout}</div>
                  <div className="sub">
                    {day.workout === "Funcional (fuerza)" && "Técnica + cargas moderadas, descansos controlados."}
                    {day.workout === "Funcional (metabólico)" && "Circuitos, pausa corta, ritmo estable."}
                    {day.workout === "Running suave" && "2–4 km cómodos, debes poder hablar."}
                    {day.workout === "Movilidad / caminata" && "Caminata + movilidad (cadera, tobillo, espalda)."}
                    {day.workout === "Descanso" && "Descanso real. Estiramiento suave opcional."}
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === "alimentacion" && (
            <>
              <div className="row space">
                <div>
                  <div className="kicker">Guía por momentos</div>
                  <h2 className="h2">Alimentación simple</h2>
                </div>
                <span className="badge">Checklist</span>
              </div>

              <div className="divider" />

              {(
                [
                  ["desayuno", "Desayuno", "Lácteo + granola (porción moderada) + huevos"],
                  ["post", "Post-entreno", "Carbohidrato útil + agua (y electrolitos si sudaste)"],
                  ["almuerzo", "Almuerzo", "Proteína + verduras + arroz porción pequeña"],
                  ["tarde", "Tarde", "Hidratación + snack limpio si hace falta"],
                  ["cena", "Cena", "Yogur griego + frutos secos (ligero)"],
                ] as const
              ).map(([key, title, desc]) => (
                <label key={key} className="item" style={{ cursor: "pointer" }}>
                  <div className="meta">
                    <div className="title">{title}</div>
                    <div className="sub">{desc}</div>
                  </div>
                  <div className="row">
                    <input
                      type="checkbox"
                      checked={day.nutrition[key]}
                      onChange={(e) => updateNutrition(key, e.target.checked)}
                    />
                  </div>
                </label>
              ))}

              <div className="divider" />
              <div className="kicker">Nota (opcional)</div>
              <textarea
                value={day.nutritionNote}
                onChange={(e) => updateDay({ nutritionNote: e.target.value })}
                placeholder="Ej: hoy tuve más hambre, ajusté porciones…"
              />
            </>
          )}

          {tab === "registro" && (
            <>
              <div className="row space">
                <div>
                  <div className="kicker">Registro (agua durante el día, lo demás en la noche)</div>
                  <h2 className="h2">Métricas del día</h2>
                </div>
                <span className="badge primary">Auto-guardado</span>
              </div>

              <div className="divider" />

              <div className="row space">
                <div>
                  <div className="kicker">Agua hoy</div>
                  <div className="row">
                    <span className="badge">{day.waterMl} ml</span>
                    <span className="small">Meta: 2500 ml</span>
                  </div>
                </div>
                <div style={{ minWidth: 220 }}>
                  <div className="progress">
                    <div style={{ width: `${clamp(waterPct, 0, 100)}%` }} />
                  </div>
                  <div className="small" style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
                    <span>{Math.round(waterPct)}%</span>
                    <span>{waterPct > 100 ? "🔥 Extra" : ""}</span>
                  </div>
                </div>
              </div>

              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn primary" onClick={() => updateDay({ waterMl: day.waterMl + 250 })}>+250 ml</button>
                <button className="btn primary" onClick={() => updateDay({ waterMl: day.waterMl + 500 })}>+500 ml</button>
                <button className="btn" onClick={() => updateDay({ waterMl: 0 })}>Reset agua</button>
              </div>

              <div className="divider" />

              <div className="grid2">
                <div>
                  <div className="kicker">Km recorridos</div>
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={day.km ?? ""}
                    onChange={(e) => updateDay({ km: e.target.value === "" ? null : Number(e.target.value) })}
                    placeholder="Ej: 2.0"
                  />
                </div>
                <div>
                  <div className="kicker">Kcal activas</div>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={day.activeKcal ?? ""}
                    onChange={(e) => updateDay({ activeKcal: e.target.value === "" ? null : Number(e.target.value) })}
                    placeholder="Ej: 441"
                  />
                </div>
              </div>

              <div className="divider" />

              <div className="grid2">
                <div>
                  <div className="kicker">Sueño (horas)</div>
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={day.sleepHours ?? ""}
                    onChange={(e) => updateDay({ sleepHours: e.target.value === "" ? null : Number(e.target.value) })}
                    placeholder="Ej: 7.2"
                  />
                </div>
                <div>
                  <div className="kicker">Energía (1–10)</div>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={day.energy ?? ""}
                    onChange={(e) => updateDay({ energy: e.target.value === "" ? null : Number(e.target.value) })}
                    placeholder="Ej: 7"
                  />
                </div>
                <div>
                  <div className="kicker">Esfuerzo (1–10)</div>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={day.effort ?? ""}
                    onChange={(e) => updateDay({ effort: e.target.value === "" ? null : Number(e.target.value) })}
                    placeholder="Ej: 8"
                  />
                </div>
                <div>
                  <div className="kicker">Recuperación (1–10)</div>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={day.recovery ?? ""}
                    onChange={(e) => updateDay({ recovery: e.target.value === "" ? null : Number(e.target.value) })}
                    placeholder="Ej: 6"
                  />
                </div>
                <div>
                  <div className="kicker">Carga de entrenamiento (número)</div>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={day.trainingLoad ?? ""}
                    onChange={(e) => updateDay({ trainingLoad: e.target.value === "" ? null : Number(e.target.value) })}
                    placeholder="Ej: 120"
                  />
                </div>
                <div>
                  <div className="kicker">Notas</div>
                  <input
                    value={day.notes}
                    onChange={(e) => updateDay({ notes: e.target.value })}
                    placeholder="Ej: piernas pesadas, hidratación ok…"
                  />
                </div>
              </div>
            </>
          )}

          {tab === "resumen" && (
            <>
              <div className="row space">
                <div>
                  <div className="kicker">Compilado automático</div>
                  <h2 className="h2">Tabla conclusiva</h2>
                </div>
                <span className="badge primary">Insights</span>
              </div>

              <div className="divider" />
              <div className="row" style={{ gap: 8 }}>
                {insight.map((x, i) => (
                  <span key={i} className={"badge " + (x.kind === "warn" ? "warn" : "ok")}>{x.label}</span>
                ))}
              </div>

              <div className="divider" />

              <table>
                <thead>
                  <tr>
                    <th>Día</th><th>Entreno</th><th>Agua</th><th>Km</th><th>Kcal</th>
                    <th>Sueño</th><th>Energía</th><th>Esfuerzo</th><th>Recup.</th><th>Carga</th><th>Conclusión</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((d, i) => {
                    const f = computeFlags(d);
                    const conclusion = f.filter(x => x.kind === "warn").map(x => x.label).join(" · ") || "OK";
                    return (
                      <tr key={d.dateISO}>
                        <td>{i + 1} · {fmtHuman(d.dateISO)}</td>
                        <td>{d.workout}{d.workoutDone ? " ✅" : ""}</td>
                        <td>{d.waterMl} ml</td>
                        <td>{d.km ?? "-"}</td>
                        <td>{d.activeKcal ?? "-"}</td>
                        <td>{d.sleepHours ?? "-"}</td>
                        <td>{d.energy ?? "-"}</td>
                        <td>{d.effort ?? "-"}</td>
                        <td>{d.recovery ?? "-"}</td>
                        <td>{d.trainingLoad ?? "-"}</td>
                        <td>{conclusion === "OK" ? <span className="badge ok">OK</span> : <span className="badge warn">{conclusion}</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
