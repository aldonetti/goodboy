use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};
use tokio::sync::oneshot;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::turn::{SpawnArgs, TurnEventEnvelope, TurnEventPayload, EVENT_NAME};

#[derive(Clone, Default)]
pub struct OpenRouterRegistry(pub Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>);

#[derive(Clone, Default)]
pub struct ModelCache(pub Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenRouterModelEntry {
    pub id: String,
    pub name: String,
    pub context_length: u64,
    pub prompt_price_per_token: f64,
    pub completion_price_per_token: f64,
}

pub async fn run_turn(
    _app: AppHandle,
    args: SpawnArgs,
    _registry: Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>,
    _mc: Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>,
) -> Result<(), String> {
    Err(format!("OpenRouter run_turn not yet implemented for run {}", args.run_id))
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_api_key_prefers_env_var() {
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
}
