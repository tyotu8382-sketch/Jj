//! The AI Assistant's top-bar button and chat window.
//!
//! The window: a header with the Claude / ChatGPT switch, the settings
//! (key, model, effort) behind the gear, the chat (the person's messages
//! in bubbles on the right, the assistant's replies as plain text across
//! the panel like chat apps set them, with markdown, code blocks and Copy;
//! each run of tool calls as a card whose rows turn green or red, and the
//! screenshots tools take shown as pictures), suggestions when the chat is
//! empty (with Undo after New chat), and the input row with Send / Stop.
//! Sized for a phone as well as a desktop.

use egui::{Align, Color32, CornerRadius, FontId, Layout, Margin, RichText, Sense, Stroke, StrokeKind, Vec2};
use rustudio_engine::{theme, ti};

use super::provider::Provider;
use super::settings::{CLAUDE_EFFORTS, CLAUDE_MODELS, OPENAI_EFFORTS, OPENAI_MODELS};
use super::Line;
use crate::app::Editor;

const CLAUDE: Color32 = Color32::from_rgb(217, 119, 87);
const OPENAI: Color32 = Color32::from_rgb(16, 163, 127);
const VIOLET: Color32 = Color32::from_rgb(139, 92, 246);
const GOOD: Color32 = Color32::from_rgb(72, 199, 116);
const CARD: Color32 = Color32::from_rgb(30, 32, 39);

const SUGGESTIONS: &[&str] = &[
    "Build a small house with a door that opens",
    "Make a spinning gold coin that gives points",
    "Add a lava floor that kills players",
    "Make an obby with 10 jumps",
    "Look at my place and tell me what's in it",
];

fn brand(p: Provider) -> Color32 {
    match p {
        Provider::Claude => CLAUDE,
        Provider::OpenAi => OPENAI,
    }
}

/// Paints a horizontal two-colour gradient in `r` (egui has no gradient
/// fill: a mesh with coloured corners).
fn gradient(p: &egui::Painter, r: egui::Rect, a: Color32, b: Color32) {
    let mut m = egui::Mesh::default();
    m.colored_vertex(r.left_top(), a);
    m.colored_vertex(r.right_top(), b);
    m.colored_vertex(r.right_bottom(), b);
    m.colored_vertex(r.left_bottom(), a);
    m.add_triangle(0, 1, 2);
    m.add_triangle(0, 2, 3);
    p.add(egui::Shape::mesh(m));
}

impl Editor {
    /// The "AI" button in the top bar (drawn right to left, beside MCP).
    pub fn ai_top_button(&mut self, ui: &mut egui::Ui) {
        let busy = self.ai.busy();
        let font = FontId::proportional(13.0);
        let galley = ui.painter().layout_no_wrap("AI".into(), font, Color32::WHITE);
        let size = Vec2::new(galley.size().x + 34.0, 24.0);
        let (r, resp) = ui.allocate_exact_size(size, Sense::click());
        let p = ui.painter_at(r.expand(1.0));
        // A violet-to-brand pill; brighter when open or hovered.
        let (a, b) = (VIOLET, brand(self.ai.settings.provider));
        let k = if self.ai.open || resp.hovered() { 1.0 } else { 0.8 };
        let inner = r.shrink(1.0);
        gradient(&p, inner, a.gamma_multiply(k), b.gamma_multiply(k));
        // Round the gradient's corners by painting the bar's colour over them.
        p.rect_stroke(r, 6.0, Stroke::new(3.0, theme::MENU_BAR), StrokeKind::Outside);
        p.rect_stroke(inner, 6.0, Stroke::new(2.0, theme::MENU_BAR), StrokeKind::Inside);
        let icon = egui::Rect::from_center_size(egui::pos2(r.min.x + 13.0, r.center().y), Vec2::splat(14.0));
        if busy {
            // Spins while the assistant works.
            let t = ui.input(|i| i.time) as f32;
            let c = icon.center();
            for i in 0..3 {
                let ang = t * 5.0 + i as f32 * std::f32::consts::TAU / 3.0;
                p.circle_filled(c + Vec2::angled(ang) * 4.5, 1.8, Color32::WHITE);
            }
            ui.ctx().request_repaint();
        } else {
            ti::paint(&p, icon, "sparkles-filled", Color32::WHITE);
        }
        p.galley(egui::pos2(r.min.x + 23.0, r.center().y - galley.size().y / 2.0), galley, Color32::WHITE);
        self.ui_rects.insert("ai.button", r);
        if resp.on_hover_text("AI Assistant: build with Claude or ChatGPT").clicked() {
            self.ai.open = !self.ai.open;
        }
    }

