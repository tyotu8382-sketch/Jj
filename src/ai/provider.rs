//! The model side of the AI Assistant: Claude's Messages API and OpenAI's
//! Chat Completions API, both with tool use, over plain HTTPS (ureq).
//!
//! A turn runs on its own thread: send the conversation, show any text,
//! run each tool call the model asked for (handed to the editor's UI thread
//! as an MCP [`Job`] and waited for), send the results back, and repeat
//! until the model answers without calling a tool, the person presses
//! Stop, or [`MAX_STEPS`] is reached.
//!
//! The conversation is kept in the provider's own message format, so what
//! the model returned (Claude's thinking blocks included) goes back to it
//! unchanged on the next request.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Arc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value as J};

use crate::mcp::server::{Job, ToolResult};

/// Model requests (and tool rounds) in one turn before it stops.
const MAX_STEPS: usize = 60;
/// How long one HTTP request may take.
const HTTP_TIMEOUT: Duration = Duration::from_secs(600);
/// How long one tool call may take in the editor.
const TOOL_TIMEOUT: Duration = Duration::from_secs(20 * 60);
/// Tool output kept in the conversation (a huge tree or log costs tokens).
const MAX_TOOL_TEXT: usize = 40_000;

const ANTHROPIC_URL: &str = "https://api.anthropic.com/v1/messages";
/// Test servers: `RUSTUDIO_AI_ANTHROPIC_URL` / `RUSTUDIO_AI_OPENAI_URL`
/// replace the endpoints (tests/ai_mock.py answers like either API).
fn url(var: &str, default: &str) -> String {
    std::env::var(var).ok().filter(|v| !v.is_empty()).unwrap_or_else(|| default.to_string())
}

/// Models the API's server-side fallback takes (Haiku has none).
fn has_fallback(model: &str) -> bool {
    ["claude-opus-5", "claude-sonnet-5-5", "claude-fable-5"].iter().any(|p| model.starts_with(p))
}
const ANTHROPIC_VERSION: &str = "2026-10-21";
/// Lets the API re-run a declined request on a fallback model.
const ANTHROPIC_BETA: &str = "server-side-fallback-2026-07-01";
const OPENAI_URL: &str = "https://api.openai.com/v1/chat/completions";

/// The tools the assistant may use: the MCP server's, minus the ones for
/// profiling, plugins, uploads, File Sync and live Team Create (an external
/// agent can still use those over MCP).
pub const TOOLS: &[&str] = &[
    "session_info",
    "get_tree",
    "get_properties",
    "get_source",
    "grep_scripts",
    "read_output",
    "screenshot",
    "run_luau",
    "set_properties",
    "set_source",
    "create_instance",
    "clone_instance",
    "delete_instances",
    "move_instance",
    "insert_model",
    "undo",
    "redo",
    "play",
    "stop",
    "send_input",
    "set_camera",
    "save_place",
];

const SYSTEM: &str = "You are the AI Assistant built into rustudio, a Roblox Studio made by the community that runs on desktops and on Android phones. \
The person describes what they want in their game and you build it in the place that is open, using your tools: read the instance tree and properties, \
create, change, clone, move and delete instances, write scripts (Script, LocalScript, ModuleScript) in Luau, run Luau in the edit DataModel, \
press Play and Stop, send input, and take screenshots to check your work.\n\n\
How to work:\n\
- Look before you change: use get_tree / get_properties on the parts you need, not the whole place.\n\
- Build with real Roblox API and Luau that runs in Roblox (Instance.new, CFrame, Vector3, Color3, TweenService, RemoteEvents, ...). Put server code in ServerScriptService, client code in StarterPlayerScripts / StarterGui, shared modules in ReplicatedStorage.\n\
- For many parts at once, one run_luau call that builds them is faster than many create_instance calls. Anchor parts that should not fall. Name things clearly.\n\
- After building something you can see, take a screenshot and fix what looks wrong. After writing gameplay code, you may Play, check read_output for errors, then Stop.\n\
- If a tool call fails, read the error and try another way; do not repeat the same call.\n\n\
Answer like a helpful friend: short, plain, upbeat. The person may be on a phone, so keep replies brief, skip long code listings in chat (the code goes into the place), \
and end with one line saying what you built and how to try it. If something can't be done in rustudio, say so honestly.";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum Provider {
    #[default]
    Claude,
    OpenAi,
}

