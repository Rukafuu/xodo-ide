import { invoke } from "@tauri-apps/api/core";
import { listen }  from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import * as monaco from "monaco-editor";
import { criarEditor, registrarLinguagem } from "./editor";

// ── Interfaces ────────────────────────────────────────────────────────────────

interface Tab {
  id: string;
  filename: string;
  filepath: string | null;
  modelo: monaco.editor.ITextModel;
  dirty: boolean;
}

interface EntradaArquivo {
  nome:    string;
  caminho: string;
  tipo:    "arquivo" | "pasta";
  filhos:  EntradaArquivo[];
}

interface Problema {
  mensagem: string;
  linha:    number | null;
  tipo:     "error" | "warning";
  fonte:    string;
}

// ── Estado global ─────────────────────────────────────────────────────────────

let tabs: Tab[] = [];
let tabAtiva: Tab | null = null;
let rodando = false;
let modeloAtual = "llama3";
let editor: monaco.editor.IStandaloneCodeEditor;
let autoSaveTimer: ReturnType<typeof setInterval> | null = null;
let problemas: Problema[] = [];
let debugDecorations: string[] = [];
let minimapAtivo = false;
let arquivosPlanos: string[] = []; // cache para command palette
let pastaAtual = ".";

// ── Elementos DOM ─────────────────────────────────────────────────────────────

const elOutput        = document.getElementById("output")!;
const elRunStatus     = document.getElementById("run-status")!;
const elFilename      = document.getElementById("filename")!;
const elModelBadge    = document.getElementById("model-badge")!;
const elStModel       = document.getElementById("st-model")!;
const elStCursor      = document.getElementById("st-cursor")!;
const btnRun      = document.getElementById("btn-run") as HTMLButtonElement;
const btnDebug    = document.getElementById("btn-debug") as HTMLButtonElement;
const btnNovaAba  = document.getElementById("btn-novo-arquivo") as HTMLButtonElement;
const btnLimpar       = document.getElementById("btn-limpar")      as HTMLButtonElement;
const btnChatSend     = document.getElementById("btn-chat-send")   as HTMLButtonElement;
const chatInput       = document.getElementById("chat-input")      as HTMLTextAreaElement;
const chatMessages    = document.getElementById("chat-messages")!;
const sidebar         = document.getElementById("sidebar")!;
const terminalPanel   = document.getElementById("terminal-panel")!;
const vDivider        = document.getElementById("v-divider")!;
const hDivider        = document.getElementById("h-divider")!;
const mainEl          = document.getElementById("main")!;
const workspace       = document.getElementById("workspace")!;
const tabsList        = document.getElementById("tabs-list")!;
const fileTree        = document.getElementById("file-tree")!;
const problemsPanel   = document.getElementById("problems-panel")!;
const problemsBadge   = document.getElementById("problems-badge")!;
const cmdOverlay      = document.getElementById("cmd-palette-overlay")!;
const cmdInput        = document.getElementById("cmd-palette-input") as HTMLInputElement;
const cmdResults      = document.getElementById("cmd-palette-results")!;
const contextMenu     = document.getElementById("context-menu")!;
const toastsEl        = document.getElementById("toasts")!;

// ── Gestão de Abas ────────────────────────────────────────────────────────────

let tabCounter = 0;

function novaAba(filename = "sem_titulo.xo", content = "", filepath: string | null = null): Tab {
  registrarLinguagem();
  const id = `tab-${++tabCounter}`;
  const modelo = monaco.editor.createModel(content, "xodo");
  const tab: Tab = { id, filename, filepath, modelo, dirty: false };
  tabs.push(tab);

  modelo.onDidChangeContent(() => {
    if (!tab.dirty) {
      tab.dirty = true;
      renderTabs();
    }
  });

  renderTabs();
  ativarAba(id);
  return tab;
}

function abrirArquivoEmAba(filepath: string, content: string) {
  const filename = filepath.split(/[\\\/]/).pop() ?? "arquivo.xo";

  const existente = tabs.find(t => t.filepath === filepath);
  if (existente) { ativarAba(existente.id); return; }

  if (tabAtiva && !tabAtiva.dirty && !tabAtiva.filepath && tabAtiva.modelo.getValue() === "") {
    tabAtiva.filepath = filepath;
    tabAtiva.filename = filename;
    tabAtiva.modelo.setValue(content);
    tabAtiva.dirty = false;
    renderTabs();
    atualizarFilename();
    return;
  }

  novaAba(filename, content, filepath);
}

function ativarAba(id: string) {
  const tab = tabs.find(t => t.id === id);
  if (!tab) return;
  tabAtiva = tab;
  if (editor) editor.setModel(tab.modelo);
  renderTabs();
  atualizarFilename();
}