    /// The chat window.
    pub fn ai_window(&mut self, ctx: &egui::Context) {
        if !self.ai.open {
            return;
        }
        let screen = ctx.content_rect();
        let w = (screen.width() - 16.0).clamp(280.0, 480.0);
        let h = (screen.height() - 70.0).clamp(320.0, 720.0);
        let at = self
            .ui_rects
            .get("ai.button")
            .map(|r| egui::pos2(r.max.x + 40.0, r.max.y + 6.0))
            .unwrap_or(egui::pos2(screen.right() - 8.0, 56.0));
        let at = egui::pos2(at.x.min(screen.right() - 8.0).max(screen.left() + w + 8.0), at.y);
        let mut open = true;
        egui::Window::new("AI Assistant")
            .id(egui::Id::new("ai_panel"))
            .open(&mut open)
            .title_bar(false)
            .pivot(egui::Align2::RIGHT_TOP)
            .default_pos(at)
            .default_size(Vec2::new(w, h))
            .min_width(260.0)
            .min_height(300.0)
            .resizable(true)
            .collapsible(false)
            .frame(
                egui::Frame::new()
                    .fill(theme::PANEL)
                    .stroke(Stroke::new(1.0, theme::DIVIDER))
                    .corner_radius(CornerRadius::same(12))
                    .shadow(egui::epaint::Shadow { offset: [0, 8], blur: 24, spread: 0, color: Color32::from_black_alpha(120) }),
            )
            .show(ctx, |ui| {
                ui.set_min_size(Vec2::new(w.min(ui.available_width()), 0.0));
                self.ai_header(ui);
                if self.ai.show_settings {
                    self.ai_settings_ui(ui);
                }
                self.ai_chat(ui);
            });
        if !open {
            self.ai.open = false;
        }
        if let Some(r) = ctx.memory(|m| m.area_rect(egui::Id::new("ai_panel"))) {
            self.ui_rects.insert("ai.panel", r);
        }
    }

    fn ai_header(&mut self, ui: &mut egui::Ui) {
        let full = ui.available_rect_before_wrap();
        let (r, _) = ui.allocate_exact_size(Vec2::new(full.width(), 54.0), Sense::hover());
        let p = ui.painter();
        // Gradient band across the top.
        let band = egui::Rect::from_min_max(r.min, egui::pos2(r.max.x, r.min.y + 3.0));
        gradient(p, band, VIOLET, brand(self.ai.settings.provider));
        let icon = egui::Rect::from_center_size(egui::pos2(r.min.x + 24.0, r.center().y + 1.0), Vec2::splat(22.0));
        p.circle_filled(icon.center(), 16.0, VIOLET.gamma_multiply(0.25));
        ti::paint(p, icon.shrink(2.0), "sparkles-filled", VIOLET);
        p.text(egui::pos2(r.min.x + 46.0, r.center().y - 8.0), egui::Align2::LEFT_CENTER, "AI Assistant", FontId::proportional(15.0), theme::TEXT);
        let model = self.ai.settings.model(self.ai.settings.provider).to_string();
        p.text(egui::pos2(r.min.x + 46.0, r.center().y + 9.0), egui::Align2::LEFT_CENTER, model, FontId::proportional(11.0), theme::TEXT_DIM);

        // Close, settings, new chat (right to left).
        let mut x = r.max.x - 8.0;
        let mut icon_btn = |ui: &mut egui::Ui, name: &str, tip: &str, on: bool| -> bool {
            let b = egui::Rect::from_min_size(egui::pos2(x - 32.0, r.center().y - 16.0), Vec2::splat(32.0));
            x -= 36.0;
            let resp = ui.interact(b, ui.id().with(("ai.hdr", name)), Sense::click());
            if on || resp.hovered() {
                ui.painter().rect_filled(b, 8.0, theme::HOVER_BG);
            }
            ti::paint(ui.painter(), b.shrink(8.0), name, if on { theme::TEXT } else { theme::TEXT_DIM });
            resp.on_hover_text(tip).clicked()
        };
        if icon_btn(ui, "x", "Close", false) {
            self.ai.open = false;
        }
        if icon_btn(ui, "settings", "API key and model", self.ai.show_settings) {
            self.ai.show_settings = !self.ai.show_settings;
        }
        if icon_btn(ui, "plus", "New chat", false) {
            self.ai.new_chat();
        }

        // The provider switch.
        ui.add_space(2.0);
        ui.horizontal(|ui| {
            ui.add_space(10.0);
            let total = ui.available_width() - 10.0;
            let seg = Vec2::new(total / 2.0, 34.0);
            let (track, _) = ui.allocate_exact_size(Vec2::new(total, 34.0), Sense::hover());
            ui.painter().rect_filled(track, 10.0, theme::PANEL_DARK);
            for (i, prov) in [Provider::Claude, Provider::OpenAi].into_iter().enumerate() {
                let s = egui::Rect::from_min_size(track.min + Vec2::new(i as f32 * seg.x, 0.0), seg).shrink(3.0);
                let resp = ui.interact(s, ui.id().with(("ai.prov", i)), Sense::click());
                let on = self.ai.settings.provider == prov;
                if on {
                    ui.painter().rect_filled(s, 8.0, brand(prov).gamma_multiply(0.22));
                    ui.painter().rect_stroke(s, 8.0, Stroke::new(1.0, brand(prov)), StrokeKind::Inside);
                } else if resp.hovered() {
                    ui.painter().rect_filled(s, 8.0, theme::HOVER_BG);
                }
                let ic = if prov == Provider::OpenAi { "brand-openai" } else { "sparkles" };
                let label = prov.label();
                let col = if on { theme::TEXT } else { theme::TEXT_DIM };
                let g = ui.painter().layout_no_wrap(label.into(), FontId::proportional(13.0), col);
                let wtot = 18.0 + g.size().x;
                let x0 = s.center().x - wtot / 2.0;
                ti::paint(ui.painter(), egui::Rect::from_center_size(egui::pos2(x0 + 7.0, s.center().y), Vec2::splat(14.0)), ic, if on { brand(prov) } else { col });
                ui.painter().galley(egui::pos2(x0 + 18.0, s.center().y - g.size().y / 2.0), g, col);
                let has_key = !self.ai.settings.key(prov).trim().is_empty();
                if !has_key {
                    ui.painter().circle_filled(egui::pos2(s.max.x - 8.0, s.min.y + 8.0), 3.0, theme::WARN);
                }
                if resp.on_hover_text(if has_key { format!("Use {label}") } else { format!("Use {label} (no key yet)") }).clicked() && !on {
                    if self.ai.busy() {
                        self.ai.stop();
                    }
                    self.ai.settings.provider = prov;
                    let _ = self.ai.settings.save();
                    if !has_key {
                        self.ai.show_settings = true;
                    }
                }
            }
        });
        ui.add_space(6.0);
    }

