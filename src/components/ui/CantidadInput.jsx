import { useEffect, useRef, useState } from "react";
import { ChevronUp, ChevronDown } from "lucide-react";
import { unidadAdmiteDecimales } from "../../utils/cantidad";

export default function CantidadInput({
  unidadMedida = "UN",
  value,
  onChange,
  maxDecimales = 2,
  disabled = false,
  permitirCero = false,
  max,
  placeholder,
  id,
  name,
  ariaLabel,
  className = "",
  onBlur,
}) {
  // Decimales según la unidad real (kg, g, L, etc.): solo "Unidad"/"UN" exige
  // entero, igual que valida el backend.
  const admiteDecimales = unidadAdmiteDecimales(unidadMedida);
  const maxDec = admiteDecimales ? Math.max(0, maxDecimales | 0) : 0;
  const maxNum = max === undefined || max === null || isNaN(Number(max)) ? null : Number(max);
  const hayMax = maxNum !== null && maxNum >= 0;

  const [text, setText] = useState("");
  const [error, setError] = useState(null);
  const textRef = useRef("");
  const focusedRef = useRef(false);
  // Fuerza un re-render cuando se rechaza un pegado inválido: el input es
  // controlado y necesita volver a sincronizar el DOM con `text`.
  const [, forceRender] = useState(0);

  const toText = (v) => {
    if (v === "" || v === null || v === undefined) return "";
    return String(v).replace(".", admiteDecimales ? "." : "").replace(",", ".");
  };

  useEffect(() => {
    if (!focusedRef.current) {
      const v = toText(value);
      if (v !== textRef.current) {
        textRef.current = v;
        setText(v);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const emit = (txt) => {
    const t = txt.trim();
    setText(txt);
    textRef.current = txt;

    if (admiteDecimales) {
      const norm = t.replace(",", ".").replace(/\s/g, "");
      if (norm === "" || isNaN(Number(norm))) {
        onChange(norm === "" ? "" : undefined);
        return;
      }
      onChange(norm);
    } else {
      if (t === "") {
        onChange("");
        return;
      }
      onChange(t);
    }
  };

  const textoValido = (txt) => {
    if (txt === "") return true;
    // UN: solo dígitos (los decimales llegan por pegado y rompen el stock).
    if (!admiteDecimales) return /^\d*$/.test(txt);
    // Unidad decimal: dígitos + un único separador + máximo de decimales permitidos.
    const norm = txt.replace(",", ".");
    if (!/^\d*\.?\d*$/.test(norm)) return false;
    const sep = norm.indexOf(".");
    return sep === -1 || norm.length - sep - 1 <= maxDec;
  };

  const mensajeInvalido = (txt) => {
    if (!admiteDecimales) return "La cantidad debe ser un número entero.";
    const norm = txt.replace(",", ".");
    if (/[^\d.,]/.test(txt) || (norm.match(/\./g) || []).length > 1) {
      return "Ingrese una cantidad válida.";
    }
    return `La cantidad no puede tener más de ${maxDecimales} decimales.`;
  };

  const excedeMax = (txt) => {
    if (!hayMax) return false;
    const norm = (txt ?? "").toString().trim().replace(",", ".");
    if (norm === "" || isNaN(Number(norm))) return false;
    return Number(norm) > maxNum;
  };

  const onKeyDown = (e) => {
    if (disabled) return;
    const isMod = e.ctrlKey || e.metaKey || e.altKey;
    if (isMod) return;
    const k = e.key;

    // navegación y edición permitidas
    if (
      ["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Home", "End", "Tab", "Enter"].includes(k)
    ) {
      if (k === "Enter") handleCommit();
      return;
    }

    if (!/^[\d.,]$/.test(k)) {
      e.preventDefault();
      return;
    }

    if (!admiteDecimales) {
      // UN: solo dígitos
      if (!/^\d$/.test(k)) {
        e.preventDefault();
        return;
      }
      if (hayMax) {
        const sel = e.target.selectionStart ?? textRef.current.length;
        const previo = textRef.current.slice(0, sel) + k + textRef.current.slice(e.target.selectionEnd ?? sel);
        if (excedeMax(previo)) {
          e.preventDefault();
          return;
        }
      }
      return;
    }

    // Unidad con decimales
    if (/^\d$/.test(k)) {
      // bloquear decimales extra considerando la selección
      const cur = textRef.current;
      const sel = e.target.selectionStart ?? cur.length;
      const fin = e.target.selectionEnd ?? sel;
      const replaced = cur.slice(0, sel) + k + cur.slice(fin);
      const sepIdx = replaced.search(/[.,]/);
      const decCount = sepIdx !== -1 ? replaced.slice(sepIdx + 1).length : 0;
      if (sepIdx !== -1 && decCount > maxDec) {
        e.preventDefault();
        return;
      }
      if (hayMax && excedeMax(replaced)) {
        e.preventDefault();
        return;
      }
      return;
    }

    if (k === "-") { e.preventDefault(); return; }
    if (k === "," || k === ".") {
      const cur = textRef.current;
      const sel = e.target.selectionStart ?? cur.length;
      const fin = e.target.selectionEnd ?? sel;
      const replaced = cur.slice(0, sel) + k + cur.slice(fin);
      const separadores = replaced.match(/[.,]/g) || [];
      if (separadores.length > 1) {
        e.preventDefault();
      }
    }
  };

  const resolveCommit = (txt) => {
    const t = (txt ?? "").toString().trim();
    if (t === "") return { error: null, emit: false };

    if (admiteDecimales) {
      const norm = t.replace(",", ".");
      const num = Number(norm);
      if (isNaN(num)) {
        return { error: "Ingrese una cantidad válida.", emit: false };
      }
      if (num < 0 || (num === 0 && !permitirCero)) {
        return { error: "La cantidad debe ser mayor que 0.", emit: false };
      }
      if (hayMax && num > maxNum) {
        return { error: `La cantidad no puede superar ${maxNum}.`, emit: false };
      }
      const dec = norm.split(".")[1] ? norm.split(".")[1].length : 0;
      if (maxDec > 0 && dec > maxDec) {
        return {
          error: `La cantidad no puede tener más de ${maxDecimales} decimales.`,
          emit: false,
        };
      }
      const redondeado = Number(num.toFixed(maxDec));
      return { error: null, emit: redondeado.toString() };
    }

    if (!/^\d+$/.test(t)) {
      return { error: "La cantidad debe ser un número entero.", emit: false };
    }
    const n = parseInt(t, 10);
    if (n < (permitirCero ? 0 : 1)) {
      return { error: "La cantidad no puede ser negativa.", emit: false };
    }
    if (hayMax && n > maxNum) {
      return { error: `La cantidad no puede superar ${maxNum}.`, emit: false };
    }
    return { error: null, emit: n.toString() };
  };

  const handleCommit = () => {
    const res = resolveCommit(textRef.current);
    setError(res.error);
    if (res.emit !== false) {
      const formatted = admiteDecimales ? res.emit : res.emit;
      onChange(admiteDecimales ? formatted : parseInt(formatted, 10));
      textRef.current = formatted;
      setText(formatted);
    }
  };

  const aplicarInt = (delta) => {
    if (disabled || admiteDecimales) return;
    const t = (textRef.current ?? "").toString().trim();
    const base = /^\d+$/.test(t) ? parseInt(t, 10) : (permitirCero ? 0 : 1);
    const floor = permitirCero ? 0 : 1;
    const n = Math.max(floor, base + delta);
    const tope = hayMax ? Math.min(n, maxNum) : n;
    const s = String(tope);
    textRef.current = s;
    setText(s);
    setError(null);
    onChange(tope);
  };

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <div className="relative flex items-center gap-1">
        <input
          type="text"
          inputMode={admiteDecimales ? "decimal" : "numeric"}
          autoComplete="off"
          id={id}
          name={name}
          aria-label={ariaLabel}
          aria-invalid={!!error}
          disabled={disabled}
          placeholder={placeholder}
          value={text}
          onFocus={() => (focusedRef.current = true)}
          onBlur={(e) => {
            focusedRef.current = false;
            handleCommit();
            onBlur?.(e);
          }}
          onChange={(e) => {
            if (!focusedRef.current) focusedRef.current = true;
            // El keydown ya bloquea letras/negativos, pero el pegado (o el
            // autocompletado) lo esquiva: se rechaza el valor completo para no
            // dejar estados intermedios inválidos (p. ej. "1.5" en unidades).
            const limpio = e.target.value.replace(/\s/g, "");
            if (!textoValido(limpio)) {
              setError(mensajeInvalido(limpio));
              forceRender((n) => n + 1);
              return;
            }
            // El tope también se aplica al pegado (el keydown solo lo cubre al tipear).
            if (excedeMax(limpio)) {
              setError(`La cantidad no puede superar ${maxNum}.`);
              forceRender((n) => n + 1);
              return;
            }
            setError(null);
            emit(limpio);
          }}
          onKeyDown={onKeyDown}
          className={`w-full bg-[var(--bg-subtle)] border rounded-none px-2 py-1 text-right text-sm font-mono text-[var(--text-1)] placeholder:text-[var(--text-4)] outline-none transition-colors focus:border-[var(--accent)] ${
            error ? "border-red-500/60" : "border-[var(--border)]"
          } ${!admiteDecimales ? "pr-7" : ""}`}
        />
        {!admiteDecimales && (
          <div className="absolute right-1 top-1/2 flex -translate-y-1/2 flex-col">
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled || (hayMax && Number(textRef.current) >= maxNum)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => aplicarInt(1)}
              aria-label="Aumentar cantidad"
              className="rounded-none p-0.5 leading-none text-[var(--text-3)] transition-colors hover:text-[var(--accent-text)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronUp className="h-3 w-3" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => aplicarInt(-1)}
              aria-label="Disminuir cantidad"
              className="rounded-none p-0.5 leading-none text-[var(--text-3)] transition-colors hover:text-[var(--accent-text)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronDown className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
      {error && (
        <p className="text-xs text-[var(--state-red)]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
