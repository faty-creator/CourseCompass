"use strict";
let meta;
const ANSWER = { yes: "oui", no: "non", skip: "peu importe" };

function chips(selected = []) {
  const box = h("div", { class: "chips" }, meta.questions.filter((q) => q.kind === "topic").map((q) =>
    h("label", {}, h("input", { type: "checkbox", value: q.id, checked: selected.includes(q.id) }), q.label.replace(/^(l'|le |la |les )/, ""))));
  box.values = () => [...box.querySelectorAll("input:checked")].map((i) => i.value);
  return box;
}
const levelSelect = (value) => h("select", {}, [["", "Indifférent"], ["U", "Undergraduate (licence)"], ["G", "Graduate (master / doctorat)"]]
  .map(([v, l]) => h("option", { value: v, selected: v === value }, l)));

// ---------- simulation et évaluation ----------
function paramInputs() {
  const make = (label, value, step) => {
    const i = h("input", { type: "number", value, step, min: 0 });
    return [h("label", {}, label, i), i];
  };
  const fields = {
    seed: make("Graine", 42, 1),
    max_questions: make("Questions max.", 10, 1),
    noise: make("Bruit (réponse inversée)", 0.05, 0.01),
    skip: make("« Je ne sais pas »", 0.05, 0.01)
  };
  const simulator = h("select", {},
    h("option", { value: "semantic" }, "Indépendant (sémantique)"),
    h("option", { value: "aligned" }, "Aligné sur le modèle"));
  const stop = h("select", {},
    h("option", { value: "" }, "Budget fixe"),
    h("option", { value: "1" }, "Arrêt adaptatif"));
  return {
    row: h("div", { class: "row" }, Object.values(fields).map((f) => f[0]),
      h("label", {}, "Simulateur", simulator), h("label", {}, "Arrêt", stop)),
    values: () => ({
      ...Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, +f[1].value])),
      simulator: simulator.value,
      adaptive: !!stop.value
    })
  };
}

// Utilise smartTable() de common.js (avec repli sur table() si jamais)
function table(head, rows, opts = {}) {
  if (typeof smartTable === "function") return smartTable(head, rows, opts);
  return h("div", { class: "scroll" }, h("table", {},
    h("tr", {}, head.map((x) => h("th", {}, x))),
    rows.map((r) => h("tr", {}, r.map((x) => h("td", {}, String(x)))))));
}

async function simView() {
  const list = await api("sim-profiles");
  const name = h("input", { placeholder: "Nom du faux utilisateur", maxlength: 40 });
  const interests = chips(), skills = chips(), level = levelSelect("");
  const prefs = meta.questions.map((q) => {
    const s = h("select", { "data-id": q.id }, [["", "—"], ["yes", "oui"], ["no", "non"], ["skip", "ne sait pas"]].map(([v, l]) => h("option", { value: v }, l)));
    return [h("label", {}, q.label, s), s];
  });
  let target = "";
  const chosen = h("span", { class: "muted" }, "Automatique (déduit des préférences)");
  const results = h("div", {});
  const found = h("div", { class: "row" });
  const search = h("input", {
    placeholder: "Chercher un cours cible (titre ou numéro)",
    oninput: async () => {
      if (search.value.length < 2) return;
      const hits = await api("courses?q=" + encodeURIComponent(search.value));
      found.replaceChildren(...hits.slice(0, 6).map((c) => h("button", {
        type: "button",
        onclick: () => {
          target = c.id;
          chosen.textContent = `${c.id} · ${c.name}`;
          found.replaceChildren();
        }
      }, `${c.id} ${c.name}`)));
    }
  });
  const params = paramInputs();

  async function runProfile(p) {
    results.replaceChildren(h("p", {}, "Simulation en cours…"));
    const runs = await api(`sim-profiles/${p.id}/run`, "POST", params.values());
    results.replaceChildren(h("div", { class: "card" },
      h("h3", {}, `${p.name} : cible ${runs[0].target} · ${runs[0].target_name}`),
      table(
        ["Stratégie", "Questions", "Rang de la cible", "Hit@5", "NDCG@5"],
        runs.map((r) => [
          meta.strategies[r.strategy],
          r.questions,
          r.rank,
          +r.hit5.toFixed(3),
          r.ndcg5.toFixed(3)
        ]),
        { cols: "1.5fr .8fr 1fr 1fr 1fr", bars: { 3: 1, 4: 1 } }
      ),
      runs.map((r) => h("details", {},
        h("summary", {}, "Dialogue · " + meta.strategies[r.strategy]),
        table(
          ["Question", "Réponse", "Rang", "Entropie"],
          r.transcript.map((t) => [t.question, ANSWER[t.answer], t.rank, t.entropy.toFixed(2)]),
          { cols: "2.2fr .8fr .6fr .8fr" }
        ),
        h("p", { class: "muted" }, "Top 5 : " + r.top5.map((c) => `${c.id} ${c.name}`).join(" | ")))))
    );
  }

  $("main").replaceChildren(
    h("div", { class: "card" },
      h("h2", {}, "Profils simulés"),
      params.row,
      list.length ? null : h("p", { class: "muted" }, "Créez un premier faux utilisateur ci-dessous."),
      list.map((p) => h("div", { class: "course row" },
        h("strong", { style: "flex:1" }, p.name),
        h("button", { class: "primary", onclick: () => runProfile(p) }, "Comparer les 4 stratégies"),
        h("button", {
          onclick: async () => {
            await api("sim-profiles/" + p.id, "DELETE", {});
            simView();
          }
        }, "Supprimer")))),
    results,
    h("div", { class: "card" },
      h("h3", {}, "Nouveau faux utilisateur"),
      name,
      h("h4", {}, "Intérêts déclarés"), interests,
      h("h4", {}, "Compétences"), skills,
      h("div", { class: "row" }, h("label", {}, "Niveau", level)),
      h("details", {},
        h("summary", {}, "Ses réponses aux questions (facultatif)"),
        h("p", { class: "muted" }, "Sans réponse définie (—), elle est déduite du cours cible."),
        h("div", { class: "row" }, prefs.map((x) => x[0]))),
      h("h4", {}, "Cours cible"), search, found, chosen,
      h("div", { class: "row" },
        h("button", {
          class: "primary",
          onclick: async () => {
            await api("sim-profiles", "POST", {
              name: name.value,
              interests: interests.values(),
              skills: skills.values(),
              level: level.value,
              target,
              preferences: Object.fromEntries(prefs.filter(([, s]) => s.value).map(([, s]) => [s.dataset.id, s.value]))
            });
            simView();
          }
        }, "Créer le profil"))))
  ;
}

const COLORS = { random: "#98a2b3", uncertainty: "#f79009", eig: "#6d5efc", eri: "#0f9d6b" };

function chart(results) {
  const NS = "http://www.w3.org/2000/svg", W = 720, H = 300, L = 45, B = 35;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

  const add = (tag, attrs, text) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text != null) n.textContent = text;
    svg.append(n);
  };
  const len = Math.max(...Object.values(results).map((r) => r.curve.length)) - 1;
  const x = (i) => L + (i * (W - L - 10)) / len;
  const y = (v) => 10 + (1 - v) * (H - B - 10);

  for (let v = 0; v <= 1; v += 0.25) {
    add("line", { x1: L, x2: W - 10, y1: y(v), y2: y(v), stroke: "#e4e7f0" });
    add("text", { x: 6, y: y(v) + 4, "font-size": 11, fill: "#6b7290" }, v.toFixed(2));
  }
  for (let i = 0; i <= len; i += len > 15 ? 2 : 1)
    add("text", { x: x(i), y: H - 18, "font-size": 11, "text-anchor": "middle", fill: "#6b7290" }, i);

  add("text", { x: W / 2, y: H - 3, "font-size": 12, "text-anchor": "middle", fill: "#6b7290" }, "Nombre de questions posées");

  for (const [s, r] of Object.entries(results))
    add("polyline", {
      points: r.curve.map((v, i) => `${x(i)},${y(v)}`).join(" "),
      fill: "none",
      stroke: COLORS[s],
      "stroke-width": 2.5,
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    });

  return svg;
}

