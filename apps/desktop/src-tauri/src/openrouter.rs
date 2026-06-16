// Stub — full implementation added in Tasks 13-15
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tokio::sync::oneshot;

#[derive(Clone, Default)]
pub struct OpenRouterRegistry(pub Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>);

#[derive(Clone, Default)]
pub struct ModelCache(pub Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>);

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenRouterModelEntry {
    pub id: String,
    pub name: String,
    pub context_length: u64,
    pub prompt_price_per_token: f64,
    pub completion_price_per_token: f64,
}

pub async fn run_turn(
    _app: tauri::AppHandle,
    args: crate::turn::SpawnArgs,
    _registry: Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>,
    _mc: Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>,
) -> Result<(), String> {
    Err(format!("OpenRouter run_turn not yet implemented for run {}", args.run_id))
}