function fecharAba(id: string) {
  const idx = tabs.findIndex(t => t.id === id);
  if (idx === -1) return;
  tabs[idx].modelo.dispose();
  tabs.splice(idx, 1);
  if (tabs.length === 0) { novaAba(); return; }
  if (tabAtiva?.id === id) {
    ativarAba(tabs[Math.min(idx, tabs.length - 1)].id);
  } else {
    renderTabs();
  }
}

function getFileIcon(filename: string, inline = false): string {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const sz = inline ? 14 : 16;

  const icons: Record<string, string> = {
    xo:   `<img src="/logo.png" width="${sz}" height="${sz}" style="object-fit: contain;" />`,
    json: `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="var(--yellow)" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><text x="6" y="19" font-size="8" fill="var(--yellow)" stroke="none">{ }</text></svg>`,
    md:   `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
    ts:   `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
    js:   `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
    css:  `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="var(--purple)" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
    html: `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="#f97316" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
    rs:   `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="#ea580c" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
    toml: `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
  };
  return icons[ext] ?? `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
}

function renderTabs() {
  tabsList.innerHTML = "";
  tabs.forEach(tab => {
    const el = document.createElement("div");
    el.className = "tab" + (tab.id === tabAtiva?.id ? " active" : "");
    el.dataset.tabId = tab.id;

    const iconWrap = document.createElement("span");
    iconWrap.className = "tab-file-icon";
    iconWrap.innerHTML = getFileIcon(tab.filename, true);

    const nameSpan = document.createElement("span");
    nameSpan.className = "tab-name";
    nameSpan.textContent = tab.filename;
    nameSpan.title = tab.filepath ?? tab.filename;

    const closeBtn = document.createElement("button");
    closeBtn.className = "tab-close";
    if (tab.dirty) {
      closeBtn.innerHTML = `<span class="tab-dirty">●</span>`;
      closeBtn.title = "Fechar (não salvo)";
    } else {
      closeBtn.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      closeBtn.title = "Fechar";
    }

    closeBtn.addEventListener("click", (e) => { e.stopPropagation(); fecharAba(tab.id); });
    el.appendChild(iconWrap);
    el.appendChild(nameSpan);
    el.appendChild(closeBtn);
    el.addEventListener("click", () => ativarAba(tab.id));
    tabsList.appendChild(el);
  });
}

function marcarLimpa(tab: Tab) {
  tab.dirty = false;
  renderTabs();
  atualizarFilename();
}

function atualizarFilename() {
  if (!tabAtiva) return;
  elFilename.textContent = tabAtiva.dirty ? tabAtiva.filename + " ●" : tabAtiva.filename;
  atualizarBreadcrumb();
}

function atualizarBreadcrumb() {
  const el = document.getElementById("breadcrumb");
  if (!el || !tabAtiva) return;
  if (tabAtiva.filepath) {
    const partes = tabAtiva.filepath.split(/[\\\/]/);
    el.innerHTML = partes.map((p, i) =>
      i === partes.length - 1
        ? `<span class="bc-active">${p}</span>`
        : `<span class="bc-seg">${p}</span><span class="bc-sep">›</span>`
    ).join("");
  } else {
    el.innerHTML = `<span class="bc-active">${tabAtiva.filename}</span>`;
  }
}

// ── Arquivo: abrir / salvar ───────────────────────────────────────────────────

async function abrirArquivo() {
  const filepath = await open({
    filters: [{ name: "Xodó", extensions: ["xo"] }],
    multiple: false,
  });
  if (!filepath) return;
  const content = await invoke<string>("ler_arquivo", { caminho: filepath as string });
  abrirArquivoEmAba(filepath as string, content);
}

async function salvarArquivo() {
  if (!tabAtiva) return;
  if (tabAtiva.filepath) {
    await invoke("salvar_arquivo", { caminho: tabAtiva.filepath, conteudo: tabAtiva.modelo.getValue() });
    marcarLimpa(tabAtiva);
    toast("Arquivo salvo", "success");
  } else {
    await salvarComoNova();
  }
}

async function salvarComoNova() {
  const filepath = await save({
    filters: [{ name: "Xodó", extensions: ["xo"] }],
    defaultPath: tabAtiva?.filename,
  });
  if (!filepath || !tabAtiva) return;
  await invoke("salvar_arquivo", { caminho: filepath as string, conteudo: tabAtiva.modelo.getValue() });
  tabAtiva.filepath = filepath as string;
  tabAtiva.filename = (filepath as string).split(/[\\\/]/).pop() ?? "arquivo.xo";
  marcarLimpa(tabAtiva);
  renderTabs();
  toast("Arquivo salvo como " + tabAtiva.filename, "success");
  carregarExplorer();
}

// ── File Explorer (árvore) ────────────────────────────────────────────────────

let pastaExpandida = new Set<string>();

async function carregarExplorer() {
  try {
    const arvore = await invoke<EntradaArquivo[]>("listar_arvore", { caminho: pastaAtual });
    const label = document.getElementById("explorer-workspace-label");
    if (label) {
      const nomePasta = pastaAtual === "." ? "PASTA ATUAL" : pastaAtual.split(/[\\\/]/).pop()?.toUpperCase() ?? "EXPLORER";
      label.textContent = nomePasta;
    }
    renderFileTree(arvore, fileTree, 0);

    // Atualiza cache de arquivos planos para command palette
    const planos = await invoke<string[]>("listar_xo", { caminho: pastaAtual });
    arquivosPlanos = planos;
  } catch {
    // ignora
  }
}

function renderFileTree(entradas: EntradaArquivo[], container: HTMLElement, nivel: number) {
  container.innerHTML = nivel === 0 ? "" : container.innerHTML;
  if (nivel === 0) container.innerHTML = "";

  entradas.forEach(entrada => {
    const item = document.createElement("div");
    item.className = "file-item";
    if (tabAtiva?.filepath === entrada.caminho) item.classList.add("active");

    const indentEl = document.createElement("span");
    indentEl.className = "file-item-indent";
    indentEl.style.width = `${nivel * 12 + 8}px`;
    indentEl.style.display = "inline-block";
    indentEl.style.flexShrink = "0";

    const iconEl = document.createElement("span");
    iconEl.className = "file-icon-img";

    const labelEl = document.createElement("span");
    labelEl.className = "file-label";
    labelEl.textContent = entrada.nome;

    item.appendChild(indentEl);

    if (entrada.tipo === "pasta") {
      const chevron = document.createElement("span");
      chevron.className = "file-chevron";
      const aberta = pastaExpandida.has(entrada.caminho);
      if (aberta) chevron.classList.add("open");
      chevron.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>`;

      iconEl.innerHTML = aberta
        ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--yellow)" stroke-width="1.8"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`
        : `<svg width="15" height="15" viewBox="0 0 24 24" fill="#fbbf2430" stroke="#fbbf24" stroke-width="1.8"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;

      item.appendChild(chevron);
      item.appendChild(iconEl);
      item.appendChild(labelEl);

      // Container filho (oculto quando fechado)
      const filhosContainer = document.createElement("div");
      filhosContainer.style.display = aberta ? "block" : "none";

      if (aberta && entrada.filhos.length > 0) {
        renderFileTree(entrada.filhos, filhosContainer, nivel + 1);
      }

      item.addEventListener("click", (e) => {
        e.stopPropagation();
        const estaAberta = pastaExpandida.has(entrada.caminho);
        if (estaAberta) {
          pastaExpandida.delete(entrada.caminho);
          chevron.classList.remove("open");
          filhosContainer.style.display = "none";
          iconEl.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="#fbbf2430" stroke="#fbbf24" stroke-width="1.8"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;
        } else {
          pastaExpandida.add(entrada.caminho);
          chevron.classList.add("open");
          filhosContainer.style.display = "block";
          iconEl.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--yellow)" stroke-width="1.8"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;
          if (filhosContainer.children.length === 0 && entrada.filhos.length > 0) {
            renderFileTree(entrada.filhos, filhosContainer, nivel + 1);
          }
        }
      });

      container.appendChild(item);
      container.appendChild(filhosContainer);
    } else {
      // Arquivo
      const placeholder = document.createElement("span");
      placeholder.className = "file-chevron-placeholder";
      iconEl.innerHTML = getFileIcon(entrada.nome);

      item.appendChild(placeholder);
      item.appendChild(iconEl);
      item.appendChild(labelEl);

      item.addEventListener("click", async () => {
        try {
          const content = await invoke<string>("ler_arquivo", { caminho: entrada.caminho });
          abrirArquivoEmAba(entrada.caminho, content);
          document.querySelectorAll(".file-item").forEach(el => el.classList.remove("active"));
          item.classList.add("active");
        } catch (e) {
          toast("Erro ao abrir arquivo", "error");
        }
      });

      item.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        mostrarContextMenu(e.clientX, e.clientY, entrada.caminho);
      });

      container.appendChild(item);
    }
  });
}

// ── Context Menu ──────────────────────────────────────────────────────────────

let ctxArquivoAtual = "";

function mostrarContextMenu(x: number, y: number, filepath: string) {
  ctxArquivoAtual = filepath;
  contextMenu.classList.remove("hidden");
  const mx = Math.min(x, window.innerWidth  - 170);
  const my = Math.min(y, window.innerHeight - 100);
  contextMenu.style.left = `${mx}px`;
  contextMenu.style.top  = `${my}px`;
}

function esconderContextMenu() {
  contextMenu.classList.add("hidden");
  ctxArquivoAtual = "";
}

// ── Terminal tabs ─────────────────────────────────────────────────────────────

function setupTerminalTabs() {
  document.querySelectorAll<HTMLButtonElement>(".terminal-tab").forEach(btn => {
    btn.addEventListener("click", () => {
      const painel = btn.dataset.panel!;
      document.querySelectorAll(".terminal-tab").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".terminal-content").forEach(c => c.classList.remove("active-content"));
      btn.classList.add("active");
      document.getElementById(painel === "output" ? "output" : "problems-panel")?.classList.add("active-content");
    });
  });
}

// ── Problems panel ────────────────────────────────────────────────────────────

function parsearProblemas(texto: string, tipo: "error" | "warning"): Problema | null {
  // Formato: [Runtime] mensagem na linha N.
  const match = texto.match(/na linha (\d+)/i);
  const linha = match ? parseInt(match[1]) : null;
  return { mensagem: texto, linha, tipo, fonte: "xodo" };
}

function adicionarProblema(texto: string) {
  const prob = parsearProblemas(texto, "error");
  if (!prob) return;
  problemas.push(prob);
  renderProblemas();
}

function limparProblemas() {
  problemas = [];
  renderProblemas();
}

function renderProblemas() {
  const count = problemas.length;
  // Badge na aba
  problemsBadge.textContent = String(count);
  problemsBadge.style.display = count > 0 ? "inline-flex" : "none";

  // Status bar
  const stErrors = document.getElementById("st-errors");
  const stCount  = document.getElementById("st-errors-count");
  if (stErrors && stCount) {
    stErrors.style.display = count > 0 ? "flex" : "none";
    stCount.textContent = String(count);
  }

  // Painel
  problemsPanel.innerHTML = "";
  if (count === 0) {
    problemsPanel.innerHTML = `<div class="problems-empty">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--green)" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
      Sem problemas detectados
    </div>`;
    return;
  }

  problemas.forEach(p => {
    const el = document.createElement("div");
    el.className = "problem-item";
    const iconSvg = p.tipo === "error"
      ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="var(--red)"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12" stroke="white" stroke-width="2"/><line x1="12" y1="16" x2="12.01" y2="16" stroke="white" stroke-width="2.5"/></svg>`
      : `<svg width="14" height="14" viewBox="0 0 24 24" fill="var(--yellow)"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13" stroke="white" stroke-width="2"/></svg>`;

    el.innerHTML = `
      <span class="problem-icon ${p.tipo}">${iconSvg}</span>
      <div>
        <div class="problem-msg">${p.mensagem.replace(/^\[Runtime\]\s*/i, "")}</div>
        ${p.linha ? `<div class="problem-loc">Linha ${p.linha}</div>` : ""}
      </div>`;

    if (p.linha && editor) {
      el.addEventListener("click", () => {
        editor.revealLineInCenter(p.linha!);
        editor.setPosition({ lineNumber: p.linha!, column: 1 });
        editor.focus();
        // Muda para aba output
        document.querySelector<HTMLButtonElement>("[data-panel='output']")?.click();
      });
    }
    problemsPanel.appendChild(el);
  });
}

// ── Toast Notifications ───────────────────────────────────────────────────────

function toast(mensagem: string, tipo: "success" | "error" | "info" | "warning" = "info", duracao = 3000) {
  const el = document.createElement("div");
  el.className = `toast ${tipo}`;

  const icons: Record<string, string> = {
    success: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--green)" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`,
    error:   `<svg width="14" height="14" viewBox="0 0 24 24" fill="var(--red)"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12" stroke="white" stroke-width="2"/></svg>`,
    info:    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
    warning: `<svg width="14" height="14" viewBox="0 0 24 24" fill="var(--yellow)"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>`,
  };

  el.innerHTML = `
    <span class="toast-icon">${icons[tipo]}</span>
    <span class="toast-msg">${mensagem}</span>
    <button class="toast-close">×</button>`;

  const closeBtn = el.querySelector<HTMLButtonElement>(".toast-close")!;
  const remover = () => {
    el.classList.add("removing");
    setTimeout(() => el.remove(), 200);
  };
  closeBtn.addEventListener("click", remover);

  toastsEl.appendChild(el);
  setTimeout(remover, duracao);
}