function evalView() {
  const n = h("input", { type: "number", value: 100, min: 5, max: 500 });
  const source = h("select", {},
    h("option", { value: "random" }, "Profils aléatoires"),
    h("option", { value: "mine" }, "Mes profils simulés"));
  const params = paramInputs(), out = h("div", {});

  const go = h("button", {
    class: "primary",
    onclick: async () => {
      go.disabled = true;
      out.replaceChildren(h("p", {}, "Expérience en cours…"));
      try {
        const r = await api("evaluate", "POST", { ...params.values(), n: +n.value, source: source.value });
        const rows = Object.entries(r.results).map(([s, m]) => [
          meta.strategies[s],
          m.questions.toFixed(2),
          +m.hit5.toFixed(3),
          +m.ndcg5.toFixed(3),
          +m.recall10.toFixed(3),
          m.median_rank,
          m.ms_per_question.toFixed(2)
        ]);
        const csv = ["strategie,questions,hit5,ndcg5,recall10,rang_median,ms_par_question"]
          .concat(Object.entries(r.results).map(([s, m]) =>
            [s, m.questions, m.hit5, m.ndcg5, m.recall10, m.median_rank, m.ms_per_question].join(","))).join("\n");

        out.replaceChildren(h("div", { class: "card" },
          h("h3", {}, `Résultats sur ${r.n} profils (graine ${r.seed}, une seule graine : indicatif)`),
          table(
            ["Stratégie", "Questions", "Hit@5", "NDCG@5", "Recall@10", "Rang médian", "ms / question"],
            rows,
            { cols: "1.5fr .8fr 1fr 1fr 1fr .9fr .9fr", bars: { 2: 1, 3: 1, 4: 1 } }
          ),
          h("h3", {}, "Hit@5 selon le nombre de questions"),
          chart(r.results),
          h("p", {}, Object.keys(r.results).map((s) =>
            h("span", { style: `color:${COLORS[s]};margin-right:14px;font-weight:600` }, "● " + meta.strategies[s]))),
          h("a", {
            href: "data:text/csv;charset=utf-8," + encodeURIComponent(csv),
            download: "evaluation.csv"
          }, "Télécharger le CSV")));
      } catch {
        out.replaceChildren();
      } finally {
        go.disabled = false;
      }
    }
  }, "Lancer l'expérience");

  $("main").replaceChildren(
    h("div", { class: "card" },
      h("h2", {}, "Évaluation"),
      h("p", { class: "muted" }, "Mêmes profils, mêmes cibles et mêmes réponses pour les quatre stratégies."),
      h("div", { class: "row" },
        h("label", {}, "Source", source),
        h("label", {}, "Nombre (aléatoires)", n)),
      params.row, go),
    out
  );
}

