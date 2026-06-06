import { useState, useEffect, useRef, useCallback } from "react"

// ================================================================
//  Config
// ================================================================
const API = import.meta.env?.VITE_API_URL || "http://127.0.0.1:8000"

const STEPS = ["Carga", "Análisis", "Sanitización", "Verificación"]

const PROFILES = [
  {
    name: "Estricto",
    tag: "Máxima privacidad",
    icon: "\u2B22",
    color: "#f87171",
    desc: "Elimina prácticamente todos los metadatos. Solo conserva lo mínimo para que la imagen sea válida.",
    hint: "Recomendado para redes sociales y publicaciones abiertas.",
  },
  {
    name: "Equilibrado",
    tag: "Recomendado",
    icon: "\u25C8",
    color: "#38bdf8",
    desc: "Elimina datos sensibles (GPS, dispositivo, fechas) y conserva metadatos técnicos inocuos.",
    hint: "La mejor opción para la mayoría de usuarios.",
  },
  {
    name: "Conservador",
    tag: "Mínima intervención",
    icon: "\u25C7",
    color: "#a78bfa",
    desc: "Solo elimina información de alto riesgo. Conserva datos de dispositivo y captura.",
    hint: "Útil si necesitas preservar información técnica.",
  },
  {
    name: "Personalizado",
    tag: "Control total",
    icon: "\u25CE",
    color: "#fbbf24",
    desc: "Tú decides qué campos conservar y cuáles eliminar.",
    hint: "Selecciona manualmente cada metadato en el panel de análisis.",
  },
]

const SENS = {
  Alto:  { color: "#f87171", bg: "rgba(248,113,113,.12)", border: "rgba(248,113,113,.35)", label: "Sensible" },
  Medio: { color: "#fbbf24", bg: "rgba(251,191,36,.10)",  border: "rgba(251,191,36,.32)",  label: "Contextual" },
  Bajo:  { color: "#34d399", bg: "rgba(52,211,153,.10)",  border: "rgba(52,211,153,.30)",  label: "Tecnico" },
}

const CATEGORY_ICONS = {
  "Localizacion": "\u2295",
  "Dispositivo":  "\u25A3",
  "Captura":      "\u25C9",
  "Edicion":      "\u229E",
  "Otros":        "\u00B7",
}

const CATEGORY_ORDER = ["Localizacion", "Dispositivo", "Captura", "Edicion", "Otros"]

// Etiquetas visibles con tilde. Las claves internas se mantienen sin acento
// para coincidir exactamente con las categorias que envia el backend.
const CATEGORY_LABELS = {
  "Localizacion": "Localización",
  "Dispositivo":  "Dispositivo",
  "Captura":      "Captura",
  "Edicion":      "Edición",
  "Otros":        "Otros",
}

function categoryLabel(cat) {
  return CATEGORY_LABELS[cat] || cat
}

// ================================================================
//  Helpers
// ================================================================
function getRiskLevel(score) {
  if (score === null || score === undefined) {
    return { level: "\u2014", color: "#64748b", desc: "Sube una imagen para iniciar el análisis." }
  }
  if (score <= 35) {
    return { level: "Alto", color: "#f87171", desc: "La imagen contiene metadatos con impacto relevante sobre la privacidad." }
  }
  if (score <= 65) {
    return { level: "Medio", color: "#fbbf24", desc: "Se han detectado metadatos que pueden revelar información contextual." }
  }
  return { level: "Bajo", color: "#34d399", desc: "Exposición reducida. Recomendamos igualmente descargar la versión sanitizada." }
}

// ================================================================
//  Sub-componentes
// ================================================================

function Noise() {
  return (
    <svg
      style={{ position: "fixed", inset: 0, width: "100%", height: "100%", opacity: 0.025, pointerEvents: "none", zIndex: 1 }}
      aria-hidden="true"
    >
      <filter id="metaprivacy-noise">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="4" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter="url(#metaprivacy-noise)" />
    </svg>
  )
}

function AnimatedScore({ value, color }) {
  const [displayed, setDisplayed] = useState(0)
  const circumference = 2 * Math.PI * 54

  useEffect(() => {
    if (value === null || value === undefined) {
      setDisplayed(0)
      return
    }
    let raf
    const target = value
    const duration = 900
    const startTime = performance.now()
    const animate = (now) => {
      const elapsed = now - startTime
      const progress = Math.min(elapsed / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplayed(Math.round(eased * target))
      if (progress < 1) raf = requestAnimationFrame(animate)
    }
    raf = requestAnimationFrame(animate)
    return () => raf && cancelAnimationFrame(raf)
  }, [value])

  const dashOffset = circumference - (displayed / 100) * circumference

  return (
    <div style={{ position: "relative", width: 136, height: 136, flexShrink: 0 }}>
      <svg width={136} height={136} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={68} cy={68} r={54} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth={10} />
        <circle
          cx={68} cy={68} r={54} fill="none"
          stroke={color} strokeWidth={10}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
        />
      </svg>
      <div style={{
        position: "absolute", inset: 0,
        display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center",
      }}>
        <span style={{ fontSize: 32, fontWeight: 900, color: "#fff", letterSpacing: "-1.5px", fontFamily: "'DM Mono', ui-monospace, monospace" }}>
          {value === null || value === undefined ? "\u2014" : displayed}
        </span>
        {value !== null && value !== undefined && (
          <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700, marginTop: -2 }}>/ 100</span>
        )}
      </div>
    </div>
  )
}