// ── Command Palette ───────────────────────────────────────────────────────────

const COMANDOS = [
  { label: "Novo arquivo",           kbd: "Ctrl+N",     action: () => novaAba() },
  { label: "Abrir arquivo",          kbd: "Ctrl+O",     action: () => abrirArquivo() },
  { label: "Salvar",                 kbd: "Ctrl+S",     action: () => salvarArquivo() },
  { label: "Salvar como",            kbd: "",           action: () => salvarComoNova() },
  { label: "Rodar script",           kbd: "Ctrl+Enter", action: () => rodar() },
  { label: "Limpar output",          kbd: "",           action: () => { elOutput.innerHTML = ""; setRunStatus("", ""); } },
  { label: "Alternar sidebar",       kbd: "Ctrl+B",     action: () => toggleSidebar() },
  { label: "Alternar terminal",      kbd: "Ctrl+`",     action: () => toggleTerminal() },
  { label: "Alternar minimap",       kbd: "",           action: () => toggleMinimap() },
  { label: "Find & Replace",         kbd: "Ctrl+H",     action: () => editor?.getAction("editor.action.startFindReplaceAction")?.run() },
  { label: "Fechar aba",             kbd: "Ctrl+W",     action: () => { if (tabAtiva) fecharAba(tabAtiva.id); } },
  { label: "Atualizar explorer",     kbd: "",           action: () => carregarExplorer() },
];