    fn ai_settings_ui(&mut self, ui: &mut egui::Ui) {
        let prov = self.ai.settings.provider;
        egui::Frame::new().fill(CARD).corner_radius(10).inner_margin(Margin::same(12)).outer_margin(Margin::symmetric(10, 4)).stroke(Stroke::new(1.0, theme::DIVIDER)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            let mut changed = false;
            ui.horizontal(|ui| {
                ui.label(ti::text("key", 14.0).color(brand(prov)));
                ui.label(RichText::new(format!("{} API key", prov.label())).strong());
            });
            ui.add_space(2.0);
            ui.horizontal(|ui| {
                let show = self.ai.show_key;
                let key = self.ai.settings.key_mut(prov);
                let te = egui::TextEdit::singleline(key)
                    .password(!show)
                    .hint_text(prov.key_hint())
                    .desired_width(ui.available_width() - 40.0)
                    .margin(Margin::symmetric(8, 6));
                changed |= ui.add(te).changed();
                let eye = if show { "eye-off" } else { "eye" };
                if ui.add_sized(Vec2::new(32.0, 28.0), egui::Button::new(ti::text(eye, 15.0))).on_hover_text(if show { "Hide" } else { "Show" }).clicked() {
                    self.ai.show_key = !show;
                }
            });
            ui.add_space(8.0);
            ui.horizontal(|ui| {
                ui.label(ti::text("cube", 14.0).color(brand(prov)));
                ui.label(RichText::new("Model").strong());
            });
            let presets = match prov {
                Provider::Claude => CLAUDE_MODELS,
                Provider::OpenAi => OPENAI_MODELS,
            };
            let current = self.ai.settings.model(prov).to_string();
            let shown = presets.iter().find(|(id, _)| *id == current).map(|(_, l)| l.to_string()).unwrap_or_else(|| current.clone());
            egui::ComboBox::from_id_salt(("ai.model", prov as u8)).selected_text(shown).width(ui.available_width()).show_ui(ui, |ui| {
                for (id, label) in presets {
                    if ui.selectable_label(current == *id, *label).clicked() {
                        *self.ai.settings.model_mut(prov) = id.to_string();
                        changed = true;
                    }
                }
            });
            ui.horizontal(|ui| {
                ui.label(RichText::new("or type a model name:").small().color(theme::TEXT_DIM));
                changed |= ui.add(egui::TextEdit::singleline(self.ai.settings.model_mut(prov)).desired_width(ui.available_width()).font(egui::TextStyle::Small)).changed();
            });
            ui.add_space(8.0);
            ui.horizontal(|ui| {
                ui.label(ti::text("brain", 14.0).color(brand(prov)));
                ui.label(RichText::new("Effort").strong());
                ui.label(RichText::new("how hard it thinks").small().color(theme::TEXT_DIM));
            });
            let efforts = match prov {
                Provider::Claude => CLAUDE_EFFORTS,
                Provider::OpenAi => OPENAI_EFFORTS,
            };
            let effort = self.ai.settings.effort(prov).to_string();
            ui.horizontal_wrapped(|ui| {
                ui.spacing_mut().item_spacing = Vec2::new(4.0, 4.0);
                for (id, label) in efforts {
                    let short = label.split(" (").next().unwrap_or(label);
                    let on = effort == *id;
                    let b = egui::Button::new(RichText::new(short).size(12.0).color(if on { Color32::WHITE } else { theme::TEXT_DIM }))
                        .fill(if on { brand(prov).gamma_multiply(0.55) } else { theme::PANEL_DARK })
                        .corner_radius(8)
                        .min_size(Vec2::new(0.0, 26.0));
                    if ui.add(b).on_hover_text(*label).clicked() && !on {
                        *self.ai.settings.effort_mut(prov) = id.to_string();
                        changed = true;
                    }
                }
            });
            ui.add_space(6.0);
            let (site, url) = match prov {
                Provider::Claude => ("console.anthropic.com", "https://console.anthropic.com/settings/keys"),
                Provider::OpenAi => ("platform.openai.com", "https://platform.openai.com/api-keys"),
            };
            ui.horizontal_wrapped(|ui| {
                ui.spacing_mut().item_spacing.x = 3.0;
                ui.label(RichText::new("Get a key at").small().color(theme::TEXT_DIM));
                ui.hyperlink_to(RichText::new(site).small(), url);
                ui.label(RichText::new("(pay-as-you-go API credit, separate from a chat subscription). The key stays on this device.").small().color(theme::TEXT_DIM));
            });
            if changed {
                if let Err(e) = self.ai.settings.save() {
                    ui.colored_label(theme::ERROR, format!("Couldn't save: {e}"));
                }
            }
            ui.add_space(4.0);
            let ready = !self.ai.settings.key(prov).trim().is_empty();
            // One row high (a bare right-to-left layout would take all the
            // height left and push the chat out of the window).
            ui.allocate_ui_with_layout(Vec2::new(ui.available_width(), 32.0), Layout::right_to_left(Align::Center), |ui| {
                let label = if ready { "Done" } else { "Close" };
                if ui.add(egui::Button::new(RichText::new(label).strong().color(Color32::WHITE)).fill(if ready { brand(prov) } else { theme::PANEL_ALT }).corner_radius(8).min_size(Vec2::new(80.0, 30.0))).clicked() {
                    self.ai.show_settings = false;
                }
                if ready {
                    ui.label(RichText::new("Saved").small().color(GOOD));
                }
            });
        });
    }

    fn ai_chat(&mut self, ui: &mut egui::Ui) {
        let input_h = 86.0;
        let chat_h = (ui.available_height() - input_h).max(120.0);
        let mut send: Option<String> = None;
        egui::ScrollArea::vertical()
            .id_salt("ai.chat")
            .auto_shrink([false, false])
            .max_height(chat_h)
            .min_scrolled_height(chat_h)
            .stick_to_bottom(true)
            .show(ui, |ui| {
                ui.add_space(6.0);
                if self.ai.lines.is_empty() {
                    if self.ai.cleared.is_some() && undo_bar(ui) {
                        self.ai.undo_new_chat();
                    }
                    if self.ai.lines.is_empty() {
                        send = self.ai_empty_state(ui);
                    }
                }
                let max_bubble = (ui.available_width() * 0.86).max(160.0);
                let busy = self.ai.busy();
                let mut i = 0;
                while i < self.ai.lines.len() {
                    // Consecutive tool calls share one card.
                    if matches!(self.ai.lines[i], Line::Tool { .. }) {
                        let start = i;
                        while i < self.ai.lines.len() && matches!(self.ai.lines[i], Line::Tool { .. }) {
                            i += 1;
                        }
                        tool_card(ui, &self.ai.lines[start..i], max_bubble);
                        continue;
                    }
                    match &self.ai.lines[i] {
                        Line::User(t) => user_bubble(ui, t, max_bubble),
                        Line::Assistant(t) => {
                            // Copy sits under the reply that ends a turn.
                            let ends_turn = match self.ai.lines.get(i + 1) {
                                None => !busy,
                                Some(next) => matches!(next, Line::User(_)),
                            };
                            ai_reply(ui, t, ends_turn, i);
                        }
                        Line::Shot(tex) => shot(ui, tex),
                        Line::Error(t) => note(ui, "alert-triangle", t, theme::ERROR),
                        Line::Note(t) => note(ui, "circle-dot", t, theme::TEXT_DIM),
                        Line::Tool { .. } => {}
                    }
                    i += 1;
                }
                if let Some(run) = &self.ai.running {
                    thinking(ui, run.started.elapsed().as_secs(), brand(self.ai.settings.provider));
                }
                if self.ai.scroll_down {
                    ui.scroll_to_cursor(Some(Align::Max));
                    self.ai.scroll_down = false;
                }
                ui.add_space(6.0);
            });
        if let Some(s) = send {
            self.ai_send(s);
        }
        self.ai_input(ui);
    }

    /// Suggestions when the chat is empty; returns one the person tapped.
    fn ai_empty_state(&mut self, ui: &mut egui::Ui) -> Option<String> {
        let mut pick = None;
        ui.vertical_centered(|ui| {
            ui.add_space(18.0);
            let (r, _) = ui.allocate_exact_size(Vec2::splat(56.0), Sense::hover());
            ui.painter().circle_filled(r.center(), 28.0, VIOLET.gamma_multiply(0.18));
            ti::paint(ui.painter(), r.shrink(14.0), "sparkles-filled", VIOLET);
            ui.add_space(8.0);
            ui.label(RichText::new("What are we building?").size(18.0).strong().color(theme::TEXT));
            ui.add_space(2.0);
            ui.label(RichText::new(format!("{} builds it right in your place.", self.ai.settings.provider.label())).color(theme::TEXT_DIM));
            ui.add_space(14.0);
        });
        for s in SUGGESTIONS {
            ui.horizontal(|ui| {
                ui.add_space(12.0);
                let w = ui.available_width() - 12.0;
                let (r, resp) = ui.allocate_exact_size(Vec2::new(w, 36.0), Sense::click());
                let fill = if resp.hovered() { theme::HOVER_BG } else { CARD };
                ui.painter().rect_filled(r, 10.0, fill);
                ui.painter().rect_stroke(r, 10.0, Stroke::new(1.0, theme::DIVIDER), StrokeKind::Inside);
                ti::paint(ui.painter(), egui::Rect::from_center_size(egui::pos2(r.min.x + 18.0, r.center().y), Vec2::splat(14.0)), "wand", VIOLET);
                ui.painter().text(egui::pos2(r.min.x + 34.0, r.center().y), egui::Align2::LEFT_CENTER, *s, FontId::proportional(13.0), theme::TEXT);
                if resp.clicked() {
                    pick = Some(s.to_string());
                }
            });
            ui.add_space(4.0);
        }
        pick
    }

    fn ai_input(&mut self, ui: &mut egui::Ui) {
        let prov = self.ai.settings.provider;
        let busy = self.ai.busy();
        egui::Frame::new().fill(CARD).corner_radius(12).inner_margin(Margin::same(8)).outer_margin(Margin { left: 10, right: 10, top: 6, bottom: 10 }).stroke(Stroke::new(1.0, brand(prov).gamma_multiply(0.6))).show(ui, |ui| {
            ui.horizontal(|ui| {
                let btn = 40.0;
                let te = egui::TextEdit::multiline(&mut self.ai.input)
                    .id(egui::Id::new("ai.input"))
                    .hint_text(format!("Ask {} to build something…", prov.label()))
                    .desired_rows(2)
                    .desired_width(ui.available_width() - btn - 8.0)
                    .frame(egui::Frame::NONE)
                    .return_key(None);
                let resp = ui.add(te);
                // Enter sends; Shift+Enter is a new line.
                let enter = (resp.has_focus() || resp.lost_focus()) && ui.input(|i| i.key_pressed(egui::Key::Enter) && !i.modifiers.shift);
                if enter && self.ai.input.ends_with('\n') {
                    self.ai.input.pop();
                }
                // (while busy the text stays for after)
                if enter && !busy && !self.ai.input.trim().is_empty() {
                    let t = std::mem::take(&mut self.ai.input);
                    self.ai_send(t);
                    resp.request_focus();
                }
                ui.with_layout(Layout::bottom_up(Align::Center), |ui| {
                    let (r, b) = ui.allocate_exact_size(Vec2::splat(btn), Sense::click());
                    let can = busy || !self.ai.input.trim().is_empty();
                    let fill = if busy { theme::ERROR } else if can { brand(prov) } else { theme::PANEL_ALT };
                    let fill = if b.hovered() && can { fill.gamma_multiply(1.15) } else { fill };
                    ui.painter().rect_filled(r, 10.0, fill);
                    let (ic, tip) = if busy { ("player-stop-filled", "Stop") } else { ("arrow-up", "Send") };
                    ti::paint(ui.painter(), r.shrink(11.0), ic, Color32::WHITE);
                    if b.on_hover_text(tip).clicked() {
                        if busy {
                            self.ai.stop();
                        } else if can {
                            let t = std::mem::take(&mut self.ai.input);
                            self.ai_send(t);
                        }
                    }
                });
            });
        });
    }
}

