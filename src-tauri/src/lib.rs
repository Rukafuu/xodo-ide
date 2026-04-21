use std::io::BufRead;
use std::process::Stdio;
use tauri::Emitter;

// ── Rodar script .xo ─────────────────────────────────────────────────────────

#[tauri::command]
async fn rodar_xodo(app: tauri::AppHandle, codigo: String) -> Result<(), String> {
    let tmp = std::env::temp_dir().join("xodo_run.xo");
    std::fs::write(&tmp, &codigo).map_err(|e| e.to_string())?;

    let mut child = std::process::Command::new("xodo")
        .arg("run")
        .arg(&tmp)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!(
            "Não foi possível iniciar o interpretador: {}.\n\
             Certifique-se de que 'xodo' está no PATH.",
            e
        ))?;

    if let Some(stderr) = child.stderr.take() {
        let app_err = app.clone();
        std::thread::spawn(move || {
            for linha in std::io::BufReader::new(stderr).lines().flatten() {
                app_err.emit("xodo-erro", linha).ok();
            }
        });
    }

    if let Some(stdout) = child.stdout.take() {
        for linha in std::io::BufReader::new(stdout).lines() {
            match linha {
                Ok(l)  => { app.emit("xodo-output", l).ok(); }
                Err(e) => { app.emit("xodo-erro", e.to_string()).ok(); break; }
            }
        }
    }

    let sucesso = child.wait().map(|s| s.success()).unwrap_or(false);
    app.emit("xodo-fim", sucesso).ok();
    Ok(())
}

#[tauri::command]
async fn debugar_xodo(app: tauri::AppHandle, codigo: String) -> Result<(), String> {
    let tmp = std::env::temp_dir().join("xodo_debug.xo");
    std::fs::write(&tmp, &codigo).map_err(|e| e.to_string())?;

    let mut child = std::process::Command::new("xodo")
        .arg("run")
        .arg(&tmp)
        .arg("--debug") // <--- Ativa o modo debug no compilador
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;

    if let Some(stdout) = child.stdout.take() {
        for linha in std::io::BufReader::new(stdout).lines().flatten() {
            if linha.starts_with("DEBUG_LINE:") {
                if let Ok(num) = linha.replace("DEBUG_LINE:", "").parse::<u32>() {
                    app.emit("xodo-debug", num).ok();
                }
            } else {
                app.emit("xodo-output", linha).ok();
            }
        }
    }

    let sucesso = child.wait().map(|s| s.success()).unwrap_or(false);
    app.emit("xodo-fim", sucesso).ok();
    Ok(())
}

// ── AI Chat direto (sidebar) ──────────────────────────────────────────────────

#[tauri::command]
async fn chat_ask(mensagem: String, modelo: String) -> Result<String, String> {
    let url = std::env::var("XODO_MODELO_URL")
        .unwrap_or_else(|_| "http://localhost:11434/api/generate".to_string());

    let body = serde_json::json!({
        "model":  modelo,
        "prompt": mensagem,
        "stream": false
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Modelo offline: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Servidor retornou {}", resp.status()));
    }

    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(json["response"].as_str().unwrap_or("").to_string())
}

// ── File I/O ──────────────────────────────────────────────────────────────────

#[tauri::command]
async fn salvar_arquivo(caminho: String, conteudo: String) -> Result<(), String> {
    std::fs::write(&caminho, &conteudo).map_err(|e| e.to_string())
}

#[tauri::command]
async fn ler_arquivo(caminho: String) -> Result<String, String> {
    std::fs::read_to_string(&caminho).map_err(|e| e.to_string())
}

// ── Listar arquivos .xo (flat, para command palette) ─────────────────────────

#[tauri::command]
fn listar_xo(caminho: String) -> Result<Vec<String>, String> {
    let base = std::path::Path::new(&caminho);
    let base = if base.is_absolute() {
        base.to_path_buf()
    } else {
        std::env::current_dir()
            .map_err(|e| e.to_string())?
            .join(base)
    };

    let mut resultados = Vec::new();
    coletar_xo(&base, 0, 4, &mut resultados);
    Ok(resultados)
}

fn coletar_xo(dir: &std::path::Path, profundidade: usize, max_prof: usize, saida: &mut Vec<String>) {
    if profundidade > max_prof {
        return;
    }
    let entries = match std::fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };
    let mut entradas: Vec<_> = entries.flatten().collect();
    entradas.sort_by_key(|e| e.file_name());
    for entry in entradas {
        let path = entry.path();
        let nome = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        // Ignora pastas ocultas e node_modules
        if nome.starts_with('.') || nome == "node_modules" || nome == "dist" || nome == "target" {
            continue;
        }
        if path.is_dir() {
            coletar_xo(&path, profundidade + 1, max_prof, saida);
        } else if path.extension().and_then(|e| e.to_str()) == Some("xo") {
            if let Some(s) = path.to_str() {
                saida.push(s.to_string());
            }
        }
    }
}

// ── Listar árvore de diretório completa ───────────────────────────────────────

#[derive(serde::Serialize)]
struct EntradaArquivo {
    nome:     String,
    caminho:  String,
    tipo:     String,   // "arquivo" | "pasta"
    filhos:   Vec<EntradaArquivo>,
}

#[tauri::command]
fn listar_arvore(caminho: String) -> Result<Vec<EntradaArquivo>, String> {
    let base = std::path::Path::new(&caminho);
    let base = if base.is_absolute() {
        base.to_path_buf()
    } else {
        std::env::current_dir()
            .map_err(|e| e.to_string())?
            .join(base)
    };
    Ok(construir_arvore(&base, 0, 4))
}

fn construir_arvore(dir: &std::path::Path, profundidade: usize, max_prof: usize) -> Vec<EntradaArquivo> {
    if profundidade > max_prof {
        return vec![];
    }
    let entries = match std::fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return vec![],
    };
    let mut entradas: Vec<_> = entries.flatten().collect();
    // Pastas primeiro, depois arquivos — dentro de cada grupo, alfabético
    entradas.sort_by(|a, b| {
        let a_dir = a.path().is_dir();
        let b_dir = b.path().is_dir();
        b_dir.cmp(&a_dir).then(a.file_name().cmp(&b.file_name()))
    });

    let mut resultado = Vec::new();
    for entry in entradas {
        let path = entry.path();
        let nome = match path.file_name().and_then(|n| n.to_str()) {
            Some(n) => n.to_string(),
            None => continue,
        };
        // Ignora ocultos, node_modules, dist, target
        if nome.starts_with('.') || nome == "node_modules" || nome == "dist" || nome == "target" {
            continue;
        }
        let caminho_str = path.to_str().unwrap_or("").to_string();
        if path.is_dir() {
            let filhos = construir_arvore(&path, profundidade + 1, max_prof);
            resultado.push(EntradaArquivo {
                nome,
                caminho: caminho_str,
                tipo: "pasta".to_string(),
                filhos,
            });
        } else {
            resultado.push(EntradaArquivo {
                nome,
                caminho: caminho_str,
                tipo: "arquivo".to_string(),
                filhos: vec![],
            });
        }
    }
    resultado
}

// ── Entry point ───────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            rodar_xodo,
            debugar_xodo,
            chat_ask,
            salvar_arquivo,
            ler_arquivo,
            listar_xo,
            listar_arvore
        ])
        .run(tauri::generate_context!())
        .expect("Erro ao iniciar Xodó Studio");
}
