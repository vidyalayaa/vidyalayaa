"""
Professional 7-Slide Academic Presentation Generator for Vidyalayaa B.Tech IT Final Year Project.
Generates:
  - output/Vidyalayaa_Project_Presentation.pptx
  - output/Vidyalayaa_Project_Presentation.pdf (via PowerPoint COM Automation)
"""
import os
import sys
import pptx
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.enum.shapes import MSO_SHAPE

ROOT = r"d:\AI\vidyalayaa"
OUT_DIR = os.path.join(ROOT, "output")
DIAG_DIR = os.path.join(OUT_DIR, "diagrams")
QA_DIR = os.path.join(ROOT, "tmp", "qa")
PPTX_OUT = os.path.join(OUT_DIR, "Vidyalayaa_Project_Presentation.pptx")
PDF_OUT = os.path.join(OUT_DIR, "Vidyalayaa_Project_Presentation.pdf")

os.makedirs(OUT_DIR, exist_ok=True)

# -----------------------------------------------------------------------------
# COLOR PALETTE
# -----------------------------------------------------------------------------
NAVY_DARK = RGBColor(10, 17, 40)        # #0a1128
NAVY_CARD = RGBColor(23, 37, 84)        # #172554
SLATE_DARK = RGBColor(15, 23, 42)       # #0f172a
CARD_DARK = RGBColor(30, 41, 59)        # #1e293b
BORDER_DARK = RGBColor(51, 65, 85)      # #334155

LIGHT_BG = RGBColor(248, 250, 252)      # #f8fafc
WHITE = RGBColor(255, 255, 255)         # #ffffff
CARD_LIGHT = RGBColor(255, 255, 255)
BORDER_LIGHT = RGBColor(226, 232, 240)  # #e2e8f0
BORDER_ACCENT = RGBColor(203, 213, 225) # #cbd5e1

BLUE_PRIMARY = RGBColor(30, 58, 138)    # #1e3a8a
BLUE_ACCENT = RGBColor(37, 99, 235)     # #2563eb
BLUE_LIGHT = RGBColor(96, 165, 250)     # #60a5fa
CYAN_ACCENT = RGBColor(14, 165, 233)    # #0ea5e9
GREEN_ACCENT = RGBColor(22, 163, 74)    # #16a34a
AMBER_ACCENT = RGBColor(217, 119, 6)    # #d97706
PURPLE_ACCENT = RGBColor(147, 51, 234)  # #9333ea
TEXT_DARK = RGBColor(15, 23, 42)        # #0f172a
TEXT_MUTED = RGBColor(71, 85, 105)      # #475569
TEXT_LIGHT = RGBColor(241, 245, 249)    # #f1f5f9
TEXT_CYAN = RGBColor(56, 189, 248)      # #38bdf8

# -----------------------------------------------------------------------------
# HELPER FUNCTIONS
# -----------------------------------------------------------------------------
def set_slide_bg(slide, color_rgb):
    """Sets a solid full-bleed background for the slide."""
    bg_shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5))
    bg_shape.fill.solid()
    bg_shape.fill.fore_color.rgb = color_rgb
    bg_shape.line.fill.background()
    return bg_shape

def add_header(slide, title_text, category_text, subtitle_text=None, dark_theme=False):
    """Adds a standardized professional slide header."""
    # Category Pill
    pill = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(0.4), Inches(3.4), Inches(0.32))
    pill.fill.solid()
    pill.fill.fore_color.rgb = CARD_DARK if dark_theme else RGBColor(239, 246, 255)
    pill.line.color.rgb = CYAN_ACCENT if dark_theme else BLUE_PRIMARY
    pill.line.width = Pt(1)
    
    tf_p = pill.text_frame
    tf_p.word_wrap = True
    tf_p.margin_left = Inches(0.1)
    tf_p.margin_right = Inches(0.1)
    tf_p.margin_top = Inches(0.04)
    tf_p.margin_bottom = Inches(0.04)
    p_p = tf_p.paragraphs[0]
    p_p.text = category_text.upper()
    p_p.font.name = "Arial"
    p_p.font.size = Pt(9)
    p_p.font.bold = True
    p_p.font.color.rgb = TEXT_CYAN if dark_theme else BLUE_PRIMARY

    # Main Title
    tb_title = slide.shapes.add_textbox(Inches(0.8), Inches(0.78), Inches(11.733), Inches(0.48))
    tf_t = tb_title.text_frame
    tf_t.word_wrap = True
    tf_t.margin_left = Inches(0)
    tf_t.margin_top = Inches(0)
    p_t = tf_t.paragraphs[0]
    p_t.text = title_text
    p_t.font.name = "Arial"
    p_t.font.size = Pt(22)
    p_t.font.bold = True
    p_t.font.color.rgb = TEXT_LIGHT if dark_theme else TEXT_DARK

    # Subtitle
    if subtitle_text:
        tb_sub = slide.shapes.add_textbox(Inches(0.8), Inches(1.28), Inches(11.733), Inches(0.32))
        tf_s = tb_sub.text_frame
        tf_s.word_wrap = True
        tf_s.margin_left = Inches(0)
        tf_s.margin_top = Inches(0)
        p_s = tf_s.paragraphs[0]
        p_s.text = subtitle_text
        p_s.font.name = "Arial"
        p_s.font.size = Pt(11)
        p_s.font.color.rgb = RGBColor(148, 163, 184) if dark_theme else TEXT_MUTED

