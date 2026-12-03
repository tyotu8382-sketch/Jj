//! The AI Assistant: a chat panel inside the editor that drives the open
//! place with Claude (Anthropic) or ChatGPT (OpenAI).
//!
//! It works with no computer nearby, which matters on a phone: the person
//! pastes an API key, types what they want ("make a red car that drives
//! with WASD"), and the model calls the same tools the MCP server offers
//! (src/mcp/tools.rs) — read the tree, create instances, write scripts,
//! run Luau, press Play, take screenshots. Its calls go through the MCP
//! module's in-window channel, so they take the same tool groups, the same
//! "ask me before" confirmation and land in the same activity log as an
//! external agent's.
//!
//! - **provider.rs**: the two HTTP APIs and the tool-use loop, on a
//!   background thread; tool calls wait for the editor's UI thread.
//! - **settings.rs**: provider, model and keys, kept in the config folder
//!   (mode 0600).
//! - **ui.rs**: the top-bar button and the chat window.

pub mod provider;
pub mod settings;
pub mod ui;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Receiver;
use std::sync::Arc;
use std::time::Instant;

use provider::{Event, History, Provider};
use settings::AiSettings;

/// One line of the chat as the panel shows it.
#[derive(Clone)]
pub enum Line {
    User(String),
    Assistant(String),
    /// A tool call: name, short argument summary, outcome (None = running).
    Tool { name: String, args: String, ok: Option<bool>, result: String },
    /// Something went wrong (network, key, API error).
    Error(String),
    /// A quiet note (stopped, new chat).
    Note(String),
    /// A picture a tool returned (a screenshot), ready to draw.
    Shot(egui::TextureHandle),
}

/// A chat taken away by New chat, kept so Undo can bring it back (until the
/// next message is sent).
pub struct Cleared {
    pub lines: Vec<Line>,
    pub history: History,
    pub provider: Option<Provider>,
}

/// A turn running on the background thread.
pub struct Running {
    pub events: Receiver<Event>,
    pub cancel: Arc<AtomicBool>,
    pub started: Instant,
}

#[derive(Default)]
pub struct Ai {
    pub settings: AiSettings,
    loaded: bool,
    pub open: bool,
    pub lines: Vec<Line>,
    /// The conversation as the provider wants it back (with the model's own
    /// blocks kept unchanged), and which provider it belongs to.
    pub history: History,
    pub history_provider: Option<Provider>,
    pub input: String,
    pub running: Option<Running>,
    pub show_settings: bool,
    pub show_key: bool,
    /// Wakes the editor when the background thread has news.
    pub repaint: Option<egui::Context>,
    /// Scroll the chat to the end on the next frame.
    pub scroll_down: bool,
    /// A message to send once the editor is up (RUSTUDIO_AI_SEND).
    auto_send: Option<String>,
    /// The chat New chat cleared, for Undo.
    pub cleared: Option<Cleared>,
    /// Screenshots so far (texture names stay unique).
    shots: u64,
}

impl Ai {
    pub fn load(&mut self) {
        if self.loaded {
            return;
        }
        self.loaded = true;
        self.settings = AiSettings::load();
        // First run without a key: open on the settings page.
        if self.settings.key(self.settings.provider).is_empty() {
            self.show_settings = true;
        }
        // Screenshots and tests: RUSTUDIO_AI_PANEL=1 opens the panel,
        // RUSTUDIO_AI_PROVIDER=claude|openai and RUSTUDIO_AI_KEY set them
        // for this run, RUSTUDIO_AI_SEND sends a message at the start.
        if let Ok(v) = std::env::var("RUSTUDIO_AI_PANEL") {
            self.open = !v.is_empty() && v != "0";
            self.show_settings = v == "settings";
        }
        match std::env::var("RUSTUDIO_AI_PROVIDER").as_deref() {
            Ok("openai") | Ok("chatgpt") => self.settings.provider = Provider::OpenAi,
            Ok("claude") => self.settings.provider = Provider::Claude,
            _ => {}
        }
        if let Ok(k) = std::env::var("RUSTUDIO_AI_KEY") {
            *self.settings.key_mut(self.settings.provider) = k;
            self.show_settings = false;
        }
        self.auto_send = std::env::var("RUSTUDIO_AI_SEND").ok().filter(|s| !s.is_empty());
    }

    pub fn busy(&self) -> bool {
        self.running.is_some()
    }

    pub fn stop(&mut self) {
        if let Some(r) = &self.running {
            r.cancel.store(true, Ordering::Release);
        }
    }