function helpView() {
  const block = (title, ...lines) =>
    h("div", { class: "card" }, h("h3", {}, title), lines.map((l) => h("p", {}, l)));
  $("main").replaceChildren(
    block("1. Représentation des cours (Content-Based)", `Chaque cours (${meta.courses}) est décrit par ${meta.questions.length} caractéristiques f(c, q) entre 0 et 1.`),
    block("2. Moteur bayésien (engine.py)", "P(oui | c, q) = 0,1 + 0,8 × f(c, q), puis p'(c) ∝ p(c) × P(réponse | c, q)."),
    block("3. Politique de questions (policy.py)", "Random : au hasard. Uncertainty : P(oui) proche de 0,5.",
      "EIG : H(p) − Σ P(r) H(p | r). ERI : Σ P(r) M(p | r) − M(p), M = masse du top-5."),
    block("4. Politique d'arrêt (stopping.py)", "Budget toujours respecté. La règle et ses seuils sont choisis sur les graines de développement."),
    block("5. Couche conversationnelle (interpreter.py, llm.py)", "Elle comprend et reformule. Elle ne choisit ni les questions ni les cours.")
  );
}

const fmt = (x, d = 3) => `${x.mean.toFixed(d)} ± ${x.std.toFixed(d)}`;

async function resultsView() {
  const { experiment: e, nlu_rules: rules, nlu_llm: llmRes } = await api("research/results");
  if (!e) {
    return $("main").replaceChildren(h("div", { class: "card" }, "Aucun résultat : lancez python scripts/experiment.py"));
  }

  const sim = h("select", {},
    h("option", { value: "semantic" }, "Indépendant (sémantique)"),
    h("option", { value: "aligned" }, "Aligné sur le modèle"));
  const budget = h("select", {}, [5, 10, 15].map((b) => h("option", { value: b, selected: b === 10 }, b)));
  const out = h("div", {});

  const draw = () => {
    const pick = (x) => x.simulator === sim.value && x.budget === +budget.value;

    out.replaceChildren(
      h("h3", {}, "Mêmes profils, moyenne ± écart-type entre graines"),
      table(
        ["Stratégie", "Arrêt", "Questions", "Réduction %", "Hit@5", "NDCG@5", "Recall@10", "Taux d'arrêt", "ms / dialogue"],
        e.results.filter(pick).map((r) => [
          meta.strategies[r.strategy],
          r.stopping === "fixed" ? "fixe" : "adaptatif",
          fmt(r.questions, 2),
          r.turn_reduction_pct.toFixed(1),
          +r.hit5.mean.toFixed(3),
          +r.ndcg5.mean.toFixed(3),
          +r.recall10.mean.toFixed(3),
          +r.stopped_early.mean.toFixed(2),
          +r.ms_dialogue.mean.toFixed(1)
        ]),
        { cols: "1.5fr .8fr 1fr .9fr 1.1fr 1.1fr 1.1fr 1fr .9fr", bars: { 4: 1, 5: 1, 6: 1 } }
      ),

      h("h3", {}, "Questions nécessaires pour égaler le Hit@5 de Random avec tout le budget"),
      table(
        ["Stratégie", "Hit@5 de Random", "Questions", "Réduction %"],
        e.equal_quality.filter(pick).map((r) => [
          meta.strategies[r.strategy],
          r.random_hit5.toFixed(3),
          r.questions ?? "non atteint",
          r.reduction_pct == null ? "—" : r.reduction_pct.toFixed(0)
        ]),
        { cols: "1.8fr 1fr 1fr 1fr" }
      ),

      h("h3", {}, "Tests de Wilcoxon appariés par graine (correction de Holm), budget fixe, Hit@5"),
      table(
        ["Comparaison", "Différence", "p ajustée", "Significatif à 5 %"],
        e.tests.filter((t) => pick(t) && t.metric === "hit5").map((t) => [
          `${t.b} − ${t.a}`,
          t.b_minus_a.toFixed(3),
          t.p_holm.toFixed(3),
          t.p_holm < 0.05 ? "oui" : "non"
        ]),
        { cols: "2fr 1fr 1fr 1.2fr" }
      ),

      h("h3", {}, "La confiance du modèle est-elle fiable ?"),
      table(
        ["Masse du top-5", "Cas", "Hit@5 observé"],
        e.calibration.filter((c) => c.simulator === sim.value).map((c) =>
          [c.bin, c.n, c.hit5 == null ? "—" : +c.hit5.toFixed(3)]),
        { cols: "1.4fr .8fr 1.4fr", bars: { 2: 1 } }
      )
    );
  };

  sim.onchange = budget.onchange = draw;

  const nluRows = [rules, llmRes].filter(Boolean).map((r) => [
    r.provider,
    r.interpretation.n,
    r.interpretation.accuracy.toFixed(3),
    fmt(r.dialogues.turns, 2),
    fmt(r.dialogues.hit5),
    fmt(r.dialogues.ndcg5)
  ]);

  $("main").replaceChildren(
    h("div", { class: "card" },
      h("h2", {}, "Résultats des expériences"),
      h("p", { class: "muted" },
        `Politique choisie sur les graines de développement : ${meta.strategies[e.meta.policy]}. Arrêt : ${e.meta.rule.rule}. Test : ${e.meta.test_seeds.length} graines × ${e.meta.profiles_per_seed} profils.`),
      h("div", { class: "row" },
        h("label", {}, "Simulateur", sim),
        h("label", {}, "Budget", budget)),
      out),
    h("div", { class: "card" },
      h("h3", {}, "Règles contre LLM"),
      table(
        ["Interprète", "Phrases de test", "Exactitude", "Tours", "Hit@5", "NDCG@5"],
        nluRows,
        { cols: "1.3fr .9fr 1fr 1fr 1fr 1fr" }
      ),
      llmRes ? null : h("p", { class: "muted" }, "LLM non mesuré : lancez python scripts/compare_nlu.py --llm avec une clé."))
  );
  draw();
}

