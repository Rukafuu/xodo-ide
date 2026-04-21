import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";

// Worker do Monaco — só precisa do editor base (sem linguagens extras)
(self as any).MonacoEnvironment = {
  getWorker: () => new editorWorker(),
};

// ── Código de exemplo inicial ─────────────────────────────────────────────────

const HELLO_XO = `// Bem-vindo ao Xodó Studio (v0.3)
/* Exemplo completo das novas features */

modelo := "llama3"
sys := "Responda em JSON estruturado e objetivo."

/* Schema de saída tipada para o ask() */
def_saida = {
    resposta: texto,
    confiante: booleano
}

// Lista nativa
frutas := ["maçã", "banana", "laranja"]

/* Função com retornar e listas */
call Saudar(nome) {
    mensagem = "Olá, {nome}! Bem-vindo ao Xodó v0.2."
    retornar mensagem
}

/* Iterando a lista */
para_cada(fruta em frutas) {
    Evoke("{fruta} é uma fruta deliciosa!")
}

/* Operadores de comparação e lógicos */
nota = 85
se (nota >= 70 e nota < 90) {
    Evoke("Aprovado com distinção!")
} senao se (nota >= 50) {
    Evoke("Aprovado")
} senao {
    Evoke("Reprovado")
}

/* Loop enquanto */
contagem = 0
enquanto (contagem < 3) {
    contagem = contagem + 1
    Evoke("Contagem: {contagem}")
}

/* Números negativos */
temperatura = -15
se (temperatura < 0) {
    Evoke("Está frio! Temperatura: {temperatura}°C")
}

/* Call com retornar */
msg = Saudar("Mundo")
Evoke(msg)
`;

// ── Definição da linguagem Xodó ───────────────────────────────────────────────

let _registrado = false;