fn user_bubble(ui: &mut egui::Ui, text: &str, max: f32) {
    ui.with_layout(Layout::right_to_left(Align::Min), |ui| {
        ui.add_space(10.0);
        egui::Frame::new()
            .fill(theme::ACCENT)
            .corner_radius(CornerRadius { nw: 14, ne: 14, sw: 14, se: 4 })
            .inner_margin(Margin::symmetric(12, 8))
            .show(ui, |ui| {
                ui.set_max_width(max);
                ui.add(egui::Label::new(RichText::new(text).color(Color32::WHITE)).wrap());
            });
    });
    ui.add_space(8.0);
}

/// The assistant's reply the way chat apps set it: plain text across the
/// panel (no bubble), with a Copy button under the reply that ends a turn.
fn ai_reply(ui: &mut egui::Ui, text: &str, actions: bool, idx: usize) {
    ui.horizontal(|ui| {
        ui.add_space(14.0);
        ui.vertical(|ui| {
            ui.set_max_width(ui.available_width() - 14.0);
            rich_text(ui, text);
            if actions {
                ui.add_space(2.0);
                copy_button(ui, text, ("ai.copy", idx));
            }
        });
    });
    ui.add_space(10.0);
}

/// A small Copy button that says "Copied" for a moment after a tap.
fn copy_button(ui: &mut egui::Ui, text: &str, id: impl std::hash::Hash + std::fmt::Debug) {
    let id = egui::Id::new(id);
    let now = ui.input(|i| i.time);
    let copied = ui.ctx().data(|d| d.get_temp::<f64>(id)).is_some_and(|t| now - t < 1.5);
    let (icon, label) = if copied { ("check", "Copied") } else { ("copy", "Copy") };
    if icon_text_button(ui, icon, label, 11.5, false).on_hover_text("Copy to the clipboard").clicked() {
        ui.ctx().copy_text(text.to_string());
        ui.ctx().data_mut(|d| d.insert_temp(id, now));
    }
    if copied {
        ui.ctx().request_repaint_after(std::time::Duration::from_millis(300));
    }
}