async function inspectView() {
  const list = await api("conversations"), out = h("div", {});

  const open = async (id) => {
    const d = await api("research/conversations/" + id);
    out.replaceChildren(h("div", { class: "card" },
      h("p", {}, `Politique : ${d.policy} · questions : ${d.questions} · entropie : ${d.entropy.toFixed(2)} bits · arrêt : ${d.stop_reason || "en cours"}`),
      h("p", { class: "muted" }, "Règle : " + JSON.stringify(d.stopping)),
      h("h3", {}, "Évolution"),
      table(["Tour", "Masse top-5", "Changement"],
        d.history.map((x, i) => [i, x.mass.toFixed(3), x.change.toFixed(3)]),
        { cols: ".6fr 1fr 1fr" }),
      h("h3", {}, "Questions candidates"),
      table(["Question", "Score", "P(oui)"],
        d.candidates.map((c) => [c.label, c.score.toFixed(4), c.p_yes.toFixed(2)]),
        { cols: "2.4fr .8fr .8fr" }),
      h("h3", {}, "Interprétations"),
      table(["Message", "Compris", "Par"],
        d.interpretations.map((x) => [x.text, x.answer ?? "—", x.source]),
        { cols: "2.2fr .8fr .8fr" }),
      h("h3", {}, "Classement"),
      table(["Cours", "Probabilité"],
        d.top.map((t) => [`${t.id} ${t.name}`, +t.p.toFixed(3)]),
        { cols: "2fr 1fr", bars: { 1: 1 } })
    ));
  };

  $("main").replaceChildren(
    h("div", { class: "card" },
      h("h2", {}, "Coulisses de mes conversations"),
      list.length
        ? list.map((c) => h("div", { class: "row" },
            h("span", { style: "flex:1" }, `${c.title} (${c.questions} q.)`),
            h("button", { onclick: () => open(c.id) }, "Inspecter")))
        : h("p", { class: "muted" }, "Aucune conversation.")),
    out
  );
}

function show(name) {
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === name));
  ({ results: resultsView, eval: evalView, sim: simView, inspect: inspectView, help: helpView })[name]();
}

(async () => {
  const base = await (await fetch("/api/meta")).json();
  const res = await fetch("/api/research/meta");
  if (!res.ok) {
    return $("main").replaceChildren(h("div", { class: "card" },
      "Connectez-vous d'abord sur ", h("a", { href: "/" }, "la page d'accueil"), "."));
  }
  meta = { ...base, ...(await res.json()) };
  $("nav").addEventListener("click", (e) => e.target.dataset.view && show(e.target.dataset.view));
  show("results");
})();