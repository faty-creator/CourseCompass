"use strict";
// Aucune donnée n'est insérée avec innerHTML : tout passe par des nœuds texte.
const $ = (id) => document.getElementById(id);

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return node;
}

function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => ($("toast").hidden = true), 4000);
}

async function api(path, method = "GET", data) {
  const res = await fetch("/api/" + path, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) {
    toast(out.error || "Erreur " + res.status);
    throw new Error(out.error);
  }
  return out;
}

/* ============================================================
   TABLEAU MODERNE (remplace l'ancien table())
   ============================================================ */
function smartTable(head, rows, opts = {}) {
  const cols = opts.cols || `repeat(${head.length}, minmax(0, 1fr))`;
  const wrap = h("div", { class: "tbl-wrap" });

  wrap.append(
    h("div", { class: "tbl-head", style: `--cols:${cols}` },
      head.map((x) => h("span", {}, x)))
  );

  const bars = opts.bars || {};
  rows.forEach((r) => {
    const row = h("div", { class: "tbl-row", style: `--cols:${cols}` });
    r.forEach((cell, i) => {
      const c = h("div", { class: "tbl-cell", "data-label": head[i] });
      if (i === 0) c.classList.add("strong");

      const cellStr = String(cell);

      if (bars[i] != null && typeof cell === "number" && !Number.isNaN(cell)) {
        const max = bars[i] || 1;
        const pct = Math.max(0, Math.min(100, (cell / max) * 100));
        c.append(
          h("span", { class: "val" }, cell.toFixed(3)),
          h("div", { class: "bar b" + ((i % 3) + 1) }, h("i", { style: `width:${pct}%` }))
        );
      } else if (/^(oui|non)$/i.test(cellStr)) {
        c.append(h("span", {
          class: "badge " + (cellStr.toLowerCase() === "oui" ? "green" : "pink")
        }, cellStr));
      } else if (cellStr === "fixe" || cellStr === "adaptatif") {
        c.append(h("span", {
          class: "badge " + (cellStr === "fixe" ? "" : "orange")
        }, cellStr));
      } else {
        c.append(cellStr);
      }
      row.append(c);
    });
    wrap.append(row);
  });
  return wrap;
}