impl Provider {
    pub fn label(self) -> &'static str {
        match self {
            Provider::Claude => "Claude",
            Provider::OpenAi => "ChatGPT",
        }
    }

    pub fn key_hint(self) -> &'static str {
        match self {
            Provider::Claude => "sk-ant-…  (console.anthropic.com > API keys)",
            Provider::OpenAi => "sk-…  (platform.openai.com > API keys)",
        }
    }
}

/// The conversation in the provider's own message format.
#[derive(Clone, Debug, Default)]
pub struct History {
    pub messages: Vec<J>,
}

/// What a turn needs.
pub struct Config {
    pub provider: Provider,
    pub key: String,
    pub model: String,
    /// The effort level to ask for; "" leaves the model's default.
    pub effort: String,
    /// A line about the window (place, mode, platform).
    pub context: String,
}

/// What the background thread tells the panel.
pub enum Event {
    Text(String),
    ToolStart { name: String, args: String },
    /// `image`: the picture a tool returned (a screenshot), decoded here so
    /// the UI thread only uploads it.
    ToolDone { ok: bool, result: String, image: Option<egui::ColorImage> },
    Error(String),
    /// The turn ended; the conversation to keep.
    Done { history: History, stopped: bool },
}

/// One tool call the model asked for.
struct Call {
    id: String,
    name: String,
    input: J,
}

/// What one model request gave back.
struct Reply {
    text: String,
    calls: Vec<Call>,
    /// The note to show when the model stopped for a reason worth telling.
    stop_note: Option<String>,
}

/// Starts a turn: `text` from the person, on top of `history`.
pub fn start(cfg: Config, history: History, text: String, jobs: Sender<Job>, repaint: Option<egui::Context>) -> (Receiver<Event>, Arc<AtomicBool>) {
    let (tx, rx) = channel();
    let cancel = Arc::new(AtomicBool::new(false));
    let stop = cancel.clone();
    std::thread::Builder::new()
        .name("ai-assistant".into())
        .spawn(move || {
            let send = |e: Event| {
                let _ = tx.send(e);
                if let Some(c) = &repaint {
                    c.request_repaint();
                }
            };
            let mut history = history;
            let stopped = run(&cfg, &mut history, text, &jobs, &stop, &send);
            send(Event::Done { history, stopped });
        })
        .expect("spawn the AI thread");
    (rx, cancel)
}

/// The tool-use loop. Returns whether the person stopped it.
fn run(cfg: &Config, history: &mut History, text: String, jobs: &Sender<Job>, stop: &AtomicBool, send: &dyn Fn(Event)) -> bool {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(HTTP_TIMEOUT))
        .http_status_as_error(false)
        .user_agent(concat!("rustudio/", env!("CARGO_PKG_VERSION")))
        .build()
        .into();
    let tools = tool_defs(cfg.provider);
    let system = format!("{SYSTEM}\n\n{}", cfg.context);
    let mark = history.messages.len();
    history.messages.push(json!({ "role": "user", "content": text }));
    for _ in 0..MAX_STEPS {
        if stop.load(Ordering::Acquire) {
            return true;
        }
        let reply = match cfg.provider {
            Provider::Claude => claude_request(&agent, cfg, &system, &tools, history),
            Provider::OpenAi => openai_request(&agent, cfg, &system, &tools, history),
        };
        let reply = match reply {
            Ok(r) => r,
            Err(e) => {
                send(Event::Error(e));
                // Leave the conversation as it was before this turn, so a
                // retry doesn't send a half-finished exchange.
                history.messages.truncate(mark);
                return false;
            }
        };
        if !reply.text.trim().is_empty() {
            send(Event::Text(reply.text.trim().to_string()));
        }
        if let Some(n) = reply.stop_note {
            send(Event::Error(n));
        }
        if reply.calls.is_empty() {
            return false;
        }
        // Every call gets a result, even after Stop (the API wants one per call).
        let mut results = Vec::new();
        for call in &reply.calls {
            let r = if stop.load(Ordering::Acquire) {
                ToolResult::error("The person pressed Stop before this ran.")
            } else {
                send(Event::ToolStart { name: call.name.clone(), args: short_args(&call.input) });
                let r = run_tool(jobs, call);
                send(Event::ToolDone { ok: !r.is_error, result: clip(&r.summary(), 300), image: tool_image(&r) });
                r
            };
            results.push(r);
        }
        match cfg.provider {
            Provider::Claude => claude_results(history, &reply.calls, results),
            Provider::OpenAi => openai_results(history, &reply.calls, results),
        }
    }
    send(Event::Error(format!("Stopped after {MAX_STEPS} steps. Say \"continue\" to keep going.")));
    false
}