/// An icon and a word as one button; `framed` gives it a background.
fn icon_text_button(ui: &mut egui::Ui, icon: &str, label: &str, size: f32, framed: bool) -> egui::Response {
    let g = ui.painter().layout_no_wrap(label.into(), FontId::proportional(size), theme::TEXT);
    let pad = if framed { 8.0 } else { 2.0 };
    let (r, resp) = ui.allocate_exact_size(Vec2::new(pad * 2.0 + size + 5.0 + g.size().x, size + 12.0), Sense::click());
    let col = if resp.hovered() { theme::TEXT } else { theme::TEXT_DIM };
    if framed || resp.hovered() {
        ui.painter().rect_filled(r, 7.0, if framed && resp.hovered() { theme::HOVER_BG } else if framed { theme::PANEL_ALT } else { theme::HOVER_BG });
    }
    let ic = egui::Rect::from_center_size(egui::pos2(r.min.x + pad + size / 2.0, r.center().y), Vec2::splat(size));
    ti::paint(ui.painter(), ic, icon, col);
    ui.painter().galley_with_override_text_color(egui::pos2(ic.max.x + 5.0, r.center().y - g.size().y / 2.0), g, col);
    resp
}

/// A screenshot a tool took, across the panel.
fn shot(ui: &mut egui::Ui, tex: &egui::TextureHandle) {
    ui.horizontal(|ui| {
        ui.add_space(14.0);
        let w = (ui.available_width() - 14.0).max(80.0);
        let size = tex.size_vec2();
        let scale = (w / size.x).min(1.0);
        ui.add(egui::Image::new(tex).fit_to_exact_size(size * scale).corner_radius(10)).on_hover_text("Screenshot the assistant took");
    });
    ui.add_space(10.0);
}