    /// Starts afresh; the old chat stays for [`Ai::undo_new_chat`].
    pub fn new_chat(&mut self) {
        self.stop();
        self.running = None;
        let lines = std::mem::take(&mut self.lines);
        let history = std::mem::take(&mut self.history);
        let provider = self.history_provider.take();
        if !lines.is_empty() {
            self.cleared = Some(Cleared { lines, history, provider });
        }
    }

    /// Brings back the chat New chat cleared (when nothing was sent since).
    pub fn undo_new_chat(&mut self) {
        if self.busy() || !self.lines.is_empty() {
            return;
        }
        if let Some(c) = self.cleared.take() {
            self.lines = c.lines;
            self.history = c.history;
            self.history_provider = c.provider;
            self.scroll_down = true;
        }
    }
}

impl crate::app::Editor {
    /// Starts a turn with what the person typed.
    pub fn ai_send(&mut self, text: String) {
        let text = text.trim().to_string();
        if text.is_empty() || self.ai.busy() {
            return;
        }
        let provider = self.ai.settings.provider;
        let key = self.ai.settings.key(provider).trim().to_string();
        if key.is_empty() {
            self.ai.show_settings = true;
            self.ai.lines.push(Line::Error(format!("Paste your {} API key first (the gear button).", provider.label())));
            return;
        }
        // A conversation belongs to one provider: switching starts afresh.
        if self.ai.history_provider.is_some_and(|p| p != provider) {
            self.ai.history = History::default();
            self.ai.lines.push(Line::Note(format!("Switched to {}: new conversation.", provider.label())));
        }
        self.ai.history_provider = Some(provider);
        self.ai.cleared = None;
        self.ai.lines.push(Line::User(text.clone()));
        self.ai.scroll_down = true;
        let cfg = provider::Config {
            provider,
            key,
            model: self.ai.settings.model(provider).to_string(),
            effort: self.ai.settings.effort(provider).to_string(),
            context: self.ai_context(),
        };
        let history = std::mem::take(&mut self.ai.history);
        let jobs = self.mcp.local_sender();
        let (events, cancel) = provider::start(cfg, history, text, jobs, self.ai.repaint.clone());
        self.ai.running = Some(Running { events, cancel, started: Instant::now() });
    }

    /// What the model is told about the window each turn.
    fn ai_context(&self) -> String {
        let doc = &self.game.doc;
        format!(
            "Open place: \"{}\"{}. Mode: {}. Platform: {}.",
            doc.title,
            doc.path.as_ref().map(|p| format!(" ({})", p.display())).unwrap_or_default(),
            self.mcp_mode(),
            if cfg!(target_os = "android") { "Android phone/tablet (touch screen, small display)" } else { "desktop" },
        )
    }

    /// Collects what the background thread sent (every frame).
    pub fn ai_tick(&mut self, ctx: &egui::Context) {
        self.ai.load();
        if self.ai.repaint.is_none() {
            self.ai.repaint = Some(ctx.clone());
        }
        if let Some(t) = self.ai.auto_send.take() {
            self.ai_send(t);
        }
        let Some(run) = &self.ai.running else { return };
        let events: Vec<Event> = run.events.try_iter().collect();
        let mut finished = false;
        for e in events {
            self.ai.scroll_down = true;
            match e {
                Event::Text(t) => self.ai.lines.push(Line::Assistant(t)),
                Event::ToolStart { name, args } => self.ai.lines.push(Line::Tool { name, args, ok: None, result: String::new() }),
                Event::ToolDone { ok, result, image } => {
                    if let Some(Line::Tool { ok: o, result: r, .. }) = self.ai.lines.iter_mut().rev().find(|l| matches!(l, Line::Tool { ok: None, .. })) {
                        *o = Some(ok);
                        *r = result;
                    }
                    if let Some(img) = image {
                        self.ai.shots += 1;
                        let tex = ctx.load_texture(format!("ai-shot-{}", self.ai.shots), img, egui::TextureOptions::LINEAR);
                        self.ai.lines.push(Line::Shot(tex));
                    }
                }
                Event::Error(e) => self.ai.lines.push(Line::Error(e)),
                Event::Done { history, stopped } => {
                    self.ai.history = history;
                    if stopped {
                        self.ai.lines.push(Line::Note("Stopped.".into()));
                    }
                    finished = true;
                }
            }
        }
        if finished {
            self.ai.running = None;
        } else {
            ctx.request_repaint_after(std::time::Duration::from_millis(100));
        }
    }
}