/// Hands a call to the editor and waits for its answer.
fn run_tool(jobs: &Sender<Job>, call: &Call) -> ToolResult {
    if !TOOLS.contains(&call.name.as_str()) {
        return ToolResult::error(format!("There is no tool named {} here.", call.name));
    }
    let (reply, answer) = channel();
    let args = if call.input.is_object() { call.input.clone() } else { json!({}) };
    let job = Job { tool: call.name.clone(), args, client: "AI Assistant".into(), reply };
    if jobs.send(job).is_err() {
        return ToolResult::error("The editor isn't taking calls right now.");
    }
    answer.recv_timeout(TOOL_TIMEOUT).unwrap_or_else(|_| ToolResult::error("The editor didn't answer this call in time."))
}

/// The tool list in the provider's format.
fn tool_defs(p: Provider) -> Vec<J> {
    crate::mcp::tools::list()
        .into_iter()
        .filter(|t| t["name"].as_str().is_some_and(|n| TOOLS.contains(&n)))
        .map(|t| match p {
            Provider::Claude => json!({
                "name": t["name"],
                "description": t["description"],
                "input_schema": t["inputSchema"],
            }),
            Provider::OpenAi => json!({
                "type": "function",
                "function": {
                    "name": t["name"],
                    "description": t["description"],
                    "parameters": t["inputSchema"],
                },
            }),
        })
        .collect()
}

/// POSTs JSON and returns the parsed answer, or a readable error.
fn post(agent: &ureq::Agent, url: &str, headers: &[(&str, &str)], body: &J) -> Result<J, String> {
    let mut req = agent.post(url).header("content-type", "application/json");
    for (k, v) in headers {
        req = req.header(*k, *v);
    }
    let mut resp = req.send(body.to_string()).map_err(|e| format!("Couldn't reach the AI service: {e}. Check your internet connection."))?;
    let status = resp.status().as_u16();
    let text = resp.body_mut().with_config().limit(64 << 20).read_to_string().map_err(|e| format!("Couldn't read the AI service's answer: {e}"))?;
    let v: J = serde_json::from_str(&text).unwrap_or_else(|_| json!({ "raw": clip(&text, 500) }));
    if status >= 400 {
        let msg = v["error"]["message"].as_str().map(String::from).unwrap_or_else(|| clip(&text, 500));
        let hint = match status {
            401 => " Your API key looks wrong: paste it again in settings (the gear button).",
            403 => " This key isn't allowed to use that model.",
            404 => " Check the model name in settings.",
            429 => " Too many requests or out of credit: wait a bit, or add credit to your account.",
            529 | 500..=599 => " The service is busy: try again in a moment.",
            _ => "",
        };
        return Err(format!("Error {status}: {msg}.{hint}"));
    }
    Ok(v)
}

// ---- Claude (Anthropic Messages API)

/// The Messages API request body.
fn claude_body(cfg: &Config, system: &str, tools: &[J], h: &History) -> J {
    let mut body = json!({
        "model": cfg.model,
        "max_tokens": 16000,
        "system": system,
        "tools": tools,
        "messages": h.messages,
    });
    if has_fallback(&cfg.model) {
        body["fallbacks"] = json!("default");
    }
    if !cfg.effort.is_empty() {
        body["output_config"] = json!({ "effort": cfg.effort });
    }
    body
}