export function registrarLinguagem(): void {
  if (_registrado) return;
  _registrado = true;

  monaco.languages.register({
    id:         "xodo",
    extensions: [".xo"],
    aliases:    ["Xodó", "xodo"],
  });

  monaco.languages.setMonarchTokensProvider("xodo", {
    keywords: [
      "call", "se", "senao", "tente", "pegue",
      "Evoke", "usar", "enquanto", "para_cada",
      "retornar", "em", "parar", "proximo", "com_contexto",
    ],
    typeKeywords: ["texto", "numero", "booleano"],
    constants:    ["verdadeiro", "falso", "nulo"],

    tokenizer: {
      root: [
        // Comentários de bloco
        [/\/\*/, "comment", "@blockComment"],

        // Comentários de linha
        [/\/\/.*$/, "comment"],

        // Strings com interpolação — detecta {expr} dentro da string
        [/"/, "string", "@string"],

        // ask() tem cor especial — é o superpoder da linguagem
        [/\bask\b/, "keyword.ai"],

        // Palavras-chave de controle
        [/\b(call|se|senao|tente|pegue|Evoke|usar|enquanto|para_cada|retornar|em|parar|proximo|com_contexto)\b/, "keyword"],

        // Operadores lógicos
        [/\b(e|ou|nao)\b/, "keyword.logic"],

        // Tipos do schema
        [/\b(texto|numero|booleano)\b/, "type"],

        // Booleanos e nulo
        [/\b(verdadeiro|falso|nulo)\\b/, "constant"],
        [/\b(verdadeiro|falso|nulo)\b/, "constant"],

        // Números (incluindo negativos — o - é capturado como operador)
        [/-?[0-9]+(\.[0-9]+)?/, "number"],

        // Operadores de comparação multi-char primeiro
        [/:=/, "operator.const"],
        [/>=|<=|!=|==/, "operator.cmp"],
        [/[><!]=?/, "operator.cmp"],
        [/[=+\-*\/%]/, "operator"],

        // Interpolação: { } dentro de strings é mais complicado — tratado no estado string
        [/[{}()\[\],.]/, "delimiter"],

        // Identificadores (última regra)
        [/[a-zA-Z_]\w*/, "identifier"],
      ],

      string: [
        [/[^"{\\]+/, "string"],
        [/\{/, "delimiter.interp", "@interpolation"],
        [/\\./, "string.escape"],
        [/"/, "string", "@pop"],
      ],

      interpolation: [
        [/[^}]+/, "identifier"],
        [/\}/, "delimiter.interp", "@pop"],
      ],

      blockComment: [
        [/[^/*]+/, "comment"],
        [/\*\//, "comment", "@pop"],
        [/[/*]/, "comment"],
      ],
    },
  } as any);

  // ── Tema Xodó Dark ─────────────────────────────────────────────────────────

  monaco.editor.defineTheme("xodo-dark", {
    base:    "vs-dark",
    inherit: true,
    rules: [
      { token: "keyword",          foreground: "C586C0", fontStyle: "bold" },
      { token: "keyword.ai",       foreground: "9B7EDE", fontStyle: "bold" }, // lilás — ask
      { token: "keyword.logic",    foreground: "9B7EDE", fontStyle: "italic" }, // lilás — e/ou/nao
      { token: "type",             foreground: "4EC9B0" },                      // teal
      { token: "constant",         foreground: "569CD6" },                      // blue
      { token: "comment",          foreground: "6A9955", fontStyle: "italic" },
      { token: "string",           foreground: "CE9178" },                      // laranja
      { token: "string.escape",    foreground: "D7BA7D" },
      { token: "delimiter.interp", foreground: "9B7EDE" },                     // lilás — chaves de interpolação
      { token: "number",           foreground: "B5CEA8" },
      { token: "operator.const",   foreground: "9B7EDE" },                     // lilás — := igual ao ask
      { token: "operator.cmp",     foreground: "78DCE8" },                     // ciano — comparação
      { token: "operator.eq",      foreground: "D4D4D4" },
      { token: "operator",         foreground: "D4D4D4" },
      { token: "delimiter",        foreground: "569CD6" },
      { token: "identifier",       foreground: "9CDCFE" },
    ],
    colors: {
      "editor.background":                "#0D1117",
      "editor.foreground":                "#E6EDF3",
      "editorLineNumber.foreground":      "#30363D",
      "editorLineNumber.activeForeground":"#8B949E",
      "editor.selectionBackground":       "#264F7860",
      "editor.lineHighlightBackground":   "#161B2280",
      "editorCursor.foreground":          "#9B7EDE",
      "editor.indentGuide.background1":   "#21262D",
      "editorWidget.background":          "#161B22",
      "editorSuggestWidget.background":   "#161B22",
      "editorSuggestWidget.border":       "#30363D",
      "editorSuggestWidget.selectedBackground": "#21262D",
    },
  });

  // ── Autocomplete com snippets ──────────────────────────────────────────────

  monaco.languages.registerCompletionItemProvider("xodo", {
    provideCompletionItems: (model, position) => {
      const word  = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber:   position.lineNumber,
        startColumn:     word.startColumn,
        endColumn:       word.endColumn,
      };

      const ITR = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet;
      const K   = monaco.languages.CompletionItemKind;

      const suggestions: monaco.languages.CompletionItem[] = [
        {
          label: "call", kind: K.Snippet, range,
          insertTextRules: ITR,
          insertText: "call ${1:Nome}(${2:param}) {\n\t$0\n\tretornar $3\n}",
          documentation: "Declara um agente/função Xodó com retornar",
        },
        {
          label: "ask", kind: K.Function, range,
          insertTextRules: ITR,
          insertText: "ask(${1:entrada}, ${2:modelo}, ${3:sys_prompt}, ${4:def_saida})",
          documentation: "Chama o modelo de IA local (Ollama/CAFUNE)",
        },
        {
          label: "Evoke", kind: K.Function, range,
          insertTextRules: ITR,
          insertText: "Evoke(${1:valor})",
          documentation: "Imprime no painel de output",
        },
        {
          label: "se", kind: K.Snippet, range,
          insertTextRules: ITR,
          insertText: "se (${1:condicao}) {\n\t$0\n}",
        },
        {
          label: "se/senao", kind: K.Snippet, range,
          insertTextRules: ITR,
          insertText: "se (${1:condicao}) {\n\t$0\n} senao {\n\t\n}",
        },
        {
          label: "senao se", kind: K.Snippet, range,
          insertTextRules: ITR,
          insertText: "senao se (${1:condicao}) {\n\t$0\n}",
        },
        {
          label: "tente", kind: K.Snippet, range,
          insertTextRules: ITR,
          insertText: "tente {\n\t$0\n} pegue (${1:erro}) {\n\tEvoke(erro.log)\n}",
        },
        {
          label: "enquanto", kind: K.Snippet, range,
          insertTextRules: ITR,
          insertText: "enquanto (${1:condicao}) {\n\t$0\n}",
          documentation: "Loop genérico",
        },
        {
          label: "para_cada", kind: K.Snippet, range,
          insertTextRules: ITR,
          insertText: "para_cada (${1:item} em ${2:lista}) {\n\tEvoke($1)\n}",
          documentation: "Itera sobre uma lista",
        },
        {
          label: "def", kind: K.Snippet, range,
          insertTextRules: ITR,
          insertText: "${1:def_saida} = {\n\t${2:campo}: ${3:texto}\n}",
          documentation: "Define schema de saída para o ask()",
        },
        {
          label: "lista", kind: K.Snippet, range,
          insertTextRules: ITR,
          insertText: "${1:minha_lista} = [${2:item1}, ${3:item2}]",
          documentation: "Cria uma lista nativa",
        },
        {
          label: "retornar", kind: K.Keyword, range,
          insertTextRules: ITR,
          insertText: "retornar ${1:valor}",
          documentation: "Retorna um valor de dentro de um call",
        },
        // Stdlib
        {
          label: "adicionar", kind: K.Function, range,
          insertTextRules: ITR,
          insertText: "adicionar(${1:lista}, ${2:item})",
          documentation: "Adiciona item ao final da lista",
        },
        {
          label: "tamanho", kind: K.Function, range,
          insertTextRules: ITR,
          insertText: "tamanho(${1:valor})",
          documentation: "Retorna o tamanho de lista, texto ou objeto",
        },
        {
          label: "juntar", kind: K.Function, range,
          insertTextRules: ITR,
          insertText: 'juntar(${1:lista}, "${2:, }")',
          documentation: "Une lista de textos com separador",
        },
        {
          label: "para_json", kind: K.Function, range,
          insertTextRules: ITR,
          insertText: "para_json(${1:objeto})",
        },
        {
          label: "de_json", kind: K.Function, range,
          insertTextRules: ITR,
          insertText: "de_json(${1:texto})",
        },
        // Tier 7 - OS
        {
          label: "executar_comando", kind: K.Function, range,
          insertTextRules: ITR,
          insertText: 'executar_comando("${1:ls}")',
          documentation: "Executa um comando no shell do sistema",
        },
        {
          label: "area_transferencia", kind: K.Function, range,
          insertTextRules: ITR,
          insertText: "area_transferencia(${1:texto})",
          documentation: "Lê ou escreve no clipboard do sistema",
        },
        {
          label: "notificar", kind: K.Function, range,
          insertTextRules: ITR,
          insertText: 'notificar("${1:Título}", "${2:Mensagem}")',
          documentation: "Mostra uma notificação nativa do sistema",
        },
        {
          label: "usar", kind: K.Keyword, range,
          insertTextRules: ITR,
          insertText: 'usar "${1:arquivo}.xo"',
          documentation: "Importa um módulo Xodó externo",
        },
        {
          label: "parar", kind: K.Keyword, range,
          insertTextRules: ITR,
          insertText: "parar",
          documentation: "Interrompe um loop imediatamente",
        },
        {
          label: "proximo", kind: K.Keyword, range,
          insertTextRules: ITR,
          insertText: "proximo",
          documentation: "Pula para a próxima iteração do loop",
        },
        {
          label: "com_contexto", kind: K.Snippet, range,
          insertTextRules: ITR,
          insertText: 'com_contexto("${1:diretriz_ia}") {\n\t$0\n}',
          documentation: "Define um contexto (System Prompt) para todos os ask() internos",
        },
      ];

      return { suggestions };
    },
  });

  // ── Hover docs nas keywords ────────────────────────────────────────────────

  monaco.languages.registerHoverProvider("xodo", {
    provideHover: (model, position) => {
      const word = model.getWordAtPosition(position);
      if (!word) return null;

      const docs: Record<string, string> = {
        ask:       "**ask(entrada, modelo, sysPrompt, defSaída?)** — Envia uma pergunta ao modelo de IA local (Ollama/CAFUNE). Com `defSaída`, força Structured Output.",
        Evoke:     "**Evoke(valor)** — Imprime o valor no painel de output do Xodó Studio.",
        call:      "**call Nome(parâmetros) { }** — Declara uma função/agente Xodó. Use `retornar` para devolver valores.",
        se:        "**se(condição) { } senao { }** — Condicional. Suporta `senao se`.",
        enquanto:  "**enquanto(condição) { }** — Loop genérico. Executa enquanto a condição for verdadeira.",
        para_cada: "**para_cada(item em lista) { }** — Itera sobre cada elemento de uma lista.",
        retornar:  "**retornar valor** — Retorna um valor de dentro de um `call`.",
        tente:     "**tente { } pegue(erro) { }** — Tratamento de erros. `erro.log` contém a mensagem.",
        usar:      "**usar \"arquivo.xo\"** — Importa e executa um módulo Xodó externo no escopo atual.",
        com_contexto: "**com_contexto(texto) { }** — Define uma diretriz de sistema que será injetada em todos os `ask()` dentro do bloco.",
        parar:     "**parar** — Interrompe a execução do loop (`enquanto` ou `para_cada`) imediatamente.",
        proximo:   "**proximo** — Pula o restante do bloco atual e vai para a próxima iteração do loop.",
        e:         "**e** — Operador lógico AND com curto-circuito.",
        ou:        "**ou** — Operador lógico OR com curto-circuito.",
        nao:       "**nao expr** — Negação lógica.",
        tamanho:   "**tamanho(valor)** — Retorna o comprimento de lista, texto ou objeto.",
        adicionar: "**adicionar(lista, item)** — Retorna nova lista com o item adicionado ao final.",
        juntar:    "**juntar(lista, separador?)** — Junta lista de textos em um único texto.",
        para_json: "**para_json(obj)** — Serializa objeto para JSON formatado.",
        de_json:   "**de_json(texto)** — Parseia string JSON para objeto.",
        esperar:   "**esperar(ms)** — Aguarda N milissegundos.",
        executar_comando: "**executar_comando(cmd)** — Roda um comando no terminal (OS) e retorna a saída.",
        area_transferencia: "**area_transferencia(texto?)** — Se passar texto, escreve no clipboard. Se não, retorna o conteúdo atual.",
        notificar: "**notificar(titulo, msg)** — Dispara uma notificação nativa no sistema operacional.",
        buscar:    "**buscar(url)** — Faz requisição HTTP. Retorna JSON ou texto.",
        agora:     "**agora()** — Retorna timestamp atual em milissegundos.",
      };

      const hover = docs[word.word];
      if (!hover) return null;

      return {
        contents: [{ value: hover }],
        range: {
          startLineNumber: position.lineNumber,
          endLineNumber:   position.lineNumber,
          startColumn:     word.startColumn,
          endColumn:       word.endColumn,
        },
      };
    },
  });
}

// ── Cria e retorna a instância do editor ──────────────────────────────────────

export function criarEditor(container: HTMLElement): monaco.editor.IStandaloneCodeEditor {
  registrarLinguagem();

  return monaco.editor.create(container, {
    value:            HELLO_XO,
    language:         "xodo",
    theme:            "xodo-dark",
    fontSize:         14,
    fontFamily:       "'JetBrains Mono', 'Cascadia Code', 'Fira Code', monospace",
    fontLigatures:    true,
    lineHeight:       22,
    minimap:          { enabled: false },
    scrollBeyondLastLine: false,
    automaticLayout:  true,
    tabSize:          4,
    renderLineHighlight: "gutter",
    cursorBlinking:   "smooth",
    cursorSmoothCaretAnimation: "on",
    smoothScrolling:  true,
    padding:          { top: 16, bottom: 16 },
    bracketPairColorization: { enabled: true },
    find: {
      addExtraSpaceOnTop: false,
      autoFindInSelection: "never",
      seedSearchStringFromSelection: "selection",
    },
  });
}