let paletteIdx = 0;
let paletteItens: Array<{ label: string; desc?: string; kbd?: string; action: () => void; icon?: string }> = [];

function abrirPalette() {
  cmdOverlay.classList.remove("hidden");
  cmdInput.value = "";
  cmdInput.focus();
  renderPaletteItems("");
}

function fecharPalette() {
  cmdOverlay.classList.add("hidden");
  editor?.focus();
}

function renderPaletteItems(query: string) {
  cmdResults.innerHTML = "";
  paletteItens = [];
  paletteIdx = 0;

  const q = query.toLowerCase().trim();

  if (!q || q.startsWith(">")) {
    // Modo comandos
    const cmd = q.startsWith(">") ? q.slice(1).trim() : "";
    const filtrados = cmd
      ? COMANDOS.filter(c => c.label.toLowerCase().includes(cmd))
      : COMANDOS;

    if (filtrados.length > 0) {
      const header = document.createElement("div");
      header.className = "palette-section-header";
      header.textContent = "Comandos";
      cmdResults.appendChild(header);
    }

    filtrados.forEach(c => {
      paletteItens.push({ label: c.label, kbd: c.kbd, action: c.action, icon: "⚡" });
    });
  }

  if (q && !q.startsWith(">")) {
    // Modo busca de arquivo — filtragem fuzzy
    const arquivos = arquivosPlanos.filter(a => {
      const nome = a.split(/[\\\/]/).pop()?.toLowerCase() ?? "";
      return nome.includes(q) || a.toLowerCase().includes(q);
    });

    if (arquivos.length > 0) {
      const header = document.createElement("div");
      header.className = "palette-section-header";
      header.textContent = "Arquivos";
      cmdResults.appendChild(header);

      arquivos.slice(0, 20).forEach(a => {
        const nome = a.split(/[\\\/]/).pop() ?? a;
        paletteItens.push({
          label: nome,
          desc: a.replace(/\\/g, "/").split("/").slice(-3, -1).join("/"),
          action: async () => {
            const content = await invoke<string>("ler_arquivo", { caminho: a });
            abrirArquivoEmAba(a, content);
          },
          icon: "xo",
        });
      });
    }
  }

  if (paletteItens.length === 0) {
    cmdResults.innerHTML = `<div class="palette-empty">Nenhum resultado para "${query}"</div>`;
    return;
  }

  paletteItens.forEach((item, i) => {
    const el = document.createElement("div");
    el.className = "palette-item" + (i === 0 ? " selected" : "");
    el.dataset.idx = String(i);

    const iconEl = document.createElement("span");
    iconEl.className = "palette-item-icon";
    if (item.icon === "xo") {
      iconEl.innerHTML = getFileIcon("a.xo", true);
    } else {
      iconEl.textContent = item.icon ?? "»";
    }

    const labelEl = document.createElement("span");
    labelEl.className = "palette-item-label";
    // Highlight do match
    if (q && !q.startsWith(">")) {
      labelEl.innerHTML = item.label.replace(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")})`, "gi"), "<mark>$1</mark>");
    } else {
      labelEl.textContent = item.label;
    }

    el.appendChild(iconEl);
    el.appendChild(labelEl);

    if (item.desc) {
      const descEl = document.createElement("span");
      descEl.className = "palette-item-desc";
      descEl.textContent = item.desc;
      el.appendChild(descEl);
    }
    if (item.kbd) {
      const kbdEl = document.createElement("span");
      kbdEl.className = "palette-item-kbd";
      kbdEl.textContent = item.kbd;
      el.appendChild(kbdEl);
    }

    el.addEventListener("mouseenter", () => setPaletteIdx(i));
    el.addEventListener("click", () => { paletteItens[i].action(); fecharPalette(); });
    cmdResults.appendChild(el);
  });
}

function setPaletteIdx(i: number) {
  paletteIdx = Math.max(0, Math.min(paletteItens.length - 1, i));
  document.querySelectorAll(".palette-item").forEach((el, j) => {
    el.classList.toggle("selected", j === paletteIdx);
    if (j === paletteIdx) el.scrollIntoView({ block: "nearest" });
  });
}

// ── Activity bar ──────────────────────────────────────────────────────────────

function setupActivityBar() {
  document.querySelectorAll<HTMLButtonElement>(".activity-btn[data-panel]").forEach(btn => {
    btn.addEventListener("click", () => {
      const panel = btn.getAttribute("data-panel")!;
      const isActive = btn.classList.contains("active");

      document.querySelectorAll(".activity-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".sidebar-panel").forEach(p => p.classList.remove("active"));

      if (!isActive) {
        btn.classList.add("active");
        document.getElementById(`panel-${panel}`)?.classList.add("active");
        sidebar.style.display = "";
        workspace.style.gridTemplateColumns = `var(--activity-w) var(--sidebar-w) 4px 1fr`;
        if (panel === "explorer") carregarExplorer();
      } else {
        sidebar.style.display = "none";
        workspace.style.gridTemplateColumns = `var(--activity-w) 0px 0px 1fr`;
      }
    });
  });
}

// ── Toggle sidebar / terminal ─────────────────────────────────────────────────

function toggleSidebar() {
  const hidden = sidebar.style.display === "none";
  if (hidden) {
    sidebar.style.display = "";
    workspace.style.gridTemplateColumns = `var(--activity-w) var(--sidebar-w) 4px 1fr`;
    const activePanel = document.querySelector<HTMLElement>(".sidebar-panel.active");
    if (activePanel) {
      const panelId = activePanel.id.replace("panel-", "");
      document.querySelector<HTMLElement>(`.activity-btn[data-panel="${panelId}"]`)?.classList.add("active");
    }
  } else {
    sidebar.style.display = "none";
    workspace.style.gridTemplateColumns = `var(--activity-w) 0px 0px 1fr`;
    document.querySelectorAll(".activity-btn").forEach(b => b.classList.remove("active"));
  }
}

function toggleTerminal() {
  terminalPanel.classList.toggle("hidden");
  const rows = terminalPanel.classList.contains("hidden")
    ? `var(--tabbar-h) var(--breadcrumb-h) 1fr 0px 0px`
    : `var(--tabbar-h) var(--breadcrumb-h) 1fr 4px var(--terminal-h)`;
  mainEl.style.gridTemplateRows = rows;
}

function toggleMinimap() {
  minimapAtivo = !minimapAtivo;
  editor?.updateOptions({ minimap: { enabled: minimapAtivo } });
  toast(`Minimap ${minimapAtivo ? "ativado" : "desativado"}`, "info", 2000);
}

// ── Chat ──────────────────────────────────────────────────────────────────────

function setModelStatus(status: "online" | "offline") {
  if (status === "online") {
    elModelBadge.textContent = "● online"; elModelBadge.className = "online";
    elStModel.textContent = "● online";
  } else {
    elModelBadge.textContent = "● offline"; elModelBadge.className = "offline";
    elStModel.textContent = "● offline";
  }
}

function appendThinking(): HTMLElement {
  const el = document.createElement("div");
  el.className = "chat-thinking";
  el.textContent = "pensando...";
  chatMessages.appendChild(el);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return el;
}

function appendChatMsg(role: "user" | "ai", content: string) {
  const wrap = document.createElement("div");
  wrap.className = `chat-msg ${role}`;
  const roleEl = document.createElement("div");
  roleEl.className = "role";
  roleEl.textContent = role === "user" ? "Você" : "IA";
  const contentEl = document.createElement("div");
  contentEl.className = "content";
  contentEl.textContent = content;
  wrap.appendChild(roleEl);
  wrap.appendChild(contentEl);
  chatMessages.appendChild(wrap);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

async function enviarChat() {
  const texto = chatInput.value.trim();
  if (!texto) return;
  chatInput.value = "";
  btnChatSend.disabled = true;
  appendChatMsg("user", texto);
  const thinking = appendThinking();
  const codigoAtual = editor ? editor.getValue() : "";
  const mensagemComContexto = codigoAtual
    ? `Código atual no editor (.xo):\n\`\`\`\n${codigoAtual}\n\`\`\`\n\nPergunta: ${texto}`
    : texto;
  try {
    const resposta = await invoke<string>("chat_ask", { mensagem: mensagemComContexto, modelo: modeloAtual });
    thinking.remove();
    appendChatMsg("ai", resposta);
    setModelStatus("online");
  } catch {
    thinking.remove();
    appendChatMsg("ai", "Modelo offline. Suba o Ollama:\nollama run llama3");
    setModelStatus("offline");
  }
  btnChatSend.disabled = false;
}

// ── Rodar / Debug ─────────────────────────────────────────────────────────────

async function rodar() {
  if (rodando) return;
  rodando = true;
  btnRun.disabled = true;
  btnRun.textContent = "⏳";
  elOutput.innerHTML = "";
  limparProblemas();
  setRunStatus("rodando...", "run");

  document.querySelector<HTMLButtonElement>("[data-panel='output']")?.click();

  try {
    await invoke("rodar_xodo", { codigo: editor.getValue() });
  } catch (e) {
    appendLinha(String(e), "erro");
    adicionarProblema(String(e));
    setRunStatus("✗ Erro", "err");
    rodando = false;
    btnRun.disabled = false;
    btnRun.textContent = "▶ Rodar";
  }
}

async function debugar() {
  if (rodando) return;
  rodando = true;
  elOutput.innerHTML = "";
  limparProblemas();
  setRunStatus("debugando...", "run");
  document.querySelector<HTMLButtonElement>("[data-panel='output']")?.click();

  try {
    await invoke("debugar_xodo", { codigo: editor.getValue() });
  } catch (e) {
    appendLinha(String(e), "erro");
    rodando = false;
    setRunStatus("✗ Erro", "err");
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function appendLinha(texto: string, tipo: "normal" | "erro" | "sucesso") {
  const div = document.createElement("div");
  div.className = `linha ${tipo}`;
  div.textContent = texto;
  elOutput.appendChild(div);
  elOutput.scrollTop = elOutput.scrollHeight;
}

function setRunStatus(texto: string, classe: string) {
  elRunStatus.textContent = texto;
  elRunStatus.className = classe;
}

// ── Divisores arrastáveis ─────────────────────────────────────────────────────

function makeDraggable(el: HTMLElement, opts: { onDrag: (delta: number) => void; axis: "x" | "y" }) {
  let dragging = false;
  let start = 0;
  el.addEventListener("mousedown", (e) => {
    dragging = true;
    start = opts.axis === "x" ? e.clientX : e.clientY;
    el.classList.add("ativo");
    document.body.style.cursor    = opts.axis === "x" ? "col-resize" : "row-resize";
    document.body.style.userSelect = "none";
  });
  document.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const cur = opts.axis === "x" ? e.clientX : e.clientY;
    opts.onDrag(cur - start);
    start = cur;
  });
  document.addEventListener("mouseup", () => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove("ativo");
    document.body.style.cursor    = "";
    document.body.style.userSelect = "";
  });
}

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
  editor = criarEditor(document.getElementById("editor-container")!);

  const initialContent = editor.getValue();
  tabs = []; tabAtiva = null;
  novaAba("sem_titulo.xo", initialContent, null);

  editor.onDidChangeCursorPosition(e => {
    const pos = e.position;
    elStCursor.textContent = `Ln ${pos.lineNumber}, Col ${pos.column}`;
  });

  // Eventos Tauri → output + problems
  await listen<string>("xodo-output", (e) => appendLinha(e.payload, "normal"));
  await listen<string>("xodo-erro",   (e) => {
    appendLinha(e.payload, "erro");
    adicionarProblema(e.payload);
  });
  await listen<number>("xodo-debug", (e) => {
    const linha = e.payload;
    debugDecorations = editor.deltaDecorations(debugDecorations, [
      {
        range: new monaco.Range(linha, 1, linha, 1),
        options: { isWholeLine: true, className: "debug-line-highlight" }
      }
    ]);
    editor.revealLineInCenterIfOutsideViewport(linha);
  });
  await listen<boolean>("xodo-fim", (e) => {
    rodando = false;
    btnRun.disabled = false;
    btnRun.textContent = "▶ Rodar";
    setRunStatus(e.payload ? "✓ OK" : "✗ Falhou", e.payload ? "ok" : "err");
    setTimeout(() => { debugDecorations = editor.deltaDecorations(debugDecorations, []); }, 1000);
    if (!e.payload) {
      toast(`Erro de execução — veja a aba Problemas`, "error");
    }
  });

  // Terminal tabs
  setupTerminalTabs();

  // Botões
  btnRun.addEventListener("click", rodar);
  btnDebug?.addEventListener("click", debugar);
  btnLimpar.addEventListener("click", () => { elOutput.innerHTML = ""; setRunStatus("", ""); limparProblemas(); });
  btnNovaAba.addEventListener("click", () => novaAba());

  // Chat
  btnChatSend.addEventListener("click", enviarChat);
  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviarChat(); }
  });

  // Explorer buttons
  document.getElementById("btn-refresh-explorer")?.addEventListener("click", carregarExplorer);
  document.getElementById("btn-novo-arquivo")?.addEventListener("click", () => novaAba());

  // Command palette button na activity bar
  document.getElementById("btn-cmd-palette")?.addEventListener("click", abrirPalette);

  // Menu items
  document.getElementById("mi-new")?.addEventListener("click",  () => novaAba());
  document.getElementById("mi-open")?.addEventListener("click", abrirArquivo);
  document.getElementById("mi-save")?.addEventListener("click", salvarArquivo);
  document.getElementById("mi-save-as")?.addEventListener("click", salvarComoNova);
  document.getElementById("mi-run")?.addEventListener("click",   () => rodar());
  document.getElementById("mi-debug")?.addEventListener("click", () => debugar());
  document.getElementById("mi-clear")?.addEventListener("click", () => btnLimpar.click());
  document.getElementById("mi-toggle-sidebar")?.addEventListener("click",  toggleSidebar);
  document.getElementById("mi-toggle-terminal")?.addEventListener("click", toggleTerminal);
  document.getElementById("mi-toggle-minimap")?.addEventListener("click",  toggleMinimap);
  document.getElementById("mi-find")?.addEventListener("click",    () => editor?.getAction("actions.find")?.run());
  document.getElementById("mi-replace")?.addEventListener("click", () => editor?.getAction("editor.action.startFindReplaceAction")?.run());
  document.getElementById("mi-cmd-palette")?.addEventListener("click", abrirPalette);

  // Context menu
  document.getElementById("ctx-open")?.addEventListener("click", async () => {
    if (!ctxArquivoAtual) return;
    const content = await invoke<string>("ler_arquivo", { caminho: ctxArquivoAtual });
    abrirArquivoEmAba(ctxArquivoAtual, content);
    esconderContextMenu();
  });
  document.getElementById("ctx-rename")?.addEventListener("click", () => {
    toast("Renomear: em breve", "info", 2000);
    esconderContextMenu();
  });
  document.getElementById("ctx-delete")?.addEventListener("click", () => {
    toast("Excluir: em breve", "info", 2000);
    esconderContextMenu();
  });
  document.addEventListener("click", (e) => {
    if (!contextMenu.contains(e.target as Node)) esconderContextMenu();
  });

  // Command palette events
  cmdInput.addEventListener("input", () => renderPaletteItems(cmdInput.value));
  cmdInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { fecharPalette(); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setPaletteIdx(paletteIdx + 1); return; }
    if (e.key === "ArrowUp")   { e.preventDefault(); setPaletteIdx(paletteIdx - 1); return; }
    if (e.key === "Enter") {
      e.preventDefault();
      if (paletteItens[paletteIdx]) { paletteItens[paletteIdx].action(); fecharPalette(); }
      return;
    }
  });
  cmdOverlay.addEventListener("click", (e) => {
    if (e.target === cmdOverlay) fecharPalette();
  });

  // Atalhos globais
  document.addEventListener("keydown", (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key === "Enter") { e.preventDefault(); rodar(); }
    else if (e.key === "F5") { e.preventDefault(); debugar(); }
    else if (ctrl && e.key === "p") { e.preventDefault(); abrirPalette(); }
    else if (ctrl && e.key === "n") { e.preventDefault(); novaAba(); }
    else if (ctrl && e.key === "o") { e.preventDefault(); abrirArquivo(); }
    else if (ctrl && e.key === "s") { e.preventDefault(); salvarArquivo(); }
    else if (ctrl && e.key === "w") { e.preventDefault(); if (tabAtiva) fecharAba(tabAtiva.id); }
    else if (ctrl && e.key === "b") { e.preventDefault(); toggleSidebar(); }
    else if (ctrl && e.key === "`") { e.preventDefault(); toggleTerminal(); }
    else if (ctrl && e.key === "h") { e.preventDefault(); editor?.getAction("editor.action.startFindReplaceAction")?.run(); }
  });

  // Activity bar
  setupActivityBar();

  // Divisor vertical
  makeDraggable(vDivider, {
    onDrag: (delta) => {
      const novaLargura = Math.max(140, Math.min(600,
        parseInt(getComputedStyle(document.documentElement).getPropertyValue("--sidebar-w")) + delta
      ));
      document.documentElement.style.setProperty("--sidebar-w", `${novaLargura}px`);
    },
    axis: "x",
  });

  // Divisor horizontal
  makeDraggable(hDivider, {
    onDrag: (delta) => {
      const novaAltura = Math.max(80, Math.min(600,
        parseInt(getComputedStyle(document.documentElement).getPropertyValue("--terminal-h")) - delta
      ));
      document.documentElement.style.setProperty("--terminal-h", `${novaAltura}px`);
    },
    axis: "y",
  });

  carregarExplorer();
  iniciarAutoSave();
  atualizarBreadcrumb();
  renderProblemas(); // estado inicial vazio
}

// ── Auto-save ─────────────────────────────────────────────────────────────────

function iniciarAutoSave() {
  if (autoSaveTimer) clearInterval(autoSaveTimer);
  autoSaveTimer = setInterval(async () => {
    if (tabAtiva && tabAtiva.dirty && tabAtiva.filepath) {
      try {
        await invoke("salvar_arquivo", { caminho: tabAtiva.filepath, conteudo: tabAtiva.modelo.getValue() });
        marcarLimpa(tabAtiva);
        const stAutoSave = document.getElementById("st-autosave");
        if (stAutoSave) {
          stAutoSave.textContent = "✓ auto-salvo";
          stAutoSave.style.opacity = "1";
          setTimeout(() => { stAutoSave.style.opacity = "0"; }, 2000);
        }
      } catch { /* silencioso */ }
    }
  }, 30_000);
}

init();