def add_card(slide, left, top, width, height, bg_rgb, border_rgb=None, border_width=1):
    """Creates a stylized rectangular card."""
    card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    card.fill.solid()
    card.fill.fore_color.rgb = bg_rgb
    if border_rgb:
        card.line.color.rgb = border_rgb
        card.line.width = Pt(border_width)
    else:
        card.line.fill.background()
    return card

def add_bullet(tf, title, desc, title_color=TEXT_DARK, desc_color=TEXT_MUTED, title_size=10.5, desc_size=9.5, space_after=3):
    """Adds a two-part bold-title + description paragraph to a text frame."""
    p = tf.add_paragraph()
    p.space_after = Pt(space_after)
    
    r_t = p.add_run()
    r_t.text = title + " "
    r_t.font.name = "Arial"
    r_t.font.size = Pt(title_size)
    r_t.font.bold = True
    r_t.font.color.rgb = title_color
    
    r_d = p.add_run()
    r_d.text = desc
    r_d.font.name = "Arial"
    r_d.font.size = Pt(desc_size)
    r_d.font.color.rgb = desc_color
    return p

# -----------------------------------------------------------------------------
# BUILD PRESENTATION
# -----------------------------------------------------------------------------
def build_presentation():
    print("Initializing PowerPoint presentation builder...")
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    # =========================================================================
    # SLIDE 1: TITLE SLIDE (DARK THEME)
    # =========================================================================
    print("Building Slide 1: Title Slide...")
    s1 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s1, NAVY_DARK)

    # Top Category Pill
    pill1 = s1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(1.0), Inches(0.9), Inches(4.8), Inches(0.35))
    pill1.fill.solid()
    pill1.fill.fore_color.rgb = CARD_DARK
    pill1.line.color.rgb = CYAN_ACCENT
    pill1.line.width = Pt(1)
    tf1_p = pill1.text_frame
    tf1_p.margin_left = Inches(0.15)
    tf1_p.margin_top = Inches(0.05)
    p = tf1_p.paragraphs[0]
    p.text = "B.TECH (INFORMATION TECHNOLOGY) FINAL YEAR PROJECT DEFENSE"
    p.font.name = "Arial"
    p.font.size = Pt(9.5)
    p.font.bold = True
    p.font.color.rgb = TEXT_CYAN

    # Main Project Title
    tb_t1 = s1.shapes.add_textbox(Inches(1.0), Inches(1.35), Inches(7.6), Inches(0.9))
    tf_t1 = tb_t1.text_frame
    tf_t1.word_wrap = True
    p_t1 = tf_t1.paragraphs[0]
    p_t1.text = "VIDYALAYAA"
    p_t1.font.name = "Arial Black"
    p_t1.font.size = Pt(44)
    p_t1.font.bold = True
    p_t1.font.color.rgb = WHITE

    # Project Subtitle
    tb_s1 = s1.shapes.add_textbox(Inches(1.0), Inches(2.28), Inches(7.6), Inches(0.8))
    tf_s1 = tb_s1.text_frame
    tf_s1.word_wrap = True
    p_s1 = tf_s1.paragraphs[0]
    p_s1.text = "Cloud-Native Multi-Tenant School Management SaaS with Hardware-Integrated NFC Attendance & Privacy-First AI"
    p_s1.font.name = "Arial"
    p_s1.font.size = Pt(14)
    p_s1.font.color.rgb = BLUE_LIGHT

    # 4 Core Architectural Badges (2x2 Grid)
    badges = [
        ("Multi-Tenant Architecture", "Single PostgreSQL 17 database enforced by FORCED Row-Level Security (RLS) & composite FKs (school_id, id).", GREEN_ACCENT),
        ("$15 Edge IoT NFC Terminal", "Open ESP32-S3 hardware + PN532 + DS3231 RTC with local LittleFS flash queueing for offline resilience.", CYAN_ACCENT),
        ("Sub-5s Real-Time Outbox Alerts", "Non-blocking Transactional Outbox pattern drained via SKIP LOCKED background worker with FCM push.", AMBER_ACCENT),
        ("Zero-PII Academic AI Engine", "Cloudflare Workers AI generating personalized 7-day revision plans using 100% anonymized student vectors.", PURPLE_ACCENT),
    ]

    for idx, (b_title, b_desc, b_color) in enumerate(badges):
        bx = 1.0 + (idx % 2) * 3.85
        by = 3.25 + (idx // 2) * 1.85
        card_b = add_card(s1, bx, by, 3.65, 1.65, CARD_DARK, BORDER_DARK, 1)
        tf_b = card_b.text_frame
        tf_b.word_wrap = True
        tf_b.margin_left = Inches(0.2)
        tf_b.margin_top = Inches(0.18)
        tf_b.margin_right = Inches(0.2)
        
        # Title with colored bullet
        p_bt = tf_b.paragraphs[0]
        p_bt.text = f"■  {b_title}"
        p_bt.font.name = "Arial"
        p_bt.font.size = Pt(11)
        p_bt.font.bold = True
        p_bt.font.color.rgb = b_color
        p_bt.space_after = Pt(4)
        
        # Desc
        p_bd = tf_b.add_paragraph()
        p_bd.text = b_desc
        p_bd.font.name = "Arial"
        p_bd.font.size = Pt(9.5)
        p_bd.font.color.rgb = RGBColor(203, 213, 225)

    # Right Metadata Panel
    r_panel = add_card(s1, 8.85, 0.9, 3.6, 5.8, CARD_DARK, BORDER_DARK, 1.2)
    tf_rp = r_panel.text_frame
    tf_rp.word_wrap = True
    tf_rp.margin_left = Inches(0.25)
    tf_rp.margin_top = Inches(0.25)
    tf_rp.margin_right = Inches(0.25)

    p_rh = tf_rp.paragraphs[0]
    p_rh.text = "PROJECT METADATA"
    p_rh.font.name = "Arial"
    p_rh.font.size = Pt(12)
    p_rh.font.bold = True
    p_rh.font.color.rgb = TEXT_CYAN
    p_rh.space_after = Pt(10)

    meta_items = [
        ("Course / Degree:", "B.Tech in Information Technology"),
        ("Project Type:", "Final Year Capstone Project"),
        ("Academic Session:", "2025 – 2026"),
        ("Engineering Domain:", "Distributed Systems & IoT SaaS"),
        ("Primary Stack:", "React 18 • Node.js • Express • PostgreSQL 17"),
        ("Edge Terminal:", "ESP32-S3 • PN532 NFC • FreeRTOS"),
        ("Cloud Infrastructure:", "Render Services • Supabase DB • Cloudflare AI"),
        ("Security Standards:", "OWASP Top 10 • RLS • TOTP MFA AAL2"),
        ("Test Verification:", "125+ Tests Passed • 5,000-Event Stress Tested"),
        ("Project Status:", "Fully Implemented & Production-Ready"),
    ]

    for label, val in meta_items:
        add_bullet(tf_rp, label, val, title_color=RGBColor(148, 163, 184), desc_color=WHITE, title_size=9.5, desc_size=9.5, space_after=4)

    # Footer note
    tb_foot = s1.shapes.add_textbox(Inches(1.0), Inches(6.9), Inches(11.5), Inches(0.4))
    tf_foot = tb_foot.text_frame
    p_f = tf_foot.paragraphs[0]
    p_f.text = "Vidyalayaa Platform Documentation & Engineering Source Available • B.Tech IT Examination Evaluation"
    p_f.font.name = "Arial"
    p_f.font.size = Pt(9)
    p_f.font.color.rgb = RGBColor(100, 116, 139)

    # =========================================================================
    # SLIDE 2: PROBLEM STATEMENT & EXISTING LIMITATIONS (LIGHT THEME)
    # =========================================================================
    print("Building Slide 2: Problem Statement & Existing Limitations...")
    s2 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s2, LIGHT_BG)
    add_header(s2, "Problem Statement & Limitations of Existing Systems", 
               "Background & Motivation", 
               "Structural Deficiencies in Conventional School ERPs and Biometric Attendance Solutions")

    problems = [
        ("Costly & Inflexible Biometrics", 
         "Proprietary biometric terminals cost $300–$600 per gate. Optical fingerprint sensors routinely fail on young children whose ridge patterns are actively developing. Closed firmware prevents real-time integration.",
         "Impact: Prohibitive hardware costs for Indian schools; long entrance queues; high failure rate.",
         AMBER_ACCENT),
        ("Dual-Database Split-Brain", 
         "Legacy architectures store attendance in NoSQL/MongoDB while keeping students in relational SQL. Asynchronous batch sync jobs fail under morning network drops, creating orphaned records and state drift.",
         "Impact: Inconsistent reports; lost attendance logs; zero real-time auditability across campus.",
         RGBColor(220, 38, 38)),
        ("Tenant Data Leakage Risks", 
         "Commercial multi-tenant ERPs frequently rely on application-level 'WHERE school_id = ?' filters. A single missed WHERE clause in developer queries risks catastrophic cross-school student data leakage.",
         "Impact: Severe compliance failure; compromised student privacy; insecure multi-tenancy.",
         BLUE_PRIMARY),
        ("Student Privacy Risks in AI", 
         "Naïve AI integrations transmit student full names, marks, attendance gaps, and disciplinary notes directly to public LLM APIs without token anonymization or strict output validation.",
         "Impact: Violates children's data privacy regulations; risk of model hallucinations in student advice.",
         PURPLE_ACCENT),
    ]

    for i, (title, desc, impact, color) in enumerate(problems):
        cx = 0.8 + i * 2.98
        card = add_card(s2, cx, 1.7, 2.8, 3.8, WHITE, BORDER_LIGHT, 1.2)
        tf = card.text_frame
        tf.word_wrap = True
        tf.margin_left = Inches(0.18)
        tf.margin_top = Inches(0.2)
        tf.margin_right = Inches(0.18)

        p_pt = tf.paragraphs[0]
        p_pt.text = f"0{i+1}. {title}"
        p_pt.font.name = "Arial"
        p_pt.font.size = Pt(11.5)
        p_pt.font.bold = True
        p_pt.font.color.rgb = color
        p_pt.space_after = Pt(8)

        p_pd = tf.add_paragraph()
        p_pd.text = desc
        p_pd.font.name = "Arial"
        p_pd.font.size = Pt(9.5)
        p_pd.font.color.rgb = TEXT_MUTED
        p_pd.space_after = Pt(8)

        # Impact highlight box
        p_pi = tf.add_paragraph()
        p_pi.text = impact
        p_pi.font.name = "Arial"
        p_pi.font.size = Pt(9)
        p_pi.font.bold = True
        p_pi.font.color.rgb = TEXT_DARK

    # Bottom Paradigm Shift Banner
    banner2 = add_card(s2, 0.8, 5.7, 11.733, 1.25, SLATE_DARK, BLUE_PRIMARY, 1.5)
    tf_b2 = banner2.text_frame
    tf_b2.word_wrap = True
    tf_b2.margin_left = Inches(0.3)
    tf_b2.margin_top = Inches(0.18)
    tf_b2.margin_right = Inches(0.3)

    p_b2h = tf_b2.paragraphs[0]
    p_b2h.text = "THE VIDYALAYAA ARCHITECTURAL PARADIGM SHIFT"
    p_b2h.font.name = "Arial"
    p_b2h.font.size = Pt(11)
    p_b2h.font.bold = True
    p_b2h.font.color.rgb = TEXT_CYAN
    p_b2h.space_after = Pt(3)

    p_b2d = tf_b2.add_paragraph()
    p_b2d.text = "A single authoritative PostgreSQL 17 relational database enforced by database-level FORCED RLS, coupled with $15 open-hardware ESP32/PN532 NFC terminals, an atomic Transactional Outbox for sub-5s push alerts, and a zero-PII edge AI anonymization pipeline."
    p_b2d.font.name = "Arial"
    p_b2d.font.size = Pt(10)
    p_b2d.font.color.rgb = RGBColor(226, 232, 240)

    # =========================================================================
    # SLIDE 3: OBJECTIVES & SIX-ROLE PERSONA SCOPE (LIGHT THEME)
    # =========================================================================
    print("Building Slide 3: Objectives & Scope...")
    s3 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s3, LIGHT_BG)
    add_header(s3, "Project Objectives & Multi-Role Persona Matrix", 
               "Project Objectives & Scope", 
               "Delivering Granular Access Control and Purpose-Built Portals Across the Entire Campus Hierarchy")

    # Left: Core Engineering Objectives
    c_obj = add_card(s3, 0.8, 1.7, 4.8, 5.3, WHITE, BORDER_LIGHT, 1.2)
    tf_obj = c_obj.text_frame
    tf_obj.word_wrap = True
    tf_obj.margin_left = Inches(0.25)
    tf_obj.margin_top = Inches(0.25)
    tf_obj.margin_right = Inches(0.25)

    p_oh = tf_obj.paragraphs[0]
    p_oh.text = "5 CORE ENGINEERING OBJECTIVES"
    p_oh.font.name = "Arial"
    p_oh.font.size = Pt(12)
    p_oh.font.bold = True
    p_oh.font.color.rgb = BLUE_PRIMARY
    p_oh.space_after = Pt(10)

    objs = [
        ("1. Zero-Trust Multi-Tenancy:", 
         "Host thousands of independent educational institutions on a single shared PostgreSQL database schema with complete, mathematically guaranteed row isolation via FORCED RLS and composite foreign keys."),
        ("2. Ultra-Affordable IoT Edge Terminals:", 
         "Engineer $15 open-hardware NFC gate terminals using ESP32-S3 and PN532 transceivers with local LittleFS flash queueing to withstand campus internet dropouts."),
        ("3. Sub-5-Second Parental Notifications:", 
         "Guarantee arrival and departure push notification delivery in under 5 seconds via a decoupled Transactional Outbox pattern without blocking gate reader HTTP ingestion."),
        ("4. Zero-PII Academic AI Guidance:", 
         "Generate personalized 7-day revision timetables and subject advice using Cloudflare Workers AI without ever transmitting student names, IDs, or raw PII."),
        ("5. Unified Campus Lifecycle Administration:", 
         "Consolidate admissions, fee ledger installments, subject examination gradebooks, dynamic timetable scheduling, and digital homework diaries into a cohesive SPA."),
    ]

    for title, desc in objs:
        add_bullet(tf_obj, title, desc, title_color=TEXT_DARK, desc_color=TEXT_MUTED, title_size=10, desc_size=9, space_after=6)

    # Right: Six Role Cards (2 columns x 3 rows)
    roles = [
        ("Super Admin", "Multi-school onboarding, subscription management, tenant quotas, global platform audit logs.", BLUE_PRIMARY),
        ("School Admin", "Academic session configuration, class/section setup, fee structure definitions, faculty assignments.", GREEN_ACCENT),
        ("Principal", "School-wide operational analytics, attendance heatmaps, fee collection ledgers, staff oversight.", CYAN_ACCENT),
        ("Teacher", "Daily classroom attendance fallback, subject examination mark entry, class homework diary publishing.", PURPLE_ACCENT),
        ("Parent", "Real-time gate tap push alerts, multi-student switcher, homework tracking, installment payment history.", AMBER_ACCENT),
        ("Student", "Personal timetable schedule, examination calendars, subject score breakdown, AI-generated study advice.", RGBColor(220, 38, 38)),
    ]

    for idx, (r_name, r_desc, r_color) in enumerate(roles):
        rx = 5.8 + (idx % 2) * 3.35
        ry = 1.7 + (idx // 2) * 1.8
        rcard = add_card(s3, rx, ry, 3.2, 1.65, WHITE, BORDER_LIGHT, 1.2)
        tf_r = rcard.text_frame
        tf_r.word_wrap = True
        tf_r.margin_left = Inches(0.2)
        tf_r.margin_top = Inches(0.18)
        tf_r.margin_right = Inches(0.2)

        p_rt = tf_r.paragraphs[0]
        p_rt.text = f"●  {r_name} Portal"
        p_rt.font.name = "Arial"
        p_rt.font.size = Pt(11)
        p_rt.font.bold = True
        p_rt.font.color.rgb = r_color
        p_rt.space_after = Pt(4)

        p_rd = tf_r.add_paragraph()
        p_rd.text = r_desc
        p_rd.font.name = "Arial"
        p_rd.font.size = Pt(9)
        p_rd.font.color.rgb = TEXT_MUTED

    # =========================================================================
    # SLIDE 4: SYSTEM ARCHITECTURE & MULTI-TENANT SECURITY (LIGHT THEME)
    # =========================================================================
    print("Building Slide 4: System Architecture & Multi-Tenancy...")
    s4 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s4, LIGHT_BG)
    add_header(s4, "System Architecture & Multi-Tenant Defense-in-Depth", 
               "System Architecture & Security", 
               "End-to-End Distributed Topology Anchored by PostgreSQL 17 FORCED Row-Level Security")

    # Left: Embedded System Architecture Diagram
    c_diag = add_card(s4, 0.8, 1.7, 6.4, 5.3, WHITE, BORDER_LIGHT, 1.2)
    diag_img = os.path.join(DIAG_DIR, "fig1_system_architecture.png")
    if os.path.exists(diag_img):
        s4.shapes.add_picture(diag_img, Inches(0.95), Inches(1.85), width=Inches(6.1))

    # Diagram Caption Box
    tb_dc = s4.shapes.add_textbox(Inches(0.95), Inches(6.55), Inches(6.1), Inches(0.35))
    tf_dc = tb_dc.text_frame
    p_dc = tf_dc.paragraphs[0]
    p_dc.text = "Figure: High-Level Architecture across Web, IoT Edge, Render API/Worker & Supabase DB"
    p_dc.font.name = "Arial"
    p_dc.font.size = Pt(8.5)
    p_dc.font.bold = True
    p_dc.font.color.rgb = TEXT_MUTED

    # Right: Four Tiers Breakdown
    tiers = [
        ("Presentation Tier (React 18 SPA)",
         "TypeScript, Vite, Tailwind CSS, Radix UI primitives, TanStack Query v5. Dynamic role switching, client caching, offline optimistic mutations, zero CSS bloat.",
         BLUE_PRIMARY),
        ("Backend API & Worker (Render Services)",
         "Node.js & Express modular monolith. Pipeline: Identity -> Tenancy -> Scope -> Zod validation. Outbox worker runs concurrently with SELECT FOR UPDATE SKIP LOCKED.",
         CYAN_ACCENT),
        ("Authoritative Data Store (PostgreSQL 17)",
         "Single source of truth hosted on Supabase with Supavisor pooler. FORCED RLS, composite foreign keys (school_id, id), SET LOCAL app.current_school_id context.",
         AMBER_ACCENT),
        ("Edge IoT Attendance Tier (ESP32-S3)",
         "240MHz Xtensa dual-core, PN532 NFC (13.56MHz), DS3231 precision RTC. Idempotent batch upload over TLS 1.3 with LittleFS local flash circular buffer.",
         GREEN_ACCENT),
    ]

    for idx, (t_title, t_desc, t_color) in enumerate(tiers):
        ty = 1.7 + idx * 1.35
        card_t = add_card(s4, 7.4, ty, 5.133, 1.25, WHITE, BORDER_LIGHT, 1.2)
        tf_t = card_t.text_frame
        tf_t.word_wrap = True
        tf_t.margin_left = Inches(0.2)
        tf_t.margin_top = Inches(0.12)
        tf_t.margin_right = Inches(0.2)

        p_tt = tf_t.paragraphs[0]
        p_tt.text = t_title
        p_tt.font.name = "Arial"
        p_tt.font.size = Pt(10.5)
        p_tt.font.bold = True
        p_tt.font.color.rgb = t_color
        p_tt.space_after = Pt(2)

        p_td = tf_t.add_paragraph()
        p_td.text = t_desc
        p_td.font.name = "Arial"
        p_td.font.size = Pt(9)
        p_td.font.color.rgb = TEXT_MUTED

    # =========================================================================
    # SLIDE 5: CORE ENGINEERING INNOVATIONS (LIGHT THEME)
    # =========================================================================
    print("Building Slide 5: Core Engineering Innovations...")
    s5 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s5, LIGHT_BG)
    add_header(s5, "Core Distributed Engineering Innovations", 
               "Distributed Systems & Algorithms", 
               "Hardware Concurrency, Transactional Decoupling & Privacy-Preserving AI Guidance")

    innovations = [
        ("Deterministic Attendance Folding",
         "Solves edge multi-reader race conditions, clock skew, and network retries at physical school gates.",
         [
             ("Idempotent Ingestion:", "ESP32 assigns (device_id, device_event_id); server executes INSERT ON CONFLICT DO NOTHING."),
             ("Tenant Derivation:", "School identity is derived strictly from device bearer token on the server, preventing reader spoofing."),
             ("Clock Drift Logic:", "Evaluates trustedTime across TRUSTED, RECONSTRUCTED, and SUSPECT states against server timestamps."),
             ("Deterministic State Fold:", "Cross-reader debounce (<15s) and out-of-order replay under SELECT ... FOR UPDATE row locks."),
         ],
         BLUE_PRIMARY),
        ("Transactional Outbox Pattern",
         "Decouples edge gate tap HTTP ingestion from high-latency external Firebase Cloud Messaging push APIs.",
         [
             ("Atomic Transaction:", "Edge tap writes daily attendance and notification_outbox in a single PostgreSQL commit."),
             ("Sub-100ms Gate Response:", "Reader receives instant HTTP 200/201 response; turnstile unlocks with zero network lag."),
             ("SKIP LOCKED Worker:", "Render worker polls queue using SELECT ... FOR UPDATE SKIP LOCKED for lockless horizontal scaling."),
             ("Sub-5s Push Delivery:", "Dispatches mobile alerts to parents within 3s of student card tap with dead-letter retry safety."),
         ],
         GREEN_ACCENT),
        ("Zero-PII Academic AI Engine",
         "Delivers personalized academic mentoring and 7-day study plans without compromising child data privacy.",
         [
             ("Cloudflare Workers AI:", "Leverages @cf/openai/gpt-oss-20b model deployed on global edge serverless inference workers."),
             ("Token Anonymization:", "Strips student name, ID, and school; normalizes scores into anonymized vectors ([S1], [S2])."),
             ("Strict Zod Validation:", "Validates raw LLM JSON response against academicAdviceSchema, eliminating hallucinations."),
             ("Actionable Study Plans:", "Synthesizes targeted 7-day revision schedule targeting individual subject weak spots."),
         ],
         PURPLE_ACCENT),
    ]

    for idx, (inv_title, inv_sub, inv_points, inv_color) in enumerate(innovations):
        ix = 0.8 + idx * 3.98
        c_inv = add_card(s5, ix, 1.7, 3.8, 5.3, WHITE, BORDER_LIGHT, 1.2)
        tf_i = c_inv.text_frame
        tf_i.word_wrap = True
        tf_i.margin_left = Inches(0.2)
        tf_i.margin_top = Inches(0.2)
        tf_i.margin_right = Inches(0.2)

        p_it = tf_i.paragraphs[0]
        p_it.text = f"Innovation 0{idx+1}"
        p_it.font.name = "Arial"
        p_it.font.size = Pt(9.5)
        p_it.font.bold = True
        p_it.font.color.rgb = inv_color
        p_it.space_after = Pt(2)

        p_in = tf_i.add_paragraph()
        p_in.text = inv_title
        p_in.font.name = "Arial"
        p_in.font.size = Pt(12)
        p_in.font.bold = True
        p_in.font.color.rgb = TEXT_DARK
        p_in.space_after = Pt(4)

        p_is = tf_i.add_paragraph()
        p_is.text = inv_sub
        p_is.font.name = "Arial"
        p_is.font.size = Pt(9)
        p_is.font.color.rgb = TEXT_MUTED
        p_is.space_after = Pt(10)

        for p_title, p_desc in inv_points:
            add_bullet(tf_i, p_title, p_desc, title_color=TEXT_DARK, desc_color=TEXT_MUTED, title_size=9.5, desc_size=8.5, space_after=5)

    # =========================================================================
    # SLIDE 6: IMPLEMENTED MODULES & EMPIRICAL VERIFICATION (LIGHT THEME)
    # =========================================================================
    print("Building Slide 6: Modules & Verification...")
    s6 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s6, LIGHT_BG)
    add_header(s6, "Implemented Campus Modules & Empirical Verification", 
               "Modules & Verification", 
               "Responsive Web Portals Backed by 125+ Automated Tests & Concurrency Stress Verification")

    # Top: Two Embedded Desktop Screenshots
    # Screenshot 1: Principal Dashboard
    card_sc1 = add_card(s6, 0.8, 1.7, 5.75, 3.45, WHITE, BORDER_LIGHT, 1.2)
    sc1_path = os.path.join(QA_DIR, "principal-desktop.png")
    if os.path.exists(sc1_path):
        s6.shapes.add_picture(sc1_path, Inches(0.9), Inches(1.8), width=Inches(5.55))

    tb_c1 = s6.shapes.add_textbox(Inches(0.9), Inches(4.85), Inches(5.55), Inches(0.25))
    p_c1 = tb_c1.text_frame.paragraphs[0]
    p_c1.text = "Principal Dashboard: Real-Time Operational Analytics, Attendance Trends & Fee Collection"
    p_c1.font.name = "Arial"
    p_c1.font.size = Pt(8.5)
    p_c1.font.bold = True
    p_c1.font.color.rgb = TEXT_MUTED

    # Screenshot 2: Instant Marks Entry
    card_sc2 = add_card(s6, 6.78, 1.7, 5.75, 3.45, WHITE, BORDER_LIGHT, 1.2)
    sc2_path = os.path.join(QA_DIR, "instant-marks-desktop.png")
    if os.path.exists(sc2_path):
        s6.shapes.add_picture(sc2_path, Inches(6.88), Inches(1.8), width=Inches(5.55))

    tb_c2 = s6.shapes.add_textbox(Inches(6.88), Inches(4.85), Inches(5.55), Inches(0.25))
    p_c2 = tb_c2.text_frame.paragraphs[0]
    p_c2.text = "Instant Marks Entry: Fast Classroom Score Entry, Automated Grading & Class Analysis"
    p_c2.font.name = "Arial"
    p_c2.font.size = Pt(8.5)
    p_c2.font.bold = True
    p_c2.font.color.rgb = TEXT_MUTED

    # Bottom: 4 QA & Empirical Verification Badges
    qa_metrics = [
        ("125+ Automated Tests", "100% test pass rate across Vitest unit tests, Playwright E2E browser flows & hardware simulators.", GREEN_ACCENT),
        ("5,000-Event Stress Test", "Simulated 5 concurrent edge readers uploading 5,000 taps: 0 deadlocks and exactly 1,000 daily rows.", BLUE_PRIMARY),
        ("38ms Ingestion Latency", "Rapid API response ensures zero queue congestion at physical school entrance turnstile gates.", AMBER_ACCENT),
        ("100% Tenant Isolation", "Verified via automated adversarial test cases attempting cross-school ID queries under RLS.", PURPLE_ACCENT),
    ]

    for idx, (m_title, m_desc, m_color) in enumerate(qa_metrics):
        mx = 0.8 + idx * 2.98
        c_m = add_card(s6, mx, 5.3, 2.8, 1.7, WHITE, BORDER_LIGHT, 1.2)
        tf_m = c_m.text_frame
        tf_m.word_wrap = True
        tf_m.margin_left = Inches(0.18)
        tf_m.margin_top = Inches(0.15)
        tf_m.margin_right = Inches(0.18)

        p_mt = tf_m.paragraphs[0]
        p_mt.text = m_title
        p_mt.font.name = "Arial"
        p_mt.font.size = Pt(11)
        p_mt.font.bold = True
        p_mt.font.color.rgb = m_color
        p_mt.space_after = Pt(3)

        p_md = tf_m.add_paragraph()
        p_md.text = m_desc
        p_md.font.name = "Arial"
        p_md.font.size = Pt(8.8)
        p_md.font.color.rgb = TEXT_MUTED

    # =========================================================================
    # SLIDE 7: CONCLUSION & FUTURE ROADMAP (DARK THEME)
    # =========================================================================
    print("Building Slide 7: Conclusion & Roadmap...")
    s7 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s7, NAVY_DARK)
    add_header(s7, "Production Readiness, Summary & Future Roadmap", 
               "Conclusion & Roadmap", 
               "A Complete, Scalable, and Cost-Effective Foundation for Connected Educational Institutions", 
               dark_theme=True)

    # Left: Project Achievements Card
    c_sum = add_card(s7, 0.8, 1.7, 5.75, 4.3, CARD_DARK, BORDER_DARK, 1.2)
    tf_sum = c_sum.text_frame
    tf_sum.word_wrap = True
    tf_sum.margin_left = Inches(0.25)
    tf_sum.margin_top = Inches(0.22)
    tf_sum.margin_right = Inches(0.25)

    p_sh = tf_sum.paragraphs[0]
    p_sh.text = "KEY PROJECT ACHIEVEMENTS"
    p_sh.font.name = "Arial"
    p_sh.font.size = Pt(12)
    p_sh.font.bold = True
    p_sh.font.color.rgb = TEXT_CYAN
    p_sh.space_after = Pt(8)

    achievements = [
        ("Unified Single Source of Truth:", 
         "Proved that enterprise multi-tenant ERP operations and high-concurrency edge IoT attendance can reside in a single PostgreSQL 17 relational database without split-brain anomalies."),
        ("95% Hardware Cost Reduction:", 
         "Slashed physical gate attendance capital expenditure from $500 proprietary biometric terminals down to $15 open-hardware ESP32/PN532 modules."),
        ("Mathematical Multi-Tenancy:", 
         "Enforced defense-in-depth where database-level FORCED RLS mathematically prevents cross-tenant data leaks even in the presence of application-level bugs."),
        ("Privacy-First AI Innovation:", 
         "Demonstrated that modern generative AI can deliver personalized student mentorship and 7-day study plans with zero child PII exposure."),
        ("Verified Production Readiness:", 
         "Validated through 125+ automated tests, 5,000-event concurrency stress tests, and six fully responsive role portals."),
    ]

    for title, desc in achievements:
        add_bullet(tf_sum, title, desc, title_color=WHITE, desc_color=RGBColor(203, 213, 225), title_size=10, desc_size=9, space_after=5)

    # Right: Future Roadmap Card
    c_fut = add_card(s7, 6.78, 1.7, 5.75, 4.3, CARD_DARK, BORDER_DARK, 1.2)
    tf_fut = c_fut.text_frame
    tf_fut.word_wrap = True
    tf_fut.margin_left = Inches(0.25)
    tf_fut.margin_top = Inches(0.22)
    tf_fut.margin_right = Inches(0.25)

    p_fh = tf_fut.paragraphs[0]
    p_fh.text = "FUTURE ENGINEERING ROADMAP"
    p_fh.font.name = "Arial"
    p_fh.font.size = Pt(12)
    p_fh.font.bold = True
    p_fh.font.color.rgb = GREEN_ACCENT
    p_fh.space_after = Pt(8)

    future_points = [
        ("1. Automated Payment Gateway Integration:", 
         "Incorporate Razorpay and Stripe webhooks for instant digital fee collection, online ledger reconciliation, and automated receipts."),
        ("2. Production ESP-IDF Firmware with Secure Boot:", 
         "Transition prototype Arduino firmware to native ESP-IDF, enabling hardware flash encryption, cryptographic Secure Boot v2, and authenticated OTA."),
        ("3. Real-Time School Bus GPS Telemetry:", 
         "Integrate 4G LTE/GPS modules into transport readers to stream live vehicle coordinates, route tracking, and dynamic arrival ETAs to parent portals."),
        ("4. Predictive Academic Early-Warning System:", 
         "Train machine learning classification models to detect students at risk of academic regression based on multi-month attendance Regressions and test score Regressions."),
    ]

    for title, desc in future_points:
        add_bullet(tf_fut, title, desc, title_color=WHITE, desc_color=RGBColor(203, 213, 225), title_size=10, desc_size=9, space_after=6)

    # Bottom Thank You & Q&A Banner
    banner7 = add_card(s7, 0.8, 6.18, 11.733, 0.85, SLATE_DARK, BLUE_ACCENT, 1.5)
    tf_b7 = banner7.text_frame
    tf_b7.word_wrap = True
    tf_b7.margin_left = Inches(0.3)
    tf_b7.margin_top = Inches(0.12)
    tf_b7.margin_right = Inches(0.3)

    p_b7 = tf_b7.paragraphs[0]
    p_b7.text = "Thank You!  |  VIDYALAYAA Final Year B.Tech IT Project Defense  |  Questions & Discussion"
    p_b7.alignment = PP_ALIGN.CENTER
    p_b7.font.name = "Arial"
    p_b7.font.size = Pt(12)
    p_b7.font.bold = True
    p_b7.font.color.rgb = WHITE

    # Save presentation
    print(f"Saving PowerPoint presentation to {PPTX_OUT}...")
    prs.save(PPTX_OUT)
    print("PowerPoint presentation saved successfully.")

if __name__ == "__main__":
    build_presentation()