fn claude_request(agent: &ureq::Agent, cfg: &Config, system: &str, tools: &[J], h: &mut History) -> Result<Reply, String> {
    let body = claude_body(cfg, system, tools, h);
    let mut headers = vec![("x-api-key", cfg.key.as_str()), ("anthropic-version", ANTHROPIC_VERSION)];
    if has_fallback(&cfg.model) {
        headers.push(("anthropic-beta", ANTHROPIC_BETA));
    }
    let v = post(agent, &url("RUSTUDIO_AI_ANTHROPIC_URL", ANTHROPIC_URL), &headers, &body)?;
    let content = v["content"].as_array().cloned().unwrap_or_default();
    let stop = v["stop_reason"].as_str().unwrap_or("");
    let mut text = String::new();
    let mut calls = Vec::new();
    for b in &content {
        match b["type"].as_str() {
            Some("text") => {
                if !text.is_empty() {
                    text.push('\n');
                }
                text.push_str(b["text"].as_str().unwrap_or(""));
            }
            Some("tool_use") => calls.push(Call {
                id: b["id"].as_str().unwrap_or_default().to_string(),
                name: b["name"].as_str().unwrap_or_default().to_string(),
                input: b["input"].clone(),
            }),
            _ => {}
        }
    }
    let stop_note = match stop {
        "refusal" => Some("Claude declined this request.".to_string()),
        "max_tokens" if calls.is_empty() => Some("The answer hit the length limit. Say \"continue\" for the rest.".to_string()),
        _ => None,
    };
    // A reply cut off mid tool call can't be run: drop the calls.
    if stop == "max_tokens" || stop == "refusal" {
        calls.clear();
    }
    // Kept exactly as returned (thinking blocks included).
    if !content.is_empty() {
        let mut keep = content;
        if stop == "max_tokens" {
            keep.retain(|b| b["type"] != "tool_use");
        }
        if !keep.is_empty() {
            h.messages.push(json!({ "role": "assistant", "content": keep }));
        }
    }
    Ok(Reply { text, calls, stop_note })
}

fn claude_results(h: &mut History, calls: &[Call], results: Vec<ToolResult>) {
    let blocks: Vec<J> = calls
        .iter()
        .zip(results)
        .map(|(c, r)| {
            let content: Vec<J> = r
                .content
                .iter()
                .map(|item| match item["type"].as_str() {
                    Some("image") => json!({
                        "type": "image",
                        "source": { "type": "base64", "media_type": item["mimeType"].as_str().unwrap_or("image/png"), "data": item["data"] },
                    }),
                    _ => json!({ "type": "text", "text": clip(item["text"].as_str().unwrap_or(""), MAX_TOOL_TEXT) }),
                })
                .collect();
            json!({ "type": "tool_result", "tool_use_id": c.id, "content": content, "is_error": r.is_error })
        })
        .collect();
    h.messages.push(json!({ "role": "user", "content": blocks }));
}

// ---- ChatGPT (OpenAI Chat Completions API)

/// The Chat Completions request body.
fn openai_body(cfg: &Config, system: &str, tools: &[J], h: &History) -> J {
    let mut messages = vec![json!({ "role": "system", "content": system })];
    messages.extend(h.messages.iter().cloned());
    let mut body = json!({ "model": cfg.model, "messages": messages, "tools": tools });
    if !cfg.effort.is_empty() {
        body["reasoning_effort"] = json!(cfg.effort);
    }
    body
}

fn openai_request(agent: &ureq::Agent, cfg: &Config, system: &str, tools: &[J], h: &mut History) -> Result<Reply, String> {
    let body = openai_body(cfg, system, tools, h);
    let auth = format!("Bearer {}", cfg.key);
    let v = post(agent, &url("RUSTUDIO_AI_OPENAI_URL", OPENAI_URL), &[("authorization", &auth)], &body)?;
    let choice = &v["choices"][0];
    let msg = &choice["message"];
    let text = msg["content"].as_str().unwrap_or("").to_string();
    let calls: Vec<Call> = msg["tool_calls"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|c| c["type"] == "function")
        .map(|c| Call {
            id: c["id"].as_str().unwrap_or_default().to_string(),
            name: c["function"]["name"].as_str().unwrap_or_default().to_string(),
            input: serde_json::from_str(c["function"]["arguments"].as_str().unwrap_or("{}")).unwrap_or(json!({})),
        })
        .collect();
    let stop_note = match choice["finish_reason"].as_str() {
        Some("length") => Some("The answer hit the length limit. Say \"continue\" for the rest.".to_string()),
        Some("content_filter") => Some("ChatGPT declined this request.".to_string()),
        _ => msg["refusal"].as_str().map(|r| format!("ChatGPT declined: {r}")),
    };
    let mut keep = json!({ "role": "assistant", "content": msg["content"].clone() });
    if let Some(tc) = msg.get("tool_calls").filter(|t| t.is_array() && !t.as_array().unwrap().is_empty()) {
        keep["tool_calls"] = tc.clone();
    }
    h.messages.push(keep);
    Ok(Reply { text, calls, stop_note })
}