/// "Chat cleared · Undo" after New chat; true when Undo was tapped.
fn undo_bar(ui: &mut egui::Ui) -> bool {
    let mut undo = false;
    ui.horizontal(|ui| {
        ui.add_space(10.0);
        egui::Frame::new().fill(CARD).corner_radius(10).inner_margin(Margin::symmetric(12, 6)).stroke(Stroke::new(1.0, theme::DIVIDER)).show(ui, |ui| {
            ui.set_width(ui.available_width() - 10.0);
            ui.horizontal(|ui| {
                ui.label(RichText::new("Chat cleared").size(12.5).color(theme::TEXT_DIM));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    undo = icon_text_button(ui, "arrow-back-up", "Undo", 12.5, true).clicked();
                });
            });
        });
    });
    ui.add_space(4.0);
    undo
}

/// The chat's markdown: ``` code blocks (with Copy), # headings, - and 1.
/// lists, **bold** and `code` spans. Enough for chat, not all of markdown.
fn rich_text(ui: &mut egui::Ui, text: &str) {
    ui.spacing_mut().item_spacing.y = 5.0;
    let mut code: Option<(String, String)> = None; // (language, text)
    let mut blocks = 0;
    for line in text.lines() {
        let trimmed = line.trim_start();
        if let Some(rest) = trimmed.strip_prefix("```") {
            match code.take() {
                Some((lang, body)) => {
                    code_block(ui, &lang, &body, blocks);
                    blocks += 1;
                }
                None => code = Some((rest.trim().to_string(), String::new())),
            }
            continue;
        }
        if let Some((_, body)) = &mut code {
            body.push_str(line);
            body.push('\n');
            continue;
        }
        if trimmed.is_empty() {
            ui.add_space(2.0);
            continue;
        }
        let (prefix, body, size, bold) = block_kind(trimmed);
        let mut job = egui::text::LayoutJob::default();
        if !prefix.is_empty() {
            job.append(&prefix, 4.0, span(size, true, false));
        }
        inline_spans(&mut job, body, size, bold);
        job.wrap.max_width = ui.available_width();
        if size > 14.0 {
            ui.add_space(3.0);
        }
        ui.add(egui::Label::new(job).wrap());
    }
    // A block the model didn't close still shows.
    if let Some((lang, body)) = code {
        if !body.is_empty() {
            code_block(ui, &lang, &body, blocks);
        }
    }
}

