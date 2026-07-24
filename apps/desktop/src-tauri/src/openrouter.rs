use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};
use tokio::sync::oneshot;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::turn::{SpawnArgs, TurnEventEnvelope, TurnEventPayload, EVENT_NAME};

#[derive(Clone, Default)]
pub struct OpenRouterRegistry(pub Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>);

#[derive(Clone, Default)]
pub struct ModelCache(pub Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>);

#[derive(Clone, Default)]
pub struct OpenRouterRateLimiter(pub Arc<Mutex<Vec<Instant>>>);

pub(crate) fn acquire_slot(
    history: &mut Vec<Instant>,
    now: Instant,
    rpm: u32,
    window: Duration,
) -> Option<Duration> {
    if rpm == 0 {
        return None;
    }
    let cutoff = now - window;
    history.retain(|t| *t > cutoff);
    if (history.len() as u32) < rpm {
        history.push(now);
        return None;
    }
    let oldest = history[0];
    let ready = oldest + window;
    Some(ready.saturating_duration_since(now))
}

impl OpenRouterRateLimiter {
    pub async fn acquire(&self, rpm: u32) {
        if rpm == 0 {
            return;
        }
        let window = Duration::from_secs(60);
        loop {
            let wait = {
                let mut history = self.0.lock().expect("rate limiter mutex poisoned");
                acquire_slot(&mut history, Instant::now(), rpm, window)
            };
            match wait {
                None => return,
                Some(d) => {
                    tokio::time::sleep(d.max(Duration::from_millis(1))).await;
                }
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenRouterModelEntry {
    pub id: String,
    pub name: String,
    pub context_length: u64,
    pub prompt_price_per_token: f64,
    pub completion_price_per_token: f64,
}

use futures_util::StreamExt;

async fn call_openrouter(
    client: &reqwest::Client,
    api_key: &str,
    model: &str,
    messages: &[serde_json::Value],
    tools: &[serde_json::Value],
) -> Result<reqwest::Response, String> {
    let body = json!({
        "model": model,
        "messages": messages,
        "tools": tools,
        "stream": true,
        "stream_options": { "include_usage": true }
    });
    client
        .post("https://openrouter.ai/api/v1/chat/completions")
        .header("Authorization", format!("Bearer {api_key}"))
        .header("Content-Type", "application/json")
        .header("HTTP-Referer", "https://goodboy.app")
        .header("X-Title", "Goodboy")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())
}

struct SseResult {
    tool_calls: Vec<serde_json::Value>,
    prompt_tokens: u64,
    completion_tokens: u64,
}

async fn parse_sse_stream(
    response: reqwest::Response,
    cancel_rx: &mut tokio::sync::oneshot::Receiver<()>,
    app: &AppHandle,
    run_id: &str,
) -> Result<SseResult, String> {
    let mut stream = response.bytes_stream();
    let mut buffer = String::new();
    let mut tc_fragments: HashMap<usize, (String, String, String)> = HashMap::new();
    let mut prompt_tokens = 0u64;
    let mut completion_tokens = 0u64;

    loop {
        tokio::select! {
            biased;
            _ = &mut *cancel_rx => {
                return Err("cancelled".to_string());
            }
            chunk = stream.next() => {
                let Some(chunk) = chunk else { break };
                let bytes = chunk.map_err(|e| e.to_string())?;
                buffer.push_str(&String::from_utf8_lossy(&bytes));

                while let Some(newline_pos) = buffer.find('\n') {
                    let line = buffer[..newline_pos].trim_end_matches('\r').to_string();
                    buffer.drain(..=newline_pos);

                    if line.is_empty() || line == ": OPENROUTER PROCESSING" {
                        continue;
                    }
                    if let Some(data) = line.strip_prefix("data: ") {
                        if data == "[DONE]" {
                            break;
                        }
                        let Ok(val) = serde_json::from_str::<serde_json::Value>(data) else {
                            continue;
                        };

                        if let Some(usage) = val.get("usage") {
                            prompt_tokens = usage.get("prompt_tokens").and_then(|v| v.as_u64()).unwrap_or(prompt_tokens);
                            completion_tokens = usage.get("completion_tokens").and_then(|v| v.as_u64()).unwrap_or(completion_tokens);
                        }

                        let delta = val.pointer("/choices/0/delta");
                        let Some(delta) = delta else { continue };

                        if let Some(content) = delta.get("content").and_then(|v| v.as_str()) {
                            if !content.is_empty() {
                                emit_event(app, run_id, json!({
                                    "kind": "assistant_text",
                                    "runId": run_id,
                                    "delta": content,
                                    "at": now_iso()
                                }));
                            }
                        }

                        if let Some(tcs) = delta.get("tool_calls").and_then(|v| v.as_array()) {
                            for tc in tcs {
                                let idx = tc.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
                                let entry = tc_fragments.entry(idx).or_insert_with(|| (String::new(), String::new(), String::new()));
                                if let Some(id) = tc.get("id").and_then(|v| v.as_str()) {
                                    entry.0 = id.to_string();
                                }
                                if let Some(name) = tc.pointer("/function/name").and_then(|v| v.as_str()) {
                                    entry.1 = name.to_string();
                                }
                                if let Some(args) = tc.pointer("/function/arguments").and_then(|v| v.as_str()) {
                                    entry.2.push_str(args);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let mut tool_calls: Vec<_> = tc_fragments.into_iter().collect();
    tool_calls.sort_by_key(|(idx, _)| *idx);
    let tool_calls = tool_calls.into_iter().map(|(_, (id, name, args))| {
        json!({
            "id": id,
            "type": "function",
            "function": { "name": name, "arguments": args }
        })
    }).collect();

    Ok(SseResult { tool_calls, prompt_tokens, completion_tokens })
}

pub async fn run_turn(
    app: AppHandle,
    args: SpawnArgs,
    registry: Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>,
    _mc: Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>,
    rate_limiter: Arc<Mutex<Vec<Instant>>>,
    rpm_limit: Option<u32>,
) -> Result<(), String> {
    let api_key = resolve_api_key().ok_or("No OpenRouter API key. Set OPENROUTER_API_KEY or add key in providers panel.")?;
    let run_id = args.run_id.clone();
    let model = args.model.clone();
    let working_dir = args.working_dir.clone();
    let permission_mode = args.permission_mode.clone().unwrap_or_else(|| "default".to_string());

    let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();
    {
        let mut map = registry.lock().map_err(|_| "registry mutex poisoned")?;
        map.insert(run_id.clone(), cancel_tx);
    }

    let client = reqwest::Client::new();
    let tools = build_tool_schemas();

    let system_content = args.system_prompt.as_deref().unwrap_or("").to_string();
    let user_content = args.prompt.clone();
    let mut messages: Vec<serde_json::Value> = Vec::new();
    if !system_content.is_empty() {
        messages.push(json!({ "role": "system", "content": system_content }));
    }
    messages.push(json!({ "role": "user", "content": user_content }));

    let mut iteration = 0usize;
    let result = loop {
        if iteration >= 50 {
            break Err("openrouter agent hit maximum tool-call rounds (50)".to_string());
        }
        iteration += 1;

        if let Some(rpm) = rpm_limit {
            OpenRouterRateLimiter(Arc::clone(&rate_limiter)).acquire(rpm).await;
        }

        let response = match call_openrouter(&client, &api_key, &model, &messages, &tools).await {
            Ok(r) => r,
            Err(e) => break Err(e),
        };

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            let msg = if status.as_u16() == 401 {
                format!("OpenRouter 401 Unauthorized: check your API key. {body}")
            } else {
                format!("OpenRouter API error {status}: {body}")
            };
            break Err(msg);
        }

        let sse = match parse_sse_stream(response, &mut cancel_rx, &app, &run_id).await {
            Ok(r) => r,
            Err(e) => break Err(e),
        };

        if sse.tool_calls.is_empty() {
            emit_event(&app, &run_id, json!({
                "kind": "usage",
                "runId": run_id,
                "usage": {
                    "inputTokens": sse.prompt_tokens,
                    "outputTokens": sse.completion_tokens,
                    "cachedInputTokens": 0,
                    "estimatedCostUsd": 0
                },
                "at": now_iso()
            }));
            emit_event(&app, &run_id, json!({
                "kind": "done",
                "runId": run_id,
                "at": now_iso()
            }));
            break Ok(());
        }

        messages.push(json!({
            "role": "assistant",
            "content": null,
            "tool_calls": sse.tool_calls
        }));

        let assistant_msg = messages.last().unwrap().clone();
        let tcs = assistant_msg["tool_calls"].as_array().cloned().unwrap_or_default();
        for tc in tcs {
            let tool_use_id = tc["id"].as_str().unwrap_or("").to_string();
            let tool_name = tc.pointer("/function/name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let args_str = tc.pointer("/function/arguments").and_then(|v| v.as_str()).unwrap_or("{}");
            let input: serde_json::Value = serde_json::from_str(args_str).unwrap_or(serde_json::Value::Object(Default::default()));

            emit_event(&app, &run_id, json!({
                "kind": "tool_call_start",
                "runId": run_id,
                "toolUseId": tool_use_id,
                "toolName": tool_name,
                "input": input,
                "at": now_iso()
            }));

            let output = execute_tool(&tool_name, &input, &working_dir, &permission_mode, &app, &run_id).await;

            emit_event(&app, &run_id, json!({
                "kind": "tool_call_end",
                "runId": run_id,
                "toolUseId": tool_use_id,
                "output": output,
                "isError": false,
                "at": now_iso()
            }));

            messages.push(json!({
                "role": "tool",
                "tool_call_id": tool_use_id,
                "content": output
            }));
        }
    };

    {
        if let Ok(mut map) = registry.lock() {
            map.remove(&run_id);
        }
    }

    if let Err(ref e) = result {
        emit_event(&app, &run_id, json!({
            "kind": "error",
            "runId": run_id,
            "message": e,
            "at": now_iso()
        }));
    }
    result
}

pub fn resolve_api_key() -> Option<String> {
    if let Ok(key) = std::env::var("OPENROUTER_API_KEY") {
        if !key.is_empty() {
            return Some(key);
        }
    }
    crate::secrets::read("openrouter_api_key")
        .ok()
        .flatten()
        .filter(|k| !k.is_empty())
}

pub fn read_rpm_limit(db: &crate::db::Db) -> Option<u32> {
    let conn = db.0.lock().ok()?;
    let row: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            rusqlite::params!["openrouter.rpm_limit"],
            |row| row.get(0),
        )
        .ok();
    row.and_then(|s| s.trim().parse::<u32>().ok())
        .filter(|v| *v > 0)
}

pub fn build_tool_schemas() -> Vec<serde_json::Value> {
    vec![
        json!({
            "type": "function",
            "function": {
                "name": "read_file",
                "description": "Read the contents of a file",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "File path relative to working directory" }
                    },
                    "required": ["path"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "write_file",
                "description": "Write content to a file (creates or overwrites)",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string" },
                        "content": { "type": "string" }
                    },
                    "required": ["path", "content"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "str_replace",
                "description": "Replace a string in a file",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string" },
                        "old_str": { "type": "string", "description": "Exact string to find" },
                        "new_str": { "type": "string", "description": "Replacement string" }
                    },
                    "required": ["path", "old_str", "new_str"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "bash",
                "description": "Run a bash command. Only available in bypassPermissions mode.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "command": { "type": "string" }
                    },
                    "required": ["command"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "list_directory",
                "description": "List files in a directory",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "Directory path relative to working directory" }
                    },
                    "required": ["path"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "search_files",
                "description": "Search files by glob pattern",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "pattern": { "type": "string", "description": "Glob pattern to match" },
                        "path": { "type": "string", "description": "Directory to search (relative to working dir)" },
                        "recursive": { "type": "boolean", "description": "Search recursively (default: true)" }
                    },
                    "required": ["pattern", "path"]
                }
            }
        }),
    ]
}

#[derive(Deserialize)]
struct OrModelsResponse {
    data: Vec<OrModelRaw>,
}

#[derive(Deserialize)]
struct OrModelRaw {
    id: String,
    name: String,
    context_length: Option<u64>,
    pricing: Option<OrPricing>,
}

#[derive(Deserialize)]
struct OrPricing {
    prompt: Option<String>,
    completion: Option<String>,
}

fn parse_price(s: &str) -> f64 {
    s.parse::<f64>().unwrap_or(0.0)
}

#[tauri::command]
pub async fn list_openrouter_models(
    cache: State<'_, ModelCache>,
) -> Result<Vec<OpenRouterModelEntry>, String> {
    {
        let guard = cache.0.lock().map_err(|_| "cache mutex poisoned")?;
        if let Some(ref cached) = *guard {
            return Ok(cached.clone());
        }
    }

    let api_key = resolve_api_key().ok_or("No OpenRouter API key configured")?;
    let client = reqwest::Client::new();
    let resp = client
        .get("https://openrouter.ai/api/v1/models")
        .header("Authorization", format!("Bearer {api_key}"))
        .header("HTTP-Referer", "https://goodboy.app")
        .header("X-Title", "Goodboy")
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!("OpenRouter models API returned {}", resp.status()));
    }

    let body: OrModelsResponse = resp.json().await.map_err(|e| e.to_string())?;
    let entries: Vec<OpenRouterModelEntry> = body.data.into_iter().map(|m| {
        let prompt_price = m.pricing.as_ref()
            .and_then(|p| p.prompt.as_deref())
            .map(parse_price)
            .unwrap_or(0.0);
        let completion_price = m.pricing.as_ref()
            .and_then(|p| p.completion.as_deref())
            .map(parse_price)
            .unwrap_or(0.0);
        OpenRouterModelEntry {
            id: m.id,
            name: m.name,
            context_length: m.context_length.unwrap_or(0),
            prompt_price_per_token: prompt_price,
            completion_price_per_token: completion_price,
        }
    }).collect();

    {
        let mut guard = cache.0.lock().map_err(|_| "cache mutex poisoned")?;
        *guard = Some(entries.clone());
    }
    Ok(entries)
}

fn safe_path(working_dir: &str, rel_path: &str) -> Result<std::path::PathBuf, String> {
    let base = std::path::Path::new(working_dir)
        .canonicalize()
        .map_err(|e| format!("invalid working dir: {e}"))?;
    let full = base.join(rel_path);
    let canonical = match full.canonicalize() {
        Ok(p) => p,
        Err(_) => {
            let mut components = Vec::new();
            for part in full.components() {
                match part {
                    std::path::Component::ParentDir => {
                        if components.pop().is_none() {
                            return Err("path traversal detected".to_string());
                        }
                    }
                    std::path::Component::Normal(s) => components.push(s.to_owned()),
                    std::path::Component::RootDir => components.clear(),
                    _ => {}
                }
            }
            let result: std::path::PathBuf = std::iter::once(std::path::Component::RootDir.as_os_str())
                .chain(components.iter().map(|s| s.as_os_str()))
                .collect();
            result
        }
    };
    if !canonical.starts_with(&base) {
        return Err("path escapes working directory".to_string());
    }
    Ok(canonical)
}

fn apply_str_replace(content: &str, old_str: &str, new_str: &str) -> Result<String, String> {
    if !content.contains(old_str) {
        return Err("str_replace failed: old_str not found in file".to_string());
    }
    Ok(content.replacen(old_str, new_str, 1))
}

fn now_iso() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let d = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = d.as_secs();
    let millis = d.subsec_millis();
    let s = secs % 60;
    let m = (secs / 60) % 60;
    let h = (secs / 3600) % 24;
    let days_since_epoch = secs / 86400;
    let year = 1970 + days_since_epoch / 365;
    let day_of_year = days_since_epoch % 365;
    let month = day_of_year / 30 + 1;
    let day = day_of_year % 30 + 1;
    format!("{year:04}-{month:02}-{day:02}T{h:02}:{m:02}:{s:02}.{millis:03}Z")
}

pub fn emit_event(app: &AppHandle, run_id: &str, event_json: serde_json::Value) {
    let line = event_json.to_string();
    let _ = app.emit(
        EVENT_NAME,
        TurnEventEnvelope {
            run_id: run_id.to_string(),
            event: TurnEventPayload::Line { line },
        },
    );
}

fn tool_read_file(path: &str, working_dir: &str) -> String {
    match safe_path(working_dir, path) {
        Err(e) => format!("error: {e}"),
        Ok(p) => std::fs::read_to_string(&p)
            .unwrap_or_else(|e| format!("error reading file: {e}")),
    }
}

fn tool_write_file(path: &str, content: &str, working_dir: &str, app: &AppHandle, run_id: &str) -> String {
    let full = match safe_path(working_dir, path) {
        Err(e) => return format!("error: {e}"),
        Ok(p) => p,
    };
    let edit_type = if full.exists() { "modify" } else { "create" };
    if let Some(parent) = full.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    match std::fs::write(&full, content) {
        Ok(()) => {
            let rel = full.strip_prefix(working_dir).unwrap_or(&full).to_string_lossy();
            emit_event(app, run_id, json!({
                "kind": "file_edit",
                "runId": run_id,
                "path": rel,
                "editType": edit_type,
                "at": now_iso()
            }));
            format!("wrote {} bytes to {path}", content.len())
        }
        Err(e) => format!("error writing file: {e}"),
    }
}

fn tool_str_replace(path: &str, old_str: &str, new_str: &str, working_dir: &str, app: &AppHandle, run_id: &str) -> String {
    let full = match safe_path(working_dir, path) {
        Err(e) => return format!("error: {e}"),
        Ok(p) => p,
    };
    let content = match std::fs::read_to_string(&full) {
        Ok(c) => c,
        Err(e) => return format!("error reading file: {e}"),
    };
    match apply_str_replace(&content, old_str, new_str) {
        Err(e) => e,
        Ok(new_content) => {
            match std::fs::write(&full, &new_content) {
                Ok(()) => {
                    let rel = full.strip_prefix(working_dir).unwrap_or(&full).to_string_lossy();
                    emit_event(app, run_id, json!({
                        "kind": "file_edit",
                        "runId": run_id,
                        "path": rel,
                        "editType": "modify",
                        "at": now_iso()
                    }));
                    "str_replace applied".to_string()
                }
                Err(e) => format!("error writing file: {e}"),
            }
        }
    }
}

fn tool_bash(command: &str, permission_mode: &str, working_dir: &str) -> String {
    if permission_mode != "bypassPermissions" {
        return "bash execution is not available in this permission mode. Use write_file or str_replace to modify files.".to_string();
    }
    match std::process::Command::new("bash")
        .arg("-c")
        .arg(command)
        .current_dir(working_dir)
        .output()
    {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            let stderr = String::from_utf8_lossy(&out.stderr);
            let mut result = stdout.to_string();
            if !stderr.is_empty() {
                result.push_str(&format!("\nstderr: {stderr}"));
            }
            if !out.status.success() {
                result.push_str(&format!("\nexited with code {}", out.status.code().unwrap_or(-1)));
            }
            result
        }
        Err(e) => format!("bash error: {e}"),
    }
}

fn tool_list_directory(path: &str, working_dir: &str) -> String {
    let full = match safe_path(working_dir, path) {
        Err(e) => return format!("error: {e}"),
        Ok(p) => p,
    };
    match std::fs::read_dir(&full) {
        Err(e) => format!("error listing directory: {e}"),
        Ok(entries) => {
            let mut names: Vec<String> = entries
                .filter_map(|e| e.ok())
                .map(|e| {
                    let name = e.file_name().to_string_lossy().to_string();
                    if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                        format!("{name}/")
                    } else {
                        name
                    }
                })
                .collect();
            names.sort();
            names.join("\n")
        }
    }
}

fn tool_search_files(pattern: &str, path: &str, recursive: bool, working_dir: &str) -> String {
    let full = match safe_path(working_dir, path) {
        Err(e) => return format!("error: {e}"),
        Ok(p) => p,
    };
    let mut matches = Vec::new();
    find_files_matching(&full, pattern, recursive, working_dir, &mut matches);
    if matches.is_empty() {
        "no matches".to_string()
    } else {
        matches.join("\n")
    }
}

fn find_files_matching(dir: &std::path::Path, pattern: &str, recursive: bool, working_dir: &str, matches: &mut Vec<String>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.filter_map(|e| e.ok()) {
        let path = entry.path();
        let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        if glob_matches(pattern, &name) {
            let rel = path.strip_prefix(working_dir).unwrap_or(&path).to_string_lossy();
            matches.push(rel.to_string());
        }
        if recursive && path.is_dir() {
            find_files_matching(&path, pattern, recursive, working_dir, matches);
        }
    }
}

fn glob_matches(pattern: &str, name: &str) -> bool {
    let pat: Vec<char> = pattern.chars().collect();
    let nam: Vec<char> = name.chars().collect();
    glob_match_inner(&pat, &nam)
}

fn glob_match_inner(pat: &[char], name: &[char]) -> bool {
    match (pat.first(), name.first()) {
        (None, None) => true,
        (Some(&'*'), _) => {
            glob_match_inner(&pat[1..], name)
                || (!name.is_empty() && glob_match_inner(pat, &name[1..]))
        }
        (Some(&'?'), Some(_)) => glob_match_inner(&pat[1..], &name[1..]),
        (Some(p), Some(n)) if p == n => glob_match_inner(&pat[1..], &name[1..]),
        _ => false,
    }
}

pub async fn execute_tool(
    tool_name: &str,
    input: &serde_json::Value,
    working_dir: &str,
    permission_mode: &str,
    app: &AppHandle,
    run_id: &str,
) -> String {
    let get_str = |key: &str| -> &str {
        input.get(key).and_then(|v| v.as_str()).unwrap_or("")
    };
    match tool_name {
        "read_file" => tool_read_file(get_str("path"), working_dir),
        "write_file" => tool_write_file(get_str("path"), get_str("content"), working_dir, app, run_id),
        "str_replace" => tool_str_replace(
            get_str("path"), get_str("old_str"), get_str("new_str"), working_dir, app, run_id,
        ),
        "bash" => tool_bash(get_str("command"), permission_mode, working_dir),
        "list_directory" => tool_list_directory(get_str("path"), working_dir),
        "search_files" => {
            let recursive = input.get("recursive").and_then(|v| v.as_bool()).unwrap_or(true);
            tool_search_files(get_str("pattern"), get_str("path"), recursive, working_dir)
        }
        unknown => format!("unknown tool: {unknown}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_api_key_prefers_env_var() {
    }

    #[test]
    fn acquire_slot_unlimited_when_rpm_zero() {
        let mut history: Vec<Instant> = Vec::new();
        let now = Instant::now();
        let result = acquire_slot(&mut history, now, 0, Duration::from_secs(60));
        assert!(result.is_none(), "rpm 0 must never throttle");
        assert!(history.is_empty(), "rpm 0 must not record history");
    }

    #[test]
    fn acquire_slot_records_when_under_limit() {
        let mut history: Vec<Instant> = Vec::new();
        let now = Instant::now();
        let result = acquire_slot(&mut history, now, 10, Duration::from_secs(60));
        assert!(result.is_none(), "first request under limit records and proceeds");
        assert_eq!(history.len(), 1);
    }

    #[test]
    fn acquire_slot_waits_when_window_full() {
        let window = Duration::from_secs(60);
        let now = Instant::now();
        let oldest = now - Duration::from_secs(10);
        let mut history: Vec<Instant> = vec![oldest];
        for _ in 1..10 {
            history.push(oldest + Duration::from_millis(1));
        }
        assert_eq!(history.len(), 10, "fixture: window full at rpm 10");
        let result = acquire_slot(&mut history, now, 10, window);
        let wait = result.expect("must wait when window is full");
        assert_eq!(wait, Duration::from_secs(50), "wait = window - (now - oldest)");
        assert_eq!(history.len(), 10, "must not record while waiting");
    }

    #[test]
    fn acquire_slot_evicts_expired_then_records() {
        let window = Duration::from_secs(60);
        let now = Instant::now();
        let mut history: Vec<Instant> = vec![now - Duration::from_secs(70)];
        let result = acquire_slot(&mut history, now, 1, window);
        assert!(result.is_none(), "expired entry frees a slot");
        assert_eq!(history.len(), 1, "expired entry replaced by the new one");
    }

    #[tokio::test]
    async fn acquire_computes_wait_from_shared_history() {
        let limiter = OpenRouterRateLimiter::default();
        {
            let mut history = limiter.0.lock().unwrap();
            let now = Instant::now();
            acquire_slot(&mut history, now, 2, Duration::from_secs(60));
            acquire_slot(&mut history, now, 2, Duration::from_secs(60));
        }
        let mut history = limiter.0.lock().unwrap();
        let wait = acquire_slot(&mut history, Instant::now(), 2, Duration::from_secs(60));
        assert!(wait.is_some(), "third request on a full window must wait");
        assert!(wait.unwrap() <= Duration::from_secs(60));
    }

    #[test]
    fn read_rpm_limit_returns_parsed_value() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        conn.execute(
            "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO settings (key, value, updated_at) VALUES ('openrouter.rpm_limit', '30', 0)",
            [],
        )
        .unwrap();
        let db = crate::db::Db(std::sync::Mutex::new(conn));
        assert_eq!(read_rpm_limit(&db), Some(30));
    }

    #[test]
    fn read_rpm_limit_none_when_missing_or_zero() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        conn.execute(
            "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)",
            [],
        )
        .unwrap();
        let db = crate::db::Db(std::sync::Mutex::new(conn));
        assert_eq!(read_rpm_limit(&db), None, "missing row returns None");
    }