function Toast({ message, type, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4000)
    return () => clearTimeout(t)
  }, [onClose])

  const colors = { error: "#f87171", success: "#34d399", info: "#38bdf8" }
  const c = colors[type] || colors.info

  return (
    <div style={{
      position: "fixed", bottom: 28, left: "50%", transform: "translateX(-50%)",
      background: "rgba(15,23,42,.96)", border: `1px solid ${c}`,
      borderRadius: 16, padding: "14px 22px", color: "#fff",
      boxShadow: `0 8px 40px rgba(0,0,0,.5), 0 0 0 1px ${c}22`,
      zIndex: 9999, fontSize: 14, fontWeight: 600,
      backdropFilter: "blur(20px)",
      WebkitBackdropFilter: "blur(20px)",
      display: "flex", alignItems: "center", gap: 12, maxWidth: 420,
      animation: "mpToastIn .25s cubic-bezier(.16,1,.3,1)",
    }}>
      <span style={{ color: c, fontSize: 18 }}>
        {type === "error" ? "\u2715" : type === "success" ? "\u2713" : "\u2139"}
      </span>
      <span style={{ flex: 1 }}>{message}</span>
      <button
        onClick={onClose}
        style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer", fontSize: 16, padding: 0 }}
        aria-label="Cerrar"
      >
        {"\u2715"}
      </button>
    </div>
  )
}