/// What a markdown line starts with: (prefix to draw, rest, size, bold).
fn block_kind(line: &str) -> (String, &str, f32, bool) {
    for (mark, size) in [("### ", 14.5), ("## ", 15.5), ("# ", 17.0)] {
        if let Some(rest) = line.strip_prefix(mark) {
            return (String::new(), rest, size, true);
        }
    }
    if let Some(rest) = line.strip_prefix("- ").or_else(|| line.strip_prefix("* ")) {
        return ("•  ".into(), rest, 13.5, false);
    }
    // "1. ", "12) "
    let digits = line.chars().take_while(|c| c.is_ascii_digit()).count();
    if digits > 0 && digits < 4 {
        let after = &line[digits..];
        if let Some(rest) = after.strip_prefix(". ").or_else(|| after.strip_prefix(") ")) {
            return (format!("{}.  ", &line[..digits]), rest, 13.5, false);
        }
    }
    (String::new(), line, 13.5, false)
}

fn span(size: f32, bold: bool, code: bool) -> egui::TextFormat {
    egui::TextFormat {
        font_id: if code { FontId::monospace(size - 1.5) } else { FontId::proportional(size) },
        color: if bold { Color32::WHITE } else if code { Color32::from_rgb(235, 200, 160) } else { theme::TEXT },
        background: if code { theme::PANEL_DARK } else { Color32::TRANSPARENT },
        ..Default::default()
    }
}

/// Appends `text` with its **bold** and `code` spans styled.
fn inline_spans(job: &mut egui::text::LayoutJob, text: &str, size: f32, bold: bool) {
    for (i, part) in text.split('`').enumerate() {
        if i % 2 == 1 {
            job.append(part, 0.0, span(size, false, true));
            continue;
        }
        for (k, piece) in part.split("**").enumerate() {
            if !piece.is_empty() {
                job.append(piece, 0.0, span(size, bold || k % 2 == 1, false));
            }
        }
    }
}

