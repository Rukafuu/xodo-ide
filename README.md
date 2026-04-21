# Xodó Studio (IDE)

> **O ambiente de desenvolvimento definitivo para a próxima geração de Agentes de IA.**

O **Xodó Studio** é uma IDE moderna, leve e poderosa, construída sobre **Tauri**, **Vite** e **Monaco Editor**. Ela foi desenhada especificamente para extrair o máximo potencial da **Xodó Language**, oferecendo feedback visual em tempo real e integração profunda com modelos de linguagem locais.

![Xodó Studio Logo](./public/logo.png)

![Xodó Studio Screenshot](./public/screenshot.png)

## Características Principais

-   **Visual Premium:** Tema *Crystal Dark* com detalhes em *Lilás Cristal*.
-   **Debugger Visual:** Suporte a breakpoints e realce de linha em tempo real (F5).
-   **Chat Integrado:** Converse com a IA tendo o contexto total do seu código aberto.
-   **Command Palette:** Acesso rápido a comandos e busca de arquivos (Ctrl+P / Ctrl+Shift+P).
-   **Performance Tauri:** Construída em Rust para ser extremamente rápida e consumir poucos recursos.

## Tecnologias Utilizadas

-   **Frontend:** React + Vite + TypeScript
-   **Editor:** Monaco Editor (o motor do VS Code)
-   **Backend:** Tauri (Rust)
-   **Inter-process:** Comunicação via eventos para depuração em tempo real.

## Como Iniciar

### Pré-requisitos
-   [Node.js](https://nodejs.org/)
-   [Rust](https://www.rust-lang.org/)
-   [Xodó Lang](https://github.com/kimjammer/xodo-lang) instalado globalmente via `npm link`.

### Rodando em Desenvolvimento
```bash
# Clone e entre na pasta
git clone https://github.com/Rukafuu/xodo-ide.git
cd xodo-studio

# Instale as dependências
npm install

# Inicie o ambiente Tauri
npm run tauri dev
```

## Atalhos de Teclado
-   `F5`: Iniciar Depuração (Debug Mode)
-   `Ctrl + Enter`: Rodar código rapidamente
-   `Ctrl + S`: Salvar arquivo
-   `Ctrl + P`: Busca Global / Command Palette
-   `Ctrl + \`: Alternar Sidebar de Chat

## Identidade Visual
O Xodó Studio usa a **Capivara Dev** como símbolo de resiliência e amizade (e porque capivaras são o maior orgulho da nossa fauna!).

---

Criado para ser o seu novo "xodó" na hora de programar. ✦