fn openai_results(h: &mut History, calls: &[Call], results: Vec<ToolResult>) {
    // Tool messages take text only: images follow in one user message.
    let mut images = Vec::new();
    for (c, r) in calls.iter().zip(results) {
        let mut text = String::new();
        for item in &r.content {
            match item["type"].as_str() {
                Some("image") => {
                    images.push(json!({
                        "type": "image_url",
                        "image_url": { "url": format!("data:{};base64,{}", item["mimeType"].as_str().unwrap_or("image/png"), item["data"].as_str().unwrap_or("")) },
                    }));
                    text.push_str("[screenshot attached in the next message]\n");
                }
                _ => {
                    text.push_str(item["text"].as_str().unwrap_or(""));
                    text.push('\n');
                }
            }
        }
        if r.is_error {
            text = format!("ERROR: {text}");
        }
        h.messages.push(json!({ "role": "tool", "tool_call_id": c.id, "content": clip(text.trim_end(), MAX_TOOL_TEXT) }));
    }
    if !images.is_empty() {
        let mut content = vec![json!({ "type": "text", "text": "Screenshot from the tool call above." })];
        content.extend(images);
        h.messages.push(json!({ "role": "user", "content": content }));
    }
}

// ---- helpers

/// The first image in a tool result, decoded for the chat (None when there
/// is none or it doesn't decode).
fn tool_image(r: &ToolResult) -> Option<egui::ColorImage> {
    let item = r.content.iter().find(|i| i["type"] == "image")?;
    let bytes = crate::mcp::unbase64(item["data"].as_str()?)?;
    let img = image::load_from_memory(&bytes).ok()?.to_rgba8();
    let size = [img.width() as usize, img.height() as usize];
    Some(egui::ColorImage::from_rgba_unmultiplied(size, img.as_raw()))
}

fn clip(s: &str, max: usize) -> String {
    if s.len() <= max {
        return s.to_string();
    }
    let mut end = max;
    while !s.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}… ({} more characters)", &s[..end], s.len() - end)
}