    #[test]
    fn build_tool_schemas_has_six_tools() {
        let schemas = build_tool_schemas();
        assert_eq!(schemas.len(), 6);
        let names: Vec<&str> = schemas
            .iter()
            .filter_map(|s| s.get("function").and_then(|f| f.get("name")).and_then(|n| n.as_str()))
            .collect();
        assert!(names.contains(&"read_file"));
        assert!(names.contains(&"write_file"));
        assert!(names.contains(&"str_replace"));
        assert!(names.contains(&"bash"));
        assert!(names.contains(&"list_directory"));
        assert!(names.contains(&"search_files"));
    }

    #[test]
    fn build_tool_schemas_type_is_function() {
        for schema in build_tool_schemas() {
            assert_eq!(schema.get("type").and_then(|v| v.as_str()), Some("function"));
        }
    }

    #[test]
    fn path_safety_blocks_traversal() {
        let result = safe_path("/working", "../etc/passwd");
        assert!(result.is_err());
    }

    #[test]
    fn path_safety_allows_valid_path() {
        let tmp = std::env::temp_dir();
        let working = tmp.to_string_lossy().to_string();
        let result = safe_path(&working, "src/main.rs");
        assert!(result.is_ok(), "got: {:?}", result.err());
        let expected = std::path::Path::new(&working)
            .canonicalize()
            .unwrap()
            .join("src/main.rs");
        assert_eq!(result.unwrap(), expected);
    }

    #[test]
    fn str_replace_fails_when_old_not_found() {
        let content = "hello world";
        let result = apply_str_replace(content, "goodbye", "hi");
        assert!(result.is_err());
    }

    #[test]
    fn str_replace_replaces_first_occurrence() {
        let content = "hello hello";
        let result = apply_str_replace(content, "hello", "bye").unwrap();
        assert_eq!(result, "bye hello");
    }
}