function UploadZone({ onFile, file, preview }) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)

  const handleDrop = useCallback((e) => {
    e.preventDefault()
    setDragging(false)
    const f = e.dataTransfer.files[0]
    if (f) onFile(f)
  }, [onFile])

  const borderColor = dragging
    ? "#38bdf8"
    : file
    ? "rgba(56,189,248,.4)"
    : "rgba(255,255,255,.14)"

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      style={{
        border: `2px dashed ${borderColor}`,
        borderRadius: 24,
        padding: preview ? 0 : "48px 24px",
        cursor: "pointer",
        textAlign: "center",
        background: dragging ? "rgba(56,189,248,.06)" : "rgba(15,23,42,.5)",
        transition: "all .2s",
        overflow: "hidden",
        minHeight: 220,
        position: "relative",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.tif,.tiff,.heic,.heif,image/*"
        style={{ display: "none" }}
        onChange={(e) => { if (e.target.files[0]) onFile(e.target.files[0]) }}
      />

      {preview ? (
        <>
          <img src={preview} alt="preview" style={{ width: "100%", height: 240, objectFit: "cover", display: "block" }} />
          <div style={{
            position: "absolute", inset: 0,
            background: "linear-gradient(to top, rgba(3,7,18,.85) 0%, transparent 60%)",
            display: "flex", alignItems: "flex-end", padding: "16px 20px",
            pointerEvents: "none",
          }}>
            <span style={{ color: "#94a3b8", fontSize: 13 }}>
              {file.name} {"\u00B7"} {(file.size / 1024 / 1024).toFixed(2)} MB
            </span>
          </div>
        </>
      ) : (
        <div>
          <div style={{
            width: 64, height: 64, borderRadius: 20, margin: "0 auto 18px",
            background: "linear-gradient(135deg, rgba(37,99,235,.6), rgba(6,182,212,.4))",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 28, boxShadow: "0 0 40px rgba(6,182,212,.2)",
          }}>{"\u2301"}</div>
          <p style={{ color: "#fff", fontWeight: 700, margin: "0 0 8px", fontSize: 16 }}>
            Arrastra una imagen o haz clic para seleccionar
          </p>
          <p style={{ color: "#64748b", fontSize: 13, margin: 0 }}>
            JPEG {"\u00B7"} PNG {"\u00B7"} TIFF {"\u00B7"} HEIC {"\u00B7"} máx. 20 MB
          </p>
        </div>
      )}
    </div>
  )
}

function MetadataCard({ fieldKey, info, selected, onToggle, showToggle }) {
  const cfg = SENS[info.sensitivity] || SENS.Bajo
  const catIcon = CATEGORY_ICONS[info.category] || "\u00B7"

  return (
    <div
      onClick={showToggle ? onToggle : undefined}
      style={{
        background: "rgba(15,23,42,.72)",
        border: `1px solid ${selected ? cfg.border : "rgba(255,255,255,.08)"}`,
        borderRadius: 18,
        padding: "18px 20px",
        backdropFilter: "blur(18px)",
        WebkitBackdropFilter: "blur(18px)",
        transition: "border-color .18s, box-shadow .18s",
        boxShadow: selected ? `0 0 28px ${cfg.bg}` : "none",
        cursor: showToggle ? "pointer" : "default",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10, gap: 10 }}>
        <div>
          <span style={{ color: "#64748b", fontSize: 11, marginRight: 6 }}>{catIcon}</span>
          <span style={{ color: "#fff", fontWeight: 750, fontSize: 14 }}>{fieldKey}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{
            background: cfg.bg, border: `1px solid ${cfg.border}`,
            color: cfg.color, borderRadius: 999, padding: "3px 10px",
            fontSize: 11, fontWeight: 800, whiteSpace: "nowrap",
          }}>
            {cfg.label}
          </span>
          {showToggle && (
            <div style={{
              width: 20, height: 20, borderRadius: 6,
              background: selected ? "#38bdf8" : "rgba(255,255,255,.08)",
              border: `1px solid ${selected ? "#38bdf8" : "rgba(255,255,255,.2)"}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 12, color: "#fff", flexShrink: 0,
              transition: "all .15s",
            }}>
              {selected ? "\u2713" : ""}
            </div>
          )}
        </div>
      </div>

      <div style={{
        fontFamily: "'DM Mono', ui-monospace, monospace", fontSize: 12,
        color: "#94a3b8", background: "rgba(0,0,0,.25)",
        borderRadius: 8, padding: "8px 12px", marginBottom: 10,
        wordBreak: "break-all", lineHeight: 1.6,
        maxHeight: 60, overflow: "hidden",
      }}>
        {info.value}
      </div>

      <p style={{ color: "#64748b", fontSize: 12, margin: 0, lineHeight: 1.6 }}>
        {info.explanation}
      </p>
    </div>
  )
}

function CategorySection({ category, fields, customKeep, onToggle, showToggles }) {
  const [open, setOpen] = useState(true)
  const icon = CATEGORY_ICONS[category] || "\u00B7"
  const highCount = fields.filter((f) => f.sensitivity === "Alto").length

  return (
    <div style={{ marginBottom: 28 }}>
      <button
        onClick={() => setOpen((o) => !o)}
        style={{
          display: "flex", alignItems: "center", gap: 12,
          background: "none", border: "none", cursor: "pointer",
          width: "100%", textAlign: "left", marginBottom: 14, padding: "8px 0",
          fontFamily: "inherit",
        }}
      >
        <span style={{
          width: 36, height: 36, borderRadius: 12,
          background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.1)",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 16, color: "#94a3b8",
        }}>
          {icon}
        </span>
        <span style={{ color: "#fff", fontWeight: 800, fontSize: 16 }}>{categoryLabel(category)}</span>
        <span style={{
          background: "rgba(255,255,255,.06)", color: "#64748b",
          borderRadius: 999, padding: "2px 10px", fontSize: 12,
        }}>
          {fields.length}
        </span>
        {highCount > 0 && (
          <span style={{
            background: "rgba(248,113,113,.14)", color: "#f87171",
            border: "1px solid rgba(248,113,113,.3)",
            borderRadius: 999, padding: "2px 10px", fontSize: 11, fontWeight: 800,
          }}>
            {highCount} sensible{highCount > 1 ? "s" : ""}
          </span>
        )}
        <span style={{
          marginLeft: "auto", color: "#64748b", fontSize: 14,
          transition: "transform .2s",
          transform: open ? "rotate(180deg)" : "none",
          display: "inline-block",
        }}>
          {"\u25BE"}
        </span>
      </button>

      {open && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
          {fields.map((f) => (
            <MetadataCard
              key={f.key}
              fieldKey={f.key}
              info={f}
              selected={customKeep.includes(f.key)}
              onToggle={() => onToggle(f.key)}
              showToggle={showToggles}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ================================================================
//  App principal
// ================================================================
export default function App() {
  const [step, setStep] = useState(0)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState(null)

  const [analysis, setAnalysis] = useState(null)
  const [profile, setProfile] = useState("Equilibrado")
  const [customKeep, setCustomKeep] = useState([])
  const [sanitized, setSanitized] = useState(null)

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  const showToast = (message, type = "info") => setToast({ message, type })

  const handleFile = (f) => {
    if (preview) URL.revokeObjectURL(preview)
    setFile(f)
    setPreview(URL.createObjectURL(f))
    setAnalysis(null)
    setSanitized(null)
    setCustomKeep([])
    setStep(0)
  }

  const resetAll = () => {
    if (preview) URL.revokeObjectURL(preview)
    setStep(0)
    setFile(null)
    setPreview(null)
    setAnalysis(null)
    setSanitized(null)
    setCustomKeep([])
    setProfile("Equilibrado")
  }

  const toggleCustomField = (key) => {
    setCustomKeep((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    )
  }

  const handleAnalyze = async () => {
    if (!file) {
      showToast("Selecciona una imagen primero.", "error")
      return
    }
    setLoading(true)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch(`${API}/analyze`, { method: "POST", body: fd })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || "Error en el análisis.")
      }
      setAnalysis(data)
      setStep(1)
      showToast(`Análisis completado - ${data.stats.total} metadatos detectados.`, "success")
    } catch (e) {
      showToast(e.message || "No se pudo conectar con el servidor.", "error")
    } finally {
      setLoading(false)
    }
  }

  const handleSanitize = async () => {
    if (!analysis) return
    setLoading(true)
    try {
      const fd = new FormData()
      fd.append("session_id", analysis.session_id)
      fd.append("profile", profile)
      if (profile === "Personalizado") {
        fd.append("custom_keep", JSON.stringify(customKeep))
      }
      const res = await fetch(`${API}/sanitize`, { method: "POST", body: fd })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || "Error en la sanitización.")
      }
      setSanitized(data)
      setStep(3)
      showToast(`${data.removed_count} metadatos eliminados con perfil "${profile}".`, "success")
    } catch (e) {
      showToast(e.message || "No se pudo procesar la imagen.", "error")
    } finally {
      setLoading(false)
    }
  }

  const categoryEntries = analysis
    ? CATEGORY_ORDER
        .filter((cat) => analysis.by_category[cat])
        .map((cat) => ({ category: cat, fields: analysis.by_category[cat] }))
        .concat(
          Object.keys(analysis.by_category)
            .filter((cat) => !CATEGORY_ORDER.includes(cat))
            .map((cat) => ({ category: cat, fields: analysis.by_category[cat] }))
        )
    : []

  const risk = getRiskLevel(analysis?.privacy_score)

  return (
    <div style={S.root}>
      <Noise />

      <div style={{ ...S.orb, width: 800, height: 800, top: -350, left: -350, background: "radial-gradient(circle, rgba(37,99,235,.28) 0%, transparent 68%)" }} />
      <div style={{ ...S.orb, width: 600, height: 600, bottom: -250, right: -200, background: "radial-gradient(circle, rgba(6,182,212,.22) 0%, transparent 68%)" }} />
      <div style={{ ...S.orb, width: 480, height: 480, top: "30%", right: "15%", background: "radial-gradient(circle, rgba(139,92,246,.18) 0%, transparent 70%)" }} />

      <div style={S.grid} />

      <div style={S.shell}>
        <header style={S.header}>
          <div style={S.brand}>
            <div style={S.logo}>
              <svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                <path d="M12 2L4 7v5c0 5.25 3.4 10.15 8 11.35C17.6 22.15 21 17.25 21 12V7L12 2Z" stroke="#38bdf8" strokeWidth={1.5} fill="rgba(56,189,248,.15)" />
                <path d="M9 12l2 2 4-4" stroke="#38bdf8" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <div style={S.brandName}>MetaPrivacy</div>
              <div style={S.brandSub}>Metadata Privacy Platform</div>
            </div>
          </div>

          <div style={S.wizard} className="mp-wizard-desktop">
            {STEPS.map((label, i) => (
              <div key={label} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{
                  display: "flex", alignItems: "center", gap: 8,
                  opacity: i > step ? 0.35 : 1,
                  transition: "opacity .3s",
                }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: 9,
                    background: i < step
                      ? "rgba(52,211,153,.2)"
                      : i === step
                      ? "rgba(56,189,248,.2)"
                      : "rgba(255,255,255,.05)",
                    border: `1px solid ${
                      i < step
                        ? "rgba(52,211,153,.5)"
                        : i === step
                        ? "rgba(56,189,248,.6)"
                        : "rgba(255,255,255,.1)"
                    }`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 11, fontWeight: 900,
                    color: i < step ? "#34d399" : i === step ? "#38bdf8" : "#64748b",
                    fontFamily: "'DM Mono', ui-monospace, monospace",
                  }}>
                    {i < step ? "\u2713" : String(i + 1).padStart(2, "0")}
                  </div>
                  <span style={{ fontSize: 13, fontWeight: 700, color: i === step ? "#fff" : "#64748b" }}>
                    {label}
                  </span>
                </div>
                {i < STEPS.length - 1 && (
                  <div style={{ width: 24, height: 1, background: i < step ? "rgba(52,211,153,.4)" : "rgba(255,255,255,.08)", margin: "0 4px" }} />
                )}
              </div>
            ))}
          </div>
        </header>

        {step === 0 && (
          <section style={S.heroGrid} className="mp-hero">
            <div>
              <div style={S.eyebrow}>
                <span style={S.eyebrowDot} />
                EXIF {"\u00B7"} XMP {"\u00B7"} IPTC {"\u00B7"} privacidad digital
              </div>

              <h1 style={S.h1}>
                Controla lo que<br />
                <span style={{ color: "#38bdf8" }}>tus imágenes</span><br />
                revelan de ti.
              </h1>

              <p style={S.heroText}>
                MetaPrivacy detecta metadatos ocultos, estima su riesgo para tu privacidad
                y genera una versión limpia lista para compartir.
              </p>

              <div style={S.heroFeatures}>
                {[
                  ["\u2295", "Localización GPS"],
                  ["\u25A3", "Dispositivo y modelo"],
                  ["\u25C9", "Fecha y hora exactas"],
                  ["\u229E", "Software de edición"],
                ].map(([icon, label]) => (
                  <div key={label} style={S.feature}>
                    <span style={S.featureIcon}>{icon}</span>
                    <span style={{ color: "#94a3b8", fontSize: 13 }}>{label}</span>
                  </div>
                ))}
              </div>

              <button
                onClick={handleAnalyze}
                disabled={loading || !file}
                style={{
                  ...S.btnPrimary,
                  opacity: !file ? 0.4 : 1,
                  cursor: !file ? "not-allowed" : "pointer",
                }}
              >
                {loading ? (
                  <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={S.spinner} />
                    Analizando...
                  </span>
                ) : (
                  "Iniciar análisis \u2192"
                )}
              </button>

              <div style={S.progressBar}>
                {STEPS.map((label, i) => (
                  <div key={label} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: 1 }}>
                    <div style={{
                      height: 3, width: "100%",
                      background: i <= step ? "linear-gradient(90deg, #2563eb, #38bdf8)" : "rgba(255,255,255,.08)",
                      borderRadius: 999, transition: "background .4s",
                    }} />
                    <span style={{ fontSize: 11, color: i === step ? "#94a3b8" : "#334155", fontWeight: 700 }}>{label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <UploadZone onFile={handleFile} file={file} preview={preview} />

              {!file && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 16 }}>
                  {[
                    { icon: "\uD83D\uDD0E", title: "Extracción", desc: "EXIF, XMP e IPTC" },
                    { icon: "\uD83D\uDEE1", title: "Sanitización", desc: "4 perfiles de limpieza" },
                    { icon: "\uD83E\uDDE0", title: "Clasificación", desc: "Alto / Medio / Bajo" },
                    { icon: "\u2713", title: "Verificación", desc: "Antes/después" },
                  ].map((card) => (
                    <div key={card.title} style={S.featureCard}>
                      <span style={{ fontSize: 18 }}>{card.icon}</span>
                      <div>
                        <div style={{ color: "#fff", fontWeight: 750, fontSize: 13 }}>{card.title}</div>
                        <div style={{ color: "#64748b", fontSize: 12 }}>{card.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {step === 1 && analysis && (
          <div style={S.stepSection}>
            <div style={S.stepNav}>
              <button onClick={() => setStep(0)} style={S.btnGhost}>{"\u2190"} Nueva imagen</button>
              <div style={S.stepTitle}>Análisis de metadatos</div>
            </div>

            <div style={S.dashRow} className="mp-dash">
              <div style={S.scoreCard}>
                <div style={{ display: "flex", gap: 28, alignItems: "center", flexWrap: "wrap" }}>
                  <AnimatedScore value={analysis.privacy_score} color={risk.color} />
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                      <span style={{
                        background: `${risk.color}22`, border: `1px solid ${risk.color}55`,
                        color: risk.color, borderRadius: 999, padding: "4px 14px",
                        fontSize: 12, fontWeight: 900,
                      }}>
                        Riesgo {risk.level}
                      </span>
                    </div>
                    <h2 style={{ color: "#fff", margin: "0 0 8px", fontSize: 20, fontWeight: 800 }}>
                      Evaluación de privacidad
                    </h2>
                    <p style={{ color: "#64748b", margin: 0, fontSize: 14, lineHeight: 1.7 }}>
                      {risk.desc}
                    </p>
                  </div>
                </div>

                {analysis.stats.has_gps && (
                  <div style={{
                    marginTop: 18, padding: "12px 16px", borderRadius: 12,
                    background: "rgba(248,113,113,.08)", border: "1px solid rgba(248,113,113,.3)",
                    display: "flex", gap: 10, alignItems: "flex-start",
                  }}>
                    <span style={{ color: "#f87171", fontSize: 16, marginTop: 1 }}>{"\u26A0"}</span>
                    <div>
                      <div style={{ color: "#f87171", fontWeight: 800, fontSize: 13, marginBottom: 3 }}>
                        Coordenadas GPS detectadas
                      </div>
                      <div style={{ color: "#94a3b8", fontSize: 12, lineHeight: 1.6 }}>
                        Esta imagen contiene datos de localización exacta. Se recomienda eliminarlos antes de compartir en entornos públicos.
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: "grid", gap: 14 }}>
                {[
                  { n: analysis.stats.total,       label: "Metadatos detectados", color: "#38bdf8" },
                  { n: analysis.stats.high_risk,   label: "Campos de alto riesgo", color: "#f87171" },
                  { n: analysis.stats.medium_risk, label: "Campos contextuales",   color: "#fbbf24" },
                  { n: analysis.stats.low_risk,    label: "Datos técnicos",         color: "#34d399" },
                ].map(({ n, label, color }) => (
                  <div key={label} style={S.statCard}>
                    <span style={{ fontSize: 32, fontWeight: 900, color, fontFamily: "'DM Mono', ui-monospace, monospace" }}>{n}</span>
                    <span style={{ color: "#64748b", fontSize: 12, fontWeight: 700, marginTop: 2 }}>{label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div style={S.sectionHeader}>
              <h2 style={S.h2}>Metadatos identificados</h2>
              <p style={S.subtext}>Organizados por categoría. Clasificación de sensibilidad y explicación contextual.</p>
            </div>

            {categoryEntries.map(({ category, fields }) => (
              <CategorySection
                key={category}
                category={category}
                fields={fields}
                customKeep={customKeep}
                onToggle={toggleCustomField}
                showToggles={false}
              />
            ))}

            <div style={S.ctaBar}>
              <div>
                <div style={{ color: "#fff", fontWeight: 800, fontSize: 17, marginBottom: 4 }}>
                  Continuar con la sanitización
                </div>
                <div style={{ color: "#64748b", fontSize: 13 }}>
                  Elige un perfil de limpieza y genera la imagen procesada.
                </div>
              </div>
              <button onClick={() => setStep(2)} style={S.btnPrimary}>
                Seleccionar perfil {"\u2192"}
              </button>
            </div>
          </div>
        )}

        {step === 2 && analysis && (
          <div style={S.stepSection}>
            <div style={S.stepNav}>
              <button onClick={() => setStep(1)} style={S.btnGhost}>{"\u2190"} Volver al análisis</button>
              <div style={S.stepTitle}>Política de sanitización</div>
            </div>

            <p style={{ color: "#64748b", fontSize: 15, marginBottom: 32, maxWidth: 560 }}>
              Selecciona el nivel de privacidad que mejor se ajuste al contexto en que compartirás la imagen.
            </p>

            <div style={S.profileGrid} className="mp-profiles">
              {PROFILES.map((p) => (
                <button
                  key={p.name}
                  onClick={() => setProfile(p.name)}
                  style={{
                    ...S.profileCard,
                    borderColor: profile === p.name ? p.color : "rgba(255,255,255,.08)",
                    background: profile === p.name ? `${p.color}12` : "rgba(15,23,42,.6)",
                    boxShadow: profile === p.name ? `0 0 32px ${p.color}18` : "none",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                    <span style={{
                      width: 40, height: 40, borderRadius: 13,
                      background: `${p.color}18`, border: `1px solid ${p.color}44`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: 20, color: p.color,
                    }}>
                      {p.icon}
                    </span>
                    <span style={{
                      background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.1)",
                      color: "#94a3b8", borderRadius: 999, padding: "3px 10px", fontSize: 11, fontWeight: 700,
                    }}>
                      {p.tag}
                    </span>
                  </div>
                  <div style={{ color: "#fff", fontWeight: 800, fontSize: 15, marginBottom: 8 }}>{p.name}</div>
                  <p style={{ color: "#94a3b8", fontSize: 13, lineHeight: 1.6, margin: "0 0 10px" }}>{p.desc}</p>
                  <p style={{ color: "#64748b", fontSize: 12, margin: 0, lineHeight: 1.6, fontStyle: "italic" }}>{p.hint}</p>

                  {profile === p.name && (
                    <div style={{
                      marginTop: 14, padding: "6px 12px",
                      background: `${p.color}18`, border: `1px solid ${p.color}44`,
                      borderRadius: 8, color: p.color, fontSize: 12, fontWeight: 800,
                      display: "inline-block",
                    }}>
                      {"\u2713"} Seleccionado
                    </div>
                  )}
                </button>
              ))}
            </div>

            {profile === "Personalizado" && (
              <div style={{ marginTop: 36 }}>
                <div style={S.sectionHeader}>
                  <h2 style={S.h2}>Selección manual de metadatos</h2>
                  <p style={S.subtext}>
                    Marca los campos que deseas <strong style={{ color: "#38bdf8" }}>conservar</strong>.
                    Los no marcados serán eliminados.
                  </p>
                </div>
                <div style={{
                  padding: "12px 16px", borderRadius: 12,
                  background: "rgba(251,191,36,.08)", border: "1px solid rgba(251,191,36,.25)",
                  marginBottom: 28, display: "flex", gap: 10, alignItems: "center",
                }}>
                  <span style={{ color: "#fbbf24" }}>{"\u2139"}</span>
                  <span style={{ color: "#94a3b8", fontSize: 13 }}>
                    {customKeep.length} campo{customKeep.length !== 1 ? "s" : ""} marcado{customKeep.length !== 1 ? "s" : ""} para conservar.
                  </span>
                </div>
                {categoryEntries.map(({ category, fields }) => (
                  <CategorySection
                    key={category}
                    category={category}
                    fields={fields}
                    customKeep={customKeep}
                    onToggle={toggleCustomField}
                    showToggles={true}
                  />
                ))}
              </div>
            )}

            <div style={S.ctaBar}>
              <div>
                <div style={{ color: "#fff", fontWeight: 800, fontSize: 17, marginBottom: 4 }}>
                  Aplicar perfil: <span style={{ color: PROFILES.find((p) => p.name === profile)?.color }}>{profile}</span>
                </div>
                <div style={{ color: "#64748b", fontSize: 13 }}>
                  Se generará una imagen procesada sin modificar el archivo original.
                </div>
              </div>
              <button
                onClick={handleSanitize}
                disabled={loading}
                style={{ ...S.btnPrimary, opacity: loading ? 0.6 : 1 }}
              >
                {loading ? (
                  <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={S.spinner} />
                    Procesando...
                  </span>
                ) : (
                  "Sanitizar imagen \u2192"
                )}
              </button>
            </div>
          </div>
        )}

        {step === 3 && sanitized && analysis && (
          <div style={S.stepSection}>
            <div style={S.stepNav}>
              <button onClick={() => setStep(2)} style={S.btnGhost}>{"\u2190"} Cambiar perfil</button>
              <div style={S.stepTitle}>Verificación del resultado</div>
            </div>

            <div style={S.compareRow} className="mp-compare">
              <div style={S.compareCard}>
                <div style={{ color: "#64748b", fontSize: 12, fontWeight: 700, marginBottom: 12, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                  Imagen original
                </div>
                <AnimatedScore value={sanitized.original_score} color={getRiskLevel(sanitized.original_score).color} />
                <div style={{ marginTop: 12 }}>
                  <span style={{
                    background: `${getRiskLevel(sanitized.original_score).color}22`,
                    border: `1px solid ${getRiskLevel(sanitized.original_score).color}44`,
                    color: getRiskLevel(sanitized.original_score).color,
                    borderRadius: 999, padding: "4px 14px", fontSize: 12, fontWeight: 800,
                  }}>
                    Riesgo {getRiskLevel(sanitized.original_score).level}
                  </span>
                </div>
              </div>

              <div style={S.compareArrow}>
                <div style={{ width: 1, flex: 1, background: "rgba(255,255,255,.08)" }} />
                <div style={{
                  width: 44, height: 44, borderRadius: "50%",
                  background: "rgba(52,211,153,.12)", border: "1px solid rgba(52,211,153,.3)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "#34d399", fontSize: 18,
                }}>
                  {"\u2192"}
                </div>
                <div style={{ width: 1, flex: 1, background: "rgba(255,255,255,.08)" }} />
              </div>

              <div style={S.compareCard}>
                <div style={{ color: "#34d399", fontSize: 12, fontWeight: 700, marginBottom: 12, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                  Sanitizada {"\u00B7"} {sanitized.profile_applied}
                </div>
                <AnimatedScore value={sanitized.sanitized_score} color={getRiskLevel(sanitized.sanitized_score).color} />
                <div style={{ marginTop: 12 }}>
                  <span style={{
                    background: `${getRiskLevel(sanitized.sanitized_score).color}22`,
                    border: `1px solid ${getRiskLevel(sanitized.sanitized_score).color}44`,
                    color: getRiskLevel(sanitized.sanitized_score).color,
                    borderRadius: 999, padding: "4px 14px", fontSize: 12, fontWeight: 800,
                  }}>
                    Riesgo {getRiskLevel(sanitized.sanitized_score).level}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 36 }}>
              {[
                { label: `${sanitized.removed_count} eliminados`, color: "#34d399" },
                { label: `${sanitized.kept_count} conservados`, color: "#fbbf24" },
                { label: `Perfil: ${sanitized.profile_applied}`, color: "#38bdf8" },
              ].map((chip) => (
                <div key={chip.label} style={{
                  background: `${chip.color}12`, border: `1px solid ${chip.color}33`,
                  color: chip.color, borderRadius: 999, padding: "6px 16px",
                  fontSize: 13, fontWeight: 800,
                }}>
                  {chip.label}
                </div>
              ))}
            </div>

            <div style={S.sectionHeader}>
              <h2 style={S.h2}>Comparación detallada</h2>
              <p style={S.subtext}>Estado de cada metadato antes y después de la sanitización.</p>
            </div>

            <div style={S.table}>
              <div style={S.tableHead} className="mp-table-grid">
                <div>Metadato</div>
                <div>Categoría</div>
                <div>Sensibilidad</div>
                <div>Original</div>
                <div>Resultado</div>
              </div>
              {sanitized.verification.map((row) => {
                const cfg = SENS[row.sensitivity] || SENS.Bajo
                const isRemoved = row.status === "removed" && row.original === "Detectado"
                const catIcon = CATEGORY_ICONS[row.category] || "\u00B7"
                return (
                  <div key={row.key} style={S.tableRow} className="mp-table-grid">
                    <div style={{ color: "#fff", fontWeight: 700, fontFamily: "'DM Mono', ui-monospace, monospace", fontSize: 13, wordBreak: "break-word" }}>
                      {row.key}
                    </div>
                    <div style={{ color: "#64748b", fontSize: 13 }}>
                      {catIcon} {categoryLabel(row.category)}
                    </div>
                    <div>
                      <span style={{
                        background: cfg.bg, border: `1px solid ${cfg.border}`,
                        color: cfg.color, borderRadius: 999, padding: "2px 10px",
                        fontSize: 11, fontWeight: 800,
                      }}>
                        {cfg.label}
                      </span>
                    </div>
                    <div style={{ color: row.original === "Detectado" ? "#fbbf24" : "#475569", fontSize: 13, fontWeight: 700 }}>
                      {row.original}
                    </div>
                    <div style={{ color: isRemoved ? "#34d399" : "#fbbf24", fontSize: 13, fontWeight: 800 }}>
                      {isRemoved ? "\u2713 Eliminado" : "\u25CF Conservado"}
                    </div>
                  </div>
                )
              })}
            </div>

            <div style={S.downloadCard}>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{
                  width: 52, height: 52, borderRadius: 16,
                  background: "linear-gradient(135deg, rgba(22,163,74,.5), rgba(52,211,153,.3))",
                  border: "1px solid rgba(52,211,153,.4)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 24, flexShrink: 0,
                }}>
                  {"\u2193"}
                </div>
                <div>
                  <div style={{ color: "#fff", fontWeight: 800, fontSize: 17, marginBottom: 4 }}>Imagen sanitizada lista</div>
                  <div style={{ color: "#64748b", fontSize: 13 }}>
                    {sanitized.removed_count} metadatos eliminados {"\u00B7"} Perfil {sanitized.profile_applied}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <a href={`${API}/download/${sanitized.sanitized_filename}`} download style={S.btnDownload}>
                  Descargar imagen limpia
                </a>
                <button onClick={resetAll} style={S.btnGhost}>
                  Analizar otra imagen
                </button>
              </div>
            </div>

            <div style={S.privacyNote}>
              <svg width={16} height={16} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, marginTop: 2 }}>
                <path d="M12 2L4 7v5c0 5.25 3.4 10.15 8 11.35C17.6 22.15 21 17.25 21 12V7L12 2Z" stroke="#34d399" strokeWidth={1.5} fill="rgba(52,211,153,.1)" />
              </svg>
              <span>
                <strong style={{ color: "#34d399" }}>Tratamiento temporal:</strong>{" "}
                las imágenes procesadas se eliminan automáticamente del servidor tras la descarga.
                Ninguna imagen ni metadato se almacena de forma permanente.
              </span>
            </div>
          </div>
        )}
      </div>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html, body, #root { background: #030712; }
        body {
          font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
        }

        @keyframes mpToastIn {
          from { opacity: 0; transform: translateX(-50%) translateY(16px); }
          to   { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
        @keyframes mpSpin {
          to { transform: rotate(360deg); }
        }

        ::-webkit-scrollbar { width: 8px; height: 8px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(255,255,255,.1); border-radius: 999px; }
        ::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,.18); }

        button { font-family: inherit; }

        @media (max-width: 980px) {
          .mp-hero { grid-template-columns: 1fr !important; gap: 36px !important; }
          .mp-dash { grid-template-columns: 1fr !important; }
          .mp-profiles { grid-template-columns: repeat(2, 1fr) !important; }
          .mp-compare { grid-template-columns: 1fr !important; }
          .mp-compare > div:nth-child(2) { display: none !important; }
          .mp-wizard-desktop { display: none !important; }
          .mp-table-grid { grid-template-columns: 2fr 1fr 1fr !important; }
          .mp-table-grid > div:nth-child(4),
          .mp-table-grid > div:nth-child(5) { display: none !important; }
        }
        @media (max-width: 560px) {
          .mp-profiles { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  )
}

const S = {
  root: {
    minHeight: "100vh",
    background: "#030712",
    color: "#f8fafc",
    fontFamily: "'DM Sans', -apple-system, BlinkMacSystemFont, system-ui, sans-serif",
    position: "relative",
    overflowX: "hidden",
  },
  orb: {
    position: "fixed",
    borderRadius: "50%",
    filter: "blur(40px)",
    pointerEvents: "none",
    zIndex: 0,
  },
  grid: {
    position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none",
    backgroundImage:
      "linear-gradient(rgba(255,255,255,.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.025) 1px, transparent 1px)",
    backgroundSize: "60px 60px",
    maskImage: "linear-gradient(to bottom, black 0%, transparent 88%)",
    WebkitMaskImage: "linear-gradient(to bottom, black 0%, transparent 88%)",
  },
  shell: {
    position: "relative", zIndex: 2,
    maxWidth: 1600, margin: "0 auto",
    padding: "24px 28px 100px",
  },
  header: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    paddingBottom: 48,
    flexWrap: "wrap", gap: 20,
  },
  brand: { display: "flex", alignItems: "center", gap: 14 },
  logo: {
    width: 44, height: 44, borderRadius: 14,
    background: "linear-gradient(135deg, rgba(37,99,235,.8), rgba(6,182,212,.6))",
    display: "flex", alignItems: "center", justifyContent: "center",
    boxShadow: "0 0 30px rgba(37,99,235,.4)",
  },
  brandName: { fontSize: 20, fontWeight: 900, letterSpacing: "-0.5px", color: "#fff" },
  brandSub: { fontSize: 11, color: "#475569", fontWeight: 600, marginTop: 2 },
  wizard: {
    display: "flex", alignItems: "center", gap: 4,
    background: "rgba(15,23,42,.8)",
    backdropFilter: "blur(20px)",
    WebkitBackdropFilter: "blur(20px)",
    border: "1px solid rgba(255,255,255,.08)",
    borderRadius: 18,
    padding: "10px 18px",
  },
  heroGrid: {
    display: "grid", gridTemplateColumns: "1fr 1fr",
    gap: 60, alignItems: "center", marginBottom: 40,
  },
  eyebrow: {
    display: "inline-flex", alignItems: "center", gap: 8,
    padding: "8px 16px", borderRadius: 999,
    background: "rgba(56,189,248,.1)", border: "1px solid rgba(56,189,248,.25)",
    color: "#7dd3fc", fontSize: 12, fontWeight: 800, marginBottom: 24,
    letterSpacing: "0.04em",
  },
  eyebrowDot: {
    width: 7, height: 7, borderRadius: "50%",
    background: "#38bdf8", boxShadow: "0 0 8px #38bdf8",
  },
  h1: {
    fontSize: "clamp(36px, 5vw, 62px)",
    lineHeight: 1.06, letterSpacing: "-2.5px",
    color: "#fff", marginBottom: 20,
    fontWeight: 900,
  },
  heroText: {
    color: "#64748b", fontSize: 17, lineHeight: 1.75,
    marginBottom: 28, maxWidth: 480,
  },
  heroFeatures: { display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 32 },
  feature: {
    display: "flex", alignItems: "center", gap: 8,
    background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.08)",
    borderRadius: 10, padding: "7px 12px",
  },
  featureIcon: { color: "#38bdf8", fontSize: 14 },
  featureCard: {
    background: "rgba(15,23,42,.6)", border: "1px solid rgba(255,255,255,.07)",
    borderRadius: 16, padding: "14px 16px",
    display: "flex", alignItems: "flex-start", gap: 12,
  },
  progressBar: {
    display: "flex", gap: 8, marginTop: 32,
  },
  btnPrimary: {
    padding: "14px 28px", borderRadius: 14,
    background: "linear-gradient(135deg, #1d4ed8, #0891b2)",
    color: "#fff", fontWeight: 800, fontSize: 15,
    border: "none", cursor: "pointer",
    boxShadow: "0 0 32px rgba(29,78,216,.4), inset 0 1px 0 rgba(255,255,255,.15)",
    transition: "transform .15s, box-shadow .15s",
  },
  btnGhost: {
    padding: "12px 20px", borderRadius: 12,
    background: "rgba(255,255,255,.05)",
    border: "1px solid rgba(255,255,255,.1)",
    color: "#94a3b8", fontWeight: 700, fontSize: 14,
    cursor: "pointer",
    transition: "background .15s, color .15s",
  },
  btnDownload: {
    padding: "14px 26px", borderRadius: 14,
    background: "linear-gradient(135deg, #15803d, #16a34a)",
    color: "#fff", fontWeight: 800, fontSize: 15,
    textDecoration: "none",
    boxShadow: "0 0 28px rgba(22,163,74,.3)",
    display: "inline-block",
  },
  spinner: {
    width: 16, height: 16, borderRadius: "50%",
    border: "2px solid rgba(255,255,255,.2)",
    borderTopColor: "#fff",
    display: "inline-block",
    animation: "mpSpin .7s linear infinite",
  },
  stepSection: { paddingTop: 8 },
  stepNav: {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    marginBottom: 32, flexWrap: "wrap", gap: 12,
  },
  stepTitle: { fontSize: 28, fontWeight: 900, color: "#fff", letterSpacing: "-0.8px" },
  dashRow: {
    display: "grid", gridTemplateColumns: "1fr 220px",
    gap: 20, marginBottom: 48,
  },
  scoreCard: {
    background: "rgba(15,23,42,.75)", border: "1px solid rgba(255,255,255,.1)",
    borderRadius: 24, padding: "28px 32px",
    backdropFilter: "blur(20px)",
    WebkitBackdropFilter: "blur(20px)",
  },
  statCard: {
    background: "rgba(15,23,42,.75)", border: "1px solid rgba(255,255,255,.08)",
    borderRadius: 18, padding: "18px 20px",
    backdropFilter: "blur(20px)",
    WebkitBackdropFilter: "blur(20px)",
    display: "flex", flexDirection: "column",
  },
  sectionHeader: { marginBottom: 24 },
  h2: { fontSize: 24, fontWeight: 900, color: "#fff", letterSpacing: "-0.5px", marginBottom: 6 },
  subtext: { color: "#64748b", fontSize: 14, lineHeight: 1.6 },
  ctaBar: {
    marginTop: 40,
    display: "flex", justifyContent: "space-between", alignItems: "center",
    gap: 20, flexWrap: "wrap",
    background: "linear-gradient(135deg, rgba(37,99,235,.12), rgba(6,182,212,.08))",
    border: "1px solid rgba(56,189,248,.2)", borderRadius: 20, padding: "24px 28px",
  },
  profileGrid: {
    display: "grid", gridTemplateColumns: "repeat(4, 1fr)",
    gap: 16, marginBottom: 8,
  },
  profileCard: {
    border: "1px solid", borderRadius: 20, padding: "22px",
    textAlign: "left", cursor: "pointer",
    backdropFilter: "blur(18px)",
    WebkitBackdropFilter: "blur(18px)",
    transition: "border-color .2s, box-shadow .2s, background .2s",
    color: "#fff",
  },
  compareRow: {
    display: "grid", gridTemplateColumns: "1fr 56px 1fr",
    gap: 16, marginBottom: 32,
  },
  compareCard: {
    background: "rgba(15,23,42,.75)", border: "1px solid rgba(255,255,255,.1)",
    borderRadius: 22, padding: "26px",
    backdropFilter: "blur(20px)",
    WebkitBackdropFilter: "blur(20px)",
    display: "flex", flexDirection: "column", alignItems: "center",
  },
  compareArrow: {
    display: "flex", flexDirection: "column", alignItems: "center", gap: 8, color: "#64748b",
  },
  table: {
    background: "rgba(15,23,42,.75)", border: "1px solid rgba(255,255,255,.08)",
    borderRadius: 20, overflow: "hidden",
    backdropFilter: "blur(20px)",
    WebkitBackdropFilter: "blur(20px)",
    marginBottom: 28,
  },
  tableHead: {
    display: "grid", gridTemplateColumns: "2fr 1.2fr 1fr 1fr 1fr",
    background: "rgba(255,255,255,.05)", padding: "16px 22px",
    color: "#64748b", fontSize: 12, fontWeight: 800,
    textTransform: "uppercase", letterSpacing: "0.06em",
    gap: 12,
  },
  tableRow: {
    display: "grid", gridTemplateColumns: "2fr 1.2fr 1fr 1fr 1fr",
    padding: "14px 22px",
    borderTop: "1px solid rgba(255,255,255,.05)",
    alignItems: "center",
    gap: 12,
  },
  downloadCard: {
    marginTop: 32, padding: "24px 28px",
    background: "linear-gradient(135deg, rgba(22,163,74,.14), rgba(6,182,212,.08))",
    border: "1px solid rgba(52,211,153,.25)", borderRadius: 20,
    display: "flex", justifyContent: "space-between",
    alignItems: "center", gap: 20, flexWrap: "wrap",
  },
  privacyNote: {
    marginTop: 16, padding: "14px 18px",
    background: "rgba(15,23,42,.6)", border: "1px solid rgba(255,255,255,.06)",
    borderRadius: 14, display: "flex", gap: 10, alignItems: "flex-start",
    color: "#475569", fontSize: 13, lineHeight: 1.6,
  },
}