/// A one-line summary of a call's arguments for the chat.
fn short_args(v: &J) -> String {
    let Some(o) = v.as_object() else { return String::new() };
    let parts: Vec<String> = o
        .iter()
        .take(3)
        .map(|(k, v)| {
            let s = match v {
                J::String(s) => s.lines().next().unwrap_or("").to_string(),
                other => other.to_string(),
            };
            format!("{k}: {}", clip(&s, 40))
        })
        .collect();
    parts.join(", ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_listed_tool_exists_in_both_formats() {
        for p in [Provider::Claude, Provider::OpenAi] {
            let defs = tool_defs(p);
            assert_eq!(defs.len(), TOOLS.len(), "a name in TOOLS isn't an MCP tool");
            for d in &defs {
                match p {
                    Provider::Claude => assert_eq!(d["input_schema"]["type"], "object"),
                    Provider::OpenAi => assert_eq!(d["function"]["parameters"]["type"], "object"),
                }
            }
        }
    }

    fn calls() -> Vec<Call> {
        vec![
            Call { id: "a".into(), name: "screenshot".into(), input: json!({}) },
            Call { id: "b".into(), name: "get_tree".into(), input: json!({ "path": "game" }) },
        ]
    }

    fn results() -> Vec<ToolResult> {
        vec![
            ToolResult { content: vec![json!({ "type": "image", "data": "AAAA", "mimeType": "image/png" }), json!({ "type": "text", "text": "shot" })], is_error: false },
            ToolResult::error("no such path"),
        ]
    }

    #[test]
    fn claude_results_are_one_user_message_with_every_result() {
        let mut h = History::default();
        claude_results(&mut h, &calls(), results());
        assert_eq!(h.messages.len(), 1);
        let m = &h.messages[0];
        assert_eq!(m["role"], "user");
        let blocks = m["content"].as_array().unwrap();
        assert_eq!(blocks.len(), 2);
        assert_eq!(blocks[0]["tool_use_id"], "a");
        assert_eq!(blocks[0]["content"][0]["type"], "image");
        assert_eq!(blocks[0]["content"][0]["source"]["media_type"], "image/png");
        assert_eq!(blocks[1]["is_error"], true);
    }

    #[test]
    fn openai_results_send_text_per_call_and_images_after() {
        let mut h = History::default();
        openai_results(&mut h, &calls(), results());
        assert_eq!(h.messages.len(), 3);
        assert_eq!(h.messages[0]["role"], "tool");
        assert_eq!(h.messages[0]["tool_call_id"], "a");
        assert!(h.messages[1]["content"].as_str().unwrap().starts_with("ERROR"));
        assert_eq!(h.messages[2]["role"], "user");
        assert!(h.messages[2]["content"][1]["image_url"]["url"].as_str().unwrap().starts_with("data:image/png;base64,"));
    }

    fn cfg(provider: Provider, model: &str, effort: &str) -> Config {
        Config { provider, key: "k".into(), model: model.into(), effort: effort.into(), context: String::new() }
    }

    #[test]
    fn effort_goes_where_each_api_reads_it_and_only_when_set() {
        let h = History::default();
        let b = claude_body(&cfg(Provider::Claude, "claude-opus-5-5", "high"), "s", &[], &h);
        assert_eq!(b["output_config"]["effort"], "high");
        assert!(b.get("reasoning_effort").is_none());
        let b = claude_body(&cfg(Provider::Claude, "claude-opus-5-5", ""), "s", &[], &h);
        assert!(b.get("output_config").is_none());

        let b = openai_body(&cfg(Provider::OpenAi, "gpt-5", "low"), "s", &[], &h);
        assert_eq!(b["reasoning_effort"], "low");
        assert!(b.get("output_config").is_none());
        let b = openai_body(&cfg(Provider::OpenAi, "gpt-5", ""), "s", &[], &h);
        assert!(b.get("reasoning_effort").is_none());
    }

    #[test]
    fn every_offered_claude_model_but_haiku_gets_the_fallback() {
        for (id, _) in crate::ai::settings::CLAUDE_MODELS {
            assert_eq!(has_fallback(id), !id.starts_with("claude-haiku"), "{id}");
        }
        let b = claude_body(&cfg(Provider::Claude, "claude-fable-5-2", "max"), "s", &[], &History::default());
        assert_eq!(b["fallbacks"], "default");
        assert_eq!(b["output_config"]["effort"], "max");
        // Thinking is always on for Fable 5.2: an explicit setting is a 400.
        assert!(b.get("thinking").is_none());
    }

    #[test]
    fn a_screenshot_result_decodes_to_an_image() {
        let mut png = std::io::Cursor::new(Vec::new());
        image::RgbaImage::from_pixel(3, 2, image::Rgba([255, 0, 0, 255])).write_to(&mut png, image::ImageFormat::Png).unwrap();
        let data = crate::mcp::server::ToolResult {
            content: vec![json!({ "type": "text", "text": "3x2" }), json!({ "type": "image", "data": crate::mcp::base64(png.get_ref()), "mimeType": "image/png" })],
            is_error: false,
        };
        let img = tool_image(&data).expect("decodes");
        assert_eq!(img.size, [3, 2]);
        assert_eq!(img.pixels[0], egui::Color32::from_rgb(255, 0, 0));
        assert!(tool_image(&ToolResult::error("no picture")).is_none());
    }

    #[test]
    fn clip_keeps_char_boundaries() {
        let s = "héllo wörld".repeat(10);
        let c = clip(&s, 7);
        assert!(c.starts_with("héllo"));
        assert!(c.contains("more characters"));
    }
}
