//! The AI Assistant's settings: which provider, which model and the API
//! keys. Kept in `<config>/rustudio/ai.json` (mode 0600: it holds keys), or
//! `RUSTUDIO_AI_SETTINGS`. A run with `RUSTUDIO_AI_KEEP=0` keeps nothing.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use super::provider::Provider;

/// The Claude models offered in the picker (the first is the default).
/// Claude Fable 5.2 is Anthropic's most capable model (twice Opus 5.5's
/// price per token, longer turns); Opus 5.5 stays the default.
pub const CLAUDE_MODELS: &[(&str, &str)] = &[
    ("claude-opus-5-5", "Claude Opus 5.5 (smart, the default)"),
    ("claude-fable-5-2", "Claude Fable 5.2 (newest and smartest, 2x price)"),
    ("claude-sonnet-5-5", "Claude Sonnet 5.5 (fast, cheaper)"),
    ("claude-haiku-5-5", "Claude Haiku 5.5 (fastest, cheapest)"),
];

/// The ChatGPT models offered in the picker (the first is the default).
/// The field also takes any other model name the key can use.
pub const OPENAI_MODELS: &[(&str, &str)] = &[
    ("gpt-5", "GPT-5"),
    ("gpt-5-mini", "GPT-5 mini (cheaper)"),
];

/// Claude's effort levels (`output_config.effort`, Claude API docs); ""
/// sends none, so the model's own default applies (medium on Opus 5.5).
pub const CLAUDE_EFFORTS: &[(&str, &str)] = &[
    ("", "Auto"),
    ("low", "Low (quickest)"),
    ("medium", "Medium"),
    ("high", "High"),
    ("xhigh", "Extra high"),
    ("max", "Max (slowest, most careful)"),
];

/// ChatGPT's reasoning effort (`reasoning_effort`, reasoning models such
/// as GPT-5); "" sends none.
pub const OPENAI_EFFORTS: &[(&str, &str)] = &[
    ("", "Auto"),
    ("minimal", "Minimal (quickest)"),
    ("low", "Low"),
    ("medium", "Medium"),
    ("high", "High (slowest, most careful)"),
];

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct AiSettings {
    pub provider: Provider,
    pub claude_key: String,
    pub claude_model: String,
    pub claude_effort: String,
    pub openai_key: String,
    pub openai_model: String,
    pub openai_effort: String,
}

impl Default for AiSettings {
    fn default() -> Self {
        AiSettings {
            provider: Provider::Claude,
            claude_key: String::new(),
            claude_model: CLAUDE_MODELS[0].0.into(),
            claude_effort: String::new(),
            openai_key: String::new(),
            openai_model: OPENAI_MODELS[0].0.into(),
            openai_effort: String::new(),
        }
    }
}

fn path() -> Option<PathBuf> {
    if std::env::var("RUSTUDIO_AI_KEEP").is_ok_and(|v| v == "0") {
        return None;
    }
    if let Some(p) = std::env::var_os("RUSTUDIO_AI_SETTINGS") {
        return Some(PathBuf::from(p));
    }
    Some(rustudio_core::paths::config().join("rustudio").join("ai.json"))
}

impl AiSettings {
    pub fn key(&self, p: Provider) -> &str {
        match p {
            Provider::Claude => &self.claude_key,
            Provider::OpenAi => &self.openai_key,
        }
    }

    pub fn key_mut(&mut self, p: Provider) -> &mut String {
        match p {
            Provider::Claude => &mut self.claude_key,
            Provider::OpenAi => &mut self.openai_key,
        }
    }

    pub fn model(&self, p: Provider) -> &str {
        let m = match p {
            Provider::Claude => &self.claude_model,
            Provider::OpenAi => &self.openai_model,
        };
        if m.trim().is_empty() {
            match p {
                Provider::Claude => CLAUDE_MODELS[0].0,
                Provider::OpenAi => OPENAI_MODELS[0].0,
            }
        } else {
            m.trim()
        }
    }

    pub fn model_mut(&mut self, p: Provider) -> &mut String {
        match p {
            Provider::Claude => &mut self.claude_model,
            Provider::OpenAi => &mut self.openai_model,
        }
    }

    /// The effort to send ("" for the model's default).
    pub fn effort(&self, p: Provider) -> &str {
        match p {
            Provider::Claude => self.claude_effort.trim(),
            Provider::OpenAi => self.openai_effort.trim(),
        }
    }

    pub fn effort_mut(&mut self, p: Provider) -> &mut String {
        match p {
            Provider::Claude => &mut self.claude_effort,
            Provider::OpenAi => &mut self.openai_effort,
        }
    }

    pub fn load() -> AiSettings {
        path()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default()
    }

    pub fn save(&self) -> Result<(), String> {
        let Some(file) = path() else { return Ok(()) };
        if let Some(dir) = file.parent() {
            std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        }
        let text = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        let tmp = file.with_extension("json.tmp");
        std::fs::write(&tmp, text).map_err(|e| format!("{}: {e}", tmp.display()))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
        }
        std::fs::rename(&tmp, &file).map_err(|e| format!("{}: {e}", file.display()))
    }
}