/// A code block with its language and a Copy button on top.
fn code_block(ui: &mut egui::Ui, lang: &str, body: &str, n: usize) {
    let body = body.trim_end();
    egui::Frame::new().fill(theme::PANEL_DARK).corner_radius(8).stroke(Stroke::new(1.0, theme::DIVIDER)).show(ui, |ui| {
        ui.set_width(ui.available_width());
        egui::Frame::new().inner_margin(Margin { left: 10, right: 4, top: 2, bottom: 0 }).show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.label(RichText::new(if lang.is_empty() { "code" } else { lang }).size(11.0).color(theme::TEXT_DIM));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| copy_button(ui, body, ("ai.code", n, body.len())));
            });
        });
        egui::Frame::new().inner_margin(Margin { left: 10, right: 10, top: 0, bottom: 8 }).show(ui, |ui| {
            ui.add(egui::Label::new(RichText::new(body).monospace().size(11.5).color(theme::TEXT)).wrap());
        });
    });
}

/// A run of tool calls: one row each with a status dot.
fn tool_card(ui: &mut egui::Ui, calls: &[Line], max: f32) {
    ui.horizontal(|ui| {
        ui.add_space(10.0);
        egui::Frame::new().fill(theme::PANEL_DARK).corner_radius(10).inner_margin(Margin::symmetric(10, 6)).stroke(Stroke::new(1.0, theme::DIVIDER)).show(ui, |ui| {
            ui.set_max_width(max);
            ui.vertical(|ui| {
            ui.spacing_mut().item_spacing.y = 2.0;
            for c in calls {
                let Line::Tool { name, args, ok, result } = c else { continue };
                let (icon, col) = match ok {
                    None => ("loader-2", theme::WARN),
                    Some(true) => ("circle-check-filled", GOOD),
                    Some(false) => ("circle-x-filled", theme::ERROR),
                };
                let resp = ui
                    .horizontal(|ui| {
                        ui.label(ti::text(icon, 12.0).color(col));
                        ui.label(RichText::new(pretty_tool(name)).size(12.0).strong().color(theme::TEXT));
                        if !args.is_empty() {
                            ui.add(egui::Label::new(RichText::new(args).size(11.0).color(theme::TEXT_DIM)).truncate());
                        }
                    })
                    .response;
                if !result.is_empty() {
                    resp.on_hover_text(result);
                }
                if *ok == Some(false) && !result.is_empty() {
                    ui.add(egui::Label::new(RichText::new(result).size(11.0).color(theme::ERROR)).wrap());
                }
            }
            });
        });
    });
    ui.add_space(8.0);
}

/// "create_instance" → "Create instance".
fn pretty_tool(name: &str) -> String {
    let s = name.replace('_', " ");
    let mut c = s.chars();
    match c.next() {
        Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
        None => s,
    }
}

fn note(ui: &mut egui::Ui, icon: &str, text: &str, col: Color32) {
    ui.horizontal(|ui| {
        ui.add_space(12.0);
        ui.label(ti::text(icon, 13.0).color(col));
        ui.add(egui::Label::new(RichText::new(text).size(12.5).color(col)).wrap());
    });
    ui.add_space(8.0);
}

/// Three bouncing dots and the seconds so far.
fn thinking(ui: &mut egui::Ui, secs: u64, col: Color32) {
    ui.horizontal(|ui| {
        ui.add_space(14.0);
        let (r, _) = ui.allocate_exact_size(Vec2::new(36.0, 18.0), Sense::hover());
        let t = ui.input(|i| i.time) as f32;
        for i in 0..3 {
            let y = (t * 6.0 - i as f32 * 0.7).sin().max(0.0) * 4.0;
            ui.painter().circle_filled(egui::pos2(r.min.x + 6.0 + i as f32 * 11.0, r.center().y - y), 3.5, col);
        }
        ui.label(RichText::new(format!("Working… {secs}s")).size(12.0).color(theme::TEXT_DIM));
        ui.ctx().request_repaint();
    });
    ui.add_space(6.0);
}

#[cfg(test)]
mod tests {
    use super::block_kind;

    #[test]
    fn markdown_lines_are_told_apart() {
        assert_eq!(block_kind("# Title"), (String::new(), "Title", 17.0, true));
        assert_eq!(block_kind("### Small"), (String::new(), "Small", 14.5, true));
        assert_eq!(block_kind("- item"), ("•  ".into(), "item", 13.5, false));
        assert_eq!(block_kind("2. second"), ("2.  ".into(), "second", 13.5, false));
        assert_eq!(block_kind("10) tenth"), ("10.  ".into(), "tenth", 13.5, false));
        // A number that isn't a list stays text.
        assert_eq!(block_kind("2026 was fun"), (String::new(), "2026 was fun", 13.5, false));
        assert_eq!(block_kind("#hashtag"), (String::new(), "#hashtag", 13.5, false));
    }
}
